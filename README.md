# 〔留〕團購點飲料：50嵐 嘉義朴子店

大家各自填名字、選飲料、糖度冰塊，最下面自動合計「品項＋糖度＋冰塊＝幾杯」，負責訂的人照著合計打電話給店家。

不是 50嵐 官方網站。價錢以店家為準。

## 怎麼用

| 誰 | 打開什麼 |
| --- | --- |
| 點飲料的人 | 群組裡的連結：`<網頁網址>?api=<Apps Script 網址>`（第一次打開後會記住） |
| 負責訂的人 | 同一個連結後面加 `#admin`，輸入管理碼，可以開新一輪、截止、刪任何一筆 |
| 看統計 | 頁面最下面「看統計」→ 輸入統計密碼 → 選日期，看品項統計和每個人的明細 |
| 想先看看 | `<網頁網址>?mock=1`：假後端，資料只存在自己的瀏覽器，管理碼 `0000`，統計密碼 `demo` |

## 檔案

| 檔案 | 做什麼 |
| --- | --- |
| `index.html` | 網頁（手機優先） |
| `summary.js` | 合計規則（純函式，網頁和測試共用） |
| `apps-script/Code.gs` | 後端，貼到試算表的 Apps Script |
| `apps-script/README.md` | 後端部署步驟 |
| `menu/菜單.csv`、`menu/設定.csv` | 菜單和設定，可直接貼進試算表（`setup()` 也會自動填） |
| `mock/` | 假後端模式：在瀏覽器裡跑真正的 `Code.gs` |
| `tools/menu_source.py` | 菜單原始資料；改完執行 `python3 tools/gen_menu.py` 重產 CSV 和預設菜單 |
| `tests/` | 單元測試（`node --test tests/*.test.js`）、瀏覽器測試（`python3 tests/e2e.py`） |

## 架構

靜態網頁放 GitHub Pages → 呼叫 Google Apps Script（網頁應用程式）→ 資料存在 Google 試算表。不用伺服器、資料庫，也不用付費。

- 後端從菜單查價錢，不信網頁送來的價錢。
- 每台裝置有一組修改碼（存在瀏覽器），後端只存雜湊；沒有修改碼改不到別人的單。
- 沒有統計密碼只看得到自己點的單；別人的名字和品項要輸入統計密碼才看得到。
- 訂單記錄日期，舊的單都留著，統計可以選日期看。
- 寫入試算表前防公式注入，寫入用 LockService。
- 網頁所有文字都用 textContent 顯示。

## 做別家店

一家店一個 repo、一份試算表、一個 Apps Script，彼此不影響。

- repo 命名：`drink-order-<品牌>-<分店>`。這家的 repo 叫 `drink-order-50lan-taibao`，但實際的店是嘉義朴子店。網址已經發出去了，所以 repo 不改名。
- 複製這個 repo → 改 `tools/menu_source.py` 的店名和菜單 → 執行 `python3 tools/gen_menu.py` → 照 `apps-script/README.md` 部署。
- 配色在 `index.html` 最上面的 `:root` 變數，換成那家店的顏色。
