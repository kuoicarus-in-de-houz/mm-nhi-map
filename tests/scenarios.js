// 20 個臨床情境：先依健保條文與指引寫下「預期顏色」，再跑引擎比對。
// 執行：node tests/scenarios.js
const { evaluate } = require("../engine.js");
const rules = require("../data/rules.json");
const base = { ecog: 1, crcl: 70, highRisk: false, t1114: false, frail: false, ixaCond: false, startCriteria: true, rrType: "clinical", te: true, relapse: 1 };
const S = (o, drugs) => Object.assign({}, base, o, { drugs: drugs || {} });
const U = (cycles, last) => ({ status: "used", cycles: cycles ?? "", last: !!last });
const RF = (cycles, last) => ({ status: "refr", cycles: cycles ?? "", last: !!last });

const scenarios = [
  ["01 新診斷可移植，體能好", S({ stage: "ND_TE" }),
    { DVTd: "green", VTd: "yellow", DVRd: "blue", IsaVRd: "blue", VRd1L: "blue" }],
  ["02 新診斷不可移植，75 歲", S({ stage: "ND_TI" }),
    { Rd1L: "yellow", VMP: "yellow", DRd1L: "blue", DVTd: "hide" }],
  ["03 新診斷不可移植，體弱", S({ stage: "ND_TI", frail: true, ecog: 3 }),
    { Rd1L: "green", DRd1L: "blue" }],
  ["04 未符合開始條件（像悶燃型）", S({ stage: "ND_TE", startCriteria: false }),
    { DVTd: "gray", VTd: "gray" }],
  ["05 VTd 誘導 4 療程反應不佳、可移植", S({ stage: "IND_POOR", te: true }, { V: U(4, true), T: U("", true) }),
    { DVTd: "green", VTd: "yellow" }],
  ["06 VTd 誘導中惡化（原發性抗藥）", S({ stage: "IND_REFR" }, { V: U(4, true), T: U("", true) }),
    { DRd: "green", IsaKd: "green", DVd: "yellow", Rd: "yellow", Kd: "gray" }],
  ["07 自體移植後維持", S({ stage: "MAINT" }, { V: U(6), T: U(), D: U(16) }),
    { Tmaint: "yellow", Rmaint: "blue" }],
  ["08 可移植但延後移植", S({ stage: "DEFER" }, { V: U(4), T: U(), D: U(12) }),
    { Tmaint: "gray", Rmaint: "blue" }],
  ["09 不可移植持續 Rd，已用 30 療程", S({ stage: "TI_CONT" }, { R: U(30, true) }),
    { RdCont: "yellow" }],
  ["10 不可移植持續 Rd，已用滿 36 療程", S({ stage: "TI_CONT" }, { R: U(36, true) }),
    { RdCont: "gray" }],
  ["11 D-VTd 後第一次臨床復發", S({ stage: "RR", relapse: 1 }, { V: U(8, true), T: U("", true), D: U(16, true) }),
    { Rd: "yellow", Vd: "yellow", DVd: "gray", DRd: "gray", IsaKd: "gray", Kd: "gray", Pd: "gray", KRd: "blue" }],
  ["12 同 11，但只是生化復發", S({ stage: "RR", relapse: 1, rrType: "bio" }, { V: U(8, true), T: U("", true), D: U(16, true) }),
    { Rd: "gray", DRd: "gray" }],
  ["13 len 維持中復發（len 抗藥）", S({ stage: "RR", relapse: 1 }, { V: U(6), T: U(), R: RF(20, true) }),
    { DVd: "green", IsaKd: "green", DRd: "yellow", Rd: "yellow", Kd: "yellow", Cilta: "ref" }],
  ["14 同 13，加高風險與 IRd 條件", S({ stage: "RR", relapse: 1, highRisk: true, ixaCond: true }, { V: U(6), T: U(), R: RF(20, true) }),
    { IRd: "yellow" }],
  ["15 Rd 後復發、CrCl 40、ECOG 2", S({ stage: "RR", relapse: 1, crcl: 40, ecog: 2 }, { R: RF(18, true) }),
    { DVd: "gray", IsaKd: "gray", Kd: "gray", Vd: "yellow", Rd: "yellow" }],
  ["16 第 2 次復發：VTd→DRd 中惡化", S({ stage: "RR", relapse: 2 }, { V: U(8), T: U(), D: RF("", true), R: RF(14, true) }),
    { EPd: "green", SVd: "green", Pd: "yellow", Kd: "yellow", IsaKd: "gray", DVd: "gray" }],
  ["17 第 5 線三類抗藥、ECOG 1", S({ stage: "RR", relapse: 4 }, { V: RF(16), R: RF(36), D: RF(), K: RF(10), P: RF(10, true) }),
    { Tec: "green", Elra: "green", Vd: "gray", Pd: "gray", Cilta: "ref", Tal: "blue" }],
  ["18 同 17 但 ECOG 3", S({ stage: "RR", relapse: 4, ecog: 3 }, { V: RF(16), R: RF(36), D: RF(), K: RF(10), P: RF(10, true) }),
    { Tec: "gray", Elra: "gray" }],
  ["19 已用 teclistamab 後惡化", S({ stage: "RR", relapse: 5 }, { V: RF(16), R: RF(36), D: RF(), K: RF(10), P: RF(10), Tec: RF(20, true) }),
    { Elra: "gray", Tal: "blue" }],
  ["20 轉院，dara 是否用過不確定", S({ stage: "RR", relapse: 1 }, { V: U(), R: RF("", true), D: { status: "unk" } }),
    { DVd: "green", IsaKd: "green" }],
  ["21 bortezomib 16 療程用完、第 3 次復發", S({ stage: "RR", relapse: 3 }, { V: U(16), R: RF(36), D: RF(), K: U(4, true) }),
    { Vd: "gray", SVd: "gray" }],
  ["22 t(11;14) 復發", S({ stage: "RR", relapse: 2, t1114: true }, { V: U(8), R: RF(20, true) }),
    { Ven: "blue" }],
  ["23 D-VTd 後復發，體弱", S({ stage: "RR", relapse: 1, frail: true }, { V: U(8, true), T: U("", true), D: U(16, true) }),
    { Rd: "green", Vd: "green" }],
  ["24 第一線自費 D-VRd 後復發（自費 dara）", S({ stage: "RR", relapse: 1 }, { D: U("", true), V: U(8, true), R: U("", true) }),
    { DVd: "gray", DRd: "gray", IsaKd: "gray", Kd: "yellow" }],
  ["25 第 5 線，國外做過 CAR-T 後惡化", S({ stage: "RR", relapse: 5 }, { V: RF(16), R: RF(36), D: RF(), K: RF(10), P: RF(10), CART: RF("", true) }),
    { Tec: "green", Elra: "green", Tal: "blue", Cilta: "gray" }],
  ["26 自費 belantamab 後惡化，第 5 線", S({ stage: "RR", relapse: 5 }, { V: RF(16), R: RF(36), D: RF(), P: RF(10), Bela: RF("", true) }),
    { Tec: "green", BVd: "gray" }],
  ["27 len 抗藥首次復發：CAR-T 列為參考", S({ stage: "RR", relapse: 1 }, { V: U(6), T: U(), R: RF(20, true) }),
    { Cilta: "ref", BVd: "gray", TecD: "blue" }],
  ["28 第 3 次復發，用過 PI 與 IMiD：BVd 自費", S({ stage: "RR", relapse: 3 }, { V: U(10), R: RF(30), D: RF(), K: U(10, true) }),
    { BVd: "blue" }],
  ["29 t(11;14) 已用過 venetoclax 且抗藥", S({ stage: "RR", relapse: 3, t1114: true }, { V: RF(16), R: RF(36), Ven: RF("", true) }),
    { Ven: "gray" }],
  ["30 第 5 線：bendamustine 自費（仿單外）", S({ stage: "RR", relapse: 5 }, { V: RF(16), R: RF(36), D: RF(), K: RF(10), P: RF(10, true) }),
    { Benda: "blue" }],
  ["31 len 抗藥首次復發：Tal-D(±P) 列自費仿單外（FDA 2026/12/10）", S({ stage: "RR", relapse: 1 }, { V: U(6), T: U(), R: RF(20, true) }),
    { TalD: "blue", Tec: "gray" }],
  ["32 DRd 中惡化（dara 抗藥）：Tal-D 不適合", S({ stage: "RR", relapse: 2 }, { V: U(8), T: U(), D: RF("", true), R: RF(14, true) }),
    { TalD: "gray" }],
  ["33 新診斷：Tal-D 不顯示", S({ stage: "ND_TE" }),
    { TalD: "hide" }],
];

let pass = 0, fail = 0;
for (const [title, s, expect] of scenarios) {
  const res = Object.fromEntries(evaluate(rules, s).map((x) => [x.r.id, x]));
  const bad = [];
  for (const [id, col] of Object.entries(expect)) {
    const got = res[id] ? res[id].color : "missing";
    if (got !== col) bad.push(`${id} 預期 ${col}、實際 ${got}（${(res[id] && (res[id].fails[0] || res[id].guideWhy[0])) || ""}）`);
  }
  if (bad.length) { fail++; console.log(`✗ ${title}\n   - ${bad.join("\n   - ")}`); }
  else { pass++; console.log(`✓ ${title}`); }
}
console.log(`\n通過 ${pass}／${scenarios.length}`);
process.exitCode = fail ? 1 : 0;
