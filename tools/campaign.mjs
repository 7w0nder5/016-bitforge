import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const [budget='validation/metrology',retest='validation/refine',stress='validation/stress',settling='validation/settling']=process.argv.slice(2)
const load=dir=>JSON.parse(readFileSync(dir+'/report.json','utf8'))
const b=load(budget),r=load(retest),s=load(stress)
const total=b.total
assert.equal(b.first,0)
assert.equal(b.runs,total*18)
assert.equal(b.cells.length,18)
assert.equal(b.pairs.length,18)
assert.equal(r.cells.length,4)
assert.equal(s.rows.length,10)
assert.deepEqual(s.die,b.settings)
assert.deepEqual(s.settings,r.settings)
assert.equal(b.epsilon,r.settings.epsilon)
assert.equal(b.limit,r.settings.limit)
for(const report of [b,r,s]) {
  assert.equal(report.completed,total)
  assert.equal(report.total,total)
}
const checkCounts=row=>assert.equal(row.pass+row.fail+row.unresolved,total)
for(const c of b.cells) {
  checkCounts(c)
  assert.equal(c.wrongFail+c.wrongPass,0)
  assert(c.pass<=c.selectedPass && c.selectedPass<=c.feasible)
  assert(c.loss<=c.bound+1e-7 && c.loss>=0)
}
assert.equal(b.cells.reduce((sum,c)=>sum+c.reads,0),b.observations)
for(const pair of b.pairs) {
  const rows=b.cells.filter(c=>c.layout===pair.layout)
  assert.equal(pair.both+pair.onlyX+pair.onlyY+pair.neither,total)
  assert.equal(pair.both+pair.onlyX,rows[pair.x].pass)
  assert.equal(pair.both+pair.onlyY,rows[pair.y].pass)
}
for(const c of r.cells) {
  for(const row of [c.initial,c.focused,c.full]) checkCounts(row)
  assert.equal(c.wrong,0)
  assert.equal(c.perRound.reduce((a,b)=>a+b,0),total)
  assert.equal(c.fullReads,17391*c.initial.unresolved)
  assert.equal(c.full.unresolved-c.focused.unresolved,c.focusedOnly-c.fullOnly)
  if(c.group==='matched') {
    const match=b.cells.find(x=>x.layout===c.layout && x.fraction===4 && x.budget===4)
    for(const k of ['pass','fail','unresolved']) assert.equal(match[k],c.initial[k])
    assert.equal(match.reads,c.coarseReads)
    assert.equal(match.selectedPass,c.truthPass)
    for(const row of s.rows.filter(x=>x.layout===c.layout)) {
      assert.equal(row.truthPass,c.truthPass)
      for(const result of [row.initial,row.focused]) {
        checkCounts(result)
        if(row.name!=='understated') assert.equal(result.falsePass+result.falseFail+result.outside,0)
      }
    }
  }
}
assert.equal(s.screenAndSelect,r.cells.filter(c=>c.group==='matched').reduce((v,c)=>v+c.coarseReads,0))
assert.equal(s.calls,s.rows.reduce((v,row)=>v+total*14322+row.extra,0))
const {settings,conductance,first}=JSON.parse(readFileSync(settling+'/config.json','utf8'))
const {draws,dcPass,rows}=load(settling)
assert.equal(rows.length,60)
assert.equal(settings.length,rows.length)
const data={total,budget:{settings:b.settings,epsilon:b.epsilon,limit:b.limit,cells:b.cells,pairs:b.pairs},
  retest:{groups:r.groups,settings:r.settings,cells:r.cells},stress:s.rows,rc:{draws,first,conductance,dcPass,settings,rows}}
writeFileSync(new URL('../src/campaign.mjs',import.meta.url),'export const campaign = '+JSON.stringify(data)+'\n')
console.log('Cross-checked',total,'paired draws across budget, retest and stress')
