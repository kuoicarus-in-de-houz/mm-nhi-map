"""每日檢查健保署第 9 節全文 PDF 是否更新，結果寫入 data/watch.json。
有變動時設 changed_since_review=true，網站頁首會亮警示，待人工（或每週排程）核對後歸零。"""
import hashlib, json, datetime, urllib.request, pathlib
p = pathlib.Path("data/watch.json")
w = json.loads(p.read_text(encoding="utf-8"))
now = datetime.datetime.utcnow() + datetime.timedelta(hours=8)
today = now.strftime("%Y-%m-%d")
stamp = now.strftime("%Y-%m-%d %H:%M")
req = urllib.request.Request(w["pdf_url"], headers={"User-Agent": "Mozilla/5.0 mm-nhi-map watcher"})
try:
    data = urllib.request.urlopen(req, timeout=90).read()
    if not data.startswith(b"%PDF"):
        raise ValueError("not a PDF")
    h = hashlib.sha256(data).hexdigest()
    if w.get("pdf_sha256") and h != w["pdf_sha256"]:
        w["changed_since_review"] = True
        w["changed_date"] = stamp
    w["pdf_sha256"] = h
    w["last_check"] = stamp
    w.pop("last_error", None)
except Exception as e:  # 抓不到就記錄錯誤，不改變其他狀態
    w["last_error"] = f"{stamp}: {e}"
p.write_text(json.dumps(w, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(json.dumps(w, ensure_ascii=False))
