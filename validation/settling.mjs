import { mkdirSync, writeFileSync, appendFileSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { check } from '../src/sar.mjs'
import { circuit, rcDefaults } from '../src/rc.mjs'

const [dir,amount='8192']=process.argv.slice(2)
const total=Number(amount)
check(dir && Number.isSafeInteger(total) && total>=1 && total<=32768,'Choose a new directory and count')
mkdirSync(dir)
const source=()=>Object.fromEntries(['validation/settling.mjs','src/rc.mjs','src/sar.mjs','src/silicon.mjs'].map(file=>
  [file,createHash('sha256').update(readFileSync(file,'utf8').replaceAll('\r\n','\n')).digest('hex')]))
const first=6160001,limit=.75,shiftLimit=.25
const die={bits:10,layout:'woven',sigma:1.2,slope:.8,bow:.6,offset:0,memory:0,trim:Array(10).fill(0)}
const project={die,vref:2.048}
const totalWidth=alpha=>die.trim.reduce((sum,_,i)=>sum+2**(i*alpha),0)
const conductance=totalWidth(.5)/rcDefaults.rKohm
const settings=[]
for(const bottomPct of [5,15]) for(const scaling of [0,.25,.5,.75,1]) for(const stepPs of [50,100,250,500,1000,2500]) {
  settings.push({...rcDefaults,scaling,bottomPct,stepPs,rKohm:totalWidth(scaling)/conductance})
}
const config={first,total,limit,shiftLimit,die,vref:project.vref,conductance,settings,source:source(),node:process.version,startUtc:new Date().toISOString()}
const save=(name,body)=>writeFileSync(dir+'/'+name+'.json',JSON.stringify(body,null,2)+'\n',{flag:'wx'})
save('config',config)
const start=performance.now(),cpu=process.cpuUsage()
const rows=settings.map((params,index)=>({index,pass:0,missing:0,stable:0,lost:0,gained:0,meanPj:0,shift:[],worstSeed:null,maximum:-1}))
let draws=0,dcPass=0,runs=0,peakMiB=0
function snapshot() {
  const t=process.cpuUsage(cpu)
  return {draws,runs,dcPass,peakMiB,seconds:(performance.now()-start)/1000,cpuSeconds:(t.user+t.system)/1e6,utc:new Date().toISOString()}
}
try {
  for(let j=0;j<total;j++) {
    const seed=first+j, device={...project,die:{...die,seed}}
    let staticScore=null
    for(const row of rows) {
      const c=circuit(device,settings[row.index])
      const g=c.resistance.reduce((sum,r)=>sum+1/r,0)
      check(Math.abs(g-conductance)<1e-9,'Total switch conductance changed')
      const {meanFj,dc,settled,peakShift}=c.linearity()
      check(Number.isFinite(peakShift) && meanFj>0,'Invalid transient')
      const score=Math.max(dc.peakInl,dc.peakDnl)
      if(staticScore===null) staticScore=score
      check(score===staticScore,'DC reference changed')
      const pass=Math.max(settled.peakInl,settled.peakDnl)<=limit
      row.pass+=Number(pass)
      row.missing+=Number(settled.missing>0)
      row.stable+=Number(peakShift<=shiftLimit)
      row.lost+=Number(!pass && score<=limit)
      row.gained+=Number(pass && score>limit)
      row.meanPj+=meanFj/1000
      row.shift.push(peakShift)
      if(peakShift>row.maximum) {row.maximum=peakShift;row.worstSeed=seed}
      runs++
    }
    dcPass+=Number(staticScore<=limit)
    draws++
    peakMiB=Math.max(peakMiB,Math.ceil(process.memoryUsage.rss()/1048576))
    if(draws%32===0 || draws===total) appendFileSync(dir+'/progress.jsonl',JSON.stringify(snapshot())+'\n')
  }
  for(const row of rows) {
    row.shift.sort((a,b)=>a-b)
    row.p50=row.shift[Math.ceil(total*.5)-1]
    row.p95=row.shift[Math.ceil(total*.95)-1]
    row.meanPj/=total
    delete row.shift
    check(row.pass===dcPass-row.lost+row.gained,'Unpaired results')
  }
  check(JSON.stringify(config.source)===JSON.stringify(source()),'Source changed')
  save('report',{...snapshot(),rows})
  console.log(snapshot())
} catch(e) {
  save('failure',{...snapshot(),message:e.message})
  throw e
}
