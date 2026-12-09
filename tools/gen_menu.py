"""由 tools/menu_source.py 產生：
- menu/菜單.csv、menu/設定.csv（貼進試算表用）
- mock-data.js（假後端模式的預設資料）
- apps-script/Code.gs 裡 SEED 區塊（setup() 自動填入的菜單）
"""
import csv, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import menu_source as M  # noqa: E402

MENU_HEADER = ["品項ID", "分類", "品名", "中杯價", "大杯價", "可選糖度", "可選冰塊", "可加料", "上架", "排序"]


def menu_rows():
    rows = []
    for i, (cat, name, pm, pl, cold, top) in enumerate(M.ITEMS, start=1):
        rows.append([
            f"D{i:03d}", cat, name, pm, pl, "",
            ",".join(M.COLD_ICES) if cold else "",
            "是" if top else "否", "是", i * 10,
        ])
    return rows


def settings_rows():
    return [
        ["店名", M.STORE],
        ["糖度選項", ",".join(M.SUGARS)],
        ["冰塊選項", ",".join(M.ICES)],
        ["加料選項", ",".join(f"{n}:{p}" for n, p in M.TOPPINGS)],
        ["自動更新秒數", M.REFRESH_SEC],
    ]


def main():
    os.makedirs(os.path.join(ROOT, "menu"), exist_ok=True)
    with open(os.path.join(ROOT, "menu", "菜單.csv"), "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(MENU_HEADER)
        w.writerows(menu_rows())
    with open(os.path.join(ROOT, "menu", "設定.csv"), "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["鍵", "值"])
        w.writerows(settings_rows())

    os.makedirs(os.path.join(ROOT, "mock"), exist_ok=True)
    seed = {"menuHeader": MENU_HEADER, "menu": menu_rows(), "settings": settings_rows()}
    with open(os.path.join(ROOT, "mock", "mock-data.js"), "w", encoding="utf-8") as f:
        f.write("// 由 tools/gen_menu.py 產生，不要手改\n")
        f.write("window.DRINK_SEED = " + json.dumps(seed, ensure_ascii=False) + ";\n")

    gs_path = os.path.join(ROOT, "apps-script", "Code.gs")
    gs = open(gs_path, encoding="utf-8").read()
    block = ("// <<SEED>> 由 tools/gen_menu.py 產生，不要手改\n"
             "var SEED_MENU = " + json.dumps(menu_rows(), ensure_ascii=False) + ";\n"
             "var SEED_SETTINGS = " + json.dumps(settings_rows(), ensure_ascii=False) + ";\n"
             "// <</SEED>>")
    gs2 = re.sub(r"// <<SEED>>.*?// <</SEED>>", lambda _: block, gs, flags=re.S)
    if gs2 == gs and "<<SEED>>" not in gs:
        raise SystemExit("Code.gs 找不到 SEED 區塊")
    open(gs_path, "w", encoding="utf-8").write(gs2)
    print(f"{len(M.ITEMS)} 個品項")


if __name__ == "__main__":
    main()
