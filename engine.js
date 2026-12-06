// 規則引擎：輸入規則表與病人狀態，回傳每個方案的健保判斷、指引判斷與顏色。
// 純函式，瀏覽器與 Node 測試共用。
// 藥物狀態：none 沒用過｜used 用過｜refr 抗藥｜unk 不確定
(function (root) {
  function evaluate(rules, s) {
    const D = rules.drugs, CLS = rules.classes;
    const stageLabel = Object.fromEntries((rules.stages || []).map((x) => [x.id, x.label]));
    const st = (c) => (s.drugs[c] && s.drugs[c].status) || "none";
    const used = (c) => st(c) === "used" || st(c) === "refr" || !!(s.drugs[c] && s.drugs[c].last);
    const unk = (c) => st(c) === "unk" && !(s.drugs[c] && s.drugs[c].last);
    const refr = (c) => st(c) === "refr";
    const cyc = (c) => { const v = s.drugs[c] && s.drugs[c].cycles; return v === "" || v == null ? null : Number(v); };
    const nm = (c) => (D[c] ? D[c].name : c);
    const frail = !!s.frail;

    // 疾病階段 → 用哪一組方案、先前線數、惡化指標
    let match = s.stage, priorLines = 0, poor = false;
    if (s.stage === "IND_POOR") { match = s.te === false ? "ND_TI" : "ND_TE"; poor = true; }
    if (s.stage === "IND_REFR") { match = "RR"; priorLines = 1; }
    if (s.stage === "RR") priorLines = Number(s.relapse || 1);
    const rr = s.stage === "RR" || s.stage === "IND_REFR";
    const pd1 = rr && (s.rrType === "clinical" || s.rrType === "bio");
    const pd2 = rr && s.rrType === "clinical";
    const lastRefr = Object.keys(s.drugs).some((c) => s.drugs[c].last && (refr(c) || s.stage === "IND_REFR"));
    const bispecKnown = cyc("Tec") != null || cyc("Elra") != null;
    const bispecUsed = (cyc("Tec") || 0) + (cyc("Elra") || 0);

    function remainingInfo(c) {
      const d = D[c]; if (!d || !d.lifetime) return null;
      if (c === "Tec" || c === "Elra") return bispecKnown ? { left: d.lifetime - bispecUsed, cap: d.lifetime, unit: d.unit } : null;
      const u = cyc(c); if (u == null) return null;
      return { left: d.lifetime - u, cap: d.lifetime, unit: d.unit };
    }

    return rules.regimens.map((r) => {
      const fails = [], checks = [], notes = [];
      const q = r.req || {};
      const stageOK = r.stage.includes(match);
      if (!stageOK) fails.push(`適用於${r.stage.map((x) => stageLabel[x] || x).join("、")}`);
      const needUsed = (c, msg) => { if (used(c)) return; if (unk(c)) checks.push(`需確認：${nm(c)} 是否用過`); else fails.push(msg); };

      if (r.nhi) {
        if (q.start && !s.startCriteria) fails.push("未符合新診斷開始條件（漿細胞 ≥ 10% ＋ 至少一項 CRAB／SLiM）");
        if (q.transplant_plan) checks.push("需附合格血液中心的移植計畫");
        if (q.post_asct && s.stage !== "MAINT") fails.push("9.33 限自體移植後使用");
        if (poor && stageOK) checks.push("反應不佳換藥：健保是否視為前線治療失敗，健保認定待核");
        if (q.min_prior && priorLines < q.min_prior) fails.push(`需先前 ≥ ${q.min_prior} 線（目前 ${priorLines} 線）`);
        (q.prior_all || []).forEach((c) => needUsed(c, `需用過 ${nm(c)}`));
        if (q.prior_any && !q.prior_any.some(used)) {
          if (q.prior_any.some(unk)) checks.push(`需確認：是否用過 ${q.prior_any.map(nm).join(" 或 ")}`);
          else fails.push(`需用過含 ${q.prior_any.map(nm).join(" 或 ")} 的療法`);
        }
        (q.prior_classes || []).forEach((k) => {
          if (CLS[k].some(used)) return;
          const lab = k === "CD38" ? "抗 CD38" : k;
          if (CLS[k].some(unk)) checks.push(`需確認：是否用過 ${lab}`); else fails.push(`需用過 ${lab}`);
        });
        (q.no_prior || []).forEach((c) => {
          if (used(c)) fails.push(`已用過 ${nm(c)}，${r.articles[0]} 不給付`);
          else if (unk(c)) checks.push(`需確認：${nm(c)} 是否用過（用過就不給付）`);
        });
        if (q.ecog_lt != null && Number(s.ecog) >= q.ecog_lt) fails.push(`需 ECOG < ${q.ecog_lt}（目前 ${s.ecog}）`);
        if (q.ecog_le != null && Number(s.ecog) > q.ecog_le) fails.push(`需 ECOG ≤ ${q.ecog_le}（目前 ${s.ecog}）`);
        if (q.crcl_min != null) {
          if (s.crcl === "" || s.crcl == null) checks.push(`需確認：CrCl ≥ ${q.crcl_min}（未填）`);
          else if (Number(s.crcl) < q.crcl_min) fails.push(`需 CrCl ≥ ${q.crcl_min}（目前 ${s.crcl}）`);
        }
        if (q.high_risk_if_2L && priorLines === 1 && !s.highRisk) fails.push("第 2 線需 9.77 高風險染色體（del(17p)、t(4;14)、t(14;16) 或 1q21 擴增）");
        if (q.ixa_cond && !s.ixaCond) fails.push("需不適合化療或針劑，或 bortezomib 失敗且心血管共病不能用 carfilzomib");
        if (q.refractory_last && !lastRefr) fails.push("需在最近一線方案上惡化（勾選正在用的方案，並把該藥標「抗藥」）");
        if (q.pd) {
          if (q.pd.includes("I") && !pd1) fails.push("需符合疾病惡化指標 I（連續 2 次）");
          if (q.pd.includes("II") && !pd2) fails.push("需符合臨床症狀指標 II（生化復發不符）");
        }
        if (q.bcma_check && ["Bela", "CART"].some(used)) checks.push("需確認：曾用 BCMA 標靶（belantamab 或 CAR-T）後申請，健保認定待核");
        if (q.choose_one && used(q.choose_one)) {
          notes.push(`已用過 ${nm(q.choose_one)}：兩者擇一，只有不耐受才能換`);
          if (!s.drugs[q.choose_one].intolerant) fails.push(`已用過 ${nm(q.choose_one)}（擇一，不耐受才可換）`);
        }
        (q.remaining || []).forEach((c) => {
          const ri = remainingInfo(c);
          if (ri && ri.left <= 0) fails.push(`${nm(c)} 終生額度已用完（${ri.cap} ${ri.unit}）`);
        });
      } else {
        if (q.min_prior && priorLines < q.min_prior) fails.push(`指引用於先前 ≥ ${q.min_prior} 線`);
        (q.prior_all || []).forEach((c) => needUsed(c, `指引用於用過 ${nm(c)} 者`));
        (q.prior_classes || []).forEach((k) => { if (!CLS[k].some(used) && !CLS[k].some(unk)) fails.push(`指引用於用過 ${k === "CD38" ? "抗 CD38" : k} 者`); });
        if (q.refr_any && !q.refr_any.some(refr)) fails.push(`指引用於對 ${q.refr_any.map(nm).join(" 或 ")} 抗藥者`);
        if (r.t1114 && !s.t1114) fails.push("只用於 t(11;14)");
      }

      // 指引判斷
      const conflict = r.drugs.filter((c) => refr(c) || (s.stage === "IND_REFR" && s.drugs[c] && s.drugs[c].last));
      let guide = r.rec;
      const guideWhy = [];
      if (conflict.length) { guide = "no"; guideWhy.push(`對 ${conflict.map(nm).join("、")} 已抗藥`); }
      else if (r.rec === "cond" && r.doublet && frail) { guide = "yes"; guideWhy.push("體弱或不適合三藥時，二藥為合理選擇"); }
      else if (r.rec === "cond") guideWhy.push(r.doublet ? "指引偏好三藥，二藥用於體弱或無法用三藥時" : "非指引首選");
      else if (r.rec === "no") guideWhy.push("指引不建議或已少用");

      const nhiPass = r.nhi && fails.length === 0;
      let color;
      if (!stageOK) color = "hide";
      else if (nhiPass) color = guide === "yes" ? "green" : "yellow";
      else if (!r.nhi) color = guide === "yes" && fails.length === 0 ? (r.avail === "unavailable" ? "ref" : "blue") : "gray";
      else color = "gray";

      const rem = r.drugs.map((c) => { const ri = remainingInfo(c); return ri ? `${nm(c)} 剩 ${Math.max(ri.left, 0)} ${ri.unit}` : null; }).filter(Boolean);
      return { r, color, nhiPass, fails, checks, notes, guide, guideWhy, rem, needConfirm: checks.some((x) => x.startsWith("需確認")) };
    });
  }

  const api = { evaluate };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MMEngine = api;
})(this);
