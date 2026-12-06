(async function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let rules, watch = null;
  try { rules = await (await fetch("data/rules.json", { cache: "no-cache" })).json(); }
  catch (e) { $("banner").textContent = "無法讀取規則表"; return; }
  try { watch = await (await fetch("data/watch.json", { cache: "no-cache" })).json(); } catch (e) {}

  // 頁首：資料新鮮度
  const b = $("banner");
  if (watch && watch.changed_since_review) {
    b.className = "banner warn";
    b.innerHTML = `⚠ 健保第 9 節全文於 ${esc(watch.changed_date)} 偵測到更新，規則待核對；上次核對 ${esc(rules.meta.checked)}`;
  } else {
    b.className = "banner ok";
    b.textContent = `✓ 健保規則核對：${rules.meta.checked}` + (watch && watch.last_check ? `｜自動檢查：${watch.last_check}` : "");
  }
  $("srcline").innerHTML = `依據：<a href="${esc(rules.meta.nhi_source)}" target="_blank" rel="noopener">健保署藥品給付規定第 9 節</a>；指引：${esc(Object.values(rules.meta.guideline_sources).join("；"))}`;

  // 狀態
  const KEY = "mmNhiMap.v1";
  const blank = () => ({ stage: "RR", relapse: 1, ecog: 1, crcl: "", startCriteria: true, pd1: true, pd2: true, frail: false, highRisk: false, t1114: false, ixaCond: false, drugs: {} });
  let s = blank();
  try { const saved = JSON.parse(localStorage.getItem(KEY)); if (saved) s = Object.assign(blank(), saved); } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} };
  rules.record_drugs.forEach((c) => { s.drugs[c] = Object.assign({ status: "none", last: false, cycles: "" }, s.drugs[c]); });

  // 病人現況
  const seg = $("stage");
  seg.addEventListener("click", (e) => { const v = e.target.dataset.v; if (v) { s.stage = v; sync(); } });
  ["relapse", "ecog", "crcl"].forEach((id) => $(id).addEventListener("input", () => { s[id] = $(id).value; render(); }));
  ["startCriteria", "pd1", "pd2", "frail", "highRisk", "t1114", "ixaCond"].forEach((id) => $(id).addEventListener("change", () => { s[id] = $(id).checked; render(); }));
  document.querySelectorAll(".info").forEach((btn) => btn.addEventListener("click", (e) => {
    e.preventDefault();
    const d = rules.definitions[btn.dataset.def], box = $("defBox");
    if (!box.hidden && box.dataset.k === btn.dataset.def) { box.hidden = true; return; }
    box.dataset.k = btn.dataset.def; box.hidden = false;
    box.innerHTML = `<b>${esc(d.name)}</b><ul>${d.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>${d.note ? `<div class="k">⚠ ${esc(d.note)}</div>` : ""}`;
  }));

  // 用藥紀錄
  const LABEL = { none: "沒用過", used: "用過", refr: "抗藥" }, NEXT = { none: "used", used: "refr", refr: "none" };
  function buildMeds() {
    $("meds").innerHTML = rules.record_drugs.map((c) => {
      const d = rules.drugs[c], cap = d.lifetime ? `/${d.lifetime}` : "";
      return `<div class="med" data-c="${c}"><span>${esc(d.name)}</span>
        <input type="checkbox" class="last" aria-label="${esc(d.name)} 最後一線">
        <button class="st" type="button"></button>
        <input type="number" inputmode="numeric" min="0" placeholder="${cap ? "—" + cap : "—"}" aria-label="${esc(d.name)} 已用療程"></div>`;
    }).join("");
    $("meds").querySelectorAll(".med").forEach((row) => {
      const c = row.dataset.c;
      row.querySelector(".st").addEventListener("click", () => { s.drugs[c].status = NEXT[s.drugs[c].status]; render(); });
      row.querySelector(".last").addEventListener("change", (e) => { s.drugs[c].last = e.target.checked; render(); });
      row.querySelector("input[type=number]").addEventListener("input", (e) => { s.drugs[c].cycles = e.target.value; render(); });
    });
  }
  $("reset").addEventListener("click", () => { s = blank(); rules.record_drugs.forEach((c) => { s.drugs[c] = { status: "none", last: false, cycles: "" }; }); sync(); });

  // 支持性用藥
  $("supportive").innerHTML = rules.supportive.map((x) => `<div class="sup"><b>${esc(x.name)}</b> <span class="k">${esc(x.article)}</span><br>${esc(x.rule)}</div>`).join("");

  function sync() {
    seg.querySelectorAll("button").forEach((bt) => bt.classList.toggle("on", bt.dataset.v === s.stage));
    $("relapse").value = String(Math.min(Number(s.relapse) || 1, 6));
    $("ecog").value = String(s.ecog); $("crcl").value = s.crcl;
    ["startCriteria", "pd1", "pd2", "frail", "highRisk", "t1114", "ixaCond"].forEach((id) => { $(id).checked = !!s[id]; });
    render();
  }

  const ORDER = { green: 0, yellow: 1, blue: 2, gray: 3 };
  const GROUP = { green: "符合給付條文・指引建議", yellow: "符合給付條文・指引不建議（醫師可依個案臨床考量使用）", blue: "指引建議・健保不給付（自費或無法取得）", gray: "目前不符條件" };

  function render() {
    $("rrOnly").hidden = s.stage !== "RR";
    $("meds").querySelectorAll(".med").forEach((row) => {
      const d = s.drugs[row.dataset.c], bt = row.querySelector(".st");
      bt.textContent = LABEL[d.status]; bt.className = "st " + d.status;
      row.querySelector(".last").checked = !!d.last;
      const n = row.querySelector("input[type=number]"); if (n.value !== String(d.cycles ?? "")) n.value = d.cycles ?? "";
    });
    const st = Object.assign({}, s, { ecog: Number(s.ecog) });
    const out = MMEngine.evaluate(rules, st).filter((x) => x.color !== "hide").sort((a, b) => ORDER[a.color] - ORDER[b.color]);
    let html = "", cur = "";
    out.forEach((x, i) => {
      if (x.color !== cur) { cur = x.color; html += `<div class="grp">${GROUP[cur]}</div>`; }
      html += card(x, i);
    });
    $("results").innerHTML = html || `<p class="k">此階段沒有對應方案</p>`;
    $("results").querySelectorAll(".tabs").forEach((t) => t.addEventListener("click", (e) => {
      const k = e.target.dataset.t; if (!k) return;
      t.querySelectorAll("button").forEach((bt) => bt.classList.toggle("on", bt.dataset.t === k));
      t.parentElement.querySelectorAll(".pane").forEach((p) => { p.hidden = p.dataset.p !== k; });
    }));
    save();
  }

  function card(x, i) {
    const r = x.r, art = r.articles.length ? r.articles.join("、") : "";
    let line;
    if (x.color === "green" || x.color === "yellow") line = `符合 ${art}` + (x.rem.length ? `｜${x.rem.join("、")}` : "") + (x.color === "yellow" ? `｜${x.guideWhy[0]}` : "");
    else if (x.color === "blue") line = `自費｜${r.why_not}`;
    else line = `不符：${(x.fails[0] || x.guideWhy[0] || "")}` + (x.fails.length > 1 ? ` 等 ${x.fails.length} 項` : "");
    const nhiPane = r.nhi
      ? `<p><span class="k">條文</span> ${esc(art)}</p>
         ${x.fails.length ? `<p><b>目前不符：</b></p><ul>${x.fails.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : `<p><b>符合目前輸入的給付條件</b>（仍須事前審查）</p>`}
         ${x.checks.length ? `<p class="k">另需確認：${esc(x.checks.join("；"))}</p>` : ""}
         ${x.notes.length ? `<p class="k">${esc(x.notes.join("；"))}</p>` : ""}
         ${r.caps ? `<p><span class="k">額度</span> ${esc(r.caps)}</p>` : ""}
         ${x.rem.length ? `<p><span class="k">剩餘</span> ${esc(x.rem.join("、"))}</p>` : ""}
         <p><span class="k">各藥上限</span> ${r.drugs.filter((c) => rules.drugs[c] && rules.drugs[c].lifetime).map((c) => `${esc(rules.drugs[c].name)} ${rules.drugs[c].lifetime} ${esc(rules.drugs[c].unit)}`).join("、") || "—"}</p>`
      : `<p><b>健保不給付</b>：${esc(r.why_not)}</p>${x.fails.length ? `<p class="k">指引適用條件不符：${esc(x.fails.join("；"))}</p>` : ""}`;
    const guidePane = `<p><span class="k">判斷</span> ${x.guide === "yes" ? "建議" : x.guide === "cond" ? "可考慮" : "不建議"}${x.guideWhy.length ? "：" + esc(x.guideWhy.join("；")) : ""}</p>
      ${r.imwg ? `<p><span class="k">IMWG</span> ${esc(r.imwg)}</p>` : ""}${r.nccn ? `<p><span class="k">NCCN</span> ${esc(r.nccn)}</p>` : ""}`;
    const tipPane = r.tips ? `<p>${esc(r.tips)}</p>` : `<p class="k">—</p>`;
    return `<details class="res ${x.color}"><summary><span class="nm">${esc(r.name)}</span><span class="ln">${esc(line)}</span><span class="chev">▾</span></summary>
      <div class="body"><div class="full">${esc(r.full)}</div>
      <div class="tabs"><button class="on" data-t="n">健保</button><button data-t="g">指引</button><button data-t="t">重點</button></div>
      <div class="pane" data-p="n">${nhiPane}</div><div class="pane" data-p="g" hidden>${guidePane}</div><div class="pane" data-p="t" hidden>${tipPane}</div></div></details>`;
  }

  buildMeds();
  sync();
})();
