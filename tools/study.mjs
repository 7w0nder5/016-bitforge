import { writeFileSync } from 'node:fs'
import { tune } from '../src/silicon.mjs'

const n=4096
const settings={bits:10,sigma:1.2,slope:.8,offset:0,memory:0,trim:Array(10).fill(0)}
const step=.5, radius=4, limit=.75, first=16001
const layouts=['packed','mirror','woven']
const compare = (a,b) => {
  let both=0, neither=0, onlyA=0, onlyB=0
  for (let k=0;k<n;k++) {
    if (a[k]<=limit) b[k]<=limit ? both++ : onlyA++
    else b[k]<=limit ? onlyB++ : neither++
  }
  return {both,neither,onlyA,onlyB}
}
function summarize(values) {
  const pass=values.filter(x=>x<=limit).length
  const ordered=values.slice().sort((a,b)=>a-b)
  const q=p=>ordered[Math.ceil(n*p)-1]
  return {pass,median:q(.5),p95:q(.95),max:q(1)}
}
const scenarios=[]
for (const bow of [0,.6]) {
  const scores={},summary={}
  for (const layout of layouts) {
    const before=[],after=[]
    let boundary=0
    for (let k=0;k<n;k++) {
      const {base,best}=tune({...settings,bow,layout,seed:first+k},step,radius)
      before.push(base.score)
      after.push(best.score)
      if (Math.max(Math.abs(best.a),Math.abs(best.b))===radius) boundary++
    }
    scores[layout]={before,after}
    summary[layout]={before:summarize(before),after:summarize(after),boundary,trim:compare(before,after)}
    console.log(bow,layout,summary[layout])
  }
  scenarios.push({bow,summary,mirrorVsWoven:compare(scores.mirror.before,scores.woven.before),
    trimmedMirrorVsWoven:compare(scores.mirror.after,scores.woven.after)})
}
writeFileSync(new URL('../src/study.mjs',import.meta.url),'export const study = '+JSON.stringify({settings,step,radius,first,n,limit,scenarios},null,2)+'\n')
