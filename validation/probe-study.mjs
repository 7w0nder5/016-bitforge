import { readFileSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { probeTrim } from '../src/probe.mjs'
import { check } from '../src/sar.mjs'

const [output,count='16384',offset='0']=process.argv.slice(2)
const total=Number(count), first=Number(offset)
check(output && Number.isInteger(first) && first>=0 && Number.isInteger(total) && total>0 && total+first<=1000000,'New output directory and number of dies required')
mkdirSync(output)
const hash=name=>createHash('sha256').update(readFileSync(new URL('../src/'+name+'.mjs',import.meta.url),'utf8').replaceAll('\r\n','\n')).digest('hex')
const start=performance.now()
const source={probe:hash('probe'),sar:hash('sar'),silicon:hash('silicon')}
const settings={bits:10,sigma:2.4,slope:.8,bow:.6,offset:.08,memory:.00025,trim:Array(10).fill(0)}
const limit=.75, epsilon=1/64
const plan={settings,limit,epsilon,total,first,source,node:process.version,startUtc:new Date().toISOString()}
const cells=[]
for(const layout of ['mirror','woven']) for(const fraction of [2,4,7]) for(const budget of [1,4,12]) {
  cells.push({layout,fraction,budget,pass:0,fail:0,unresolved:0,wrongPass:0,wrongFail:0,feasible:0,selectedPass:0,exact:0,
    before:0,fullScans:0,pruned:0,reads:0,exhaustive:0,loss:0,bound:0,maxLoss:0,worstSeed:null,firstUnresolved:null})
}
const pairs=[]
for (const layout of ['mirror','woven']) {
  for(const [x,y] of [[0,1],[1,2],[0,3],[1,4],[2,5],[3,6],[4,7],[5,8],[5,7]]) {
    pairs.push({layout,x,y,both:0,onlyX:0,onlyY:0,neither:0})
  }
}
let runs=0, observations=0, peakMiB=0
function snapshot(completed) {
  return {...plan,completed,runs,observations,peakMiB,seconds:(performance.now()-start)/1000,utc:new Date().toISOString(),cells,pairs}
}
for (let j=0;j<total;j++) {
  const index=first+j, dieSeed=2616001+index, seed=16000001+index*256
  const decisions={mirror:[],woven:[]}
  for (const row of cells) {
    const {layout,fraction,budget}=row
    const die={...settings,layout,seed:dieSeed}
    const r=probeTrim(die,{fraction,budget,epsilon,limit,seed,record:false})
    const {decision,actual,oracle}=r
    row[decision]++
    decisions[layout].push(decision==='pass')
    if(decision==='pass' && actual>limit) row.wrongPass++
    if(decision==='fail' && actual<=limit) row.wrongFail++
    if(oracle.value<=limit) row.feasible++
    if(r.baseline<=limit) row.before++
    if(actual<=limit) row.selectedPass++
    if(actual===oracle.value) row.exact++
    row.fullScans+=r.scans
    row.pruned+=r.pruned
    row.reads+=r.calls
    row.exhaustive+=r.exhaustive
    const loss=actual-oracle.value
    row.loss+=loss
    row.bound+=r.regretBound
    if (loss>row.maxLoss) { row.maxLoss=loss; row.worstSeed=dieSeed }
    if (decision==='unresolved' && row.firstUnresolved===null) row.firstUnresolved=dieSeed
    check(!row.wrongPass && !row.wrongFail,'Wrong verdict on die '+dieSeed)
    runs++; observations+=r.calls
  }
  for (const row of pairs) {
    const a=decisions[row.layout]
    row[a[row.x]?(a[row.y]?'both':'onlyX'):(a[row.y]?'onlyY':'neither')]++
  }
  peakMiB=Math.max(peakMiB,Math.ceil(process.memoryUsage.rss()/1048576))
  if ((j+1)%128===0 || j+1===total) {
    const {completed,runs,seconds,utc,observations,peakMiB}=snapshot(j+1)
    appendFileSync(output+'/progress.jsonl',JSON.stringify({completed,runs,seconds,utc,observations,peakMiB})+'\n')
    writeFileSync(output+'/checkpoint.json',JSON.stringify(snapshot(j+1),null,2)+'\n')
  }
}
writeFileSync(output+'/report.json',JSON.stringify(snapshot(total),null,2)+'\n',{flag:'wx'})
console.log(runs,observations,(performance.now()-start)/1000)
