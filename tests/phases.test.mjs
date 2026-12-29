import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { convert, transfer, compile, ideal } from '../src/sar.mjs'
import { inspect, preset } from '../src/project.mjs'
import { phaseStudy, phaseDefaults, triggerStudy, clockStudy } from '../src/phases.mjs'

function study(id,change={}) {
  const project=preset(id)
  return phaseStudy(inspect(project).adc,project.test,{...phaseDefaults,...change})
}

test('one extra cycle removes sampling holes but leaves zero-width codes',()=>{
  const [a,b]=study('ideal').cases
  assert.deepEqual([a.cycles,a.phases,a.empty,a.iidFlagsIfMisapplied],[1376,1024,593,593])
  assert.deepEqual([b.cycles,b.phases,b.empty],[1377,32768,0])
  assert.equal(a.zeroSupport,0)
  assert.ok(Math.abs(a.meanMissedReachable-373.4792220893)<1e-8)
  assert.equal(b.meanMissedReachable,0)
  const varied=study('ideal',{phaseDeg:.1}).cases[0]
  assert.equal(varied.empty,244)
  assert.deepEqual(a.miss,varied.miss)
  assert.deepEqual(study('ideal',{phaseDeg:360}).cases[0],a)
  const [gradient,full]=study('gradient').cases
  assert.deepEqual([gradient.missedReachable,full.missedReachable],[587,0])
  const {adc}=inspect(preset('gradient'))
  const zero=Array.from(transfer(adc).dnl.keys()).filter(k=>full.counts[k]===0)
  assert.deepEqual(zero,[255,508,509,510,511,767])
  assert.equal(full.zeroSupport,transfer(adc).missing)
  assert.ok(zero.every(k=>full.miss[k]===1))
})

test('compressed phase grid agrees with time-ordered SAR trials for odd and even lengths',()=>{
  const project=preset('slow'),{adc}=inspect(project)
  for (const [samples,cycles] of [[117,39],[2058,42],[4096,173],[7,3],[63,27],[96,47]]) {
    const phaseDeg=11.773
    const {cases,stimulus:{center,amplitude}}=phaseStudy(adc,project.test,{samples,cycles,phaseDeg})
    for (const row of cases) {
      const ref=new Array(adc.size).fill(0)
      for(let i=0;i<samples;i++){
        const x=center+amplitude*Math.sin(2*Math.PI*(row.cycles*i/samples+phaseDeg/360))
        ref[convert(adc,x)]++
      }
      assert.deepEqual(row.counts,ref)
      assert.equal(row.phases*row.repeats,samples)
    }
    assert.equal(cases.at(-1).phases,samples)
    assert.equal(cases.length,cases[0].repeats>1?2:1)
  }
})

test('a common random trigger has two correlated crossings per bin',()=>{
  const spec=ideal(4)
  spec.caps[0]=11
  const adc=compile({...spec,offset:1.125,memory:.03})
  const test={centerPct:48,spanPct:117}
  const starts=8192
  for(const [samples,cycles] of [[33,3],[72,6],[11,3]]) {
    const {stimulus,cases:[result]}=phaseStudy(adc,test,{samples,cycles,phaseDeg:0})
    const missed=new Array(adc.size).fill(0)
    for(let i=0;i<starts;i++) {
      // Independent reference: integrate one lattice cell with a midpoint
      // rule and replay every sample chronologically for each trigger.
      const phase=(i+.5)/(starts*result.phases)
      const seen=new Set()
      for(let t=0;t<samples;t++){
        const v=stimulus.center+stimulus.amplitude*Math.sin(2*Math.PI*(phase+t*cycles/samples))
        seen.add(convert(adc,v))
      }
      for(let k=0;k<adc.size;k++) if(!seen.has(k)) missed[k]++
    }
    // The missing region has at most two connected arcs.
    for(let k=0;k<adc.size;k++) {
      assert.ok(result.miss[k]>=0 && result.miss[k]<=1)
      assert.ok(Math.abs(missed[k]/starts-result.miss[k])<=2/starts)
    }
  }
})

test('both slopes keep half-amplitude ties without moving nearby samples',()=>{
  for (const bits of [3,10,14]) {
    const adc=compile(ideal(bits))
    for (const centerPct of [0,100]) {
      const k=adc.size*(centerPct===0 ? .75 : .25)
      const test={centerPct,spanPct:300}
      function pair(samples,cycles,phaseDeg) {
        const [row]=phaseStudy(adc,test,{samples,cycles,phaseDeg}).cases
        return row.counts.slice(k-1,k+1)
      }
      // An exact tie goes to k. Perturb the phase and one slope falls below it.
      assert.deepEqual(pair(12,1,0),[0,2])
      assert.deepEqual(pair(36,3,30),[0,6])
      for (const angle of [1e-7,360-1e-7]) assert.deepEqual(pair(12,5,angle),[1,1])
      // Only one of the two crossings is on this odd grid.
      for (const angle of centerPct===0?[30,150]:[210,330])
        assert.deepEqual(pair(5,1,angle),[0,1])
    }
  }
})

test('phase extrema include exact center ties and overdriven shifted bins',()=>{
  const adc=compile({...ideal(3),offset:1.5})
  const plan={samples:4,cycles:1,phaseDeg:0}
  const test={centerPct:50,spanPct:150}
  const run=phaseStudy(adc,test,plan).cases[0]
  assert.equal(run.zeroSupport,0)
  assert.equal(transfer(adc).missing,1)
  assert.deepEqual(run.counts,[1,0,2,0,0,0,0,1])
  const tied=phaseStudy(compile(ideal(3)),test,plan).cases[0]
  assert.deepEqual(tied.counts,[1,0,0,0,2,0,0,1])
  // Even a fully coprime record can miss positive-width bins.
  assert.equal(tied.repeats,1)
  assert.equal(tied.missedReachable,5)
})

test('invalid phase plans fail and CLI uses the same experiment',()=>{
  for (const options of [{samples:3},{samples:1e9},{phaseDeg:-1},{cycles:16384},{cycles:2.5},{typo:true}])
    assert.throws(()=>study('ideal',options))
  const args=['cli.mjs','phases','examples/ideal.json']
  const opts={encoding:'utf8',cwd:new URL('../',import.meta.url)}
  const output=execFileSync(process.execPath,[...args,'32768','1376','0.1'],opts)
  assert.deepEqual(JSON.parse(output).result,study('ideal',{phaseDeg:.1}))
  assert.equal(spawnSync(process.execPath,[...args,'32768'],opts).status,1)
  const density=execFileSync(process.execPath,['cli.mjs','density','examples/gradient.json','examples/counts.csv'],opts)
  assert.equal(JSON.parse(density).sampling,'unverified-import')
})

// Full chronological replay, without lattice compression or the arc model.
function record(adc,run,startDeg,counts) {
  const {samples,cycles,stimulus:{center,amplitude}}=run
  for(let i=0;i<samples;i++) {
    const angle=(startDeg+360*(i*cycles%samples)/samples)%360
    const sine=angle===0||angle===180?0:angle===30||angle===150?.5:
      angle===210||angle===330?-.5:Math.sin(angle*Math.PI/180)
    counts[convert(adc,center+amplitude*sine)]++
  }
}

test('all three schedules reproduce every chronological conversion and every prefix',t=>{
  let trials=0
  for(const [id,plan,records] of [['ideal',phaseDefaults,4],['gradient',phaseDefaults,5],
    ['slow',{samples:117,cycles:39,phaseDeg:317.991},7],
    ['ideal',{samples:4096,cycles:173,phaseDeg:.1},3]]) {
    const project=preset(id),{adc}=inspect(project)
    const run=triggerStudy(adc,project.test,plan,records)
    const excluded=new Set(run.zeroSupport)
    for(const row of run.cases) {
      const counts=new Array(adc.size).fill(0)
      let remaining=adc.size-excluded.size
      for(const step of row.triggers) {
        record(adc,run,step.startDeg,counts)
        trials+=run.samples
        const missed=counts.filter((count,k)=>!count&&!excluded.has(k)).length
        assert.equal(step.newReachable,remaining-missed)
        assert.equal(step.missedReachable,missed)
        remaining=missed
      }
      assert.equal(row.missedReachable,remaining)
      assert.deepEqual(row.counts,counts)
      assert.equal(row.counts.reduce((a,b)=>a+b),records*run.samples)
    }
    const merged=phaseStudy(adc,project.test,{samples:run.phases*records,cycles:1,phaseDeg:plan.phaseDeg})
    assert.deepEqual(run.cases[2].counts,merged.cases[0].counts.map(x=>x*run.repeats))
  }
  t.diagnostic(trials+' chronological SAR conversions checked')
})

test('the fixed tone has distinct same-start, independent and stepped expectations',()=>{
  const project=preset('ideal'),{adc}=inspect(project)
  const run=triggerStudy(adc,project.test)
  const [same,random,stepped]=run.cases
  assert.equal(run.phases,1024)
  assert.equal(run.firstGuarded,4)
  assert.equal(run.guard.stepDeg,.087890625)
  assert.ok(Math.abs(run.guard.toleranceDeg-.0110684357245)<1e-12)
  assert.deepEqual(same.triggers.map(t=>t.missedReachable),[593,593,593,593])
  assert.deepEqual(stepped.triggers.map(t=>t.missedReachable),[593,114,0,0])
  assert.deepEqual(random.triggers.map(t=>t.missedReachable),[482,272,4,0])
  assert.ok(Math.abs(random.meanMissedReachable-41.13454290476)<1e-9)
  // Numerically integrate one cell, then take the product of the
  // independent record probabilities for each bin separately.
  const hits=new Uint16Array(adc.size),starts=2048
  for(let j=0;j<starts;j++) {
    const seen=new Set()
    for(let k=0;k<run.phases;k++) {
      const angle=2*Math.PI*((j+.5)/starts+k)/run.phases
      seen.add(convert(adc,run.stimulus.center+run.stimulus.amplitude*Math.sin(angle)))
    }
    for(const code of seen) hits[code]++
  }
  const integrated=hits.reduce((s,n)=>s+(1-n/starts)**run.records,0)
  assert.ok(Math.abs(integrated-random.meanMissedReachable)<.01)
  assert.equal(stepped.meanMissedReachable,0)
  assert.ok(Math.abs(same.meanMissedReachable-373.4792220893)<1e-9)
  const three=triggerStudy(adc,project.test,phaseDefaults,3)
  assert.equal(three.cases[2].missedReachable,19)
  assert.equal(three.guard.missPhaseDeg,0)
  assert.equal(three.cases[2].counts[three.guard.code],0)
  const changed=triggerStudy(adc,{...project.test,seed:1})
  assert.notDeepEqual(changed.cases[1].counts,random.counts)
  assert.deepEqual(changed.cases[2],stepped)
})

test('a five-trigger margin survives independent errors and a larger error loses code 507',()=>{
  const p=preset('gradient'),{adc}=inspect(p)
  const four=triggerStudy(adc,p.test)
  assert.deepEqual(four.zeroSupport,[255,508,509,510,511,767])
  assert.equal(four.cases[2].empty,7)
  assert.equal(four.guard.code,575)
  assert.equal(four.cases[2].counts[575],0)
  assert.equal(four.firstGuarded,5)
  const run=triggerStudy(adc,p.test,phaseDefaults,5)
  assert.equal(run.cases[2].empty,6)
  assert.equal(run.guard.code,507)
  const {stepDeg,toleranceDeg}=run.guard
  assert.ok(Math.abs(toleranceDeg-.0070485596165)<1e-12)
  const start=stepDeg/2
  // Independent per-trigger perturbations around the same unknown start.
  // Precompute both signs, then check every sign pattern at full resolution.
  function countsAt(j,ratio) {
    const bins=new Array(adc.size).fill(0)
    record(adc,run,start+j*stepDeg+ratio*toleranceDeg,bins)
    return bins
  }
  const signs=Array.from({length:5},(_,i)=>[countsAt(i,-.999),countsAt(i,.999)])
  for(let mask=0;mask<32;mask++) {
    const records=signs.map((rows,i)=>rows[mask>>i&1])
    const empty=Array.from({length:adc.size},(_,k)=>k).filter(k=>records.every(row=>row[k]===0))
    assert.deepEqual(empty,run.zeroSupport)
  }
  const outside=[1,1,1,-1,1].map((sign,i)=>countsAt(i,sign*1.001))
  assert.ok(outside.every(row=>row[507]===0))
})

test('a larger trigger count can reintroduce a gap when the entire grid is redistributed',()=>{
  const p=preset('slow'),{adc}=inspect(p)
  const {sweep}=triggerStudy(adc,p.test)
  assert.deepEqual(sweep.slice(3,6).map(s=>s.toleranceDeg>0),[true,false,true])
  const gap=sweep[4]
  const run=triggerStudy(adc,p.test,{...phaseDefaults,phaseDeg:gap.missPhaseDeg},5)
  const counts=new Array(adc.size).fill(0)
  for(const step of run.cases[2].triggers) record(adc,run,step.startDeg,counts)
  assert.equal(counts[gap.code],0)
})

test('a zero-probability extremum can occur at an exact comparator tie',()=>{
  const adc=compile({...ideal(3),offset:1})
  const run=triggerStudy(adc,{centerPct:50,spanPct:125,seed:1},{samples:4,cycles:1,phaseDeg:0},3)
  const tilted=triggerStudy(compile({...ideal(3),offset:2}),{centerPct:50,spanPct:125,seed:1},
    {samples:4,cycles:1,phaseDeg:0},3)
  assert.deepEqual(run.zeroSupport,[])
  assert.deepEqual(tilted.zeroSupport,[7])
  assert.equal(tilted.cases[0].counts[7],3)
  assert.equal(tilted.cases[0].missedReachable,tilted.cases[0].empty)
})

test('exactly touching arcs report neither a positive margin nor a false missing witness',()=>{
  for(const [offset,samples,records] of [[0,6,9],[-3,4,14],[-3,4,15]]) {
    const adc=compile({...ideal(3),offset})
    const {guard}=triggerStudy(adc,{centerPct:0,spanPct:250,seed:1},{samples,cycles:1,phaseDeg:0},records)
    assert.equal(guard.toleranceDeg,0)
    assert.equal(guard.missPhaseDeg,null)
  }
})

// Independent wall-clock replay. Construct actual sample times in seconds,
// including every repeated orbit, and evaluate the detuned sine directly.
function clockMisses(project,r,continuous,ppm,startDeg=0,errorsNs=[]) {
  const {adc}=inspect(project)
  const center=adc.size*project.test.centerPct/100
  const amplitude=adc.size*project.test.spanPct/200
  const {samples,cycles,records,sampleRate}=r
  const frequency=cycles/(samples/sampleRate)
  const interval=r.guard.stepDeg/360/frequency+(continuous?samples/sampleRate:0)
  const seen=new Uint8Array(adc.size)
  for(let j=0;j<records;j++) {
    const start=j*interval+(errorsNs[j]??0)*1e-9
    for(let i=0;i<samples;i++) {
      const time=start+i/sampleRate
      const angle=2*Math.PI*(startDeg/360+time*frequency*(1+ppm/1e6))
      seen[convert(adc,center+amplitude*Math.sin(angle))]=1
    }
  }
  return Array.from(seen.keys()).filter(k=>!seen[k])
}

test('both edge frequencies pass while a detuning inside the interval collapses four starts',t=>{
  const project=preset('ideal'),{adc}=inspect(project)
  const q=clockStudy(adc,project.test,phaseDefaults,4,1e6)
  assert.equal(q.cancels,true)
  assert.ok(Math.abs(q.trialPpm+.17742774831590)<1e-12)
  assert.equal(q.continuous.trial.startStepDeg,0)
  assert.equal(q.continuous.guaranteed,false)
  assert.equal(q.continuous.firstGuarded,null)
  assert.equal(q.rephased.guaranteed,true)
  assert.equal(q.rephased.firstGuarded,4)
  assert.equal(q.continuous.trial.missed.length,122)
  for(const continuous of [true,false]) {
    const mode=continuous?q.continuous:q.rephased
    assert.deepEqual(clockMisses(project,q,continuous,q.trialPpm),mode.trial.missed)
    assert.equal(mode.lowMissed,0)
    assert.equal(mode.highMissed,0)
    for(const ppm of [-q.ppm,q.ppm]) assert.deepEqual(clockMisses(project,q,continuous,ppm),[])
  }
  t.diagnostic('786432 chronological conversions at two endpoints and one interior offset')
})

test('clock and start error bounds hold across sign patterns, common starts and ratio signs',t=>{
  const project=preset('ideal'),{adc}=inspect(project)
  let trials=0
  for(const continuous of [true,false]) {
    const ppm=continuous?.01:.2,triggerNs=.1
    const q=clockStudy(adc,project.test,phaseDefaults,4,1e6,{ppm,triggerNs})
    assert.ok((continuous?q.continuous:q.rephased).guaranteed)
    for(const mask of Array.from({length:16},(_,i)=>i)) {
      const errors=Array.from({length:4},(_,i)=>mask>>i&1?triggerNs:-triggerNs)
      for(const drift of [-ppm,ppm]) for(const start of [0,.041,311.213]) {
        assert.deepEqual(clockMisses(project,q,continuous,drift,start,errors),[])
        trials+=q.records*q.samples
      }
    }
  }
  t.diagnostic(trials+' conversions against the two phase guarantees')
})

test('a safe trial alone cannot certify the whole range and zero offset preserves the grid',()=>{
  const p=preset('ideal'),{adc}=inspect(p)
  const q=clockStudy(adc,p.test,phaseDefaults,4,1e6,{ppm:1,triggerNs:.25})
  assert.equal(q.rephased.trial.missed.length,0)
  assert.equal(q.rephased.guaranteed,false)
  assert.equal(q.rephased.firstGuarded,5)
  assert.ok(clockStudy(adc,p.test,phaseDefaults,5,1e6,{ppm:1,triggerNs:.25}).rephased.guaranteed)
  const other=preset('gradient'),a=inspect(other).adc
  const nominal=clockStudy(a,other.test,phaseDefaults,4,1e6,{ppm:0,triggerNs:0})
  assert.deepEqual(nominal.continuous.trial.missed,[575])
  assert.deepEqual(nominal.continuous,nominal.rephased)
  assert.equal(nominal.continuous.firstGuarded,5)
  const single=clockStudy(adc,p.test,phaseDefaults,1,1e6)
  // With one record the observations agree. Recommendations still
  // evaluate all 32 record counts under each timing model.
  assert.deepEqual(single.continuous.trial.missed,single.rephased.trial.missed)
  assert.equal(single.continuous.marginDeg,single.rephased.marginDeg)
  assert.equal(single.continuous.firstGuarded,null)
  assert.equal(single.rephased.firstGuarded,4)
  assert.equal(single.cancels,false)
})

test('clock CLI and input validation include Nyquist, missing fields and unsupported units',()=>{
  const p=preset('ideal'),{adc}=inspect(p)
  for(const errors of [{ppm:-1,triggerNs:1},{ppm:1,triggerNs:NaN},{ppm:1},{ppm:1,triggerNs:1,drift:1}])
    assert.throws(()=>clockStudy(adc,p.test,phaseDefaults,4,1e6,errors))
  assert.throws(()=>clockStudy(adc,p.test,{samples:10,cycles:4,phaseDeg:0},4,1e6,
    {ppm:250000,triggerNs:0}),/Nyquist/)
  const cmd=['cli.mjs','clocks','examples/ideal.json','32768','1376','0','4']
  const opts={encoding:'utf8',cwd:new URL('../',import.meta.url)}
  assert.deepEqual(JSON.parse(execFileSync(process.execPath,[...cmd,'0.2','0.1'],opts)).result,
    clockStudy(adc,p.test,phaseDefaults,4,p.fft.sampleRate))
  for(const bad of [[],['1'],['1ppm','0.1'],['1','-1'],['1','0x1']])
    assert.equal(spawnSync(process.execPath,[...cmd,...bad],opts).status,1)
})

test('CLI exports the same trigger plan, including nonzero origins and validation',()=>{
  const project=preset('ideal'),{adc}=inspect(project)
  const cmd=['cli.mjs','triggers','examples/ideal.json']
  const opts={encoding:'utf8',cwd:new URL('../',import.meta.url)}
  const plan={...phaseDefaults,phaseDeg:.1}
  const out=execFileSync(process.execPath,[...cmd,'32768','1376','0.1','5'],opts)
  assert.deepEqual(JSON.parse(out).result,triggerStudy(adc,project.test,plan,5))
  for(const records of [0,-1,1.5,33,NaN]) assert.throws(()=>triggerStudy(adc,project.test,plan,records))
  for(const bad of [['32768','1376','0'],['32768','1376','0','3.5'],['32768','1376','0','0x4']])
    assert.equal(spawnSync(process.execPath,[...cmd,...bad],opts).status,1)
})
