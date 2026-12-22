// Same frozen setting, different reference errors. The final two controls
// deliberately violate the bound or restore the correct bound for the
// very same voltages. Never select a setting using these observations.
import { mkdirSync, appendFileSync, writeFileSync } from 'node:fs'
import { check, convert, transfer } from '../src/sar.mjs'
import { fabricate, score } from '../src/silicon.mjs'
import { probeTrim, probeEdges, verdict } from '../src/probe.mjs'
import { refine } from '../src/refine.mjs'

const [folder,amount]=process.argv.slice(2), total=Number(amount)
check(folder && Number.isInteger(total) && total>0 && total<=100000,'Specify a new directory and number of draws')
mkdirSync(folder)
const start=performance.now()
const die={bits:10,sigma:2.4,slope:.8,bow:.6,offset:.08,memory:.00025,trim:Array(10).fill(0)}
const settings={fraction:4,epsilon:1/64,budget:4,limit:.75}
const first=2616001,source=16000001,limit=settings.limit,span=1023*14
const profiles=[
  {name:'constant',error:()=>1/64,bound:1/64},
  {name:'alternating',error:j=>(j%2===0?1:-1)/64,bound:1/64},
  {name:'drift',error:j=>(2*Math.min(1,j/(span-1))-1)/64,bound:1/64},
  {name:'understated',error:()=>1/8,bound:1/64},
  {name:'restored',error:()=>1/8,bound:1/8}
]
const metrics=()=>({pass:0,fail:0,unresolved:0,falsePass:0,falseFail:0,outside:0,firstFalsePass:null,firstFalseFail:null})
const rows=[]
for(const layout of ['mirror','woven']) for(const {name,bound} of profiles) {
  rows.push({layout,name,bound,truthPass:0,initial:metrics(),focused:metrics(),extra:0})
}
let calls=0,screenAndSelect=0
function count(row,observed,actual,seed,trim) {
  const {lower,upper}=observed, decision=verdict(observed,limit)
  row[decision]++
  if (actual<lower || actual>upper) row.outside++
  if (decision==='pass' && actual>limit) {
    row.falsePass++
    row.firstFalsePass??={seed,trim:trim.slice(0,2),actual,lower,upper}
  }
  if (decision==='fail' && actual<=limit) {
    row.falseFail++
    row.firstFalseFail??={seed,trim:trim.slice(0,2),actual,lower,upper}
  }
}
for(let j=0;j<total;j++) {
  const seed=first+j
  for(const layout of ['mirror','woven']) {
    const device={...die,seed,layout}
    const initial=probeTrim(device,{...settings,seed:source+256*j,record:false,audit:false})
    screenAndSelect+=initial.calls
    const trim=die.trim.slice()
    trim[0]=initial.choice.x; trim[1]=initial.choice.y
    const {adc}=fabricate({...device,trim})
    const actual=score(transfer(adc))
    for(const {name,error,bound} of profiles) {
      const row=rows.find(r=>r.layout===layout && r.name===name)
      let k=0
      const read=v=>convert(adc,v+error(k++))
      const scan=probeEdges(adc.size,read,settings.fraction,bound)
      check(k===span,'Scan length changed')
      const result=refine(scan,read,limit,7,bound)
      calls+=k
      row.extra+=result.probes
      row.truthPass+=Number(actual<=limit)
      count(row.initial,scan,actual,seed,trim)
      count(row.focused,result,actual,seed,trim)
      if(name!=='understated') {
        for(const stat of [row.initial,row.focused]) {
          check(!stat.outside && !stat.falsePass && !stat.falseFail,'Bounded error test failed on '+seed)
        }
      }
    }
  }
  if ((j+1)%128===0 || j+1===total) {
    const progress={completed:j+1,calls,screenAndSelect,seconds:(performance.now()-start)/1000,utc:new Date().toISOString()}
    appendFileSync(folder+'/progress.jsonl',JSON.stringify(progress)+'\n')
    writeFileSync(folder+(j+1===total?'/report.json':'/checkpoint.json'),JSON.stringify({die,settings,first,source,total,...progress,rows},null,2)+'\n')
  }
}
console.log(total,calls,screenAndSelect)
