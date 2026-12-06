// 一致性檢查：找出規則表內互相矛盾或漏掉的地方。執行：node tests/validate.js
const rules = require("../data/rules.json");
const errs = [];
const D = rules.drugs, ids = new Set();
const stages = new Set(rules.stages.map((s) => s.id));
const groupDrugs = rules.record_groups.flatMap((g) => g.drugs);

// 用藥紀錄：每個藥只出現在一區，且與 record_drugs 一致
const seen = new Set();
groupDrugs.forEach((c) => { if (seen.has(c)) errs.push(`用藥紀錄重複：${c}`); seen.add(c); if (!D[c]) errs.push(`用藥紀錄有未定義的藥：${c}`); });
if (JSON.stringify(groupDrugs) !== JSON.stringify(rules.record_drugs)) errs.push("record_drugs 與 record_groups 不一致");

// 方案
for (const r of rules.regimens) {
  if (ids.has(r.id)) errs.push(`方案 id 重複：${r.id}`); ids.add(r.id);
  r.stage.forEach((s) => { if (!stages.has(s)) errs.push(`${r.id}：未知階段 ${s}`); });
  r.drugs.forEach((c) => { if (!D[c]) errs.push(`${r.id}：未定義的藥 ${c}`); else if (!seen.has(c)) errs.push(`${r.id}：${c} 不在用藥紀錄裡，使用者無法輸入`); });
  const q = r.req || {};
  ["prior_all", "prior_any", "no_prior", "remaining", "refr_any"].forEach((k) => (q[k] || []).forEach((c) => { if (!D[c]) errs.push(`${r.id}.${k}：未定義的藥 ${c}`); }));
  (q.prior_classes || []).forEach((k) => { if (!rules.classes[k]) errs.push(`${r.id}：未知藥物類別 ${k}`); });
  if (q.choose_one && !ids.has(q.choose_one) && !rules.regimens.some((x) => x.id === q.choose_one)) errs.push(`${r.id}：choose_one 指向不存在的方案 ${q.choose_one}`);
  if (r.nhi) {
    if (!r.articles.length) errs.push(`${r.id}：健保方案沒有條文編號`);
    r.articles.forEach((a) => { if (!rules.meta.pdfs[a.split(".")[0]]) errs.push(`${r.id}：條文 ${a} 沒有對應的官方 PDF`); });
  } else {
    if (!r.why_not) errs.push(`${r.id}：自費方案沒寫不給付原因`);
    if (!rules.avail_labels[r.avail]) errs.push(`${r.id}：台灣狀態未設定或無效（${r.avail}）`);
  }
  if (!["yes", "cond", "no"].includes(r.rec)) errs.push(`${r.id}：指引判斷值無效`);
}
// 支持性用藥
for (const x of rules.supportive) if (!rules.meta.pdfs[x.article.split(".")[0]]) errs.push(`支持性 ${x.id}：條文 ${x.article} 沒有對應 PDF`);
// 自費藥要有台灣狀態
for (const [c, d] of Object.entries(D)) if (d.selfpay && !rules.avail_labels[d.tfda === "approved" ? "tfda" : d.tfda]) errs.push(`${c}：自費藥未標台灣狀態`);

if (errs.length) { console.log("✗ 一致性檢查失敗：\n - " + errs.join("\n - ")); process.exitCode = 1; }
else console.log(`✓ 一致性檢查通過（方案 ${rules.regimens.length}、藥物 ${Object.keys(D).length}、用藥紀錄 ${groupDrugs.length}）`);
