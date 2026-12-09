"""瀏覽器端對端測試（假後端 ?mock=1），在雲端無頭瀏覽器跑。
執行：python3 tests/e2e.py [chrome 執行檔路徑]
截圖存到 tests/shots/。
"""
import http.server, json, os, socketserver, sys, threading, time, functools
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "tests", "shots")
os.makedirs(SHOTS, exist_ok=True)
PORT = 8765
BASE = f"http://localhost:{PORT}/index.html"
CHROME = sys.argv[1] if len(sys.argv) > 1 else None

results = []


def check(code, name, cond, detail=""):
    results.append((code, name, bool(cond), detail))
    print(("PASS " if cond else "FAIL ") + code + " " + name + ("" if cond else "  ← " + str(detail)))


def serve():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    handler = functools.partial(Quiet, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def new_page(browser, w=390, h=844, extra=None):
    ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, locale="zh-TW",
                              timezone_id="Asia/Taipei")
    if extra:
        ctx.add_init_script(extra)
    page = ctx.new_page()
    page.errors = []
    page.dialogs = []
    page.requests = []
    page.on("pageerror", lambda e: page.errors.append(str(e)))
    page.on("console", lambda m: page.errors.append(m.text) if m.type == "error" and "fonts.g" not in m.text and "ERR_" not in m.text else None)
    page.on("dialog", lambda d: (page.dialogs.append(d.message), d.dismiss()))
    page.on("request", lambda r: page.requests.append(r.url))
    return ctx, page


def wait_ready(page):
    page.wait_for_selector("#orderCard:not([hidden])", timeout=15000)


def order(page, drink, size, sugar, ice, name=None, drinker=None, tops=(), qty=1):
    if name is not None:
        page.fill("#orderedBy", name)
    if drinker is not None:
        page.fill("#drinker", drinker)
    if not page.locator("#pickedBar").is_hidden():
        page.click("#changeDrink")
    page.fill("#search", drink)
    page.locator("#drinkGrid .drink", has_text=drink).first.click()
    page.locator("#sizeChips .chip", has_text=size).click()
    page.locator("#sugarChips .chip", has_text=sugar).click()
    page.locator("#iceChips .chip", has_text=ice).click()
    for t in tops:
        page.locator("#topChips .chip", has_text=t).click()
    for _ in range(qty - 1):
        page.click("#qtyPlus")
    page.click("#submitBtn")


def wait_msg(page, text, timeout=8000):
    page.wait_for_function("t => document.getElementById('formMsg').textContent.includes(t)", arg=text, timeout=timeout)


def lines(page):
    return page.locator("#sumList li").all_inner_texts()


def main():
    httpd = serve()
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME) if CHROME else p.chromium.launch()

        # ---------- A12 載入中 ----------
        ctx, page = new_page(browser)
        page.goto(BASE + "?mock=1&reset=1&delay=2500")
        time.sleep(0.6)
        check("A12", "載入中畫面", page.locator("#loading").is_visible() and "載入中" in page.inner_text("#loading"))
        page.screenshot(path=f"{SHOTS}/a12-loading.png")
        wait_ready(page)
        # ---------- A12 沒人點 ----------
        check("A12", "還沒人點的畫面", page.locator("#sumEmpty").is_visible() and "當第一個吧" in page.inner_text("#sumEmpty"))
        ctx.close()

        # ---------- A1 點一杯 ----------
        ctx, page = new_page(browser)
        page.goto(BASE + "?mock=1&reset=1&delay=50")
        wait_ready(page)
        page.locator("#tabs .tab", has_text="找奶茶").click()
        page.locator("#drinkGrid .drink", has_text="波霸奶茶").click()
        page.locator("#sizeChips .chip", has_text="大杯").click()
        page.locator("#sugarChips .chip", has_text="微糖").click()
        page.locator("#iceChips .chip", has_text="少冰").click()
        page.fill("#orderedBy", "小明")
        page.screenshot(path=f"{SHOTS}/a1-form-390.png", full_page=True)
        page.click("#submitBtn")
        wait_msg(page, "送出了")
        page.wait_for_selector("#mineCard:not([hidden])")
        mine = page.inner_text("#mineList")
        check("A1", "我的單出現這一筆", "波霸奶茶・大杯・微糖・少冰 × 1" in mine, mine)
        check("A1", "合計出現這一筆", any("波霸奶茶・大杯・微糖・少冰" in l and "× 1" in l for l in lines(page)), lines(page))
        check("A1", "送出後清空飲料、保留名字", page.locator("#pickedBar").is_hidden() and page.input_value("#orderedBy") == "小明"
              and page.input_value("#drinker") == "小明")
        # 再點同款兩杯 → 合併成 × 3
        time.sleep(3.2)
        order(page, "波霸奶茶", "大杯", "微糖", "少冰", qty=2)
        wait_msg(page, "送出了")
        page.wait_for_function("() => document.getElementById('sumList').innerText.includes('× 3')")
        check("A2", "畫面上同款合併 × 3", any("× 3" in l for l in lines(page)), lines(page))

        # ---------- A15 幫別人點 ----------
        time.sleep(3.2)
        order(page, "四季春青茶", "中杯", "無糖", "去冰", drinker="小華")
        wait_msg(page, "送出了")
        page.wait_for_function("() => document.getElementById('mineList').innerText.includes('幫小華點')")
        check("A15", "我的單標「幫小華點」", "幫小華點" in page.inner_text("#mineList"))
        page.click("#peopleSummary")
        people = page.inner_text("#peopleList")
        check("A15", "依人明細算在小華、註明小明幫點", "小華" in people and "（小明幫點）" in people and "$30" in people, people)
        check("A15", "送出後喝的人改回自己", page.input_value("#drinker") == "小明")
        page.fill("#drinker", "")
        order(page, "奶綠", "中杯", "半糖", "少冰")
        wait_msg(page, "還沒填喝的人")
        check("A15", "喝的人空白不能送出", "還沒填喝的人" in page.inner_text("#formMsg"))
        page.fill("#drinker", "小明")
        page.click("#changeDrink")

        # ---------- A3 總數 ----------
        tq, ta = page.inner_text("#totalQty"), page.inner_text("#totalAmount")
        check("A3", "畫面總杯數、總金額", tq == "共 4 杯" and ta == "$195", (tq, ta))

        # ---------- 改單 ----------
        page.locator("#mineList li", has_text="四季春").locator("button", has_text="改").click()
        page.locator("#sugarChips .chip", has_text="微糖").click()
        page.click("#submitBtn")
        wait_msg(page, "改好了")
        page.wait_for_function("() => document.getElementById('mineList').innerText.includes('四季春青茶・中杯・微糖')")
        check("A5", "可以改自己的單", "四季春青茶・中杯・微糖・去冰" in page.inner_text("#mineList"))

        # ---------- A7 複製合計 ----------
        ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=f"http://localhost:{PORT}")
        page.click("#copyBtn")
        time.sleep(0.4)
        clip = page.evaluate("navigator.clipboard.readText()")
        clip_lines = clip.split("\n")
        screen = [l.replace("\n", " ").replace("\t", " ").strip() for l in lines(page)]
        same = [c.split(" × ")[0] for c in clip_lines[1:-1]] == [s.split(" × ")[0].strip() for s in screen] and clip_lines[-1] == "共 4 杯，$195"
        check("A7", "複製的文字跟畫面合計一致", same, (clip, screen))
        page.screenshot(path=f"{SHOTS}/a7-summary-390.png", full_page=True)

        # ---------- A5 換一個瀏覽器 ----------
        db = page.evaluate("localStorage.getItem('drinkOrderMock.db')")
        ctx2, page2 = new_page(browser, extra=f"if(!sessionStorage.getItem('x')){{localStorage.setItem('drinkOrderMock.db', {json.dumps(db)});sessionStorage.setItem('x','1')}}")
        page2.goto(BASE + "?mock=1&delay=50")
        wait_ready(page2)
        page2.wait_for_function("() => document.getElementById('sumList').children.length > 0")
        check("A5", "另一個瀏覽器看得到合計", len(lines(page2)) >= 2)
        check("A5", "另一個瀏覽器沒有改／刪按鈕", page2.locator("#mineCard").is_hidden() and page2.locator("#mineList button").count() == 0)
        oid = page.evaluate("JSON.parse(localStorage.getItem('drinkOrderMock.mine'))[0]")
        r = page2.evaluate("id => MockBackend.call({action:'remove', orderId:id, token: JSON.parse(localStorage.getItem('drinkOrderMock.token'))})", oid)
        check("A5", "別人的修改碼刪不掉", r.get("ok") is False and "只能改自己" in r.get("error", ""), r)
        ctx2.close()

        # ---------- 刪自己的單 ----------
        n_before = page.locator("#mineList li").count()
        btn = page.locator("#mineList li", has_text="四季春").locator("button", has_text="刪")
        btn.click()
        page.locator("#mineList li", has_text="四季春").locator("button", has_text="確定刪").click()
        page.wait_for_function(f"() => document.querySelectorAll('#mineList li').length === {n_before - 1}")
        check("A5", "可以刪自己的單", page.locator("#mineList li").count() == n_before - 1)

        # ---------- A8 XSS ----------
        time.sleep(3.2)
        xss = "<svg onload=alert()>"
        order(page, "奶茶", "中杯", "全糖", "全冰", drinker=xss)
        wait_msg(page, "送出了")
        time.sleep(0.5)
        page.click("#refreshBtn")
        time.sleep(0.6)
        people = page.inner_text("#peopleList")
        check("A8", "名字裡的 HTML 只當文字顯示、沒被執行", xss in people and not page.dialogs and page.locator("#peopleList svg").count() == 0,
              (page.dialogs, people[:200]))

        # ---------- A6 截止 ----------
        page.goto(BASE + "?mock=1&delay=50#admin")
        wait_ready(page)
        page.fill("#adminCode", "0000")
        page.click("#adminLogin")
        page.wait_for_selector("#adminTools:not([hidden])")
        page.click("#closeRound")
        page.wait_for_function("() => document.getElementById('statusPill').textContent === '已截止'")
        banner = page.inner_text("#banner")
        check("A6", "畫面寫已截止", "已截止" in banner and page.inner_text("#statusPill") == "已截止", banner)
        check("A6", "截止後送出、改、刪都停用",
              page.evaluate("document.getElementById('orderForm').disabled") and
              all(page.locator("#mineList button").nth(i).is_disabled() for i in range(page.locator("#mineList button").count())))
        r = page.evaluate("MockBackend.call({action:'add', token: JSON.parse(localStorage.getItem('drinkOrderMock.token')), order:{itemId:'D030',size:'大杯',sugar:'微糖',ice:'少冰',qty:1,drinker:'a',orderedBy:'a'}})")
        check("A6", "截止後後端拒絕新增", r.get("error") == "這一輪已截止", r)
        page.screenshot(path=f"{SHOTS}/a12-closed-390.png", full_page=True)
        page.click("#openRound")
        page.wait_for_function("() => document.getElementById('statusPill').textContent === '開放中'")
        check("管理", "開新一輪後合計歸零", page.locator("#sumEmpty").is_visible())
        ctx.close()

        # ---------- A4 必填提示 ----------
        ctx, page = new_page(browser)
        page.goto(BASE + "?mock=1&reset=1&delay=50")
        wait_ready(page)
        page.fill("#orderedBy", "")
        page.fill("#drinker", "")
        steps = []
        page.click("#submitBtn"); steps.append(page.inner_text("#formMsg"))
        page.fill("#orderedBy", "小明"); page.fill("#drinker", "小明")
        page.click("#submitBtn"); steps.append(page.inner_text("#formMsg"))
        page.locator("#drinkGrid .drink").first.click()
        page.click("#submitBtn"); steps.append(page.inner_text("#formMsg"))
        page.locator("#sizeChips .chip").first.click()
        page.click("#submitBtn"); steps.append(page.inner_text("#formMsg"))
        page.locator("#sugarChips .chip").first.click()
        page.click("#submitBtn"); steps.append(page.inner_text("#formMsg"))
        check("A4", "沒選完不能送出，提示白話",
              steps == ["還沒填你的名字", "還沒選飲料", "還沒選尺寸", "還沒選糖度", "還沒選冰塊"] and page.locator("#sumEmpty").is_visible(), steps)
        page.screenshot(path=f"{SHOTS}/a4-missing-390.png", full_page=False)
        # 限冷品項沒有溫熱
        page.click("#changeDrink")
        page.fill("#search", "多多綠")
        page.locator("#drinkGrid .drink", has_text="多多綠").click()
        ices = page.locator("#iceChips .chip").all_inner_texts()
        check("菜單", "標 * 的品項不能選溫、熱", not any("溫" in i or "熱" in i for i in ices), ices)
        page.click("#changeDrink")
        page.fill("#search", "冰淇淋紅茶")
        page.locator("#drinkGrid .drink", has_text="冰淇淋紅茶").first.click()
        check("菜單", "冰淇淋品項不顯示加料", page.locator("#gTop").is_hidden())
        ctx.close()

        # ---------- A12 送出失敗 ----------
        ctx, page = new_page(browser)
        page.goto(BASE + "?mock=1&reset=1&delay=50&fail=submit")
        wait_ready(page)
        order(page, "紅茶拿鐵", "大杯", "半糖", "去冰", name="小明", drinker="小明")
        wait_msg(page, "沒送出去")
        kept = page.locator("#pickedName").inner_text() == "紅茶拿鐵" and page.locator("#sugarChips .chip[aria-pressed=true]").inner_text().startswith("半糖")
        check("A12", "送出失敗顯示「沒送出去，再按一次」且保留內容", "沒送出去，再按一次" in page.inner_text("#formMsg") and kept)
        page.screenshot(path=f"{SHOTS}/a12-submit-fail-390.png")
        ctx.close()

        # ---------- A12 後端連不到 ----------
        ctx, page = new_page(browser)
        page.goto(BASE + "?mock=1&reset=1&delay=50&fail=all")
        page.wait_for_selector("#bannerBox", timeout=8000)
        check("A12", "後端連不到的畫面", "連不到點單後端" in page.inner_text("#banner") and page.locator("#banner button").count() == 1)
        page.screenshot(path=f"{SHOTS}/a12-offline-390.png")
        ctx.close()

        ctx, page = new_page(browser)
        page.goto(BASE)
        page.wait_for_selector("#bannerBox", timeout=8000)
        check("A12", "沒有後端網址時提示用完整連結", "少了後端網址" in page.inner_text("#banner"))
        ctx.close()

        # ---------- 還沒開單 ----------
        ctx, page = new_page(browser)
        page.goto(BASE + "?mock=1&reset=1&noround=1&delay=50")
        wait_ready(page)
        check("A12", "還沒開單的畫面", page.inner_text("#statusPill") == "還沒開單" and page.evaluate("document.getElementById('orderForm').disabled"))
        ctx.close()

        # ---------- A11 版面、觸控目標、JS 錯誤 ----------
        for (w, h) in [(390, 844), (375, 667), (1280, 800)]:
            ctx, page = new_page(browser, w, h)
            page.goto(BASE + f"?mock=1&reset=1&demo=1&delay=50#admin")
            wait_ready(page)
            page.fill("#adminCode", "0000"); page.click("#adminLogin")
            page.wait_for_selector("#adminTools:not([hidden])")
            page.locator("#drinkGrid .drink").first.click()
            page.click("#peopleSummary")
            time.sleep(0.3)
            sw = page.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
            small = page.evaluate("""() => [...document.querySelectorAll('button, input, summary, .chip')]
              .filter(e => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden')
              .map(e => { const r = e.getBoundingClientRect(); return [e.id || e.className || e.tagName, Math.round(r.width), Math.round(r.height), e.textContent.trim().slice(0,8)]; })
              .filter(x => x[1] < 44 || x[2] < 44)""")
            check("A11", f"{w}×{h} 不橫向捲動", sw[0] <= sw[1], sw)
            check("A11", f"{w}×{h} 觸控目標 ≥ 44px", not small, small)
            check("A11", f"{w}×{h} 沒有 JS 錯誤", not page.errors, page.errors)
            page.screenshot(path=f"{SHOTS}/a11-{w}x{h}.png", full_page=True)
            ctx.close()

        # ---------- A13 真後端路徑：只連 Apps Script 和 Google Fonts ----------
        ctx, page = new_page(browser)
        api = "https://script.google.com/macros/s/AKfyTESTONLY123/exec"
        seen = {"ct": None, "bodies": []}
        load_resp = {"ok": True, "settings": {"storeName": "測試店", "sugars": ["微糖"], "ices": ["少冰"], "toppings": [], "refreshSec": 20},
                     "menu": [{"id": "X1", "category": "測試", "name": "測試紅茶", "priceM": 30, "priceL": 35, "sugars": ["微糖"], "ices": ["少冰"],
                               "toppingsAllowed": False, "active": True, "sort": 1}],
                     "round": {"id": "R1", "status": "開放", "deadline": None}, "orders": []}

        def fake_gas(route):
            req = route.request
            seen["ct"] = req.headers.get("content-type")
            body = json.loads(req.post_data or "{}")
            seen["bodies"].append(body)
            out = load_resp if body.get("action") == "load" else {"ok": True, "orderId": "O1"}
            route.fulfill(status=200, content_type="application/json", body=json.dumps(out))
        page.route("https://script.google.com/**", fake_gas)
        page.goto(BASE + "?api=" + api)
        wait_ready(page)
        check("A13", "網址列拿掉 ?api=，存進 localStorage", "api=" not in page.url and page.evaluate("localStorage.getItem('drinkOrder.api')") == json.dumps(api), page.url)
        check("A13", "用 text/plain 送 POST", (seen["ct"] or "").startswith("text/plain"), seen["ct"])
        order(page, "測試紅茶", "中杯", "微糖", "少冰", name="小明", drinker="小明")
        wait_msg(page, "送出了")
        add = [b for b in seen["bodies"] if b.get("action") == "add"]
        check("A13", "送出的單不帶價錢、帶修改碼", add and "unitPrice" not in add[0]["order"] and len(add[0]["token"]) >= 16, add)
        hosts = sorted({u.split("/")[2] for u in page.requests})
        allowed = {f"localhost:{PORT}", "script.google.com", "fonts.googleapis.com", "fonts.gstatic.com"}
        check("A13", "外部請求只有 Apps Script 和 Google Fonts", set(hosts) <= allowed, hosts)
        ctx.close()

        browser.close()
    httpd.shutdown()
    fails = [r for r in results if not r[2]]
    print(f"\n{len(results) - len(fails)}/{len(results)} 通過")
    with open(os.path.join(ROOT, "tests", "e2e-result.json"), "w", encoding="utf-8") as f:
        json.dump([{"code": c, "name": n, "pass": ok} for c, n, ok, _ in results], f, ensure_ascii=False, indent=1)
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
