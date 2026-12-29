import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { convert, transfer, compile, ideal } from '../src/sar.mjs'
import { inspect, preset } from '../src/project.mjs'
import { phaseStudy, phaseDefaults } from '../src/phases.mjs'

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
