# MM 台灣健保給付地圖

多發性骨髓瘤（MM）用藥在台灣健保框架下的互動查詢工具（建置中）。

- `data/rules.json`：健保給付規則表，網站的計算依據。每次修改都要記錄依據的條文版本和核對日期。
- 依據：健保署「藥品給付規定」第 9 節（含 115/12/1 修訂），以及 4.1.2.1、5.5.3.2.1、5.5.4、8.2.11。
- 指引欄（IMWG、NCCN）為初稿，標「待核」者尚未對照原文。

本工具僅供學習與臨床討論參考，實際申請以健保署公告原文與事前審查結果為準。

## 結構
- `index.html`、`app.js`、`style.css`：網站（GitHub Pages 直接開 main 分支根目錄）
- `engine.js`：規則引擎（瀏覽器與 `tests/cases.js` 共用）
- `data/watch.json`：每日自動檢查健保第 9 節全文 PDF 是否更新（`.github/workflows/watch.yml`）。偵測到變動時 `changed_since_review` 會變成 true，網站頁首亮警示；核對完規則後改回 false。
- 測試：`node tests/validate.js`（一致性檢查）、`node tests/scenarios.js`（32 個臨床情境自動比對預期結果）；每次 push 與修改提案都會由 GitHub 自動執行（`.github/workflows/test.yml`）、`node tests/cases.js`（10 個情境：新診斷、誘導反應不佳／原發抗藥、延後移植、不可移植持續、復發含生化復發與用藥不確定）
- 時間一律為台灣時間，精確到分。

## 版本
- 目前版本見 `data/version.json` 與 `CHANGELOG.md`；每版在 CHANGELOG 記下 commit 編號，可隨時退回。
- 修改時：更新 `data/version.json`、在 `CHANGELOG.md` 新增一段、把 `index.html` 裡的 `?v=` 改成新版號，合併後把 commit 編號補進 CHANGELOG。
