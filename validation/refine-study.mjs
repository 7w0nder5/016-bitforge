import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs'
import { retest } from '../src/refine.mjs'
import { check } from '../src/sar.mjs'

const [folder,amount='24576']=process.argv.slice(2)
const total=Number(amount)
check(folder && Number.isInteger(total) && total>=1 && total<=100000,'Specify a new folder and number of draws')
mkdirSync(folder)
const started=performance.now()
const groups=[
  {name:'matched',first:2616001,source:16000001,sigma:2.4,slope:.8,bow:.6,offset:.08,memory:.00025},
  {name:'shift',first:3616001,source:26000001,sigma:3,slope:-1,bow:-.45,offset:-.12,memory:.0006}
]
const settings={fraction:4,epsilon:1/64,budget:4,limit:.75}
const cells=[]
for (const group of groups) for(const layout of ['mirror','woven']) cells.push({
  group:group.name,layout,initial:{pass:0,fail:0,unresolved:0},focused:{pass:0,fail:0,unresolved:0},
  full:{pass:0,fail:0,unresolved:0},truthPass:0,wrong:0,perRound:Array(9).fill(0),
  focusedOnly:0,fullOnly:0,fineReads:0,fullReads:0,coarseReads:0,worstReads:0,firstRecovery:null,firstAmbiguous:null
})
const snapshot=completed=>({groups,settings,total,cells,completed,seconds:(performance.now()-started)/1000})
for(let j=0;j<total;j++) {
  for (const row of cells) {
    const {name,first,source,...params}=groups.find(g=>g.name===row.group)
    const die={...params,bits:10,layout:row.layout,trim:Array(10).fill(0),seed:first+j}
    const {initial,focused,combined,actual,fullCalls}=retest(die,settings,source+256*j)
    row.initial[initial.decision]++
    row.focused[focused.decision]++
    row.full[combined.decision]++
    row.coarseReads+=initial.calls
    row.fineReads+=focused.probes
    if (initial.decision==='unresolved') {
      row.fullReads+=fullCalls
      if (focused.decision!=='unresolved' && row.firstRecovery===null) row.firstRecovery=die.seed
      if (focused.decision==='unresolved' && row.firstAmbiguous===null) row.firstAmbiguous=die.seed
    }
    if (focused.decision!=='unresolved' && combined.decision==='unresolved') row.focusedOnly++
    if (focused.decision==='unresolved' && combined.decision!=='unresolved') row.fullOnly++
    if (actual<=settings.limit) row.truthPass++
    for(const verdict of [initial.decision,focused.decision,combined.decision]) {
      if((verdict==='pass' && actual>settings.limit) || (verdict==='fail' && actual<=settings.limit)) row.wrong++
    }
    check(row.wrong===0,'Wrong decision for die '+die.seed)
    row.perRound[focused.history.length-1]++
    row.worstReads=Math.max(row.worstReads,focused.probes)
  }
  if((j+1)%256===0 || j===total-1) {
    const result=snapshot(j+1)
    appendFileSync(folder+'/progress.jsonl',JSON.stringify({completed:result.completed,seconds:result.seconds})+'\n')
    writeFileSync(folder+'/checkpoint.json',JSON.stringify(result,null,2)+'\n')
  }
}
writeFileSync(folder+'/report.json',JSON.stringify(snapshot(total),null,2)+'\n')
console.log(total,(performance.now()-started)/1000)
