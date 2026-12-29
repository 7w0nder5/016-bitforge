import test from 'node:test'
import assert from 'node:assert/strict'
import { ideal, compile, convert, rng } from '../src/sar.mjs'
import { simulateUniform, simulateSine, expectedHistogram, analyzeHistogram, buildLut, evaluateLut, validateLut } from '../src/density.mjs'

test('uniform density recovers an ideal transfer within sampling error', () => {
  const adc=compile(ideal(6))
  const run=simulateUniform(adc,{samples:524288,seed:41,low:0,high:64,noiseSigma:0})
  const result=analyzeHistogram(run.counts,run,.99)
  assert.equal(result.samples,524288)
  assert.equal(result.zeroHits.length,0)
  assert.ok(result.peakDnl<.04)
  assert.ok(result.peakInl<.045)
  assert.equal(run.sampling,'independent-random')
  assert.ok(Math.abs(run.transferExpected.reduce((a,b)=>a+b,0)-run.samples)<1e-7)
  assert.ok(Math.abs(result.expected.reduce((a,b)=>a+b,0)-result.samples)<1e-7)
})

test('independent random-phase sine density inverts cumulative probabilities', () => {
  const adc=compile(ideal(5))
  const run=simulateSine(adc,{samples:4194304,center:16,amplitude:16.5,noiseSigma:0,seed:42})
  const result=analyzeHistogram(run.counts,run,.99)
  assert.equal(result.zeroHits.length,0)
  assert.equal(run.sampling,'independent-random-phase')
  assert.ok(result.peakDnl<.035)
  assert.ok(result.peakInl<.035)
  assert.ok(result.probabilities[0]>result.probabilities[16])
})

test('zero hit is distinguished from a proven structural missing code', () => {
  const counts=[12,0,12,12,12,12,12,12]
  const result=analyzeHistogram(counts,{kind:'uniform',low:0,high:8},.95)
  assert.deepEqual(result.zeroHits,[1])
  assert.deepEqual(result.statisticallyUnexpectedZeroHits,[1])
  assert.ok(result.zeroHitUpperProbability>.03 && result.zeroHitUpperProbability<.04)
  assert.equal(Object.hasOwn(result,'missing'),false)
})

test('one empty bin among eight needs stronger evidence than a preselected bin',()=>{
  const uniform={kind:'uniform',low:0,high:8}
  const h=analyzeHistogram([4,0,4,4,4,4,4,4],uniform)
  assert.deepEqual(h.statisticallyUnexpectedZeroHits,[1])
  assert.deepEqual(h.familyZeroHits,[])
  assert.equal(h.coverageSamples,39)
  assert.ok(8*(7/8)**38>.05 && 8*(7/8)**39<=.05)
  const long=analyzeHistogram([15,0,4,4,4,4,4,4],uniform)
  assert.deepEqual(long.familyZeroHits,[1])
  const sine=analyzeHistogram(long.counts,{kind:'sine',center:4,amplitude:5})
  assert.ok(sine.coverageSamples>h.coverageSamples)
  assert.equal(analyzeHistogram(long.counts,{kind:'uniform',low:-1e30,high:1e30}).coverageSamples,null)
})

test('equal-width bins agree at the decision boundary even on wide ramps',()=>{
  const h=analyzeHistogram([10151959,0,0,0,0,0,0,0],{kind:'uniform',low:-1000159,high:1000159})
  assert.equal(h.coverageSamples,10151959)
  assert.deepEqual(h.familyZeroHits,[1,2,3,4,5,6,7])
  for(let i=1;i<=6;i++)assert.equal(h.probabilities[i],1/2000318)
  const wide={kind:'uniform',low:-1e16,high:1e16}
  const predicted=expectedHistogram(compile(ideal(3)),wide,1e6)
  assert.deepEqual(predicted,analyzeHistogram([1e6,0,0,0,0,0,0,0],wide).expected)
  for(let i=1;i<=6;i++)assert.equal(predicted[i],1e6*(1/2e16))
  const at=n=>analyzeHistogram([n,0,0,0,0,0,0,0],{kind:'uniform',low:0,high:8},.9664710339628035)
  assert.equal(at(41).coverageSamples,42)
  assert.equal(at(41).familyZeroHits.length,0)
  assert.equal(at(42).familyZeroHits.length,7)
})

test('indexed conversion matches every bit trial, including collapsed bins and overdrive',()=>{
  for(const bits of [3,10,14]) for(const offset of [-2.25,0,1.5]){
    const design=ideal(bits)
    design.caps[0]*=1.6
    const adc=compile({...design,offset,memory:.23})
    const samples=4*adc.size+29,seed=123+bits,center=adc.size/2,amplitude=center+4
    for(const sine of [false,true]){
      const run=sine?simulateSine(adc,{samples,seed,center,amplitude}):
        simulateUniform(adc,{samples,seed,low:-4,high:adc.size+4})
      const random=rng(seed),expected=new Float64Array(adc.size)
      for(let i=0;i<samples;i++){
        const u=random.uniform()
        const x=sine?center+amplitude*Math.sin(2*Math.PI*u):-4+(adc.size+8)*u
        expected[convert(adc,x)]++
      }
      assert.deepEqual(run.counts,expected)
    }
  }
})

test('very wide sines preserve central code mass and overdriven end bins',()=>{
  for(const amplitude of [1e17,1e300]){
    const source={kind:'sine',center:4,amplitude}
    const h=analyzeHistogram([5,0,0,0,0,0,0,5],source)
    for(const p of h.probabilities.slice(1,-1)) assert.ok(Math.abs(p*amplitude*Math.PI-1)<1e-14)
    assert.ok(Math.abs(h.probabilities.reduce((a,b)=>a+b,0)-1)<1e-15)
    assert.deepEqual(expectedHistogram(compile(ideal(3)),source,10),h.expected)
  }
})

test('independent comparator noise still consumes one draw per bit',()=>{
  const adc=compile(ideal(6)),seed=611,samples=2048,noiseSigma=.25
  const run=simulateUniform(adc,{samples,seed,noiseSigma})
  const random=rng(seed),counts=new Float64Array(64)
  for(let i=0;i<samples;i++) counts[convert(adc,64*random.uniform(),null,()=>noiseSigma*random.normal())]++
  assert.deepEqual(run.counts,counts)
})

test('transfer expectation integrates the actual distorted code boundaries', () => {
  const design=ideal(4)
  design.caps=[8.7,3.8,2.2,.7]
  design.dummy=.8
  const adc=compile(design)
  const expected=expectedHistogram(adc,{kind:'uniform',low:0,high:16},160000)
  assert.ok(Math.max(...expected)-Math.min(...expected)>10000)
  assert.ok(Math.abs(expected.reduce((a,b)=>a+b,0)-160000)<1e-8)
  const run=simulateUniform(adc,{samples:1000000,seed:97,low:0,high:16,noiseSigma:0})
  for (let code=0;code<16;code++) assert.ok(Math.abs(run.counts[code]-run.transferExpected[code])<1800)
})

test('digital center LUT improves a mismatched converter on independent input', () => {
  const design=ideal(8)
  design.caps=[132,62,33,15,8.3,3.8,2.1,.82]
  design.dummy=.91
  design.offset=.37
  const adc=compile(design)
  const training=simulateUniform(adc,{samples:1048576,seed:100,low:0,high:256,noiseSigma:0})
  const analysis=analyzeHistogram(training.counts,training,.99)
  const lut=buildLut(analysis)
  const heldout=validateLut(adc,lut,{samples:262144,seed:101,low:0,high:256,noiseSigma:0})
  assert.equal(heldout.holdout,true)
  assert.ok(heldout.correctedRms<heldout.rawRms*.35)
  assert.ok(heldout.improvementDb>9)
})

test('evaluateLut accepts measured codes and reference inputs', () => {
  const result=evaluateLut([0,1,2,3],[.4,1.6,2.4,3.6],new Float64Array([.4,1.6,2.4,3.6]))
  assert.equal(result.correctedRms,0)
  assert.equal(result.improvementDb,Infinity)
})

test('invalid captures and unknown sine options fail explicitly', () => {
  const adc=compile(ideal(4))
  assert.throws(()=>simulateSine(adc,{samples:1024,cycles:16}),/Unknown density option/)
  assert.throws(()=>analyzeHistogram(new Array(16).fill(0),{kind:'uniform',low:0,high:16}),/contain samples/)
  assert.throws(()=>analyzeHistogram([1,2,3],{kind:'uniform',low:0,high:3}),/3–14 bit/)
})
