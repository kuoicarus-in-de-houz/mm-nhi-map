// 規則引擎：輸入規則表與病人狀態，回傳每個方案的健保判斷、指引判斷與顏色。
// 純函式，瀏覽器與 Node 測試共用。
(function (root) {
  const STAGE_LABEL = { ND_TE: "新診斷・可移植", ND_TI: "新診斷・不可移植", MAINT: "移植後維持", RR: "復發" };

  function evaluate(rules, s) {
    const D = rules.drugs, CLS = rules.classes;
    const st = (c) => (s.drugs[c] && s.drugs[c].status) || "none";
    const used = (c) => st(c) !== "none";
    const refr = (c) => st(c) === "refr";
    const cyc = (c) => { const v = s.drugs[c] && s.drugs[c].cycles; return v === "" || v == null ? null : Number(v); };
    const nm = (c) => (D[c] ? D[c].name : c);
    const priorLines = s.stage === "RR" ? Number(s.relapse || 1) : 0;
    const lastRefr = Object.keys(s.drugs).some((c) => s.drugs[c].last && refr(c));
    const frail = !!s.frail || Number(s.ecog) >= 3;
    const bispecUsed = (cyc("Tec") || 0) + (cyc("Elra") || 0);

    function remainingInfo(c) {
      const d = D[c]; if (!d || !d.lifetime) return null;
      if (c === "Tec" || c === "Elra") {
        const anyKnown = cyc("Tec") != null || cyc("Elra") != null;
        return anyKnown ? { left: d.lifetime - bispecUsed, cap: d.lifetime, unit: "次" } : null;
      }
      const u = cyc(c);
      if (u == null) return null;
      return { left: d.lifetime - u, cap: d.lifetime, unit: d.unit.replace(/（.*/, "") };
    }

    return rules.regimens.map((r) => {
      const fails = [], checks = [], notes = [];
      const q = r.req || {};
      const stageOK = r.stage.includes(s.stage);
      if (!stageOK) fails.push(`適用於${r.stage.map((x) => STAGE_LABEL[x]).join("、")}`);

      if (r.nhi) {
        if (q.start && !s.startCriteria) fails.push("未符合新診斷開始條件（漿細胞 ≥ 10% ＋ 至少一項 CRAB／SLiM）");
        if (q.transplant_plan) checks.push("需附合格血液中心的移植計畫");
        if (q.min_prior && priorLines < q.min_prior) fails.push(`需先前 ≥ ${q.min_prior} 線（目前 ${priorLines} 線）`);
        if (q.prior_all) q.prior_all.filter((c) => !used(c)).forEach((c) => fails.push(`需用過 ${nm(c)}`));
        if (q.used_before) q.used_before.filter((c) => !used(c)).forEach((c) => fails.push(`需用過 ${nm(c)}（使用剩餘療程）`));
        if (q.prior_any && !q.prior_any.some(used)) fails.push(`需用過含 ${q.prior_any.map(nm).join(" 或 ")} 的療法`);
        if (q.prior_classes) q.prior_classes.filter((k) => !CLS[k].some(used)).forEach((k) => fails.push(`需用過 ${k === "CD38" ? "抗 CD38" : k}`));
        if (q.no_prior) q.no_prior.filter(used).forEach((c) => fails.push(`已用過 ${nm(c)}，${r.articles[0]} 不給付`));
        if (q.ecog_lt != null && s.ecog >= q.ecog_lt) fails.push(`需 ECOG < ${q.ecog_lt}（目前 ${s.ecog}）`);
        if (q.ecog_le != null && s.ecog > q.ecog_le) fails.push(`需 ECOG ≤ ${q.ecog_le}（目前 ${s.ecog}）`);
        if (q.crcl_min != null) {
          if (s.crcl === "" || s.crcl == null) checks.push(`需 CrCl ≥ ${q.crcl_min}（未填）`);
          else if (Number(s.crcl) < q.crcl_min) fails.push(`需 CrCl ≥ ${q.crcl_min}（目前 ${s.crcl}）`);
        }
        if (q.high_risk_if_2L && priorLines === 1 && !s.highRisk) fails.push("第 2 線需高風險染色體 del(17p)、t(4;14)、t(14;16) 或 1q21 擴增");
        if (q.ixa_cond && !s.ixaCond) fails.push("需不適合化療或針劑，或 bortezomib 失敗且心血管共病不能用 carfilzomib");
        if (q.refractory_last && !lastRefr) fails.push("需最後一線治療中或結束後惡化（在最後一線的藥標「抗藥」）");
        if (q.pd) {
          if (q.pd.includes("I") && !s.pd1) fails.push("需符合疾病惡化指標 I");
          if (q.pd.includes("II") && !s.pd2) fails.push("需符合臨床症狀指標 II");
        }
        if (q.choose_one && used(q.choose_one)) notes.push(`已用過 ${nm(q.choose_one)}：兩者擇一，只有不耐受才能換`);
        if (q.choose_one && used(q.choose_one) && !s.drugs[q.choose_one].intolerant) fails.push(`已用過 ${nm(q.choose_one)}（擇一，不耐受才可換）`);
        (q.remaining || []).forEach((c) => {
          const ri = remainingInfo(c);
          if (ri && ri.left <= 0) fails.push(`${nm(c)} 終生額度已用完（${ri.cap} ${ri.unit}）`);
        });
      } else {
        if (q.min_prior && priorLines < q.min_prior) fails.push(`指引用於先前 ≥ ${q.min_prior} 線`);
        if (q.prior_all) q.prior_all.filter((c) => !used(c)).forEach((c) => fails.push(`指引用於用過 ${nm(c)} 者`));
        if (q.prior_classes) q.prior_classes.filter((k) => !CLS[k].some(used)).forEach((k) => fails.push(`指引用於用過 ${k === "CD38" ? "抗 CD38" : k} 者`));
        if (q.refr_any && !q.refr_any.some(refr)) fails.push(`指引用於對 ${q.refr_any.map(nm).join(" 或 ")} 抗藥者`);
        if (r.t1114 && !s.t1114) fails.push("只用於 t(11;14)");
      }

      // 指引判斷
      const conflict = r.drugs.filter(refr);
      let guide = r.rec; // yes | cond | no
      const guideWhy = [];
      if (conflict.length) { guide = "no"; guideWhy.push(`對 ${conflict.map(nm).join("、")} 已抗藥`); }
      else if (r.rec === "cond" && r.doublet && frail) { guide = "yes"; guideWhy.push("體弱或不適合三藥時，二藥為合理選擇"); }
      else if (r.rec === "cond") guideWhy.push(r.doublet ? "指引偏好三藥，二藥用於體弱或無法用三藥時" : "非指引首選");
      else if (r.rec === "no") guideWhy.push("指引不建議或已少用");

      const nhiPass = r.nhi && fails.length === 0;
      let color;
      if (!stageOK) color = "hide";
      else if (nhiPass) color = guide === "yes" ? "green" : "yellow";
      else if (!r.nhi) color = guide === "yes" && fails.length === 0 ? "blue" : "gray";
      else color = "gray";

      const rem = (r.drugs || []).map((c) => { const ri = remainingInfo(c); return ri ? `${nm(c)} 剩 ${Math.max(ri.left, 0)} ${ri.unit}` : null; }).filter(Boolean);
      return { r, color, nhiPass, fails, checks, notes, guide, guideWhy, rem };
    });
  }

  const api = { evaluate, STAGE_LABEL };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MMEngine = api;
})(this);
