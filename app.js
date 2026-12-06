(async function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const pdfOf = (a) => rules && rules.meta.pdfs ? rules.meta.pdfs[String(a).split(".")[0]] : null;
  const artLink = (a) => { const u = pdfOf(a); return u ? `<a class="art" href="${esc(u)}" target="_blank" rel="noopener" title="開啟健保署官方條文 PDF（可用 Ctrl／Cmd＋F 搜尋 ${esc(a)}）">${esc(a)}↗</a>` : esc(a); };
  const artLinks = (arr) => arr.map(artLink).join("、");
  let rules, watch = null;
  try { rules = await (await fetch("data/rules.json", { cache: "no-cache" })).json(); }
  catch (e) { $("banner").textContent = "無法讀取規則表"; return; }
  try { watch = await (await fetch("data/watch.json", { cache: "no-cache" })).json(); } catch (e) {}
  let ver = null;
  try { ver = await (await fetch("data/version.json", { cache: "no-cache" })).json(); } catch (e) {}

  // 頁首：資料新鮮度（台灣時間，精確到分）
  const b = $("banner");
  const auto = watch && watch.last_check ? `｜自動檢查：${esc(watch.last_check)}` : "";
  if (watch && watch.changed_since_review) {
    b.className = "banner warn";
    b.innerHTML = `⚠ 健保給付規定第 ${esc((watch.changed_chapters || ["9"]).join("、"))} 節於 ${esc(watch.changed_date)} 偵測到更新，規則待核對｜上次人工核對：${esc(rules.meta.checked)}（台灣時間）`;
  } else {
    b.className = "banner ok";
    b.innerHTML = `✓ 健保規則核對：${esc(rules.meta.checked)}（台灣時間）${auto}`;
  }
  if (ver) $("verline").textContent = `網站版本 ${ver.version}（${ver.date}）`;
  $("srcline").innerHTML = `依據：<a href="${esc(rules.meta.nhi_source)}" target="_blank" rel="noopener">健保署藥品給付規定第 9 節</a>；指引：${esc(Object.values(rules.meta.guideline_sources).join("；"))}`;

  // 狀態
  const KEY = "mmNhiMap.v2";
  const blank = () => ({ stage: "RR", te: true, relapse: 1, rrType: "clinical", ecog: 1, crcl: "", startCriteria: true, frail: false, highRisk: false, t1114: false, ixaCond: false, drugs: {} });
  let s = blank();
  try { const saved = JSON.parse(localStorage.getItem(KEY)); if (saved) s = Object.assign(blank(), saved); } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} };
  const ensureDrugs = () => rules.record_drugs.forEach((c) => { s.drugs[c] = Object.assign({ status: "none", last: false, cycles: "" }, s.drugs[c]); });
  ensureDrugs();
  const stageById = Object.fromEntries(rules.stages.map((x) => [x.id, x]));

  // 病人現況
  $("stage").innerHTML = rules.stages.map((x) => `<button type="button" data-v="${x.id}">${esc(x.label)}</button>`).join("");
  $("rrType").innerHTML = rules.rr_types.map((x) => `<button type="button" data-v="${x.id}">${esc(x.label)}</button>`).join("");
  $("stage").addEventListener("click", (e) => { const v = e.target.dataset.v; if (v) { s.stage = v; sync(); } });
  $("te").addEventListener("click", (e) => { const v = e.target.dataset.v; if (v) { s.te = v === "1"; sync(); } });
  $("rrType").addEventListener("click", (e) => { const v = e.target.dataset.v; if (v) { s.rrType = v; sync(); } });
  ["relapse", "ecog", "crcl"].forEach((id) => $(id).addEventListener("input", () => { s[id] = $(id).value; render(); }));
  ["startCriteria", "frail", "highRisk", "t1114", "ixaCond"].forEach((id) => $(id).addEventListener("change", () => { s[id] = $(id).checked; render(); }));
  document.querySelectorAll("button.link[data-def]").forEach((btn) => btn.addEventListener("click", (e) => {
    e.preventDefault();
    const d = rules.definitions[btn.dataset.def], box = $("defBox");
    if (!box.hidden && box.dataset.k === btn.dataset.def) { box.hidden = true; return; }
    box.dataset.k = btn.dataset.def; box.hidden = false;
    box.innerHTML = `<b>${esc(d.name)}</b><ul>${d.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>${d.note ? `<div class="k">⚠ ${esc(d.note)}</div>` : ""}`;
  }));

  // ⓘ 說明：滑鼠移上去或點一下顯示
  function showTip(btn, on) {
    const host = btn.closest("label") || btn.parentElement;
    let box = host.querySelector(".tipbox");
    if (!on) { if (box && !btn.classList.contains("open")) box.remove(); return; }
    if (!box) { box = document.createElement("span"); box.className = "tipbox"; box.textContent = btn.dataset.tip || (rules.definitions[btn.dataset.def] || "") ; (btn.parentElement).appendChild(box); }
  }
  document.querySelectorAll(".ii").forEach((btn) => {
    if (btn.dataset.def === "START") btn.dataset.tip = rules.definitions.START;
    btn.addEventListener("mouseenter", () => showTip(btn, true));
    btn.addEventListener("mouseleave", () => showTip(btn, false));
    btn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); btn.classList.toggle("open"); if (btn.classList.contains("open")) showTip(btn, true); else { const bx = btn.parentElement.querySelector(".tipbox"); if (bx) bx.remove(); } });
  });

  // 用藥紀錄：過去用過的藥
  const LABEL = { none: "沒用過", used: "用過", refr: "抗藥", unk: "不確定" };
  const NEXT = { none: "used", used: "refr", refr: "unk", unk: "none" };
  const capText = (d) => d.cap_label ? `／${d.cap_label} ${d.unit}` : d.lifetime ? `／${d.lifetime} ${d.unit}${d.cap_note ? "（" + d.cap_note + "）" : ""}` : "";
  function buildMeds() {
    $("meds").innerHTML = rules.record_groups.map((g) => `<div class="mblk${g.wide ? " wide" : ""}"><h4>${esc(g.label)}</h4>${g.note ? `<p class="gnote">${esc(g.note)}</p>` : ""}<div class="mrows">` +
      g.drugs.map((c) => {
        const d = rules.drugs[c], cap = capText(d);
        return `<div class="mrow" data-c="${c}">
          <label class="mname"><input type="checkbox" class="last" aria-label="${esc(d.name)} 最近一線">${esc(d.name)}</label>
          <div class="mline"><button class="st" type="button"></button>
          <span class="usedcell">${d.unit ? `<input type="number" inputmode="numeric" min="0" aria-label="${esc(d.name)} 已用"><span class="cap">${esc(cap)}</span>` : (d.selfpay ? "" : `<span class="cap">無上限</span>`)}</span></div></div>`;
      }).join("") + `</div></div>`).join("");
    $("meds").querySelectorAll(".mrow").forEach((row) => {
      const c = row.dataset.c;
      row.querySelector(".st").addEventListener("click", () => { s.drugs[c].status = NEXT[s.drugs[c].status]; if (s.drugs[c].status === "none") s.drugs[c].last = false; render(); });
      row.querySelector(".last").addEventListener("change", (e) => { const d = s.drugs[c]; d.last = e.target.checked; if (d.last && (d.status === "none" || d.status === "unk")) d.status = "used"; render(); });
      const n = row.querySelector("input[type=number]");
      if (n) n.addEventListener("input", (e) => { s.drugs[c].cycles = e.target.value; render(); });
    });
  }
  $("reset").addEventListener("click", () => { s = blank(); ensureDrugs(); sync(); });

  // 支持性用藥
  $("supInputs").innerHTML = rules.support_inputs.map((x) => `<label><input type="checkbox" data-sup="${x.id}"> <span>${esc(x.label)}</span></label>`).join("");
  $("supInputs").addEventListener("change", (e) => { const k = e.target.dataset.sup; if (k) { s.sup = s.sup || {}; s.sup[k] = e.target.checked; render(); } });
  function renderSupport() {
    const sp = s.sup || {};
    $("supInputs").querySelectorAll("input").forEach((i) => { i.checked = !!sp[i.dataset.sup]; });
    $("supportive").innerHTML = rules.supportive.map((x) => {
      let ok, why = "", extra = [];
      if (x.never) { ok = false; why = x.fail; }
      else if (x.need) { ok = x.need.every((k) => sp[k]); if (!ok) why = x.fail; }
      else if (x.need_any) { ok = x.need_any.some((k) => sp[k]); if (!ok) why = x.fail; }
      else if (x.mm_any) { ok = true; if (!sp.lytic) extra.push("需確認：" + x.ambig); }
      if (ok && x.crcl_warn && s.crcl !== "" && Number(s.crcl) < x.crcl_warn) extra.push(`仿單：CrCl < ${x.crcl_warn} 不建議使用`);
      const line = ok ? `符合 ${artLink(x.article)}` + (extra.length ? "｜需確認" : "") : `不符：${esc(why)}`;
      return `<details class="res ${ok ? "green" : "gray"}"><summary><span class="nm">${esc(x.name)}</span><span class="ln">${line}</span><span class="chev">▾</span></summary>
        <div class="body"><div class="full">${esc(x.full)}</div><p><span class="k">條文</span> ${artLink(x.article)}</p><p>${esc(x.rule)}</p>${extra.length ? `<ul>${extra.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>` : ""}</div></details>`;
    }).join("");
  }

  function sync() {
    $("stage").querySelectorAll("button").forEach((bt) => bt.classList.toggle("on", bt.dataset.v === s.stage));
    $("te").querySelectorAll("button").forEach((bt) => bt.classList.toggle("on", (bt.dataset.v === "1") === (s.te !== false)));
    $("rrType").querySelectorAll("button").forEach((bt) => bt.classList.toggle("on", bt.dataset.v === s.rrType));
    $("relapse").value = String(Math.min(Number(s.relapse) || 1, 6));
    $("ecog").value = String(s.ecog); $("crcl").value = s.crcl;
    ["startCriteria", "frail", "highRisk", "t1114", "ixaCond"].forEach((id) => { $(id).checked = !!s[id]; });
    render();
  }

  const ORDER = { green: 0, yellow: 1, blue: 2, ref: 3, gray: 4 };
  const GROUP = { green: "符合給付條文・指引建議", yellow: "符合給付條文・指引不建議（醫師可依個案臨床考量使用）", blue: "指引建議・健保不給付（自費或無法取得）" };

  function render() {
    const stg = stageById[s.stage];
    $("stageDef").textContent = stg ? stg.def : "";
    $("teRow").hidden = s.stage !== "IND_POOR";
    const rr = s.stage === "RR" || s.stage === "IND_REFR";
    $("rrRow").hidden = !rr;
    $("relapseLbl").hidden = s.stage !== "RR";
    const t = rules.rr_types.find((x) => x.id === s.rrType); $("rrDef").textContent = t ? t.def : "";
    const ind = s.stage.startsWith("IND") || s.stage.startsWith("ND");
    $("lastHint").textContent = ind ? "目前誘導方案使用的藥，請在藥名前打勾" : "最近一線使用的藥，請在藥名前打勾";

    $("meds").querySelectorAll(".mrow").forEach((row) => {
      const d = s.drugs[row.dataset.c], bt = row.querySelector(".st");
      bt.textContent = LABEL[d.status]; bt.className = "st " + d.status;
      const n = row.querySelector("input[type=number]"); if (n && n.value !== String(d.cycles ?? "")) n.value = d.cycles ?? "";
      row.querySelector(".last").checked = !!d.last;
    });

    const out = MMEngine.evaluate(rules, s).filter((x) => x.color !== "hide").sort((a, b) => ORDER[a.color] - ORDER[b.color]);
    let html = "";
    ["green", "yellow", "blue"].forEach((c) => {
      const xs = out.filter((x) => x.color === c);
      if (xs.length) html += `<div class="grp">${GROUP[c]}（${xs.length}）</div>` + xs.map(card).join("");
    });
    const grays = out.filter((x) => x.color === "gray");
    const refs = out.filter((x) => x.color === "ref");
    if (refs.length) html += `<details class="graygrp"><summary>參考：指引建議但台灣未上市（${refs.length}）<span class="chev">▾</span></summary>${refs.map(card).join("")}</details>`;
    if (grays.length) html += `<details class="graygrp"><summary>目前不符條件（${grays.length}）<span class="chev">▾</span></summary>${grays.map(card).join("")}</details>`;
    $("results").innerHTML = html || `<p class="k">此階段沒有對應方案</p>`;
    $("results").querySelectorAll(".tabs").forEach((tb) => tb.addEventListener("click", (e) => {
      const k = e.target.dataset.t; if (!k) return;
      tb.querySelectorAll("button").forEach((bt) => bt.classList.toggle("on", bt.dataset.t === k));
      tb.parentElement.querySelectorAll(".pane").forEach((p) => { p.hidden = p.dataset.p !== k; });
    }));
    renderSupport();
    save();
  }

  function card(x) {
    const r = x.r, art = r.articles.length ? r.articles.join("、") : "";
    let line;
    if (x.color === "green" || x.color === "yellow") line = `符合 ${artLinks(r.articles)}` + esc((x.needConfirm ? "｜需確認" : "") + (x.rem.length ? `｜${x.rem.join("、")}` : "") + (x.color === "yellow" ? `｜${x.guideWhy[0]}` : ""));
    else if (x.color === "blue" || x.color === "ref") line = esc(`${rules.avail_labels[r.avail] || "自費"}｜${r.why_not}` + (x.needConfirm ? "｜需確認" : ""));
    else line = esc(`不符：${(x.fails[0] || x.guideWhy[0] || "")}` + (x.fails.length > 1 ? ` 等 ${x.fails.length} 項` : ""));
    const capList = r.drugs.filter((c) => rules.drugs[c] && (rules.drugs[c].lifetime || rules.drugs[c].cap_label)).map((c) => `${esc(rules.drugs[c].name)} ${esc(capText(rules.drugs[c]).slice(1))}`).join("、");
    const nhiPane = r.nhi
      ? `<p><span class="k">條文</span> ${artLinks(r.articles)}</p>
         ${x.fails.length ? `<p><b>目前不符：</b></p><ul>${x.fails.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : `<p><b>符合目前輸入的給付條件</b>（仍須事前審查）</p>`}
         ${x.checks.length ? `<p><b>另需確認：</b></p><ul>${x.checks.map((f) => `<li>${esc(f.replace(/^需確認：/, ""))}</li>`).join("")}</ul>` : ""}
         ${x.notes.length ? `<p class="k">${esc(x.notes.join("；"))}</p>` : ""}
         ${r.caps ? `<p><span class="k">額度</span> ${esc(r.caps)}</p>` : ""}
         ${x.rem.length ? `<p><span class="k">剩餘</span> ${esc(x.rem.join("、"))}</p>` : ""}
         ${capList ? `<p><span class="k">終生上限</span> ${capList}</p>` : ""}
         <p class="k">前線用藥若是自費使用，申請時需附病歷佐證（健保認定待核）。</p>`
      : `<p><b>${esc(rules.avail_labels[r.avail] || "健保不給付")}</b>：${esc(r.why_not)}</p>${x.fails.length ? `<p class="k">指引適用條件不符：${esc(x.fails.join("；"))}</p>` : ""}${x.checks.length ? `<p class="k">${esc(x.checks.join("；"))}</p>` : ""}`;
    const guidePane = `<p><span class="k">判斷</span> ${x.guide === "yes" ? "建議" : x.guide === "cond" ? "可考慮" : "不建議"}${x.guideWhy.length ? "：" + esc(x.guideWhy.join("；")) : ""}</p>
      ${r.imwg ? `<p><span class="k">IMWG</span> ${esc(r.imwg)}</p>` : ""}${r.nccn ? `<p><span class="k">NCCN</span> ${esc(r.nccn)}</p>` : ""}`;
    const tipPane = r.tips ? `<p>${esc(r.tips)}</p>` : `<p class="k">—</p>`;
    return `<details class="res ${x.color}"><summary><span class="nm">${esc(r.name)}</span><span class="ln">${line}</span><span class="chev">▾</span></summary>
      <div class="body"><div class="full">${esc(r.full)}</div>
      <div class="tabs"><button class="on" data-t="n" type="button">健保</button><button data-t="g" type="button">指引</button><button data-t="t" type="button">重點</button></div>
      <div class="pane" data-p="n">${nhiPane}</div><div class="pane" data-p="g" hidden>${guidePane}</div><div class="pane" data-p="t" hidden>${tipPane}</div></div></details>`;
  }

  buildMeds();
  sync();
})();
