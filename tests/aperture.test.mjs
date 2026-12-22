import test from 'node:test'
import assert from 'node:assert/strict'
import { compile, ideal, transfer } from '../src/sar.mjs'
import { coherentTone, findEnobDrop, jitterLimitDb, runAperturePoint, runApertureSweep } from '../src/aperture.mjs'
import { runApertureStudy } from '../src/aperture-study.mjs'

test('coherent tone selects the nearest in-range odd FFT bin', () => {
  const tone=coherentTone(1e6,4096,123456)
  assert.equal(tone.bin%2,1)
  assert.equal(tone.toneFrequency,tone.bin*1e6/4096)
  assert.ok(Math.abs(tone.toneFrequency-123456)<=1e6/4096)
  assert.equal(coherentTone(1e6,4096,1).bin,1)
  assert.equal(coherentTone(1e6,4096,499999).bin,2047)
})

test('jitter limit follows the sine-wave aperture relation', () => {
  assert.equal(jitterLimitDb(10e6,0),Infinity)
  assert.ok(Math.abs(jitterLimitDb(10e6,1e-12)-84.03640263283769)<1e-12)
})

test('independent captures produce deterministic ordered summaries', () => {
  const adc=compile(ideal(12)),centers=transfer(adc).centers
  const options={length:1024,sampleRate:1e6,requestedFrequency:190e3,amplitude:1900,repetitions:5,jitterRms:1e-9,comparatorNoiseRms:.5,seed:22,centers}
  const first=runAperturePoint(adc,options),second=runAperturePoint(adc,options)
  assert.deepEqual(first,second)
  assert.equal(new Set(first.captures.map(c=>c.seed)).size,5)
  assert.notEqual((first.captures[1].seed-first.captures[0].seed)>>>0,0x9e3779b9)
  assert.ok(first.raw.enobBits.min<=first.raw.enobBits.p05)
  assert.ok(first.raw.enobBits.p05<=first.raw.enobBits.median)
  assert.ok(first.raw.enobBits.median<=first.raw.enobBits.p95)
  assert.ok(first.raw.enobBits.p95<=first.raw.enobBits.max)
  assert.equal(first.calibrated.enobBits.values.length,5)
})

test('one-variable sweep preserves its controlled factors', () => {
  const adc=compile(ideal(10)),centers=transfer(adc).centers
  const sweep=runApertureSweep(adc,{variable:'jitterRms',values:[0,1e-9,5e-9],length:1024,sampleRate:1e6,requestedFrequency:300e3,amplitude:470,repetitions:3,comparatorNoiseRms:.25,seed:4,centers})
  assert.deepEqual(sweep.points.map(point=>point.variableValue),[0,1e-9,5e-9])
  assert.deepEqual(sweep.points.map(point=>point.comparatorNoiseRms),[.25,.25,.25])
  assert.equal(new Set(sweep.points.map(point=>point.tone.toneFrequency)).size,1)
  assert.ok(sweep.points[2].calibrated.enobBits.median<sweep.points[0].calibrated.enobBits.median)
})

test('observed ENOB threshold is interpolated only inside a measured bracket', () => {
  const summary=value=>({enobBits:{median:value}})
  const crossed=[{variableValue:0,raw:summary(10)},{variableValue:2,raw:summary(9.75)},{variableValue:4,raw:summary(9)}]
  const result=findEnobDrop(crossed,{dropBits:.5})
  assert.equal(result.observed,true)
  assert.ok(Math.abs(result.threshold-2.6666666666666665)<1e-12)
  const open=findEnobDrop(crossed,{dropBits:2})
  assert.equal(open.observed,false)
  assert.equal(open.threshold,null)
})

test('fixed study exposes three isolated axes and both reconstructions', () => {
  const study=runApertureStudy({length:1024,repetitions:2,seed:8})
  assert.equal(study.schema,'bitforge-aperture-study-v1')
  assert.equal(study.frequency.variable,'requestedFrequency')
  assert.equal(study.jitter.variable,'jitterRms')
  assert.equal(study.comparator.variable,'comparatorNoiseRms')
  for (const sweep of [study.frequency,study.jitter,study.comparator]) for (const point of sweep.points) {
    assert.ok(point.raw.enobBits.values.length===2)
    assert.ok(point.calibrated.enobBits.values.length===2)
  }
})

test('invalid axes and insufficient captures fail explicitly', () => {
  const adc=compile(ideal(8))
  assert.throws(()=>runAperturePoint(adc,{length:64,sampleRate:64,requestedFrequency:8,amplitude:100,repetitions:1}),/2–64/)
  assert.throws(()=>runApertureSweep(adc,{variable:'jitter',values:[0,1],length:64,sampleRate:64,requestedFrequency:8,amplitude:100,repetitions:2}),/Unknown aperture variable/)
  assert.throws(()=>runApertureSweep(adc,{variable:'jitterRms',values:[1,0],length:64,sampleRate:64,requestedFrequency:8,amplitude:100,repetitions:2}),/strictly increasing/)
})
