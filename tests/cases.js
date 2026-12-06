const {evaluate}=require('../engine.js');const rules=require('../data/rules.json');
const base={ecog:1,crcl:62,highRisk:false,t1114:false,frail:false,ixaCond:false,startCriteria:true,rrType:"clinical",te:true};
const mk=(o,drugs)=>Object.assign({},base,o,{drugs});
const cases={
 "A 新診斷可移植":mk({stage:"ND_TE"},{}),
 "B D-VTd 後第一次臨床復發":mk({stage:"RR",relapse:1},{V:{status:"used",cycles:8,last:true},T:{status:"used",last:true},D:{status:"used",cycles:16,last:true}}),
 "B2 同 B，生化復發":mk({stage:"RR",relapse:1,rrType:"bio"},{V:{status:"used",cycles:8,last:true},T:{status:"used",last:true},D:{status:"used",cycles:16,last:true}}),
 "C len 維持中復發":mk({stage:"RR",relapse:1},{V:{status:"used",cycles:6},T:{status:"used"},R:{status:"refr",cycles:20,last:true}}),
 "D 轉院，dara 不確定":mk({stage:"RR",relapse:1},{V:{status:"used"},R:{status:"refr",last:true},D:{status:"unk"}}),
 "E 第 5 線三類抗藥":mk({stage:"RR",relapse:4},{V:{status:"refr",cycles:16},R:{status:"refr",cycles:36},D:{status:"refr"},K:{status:"refr",cycles:10},P:{status:"refr",cycles:10,last:true}}),
 "F VTd 誘導中原發抗藥":mk({stage:"IND_REFR"},{V:{status:"used",cycles:4,last:true},T:{status:"used",last:true}}),
 "G VTd 誘導反應不佳（可移植）":mk({stage:"IND_POOR",te:true},{V:{status:"used",cycles:4,last:true},T:{status:"used",last:true}}),
 "H 延後移植":mk({stage:"DEFER"},{V:{status:"used"},T:{status:"used"},D:{status:"used"}}),
 "I 不可移植持續":mk({stage:"TI_CONT"},{R:{status:"used",cycles:12,last:true}}),
};
for(const [k,s] of Object.entries(cases)){console.log("\n## "+k);
 for(const x of evaluate(rules,s)){ if(x.color==="hide"||x.color==="gray")continue;
  console.log(`[${x.color}] ${x.r.name} | ${x.checks.join("；")||"-"} | ${x.guideWhy.join("；")} ${x.rem.join(",")}`);}
 const g=evaluate(rules,s).filter(x=>x.color==="gray"); console.log(`(gray ${g.length}: ${g.map(x=>x.r.name+"←"+(x.fails[0]||x.guideWhy[0])).slice(0,6).join(" / ")})`);}
