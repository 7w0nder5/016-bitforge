import { readFileSync, writeFileSync, mkdirSync, appendFileSync } from 'node:fs'
import { expand, describe, field, layoutResult, optimize } from '../src/placement.mjs'
import { mask } from '../src/silicon.mjs'
import { check } from '../src/sar.mjs'

const [file,folder,amount='65536']=process.argv.slice(2)
const total=Number(amount)
const plan=JSON.parse(readFileSync(file,'utf8'))
check(folder && Number.isInteger(total) && total>0 && total<=1e6,'Specify plans, new directory and sample count')
const start=performance.now(),limit=.75,first=5160001
const masks=['packed','mirror','woven'].map(key=>({key,banks:mask(10,key).banks}))
for(const entry of plan.best) {
  const other=optimize(entry.seed,entry.penalty,plan.steps)
  check(other.groups.join()===entry.groups.join(),'Failed to replay layout')
  masks.push({key:'rot'+entry.penalty,banks:expand(entry.groups)})
}
const conditions=[
  {name:'random',sigma:1.2,slope:0,bow:0,twist:0,quartic:0},
  {name:'gradient',sigma:1.2,slope:.8,bow:.6,twist:0,quartic:0},
  {name:'mixed',sigma:1.2,slope:.8,bow:.6,twist:4,quartic:2},
  {name:'reverse',sigma:1.2,slope:-.8,bow:-.6,twist:4,quartic:-2}]
mkdirSync(folder)
const cases=[]
for(const setting of conditions) {
  const rows=masks.map(({key,banks})=>({key,cuts:describe(banks).cuts,pass:0,missing:0,onlyWoven:0,onlyThis:0,sum:0,values:[]}))
  for(let j=0;j<total;j++) {
    const units=field(first+j,setting)
    const observed=masks.map(m=>layoutResult(m.banks,units))
    const reference=observed[2].score<=limit
    for (const [i,r] of rows.entries()) {
      const {score,missing}=observed[i]
      r.pass+=Number(score<=limit)
      r.missing+=Number(missing>0)
      r.onlyWoven+=Number(reference && score>limit)
      r.onlyThis+=Number(!reference && score<=limit)
      r.sum+=score
      r.values.push(score)
    }
    if ((j+1)%2048===0 || j+1===total) appendFileSync(folder+'/progress.jsonl',JSON.stringify({condition:setting.name,completed:j+1,seconds:(performance.now()-start)/1000})+'\n')
  }
  for (const row of rows) {
    row.values.sort((x,y)=>x-y)
    row.mean=row.sum/total
    row.p95=row.values[Math.ceil(.95*total)-1]
    row.max=row.values.at(-1)
    delete row.values
    delete row.sum
    check(row.pass-rows[2].pass===row.onlyThis-row.onlyWoven,'Unpaired totals')
  }
  cases.push({setting,rows})
  console.log(setting.name,rows.map(r=>r.pass))
}
writeFileSync(folder+'/report.json',JSON.stringify({first,total,limit,cases},null,2)+'\n')
