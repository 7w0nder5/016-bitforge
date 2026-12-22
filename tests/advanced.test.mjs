import assert from 'node:assert/strict'
import test from 'node:test'
import { rng, compile, ideal, transfer, convert } from '../src/sar.mjs'
import { assess, probeEdges, probeTrim, verdict } from '../src/probe.mjs'
import { preset, readCsv } from '../src/project.mjs'
import { measure, refineReport, refinedCsv, verificationCsv, replay } from '../src/experiments.mjs'
import { carryReport, carryGroups } from '../src/carry.mjs'
import { pico } from '../src/pico.mjs'
import { trace } from '../src/trace.mjs'
import { describe, expand, optimize, comparePlacement } from '../src/placement.mjs'
import { score } from '../src/silicon.mjs'
import { refine } from '../src/refine.mjs'

test('finite bounds enclose every edge under fully correlated and alternating reference errors',()=>{
  for (let bits=3;bits<=10;bits++) {
    const a=compile({...ideal(bits),offset:-.75,memory:.039})
    const t=transfer(a)
    for (const shift of [()=>1,()=>-1,i=>i%2===0?1:-1]) {
      let i=0
      const read=x=>convert(a,x+shift(i++)/32)
      const run=probeEdges(a.size,read,4,1/32,true)
      assert.deepEqual(assess(a.size,run.log.codes,run.log.inputs,1/32).lo,run.lo)
      assert.equal(run.calls,(bits+4)*(a.size-1))
      for(let k=0;k<=a.size;k++) assert.ok(t.edges[k]>=run.lo[k] && t.edges[k]<=run.hi[k])
      assert.ok(score(t)>=run.lower && score(t)<=run.upper)
    }
  }
})
test('a sparse screen supplies a lower bound, never a full acceptance',()=>{
  const a=compile(ideal(8))
  const sparse=probeEdges(a.size,x=>convert(a,x),3,0,false,true)
  assert.equal(sparse.lower,0)
  assert.equal(verdict(sparse,.75),'unresolved')
  assert.throws(()=>probeEdges(16,()=>-1,2,0))
})
test('envelopes reject impossible monotone data, including contradictory ties',()=>{
  assert.throws(()=>assess(8,[7,0],[.2,6.9],.01))
  const p=preset()
  p.probe.epsilon=0
  assert.throws(()=>replay(p,{codes:[0,1],values:[1,1]}))
  assert.throws(()=>replay(p,{codes:[7,1],values:[.1,3]}))
  assert.equal(replay(p,{codes:[0],values:[0]}).decision,'unresolved')
})
test('screening, selection and verification use the same observations with or without the final audit',()=>{
  const p=preset('curve')
  const a=measure(p)
  const b=probeTrim(p.die,{...p.probe,seed:p.test.seed,audit:false})
  assert.deepEqual(a.grid,b.grid)
  assert.deepEqual(a.verification,b.verification)
  assert.equal(a.calls,81102)
  assert.equal(a.scans+a.pruned+a.deferred,a.grid.length)
  assert.ok(a.actual-a.oracle.value<=a.regretBound)
  const record=readCsv(verificationCsv(a),'code,inputLsb',1024)
  assert.deepEqual(replay(p,record).verification.lo,a.verification.lo)
})
test('fixed trim plus targeted refinement reproduces both decisive and unresolved outcomes',()=>{
  for (const [id,probes,decision] of [['recover',2,'pass'],['ambiguous',16,'unresolved']]) {
    const p=preset(id), result=refineReport(p)
    assert.equal(result.initial.decision,'unresolved')
    assert.equal(result.decision,decision)
    assert.equal(result.probes,probes)
    assert.equal(result.fullCalls,17391)
    assert.deepEqual(result.trim.slice(0,2),[result.initial.choice.x,result.initial.choice.y])
    const record=readCsv(refinedCsv(p),'code,inputLsb',1024)
    const again=replay(p,record)
    assert.equal(again.decision,decision)
    assert.equal(again.verification.lower,result.history.at(-1).lower)
    assert.equal(again.verification.upper,result.history.at(-1).upper)
    for(const [i,step] of result.history.entries()) if(i) {
      assert.ok(step.lower>=result.history[i-1].lower)
      assert.ok(step.upper<=result.history[i-1].upper)
    }
  }
})
test('refinement stops on a hard error floor, without changing limits or reusing truth',()=>{
  const a=compile(ideal(6)), read=v=>convert(a,v)
  const initial=probeEdges(64,read,2,.125)
  const result=refine(initial,read,.01,8,.125)
  assert.equal(result.decision,'unresolved')
  assert.ok(result.probes<=8*63)
})
test('published statistics agree with the independent pointwise holdout',()=>{
  const r=carryReport(pico)
  assert.equal(r.held,4092)
  assert.equal(r.peak.bit,9)
  assert.ok(Math.abs(r.rms-pico.checkRms)<1e-12)
  const mock=Array.from({length:1024},(_,k)=>.05*((k+1)&1))
  assert.ok(carryReport(carryGroups(mock)).rms<1e-8)
  assert.throws(()=>carryGroups([1,2]))
})
test('the first real RTL conversion and following valid pulse are aligned',()=>{
  assert.equal(trace[3].reset,1)
  assert.equal(trace[14].code,512)
  assert.equal(trace[14].valid,1)
  assert.equal(trace[15].fixedReady,1)
  assert.equal(trace[15].fixedWord,32657)
  assert.equal(trace[15].romWord,32657)
  assert.equal(trace[15].busy,1)
})
test('rotated orbits preserve every bank and cancel all odd and cross gradient terms in upper banks',()=>{
  const plan=optimize(80,.1,15000)
  const m=describe(expand(plan.groups))
  for(const g of m.sums.slice(0,8)) {
    assert.equal(g.x,0)
    assert.equal(g.y,0)
    assert.equal(g.xy,0)
  }
  assert.deepEqual(plan,optimize(80,.1,15000))
  assert.ok(m.cuts>0 && m.cuts<=1984)
  const runs=comparePlacement([plan],16,{sigma:0,slope:0,bow:0,twist:0,quartic:0})
  assert.ok(runs.every(r=>r.score===0))
})
test('random sensor sweeps preserve the enclosure for all trim settings',()=>{
  const {uniform}=rng(167)
  for(let i=0;i<12;i++) {
    const die={...preset('curve').die,seed:i,bits:6,trim:Array(6).fill(0),memory:.02*uniform(),offset:uniform()-.5}
    const r=probeTrim(die,{budget:3,epsilon:1/64,fraction:3,seed:i*324})
    assert.ok(r.actual>=r.verification.lower && r.actual<=r.verification.upper)
  }
})
