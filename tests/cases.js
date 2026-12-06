const {evaluate}=require('../engine.js');const rules=require('../data/rules.json');
const base={ecog:1,crcl:62,highRisk:false,t1114:false,pd1:true,pd2:true,ixaCond:false,startCriteria:true};
const mk=(o,drugs)=>Object.assign({},base,o,{drugs});
const cases={
 "A 新診斷可移植":mk({stage:"ND_TE"},{}),
 "B D-VTd 後第一次復發（dara 16/16，V 8/16）":mk({stage:"RR",relapse:1},{V:{status:"used",cycles:8,last:true},T:{status:"used",last:true},D:{status:"used",cycles:16,last:true}}),
 "C VTd→ASCT→len 維持中復發（len 抗藥）":mk({stage:"RR",relapse:1},{V:{status:"used",cycles:6},T:{status:"used"},R:{status:"refr",cycles:20,last:true}}),
 "D 第一線 Rd 後復發（不可移植）":mk({stage:"RR",relapse:1,crcl:40},{R:{status:"refr",cycles:18,last:true}}),
 "E 第 5 線，三類抗藥":mk({stage:"RR",relapse:4},{V:{status:"refr",cycles:16},R:{status:"refr",cycles:36},D:{status:"refr"},K:{status:"refr",cycles:10},P:{status:"refr",cycles:10,last:true}}),
};
for(const [k,s] of Object.entries(cases)){console.log("\n## "+k);
 for(const x of evaluate(rules,s)){ if(x.color==="hide")continue;
  console.log(`[${x.color}] ${x.r.name} | ${x.fails.join("；")||"-"} | 指引:${x.guideWhy.join("；")||x.guide} ${x.rem.join(",")}`);}}
console.log("\n## F 同 B 但體弱");
for(const x of evaluate(rules,mk({stage:"RR",relapse:1,frail:true},{V:{status:"used",cycles:8,last:true},T:{status:"used",last:true},D:{status:"used",cycles:16,last:true}}))) if(["green","yellow"].includes(x.color)) console.log(`[${x.color}] ${x.r.name} ${x.guideWhy.join("")}`);
console.log("\n## G 體弱但對 len 抗藥");
for(const x of evaluate(rules,mk({stage:"RR",relapse:1,frail:true},{R:{status:"refr",cycles:18,last:true}}))) if(x.r.id==="Rd") console.log(`[${x.color}] ${x.r.name} ${x.guideWhy.join("")}`);
