import { writeFileSync, appendFileSync, mkdirSync } from 'node:fs'
import { optimize } from '../src/placement.mjs'

const [dir,amount='4096',iterations='700000']=process.argv.slice(2)
const runs=Number(amount), steps=Number(iterations)
if(!dir || !Number.isInteger(runs) || runs<1 || runs>10000) throw Error('Specify a new directory and number of starts')
mkdirSync(dir)
const penalties=[0,.0001,.01,.1,1,10]
const start=performance.now(),first=160000
const best=penalties.map(()=>null)
for(let j=0;j<runs;j++) {
  for (const [i,p] of penalties.entries()) {
    const result=optimize(first+j,p,steps)
    if(!best[i] || result.loss<best[i].loss) best[i]=result
  }
  if ((j+1)%16===0 || j+1===runs) {
    const stats={starts:j+1,seconds:(performance.now()-start)/1000,best:best.map(({seed,cuts,loss})=>({seed,cuts,loss}))}
    appendFileSync(dir+'/progress.jsonl',JSON.stringify(stats)+'\n')
    writeFileSync(dir+'/plans.json',JSON.stringify({first,runs:j+1,steps,penalties,best},null,2)+'\n')
  }
}
console.log(runs,steps,best.map(r=>[r.penalty,r.seed,r.cuts,r.loss]))
