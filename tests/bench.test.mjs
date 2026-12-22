import { strict as assert } from 'node:assert'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { preset, readCsv, csv } from '../src/project.mjs'
import { schedule, requestsCsv, combineReadings, envelopeCsv } from '../src/bench.mjs'
import { fitEnvelope, bestEnvelope } from '../src/feasible.mjs'
import { replay, measure, verificationCsv } from '../src/experiments.mjs'
import { characterize } from '../src/sar.mjs'
import { score } from '../src/silicon.mjs'

import { biasCapture, biasReplay } from '../src/bias.mjs'

test('malformed edges cannot yield a numeric fit',()=>{
  for(const [lo,hi] of [[[0,NaN,2],[0,NaN,2]],[[0,1,2],[0,Infinity,2]],
    [[0,1,2],[0,.5,2]],[[0,1,1],[0,1,2]],[[1,1,2],[0,1,2]],[[0,1,2],[0,2]],[[0,-1,2],[0,2,2]]]) {
    const bounds={lo,hi,lower:0,upper:1}
    assert.throws(()=>fitEnvelope(bounds,1))
    assert.throws(()=>bestEnvelope(bounds))
  }
  assert.throws(()=>bestEnvelope({lo:[0,1],hi:[0,1],lower:0,upper:NaN}))
})

test('a falsely narrow bound accepts the biased trace, the valid bound cannot decide',()=>{
  const batch=biasCapture()
  assert.equal(batch.coarse+batch.extra,14331)
  assert.ok(batch.actual>.75)
  const wrong=biasReplay(batch,1/64), valid=biasReplay(batch,1/8)
  assert.equal(wrong.decision,'pass')
  assert.equal(wrong.upper,.75)
  assert.equal(wrong.covered,false)
  assert.equal(valid.decision,'unresolved')
  assert.equal(valid.covered,true)
  assert.deepEqual(batch.project.die.trim.slice(0,2),[-2,-.5])
})

const p=preset('recover'), capture=verificationCsv(measure(p))
const record=readCsv(capture,'code,inputLsb',1024)
const answers={codes:[703,703],values:[703.71875,703.40625]}

test('an external batch is device-blind and can be appended in reverse order',()=>{
  const r=replay(p,record)
  const plan=schedule(p,r)
  assert.deepEqual(plan.queries,[{inputLsb:703.40625,edges:[703]},{inputLsb:703.71875,edges:[704]}])
  const other=preset('ideal')
  assert.deepEqual(schedule(other,replay(other,record)),plan)
  assert.ok(requestsCsv(p,r).startsWith('inputLsb,inputV,edgeCount\n703.40625,1.4068125,1\n'))
  const joined=combineReadings(p,record,answers), next=replay(p,joined)
  assert.equal(record.codes.length,14322)
  assert.equal(next.calls,14324)
  assert.equal(next.acquisitionVerified,false)
  assert.equal(next.decision,'pass')
  assert.equal(next.verification.upper,.71875)
  assert.deepEqual(schedule(p,next).queries,[])
  assert.throws(()=>combineReadings(p,joined,answers))
})
test('a batch has to match the plan and all previous observations',()=>{
  for(const [codes,values] of [[[703],[703.71875]],[[703,703],[703.71875,703.71875]],
    [[703,703],[703.71875,703.5]],[[7,7],answers.values]]) {
    assert.throws(()=>combineReadings(p,record,{codes,values}))
  }
  const single=replay(p,{codes:[0],values:[0]})
  assert.equal(schedule(p,single).queries.length,1)
  assert.equal(schedule(p,single).queries[0].edges.length,1023)
})
test('global minimax reconstruction is nondecreasing and respects all bounds',()=>{
  for(const name of ['recover','ambiguous','gradient','ideal','slow','curve']) {
    const run=measure(preset(name)), bounds=run.verification
    const {high,low,edges}=bestEnvelope(bounds)
    assert.ok(high-low<=1e-12)
    assert.ok(score(characterize(edges))<=high+1e-12)
    assert.ok(edges.every((v,i)=>v>=bounds.lo[i] && v<=bounds.hi[i]))
    if(high>1e-10) assert.equal(fitEnvelope(bounds,high-1e-10).feasible,false)
    assert.equal(envelopeCsv(run).trimEnd().split('\n').length,1026)
  }
})
test('the exact limiting score allows equality, any smaller limit can conflict',()=>{
  const limits={lo:[0,.25,2,3.75,4],hi:[0,.25,2.25,3.75,4],lower:.75,upper:1}
  assert.equal(fitEnvelope(limits,.75).feasible,true)
  assert.equal(fitEnvelope(limits,.75-Number.EPSILON).feasible,false)
  assert.equal(fitEnvelope(limits,.5).conflict,1)
  const joint={lo:[0,1.6,1.6,2.4,4],hi:[0,1.6,2.4,2.4,4],lower:.6,upper:1}
  assert.ok(Math.abs(bestEnvelope(joint).high-.6)<1e-12)
})
test('CLI can plan, merge and independently replay an external capture',t=>{
  const dir=mkdtempSync(join(tmpdir(),'bitforge-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const source=join(dir,'capture.csv'),extra=join(dir,'extra.csv'),merged=join(dir,'merged.csv')
  writeFileSync(source,capture)
  writeFileSync(extra,csv(['code','inputLsb'],[answers.codes,answers.values]))
  function command(cmd,...args) {
    const r=spawnSync(process.execPath,['cli.mjs',cmd,'examples/recover.json',...args],{encoding:'utf8'})
    assert.equal(r.status,0,r.stderr)
    return r.stdout
  }
  assert.equal(command('plan-csv',source),requestsCsv(p,replay(p,record)))
  writeFileSync(merged,command('merge-csv',source,extra))
  assert.equal(JSON.parse(command('probe',merged)).result.decision,'pass')
  assert.equal(command('plan-csv',merged),'inputLsb,inputV,edgeCount\n')
  assert.equal(command('envelope-csv',merged).trimEnd().split('\n').length,1026)
})
