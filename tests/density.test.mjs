import test from 'node:test'
import assert from 'node:assert/strict'
import { ideal, compile } from '../src/sar.mjs'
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
