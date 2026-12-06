"""每日檢查健保署藥品給付規定第 4、5、8、9 節全文 PDF 是否更新，結果寫入 data/watch.json。
有變動時設 changed_since_review=true 並記下哪一節，網站頁首亮警示，待核對後歸零。時間為台灣時間。"""
import hashlib, json, datetime, urllib.request, pathlib
p = pathlib.Path("data/watch.json")
w = json.loads(p.read_text(encoding="utf-8"))
now = datetime.datetime.utcnow() + datetime.timedelta(hours=8)
stamp = now.strftime("%Y-%m-%d %H:%M")
errors = []
for ch, item in w["pdfs"].items():
    req = urllib.request.Request(item["url"], headers={"User-Agent": "Mozilla/5.0 mm-nhi-map watcher"})
    try:
        data = urllib.request.urlopen(req, timeout=90).read()
        if not data.startswith(b"%PDF"):
            raise ValueError("not a PDF")
        h = hashlib.sha256(data).hexdigest()
        if item.get("sha256") and h != item["sha256"]:
            w["changed_since_review"] = True
            w["changed_date"] = stamp
            if ch not in w["changed_chapters"]:
                w["changed_chapters"].append(ch)
        item["sha256"] = h
    except Exception as e:  # 抓不到就記錄，不改變其他狀態
        errors.append(f"第{ch}節：{e}")
w["last_check"] = stamp
if errors:
    w["last_error"] = f"{stamp} " + "；".join(errors)
else:
    w.pop("last_error", None)
p.write_text(json.dumps(w, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(json.dumps(w, ensure_ascii=False))
