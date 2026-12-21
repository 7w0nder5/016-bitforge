import test from 'node:test'
import assert from 'node:assert/strict'
import { compile, ideal, transfer } from '../src/sar.mjs'
import { analyzeCodes, compareReconstructions, fftReal, simulateCodes, windowNames } from '../src/spectrum.mjs'

test('radix-2 FFT resolves a known cosine and preserves its conjugate pair', () => {
  const n=64,k=7,x=Float64Array.from({length:n},(_,i)=>Math.cos(2*Math.PI*k*i/n))
  const {re,im}=fftReal(x)
  assert.ok(Math.abs(re[k]-n/2)<1e-10)
  assert.ok(Math.abs(re[n-k]-n/2)<1e-10)
  for (let i=0;i<n;i++) if (i!==k && i!==n-k) assert.ok(Math.hypot(re[i],im[i])<1e-10)
})

test('coherent ideal 12-bit conversion approaches the quantization limit', () => {
  const adc=compile(ideal(12)),sampleRate=4096,toneFrequency=31
  const capture=simulateCodes(adc,{length:4096,sampleRate,toneFrequency,amplitude:1900,seed:16001})
  const report=analyzeCodes(capture.codes,{sampleRate,toneFrequency,window:'rectangular'})
  assert.equal(capture.clippedLow,0)
  assert.equal(capture.clippedHigh,0)
  assert.ok(report.sinadDb>72.5 && report.sinadDb<74)
  assert.ok(report.enobBits>11.7 && report.enobBits<12.1)
  assert.equal(report.fundamentalBin,31)
  assert.deepEqual(report.warnings,[])
})

test('a calibrated center LUT corrects deterministic capacitor mismatch', () => {
  const design=ideal(10)
  design.caps[0]*=.94
  design.caps[1]*=1.03
  const adc=compile(design),centers=transfer(adc).centers,sampleRate=8192,toneFrequency=997
  const capture=simulateCodes(adc,{length:8192,sampleRate,toneFrequency,amplitude:480,seed:7})
  const reports=compareReconstructions(capture.codes,{sampleRate,toneFrequency,centers,window:'rectangular'})
  assert.ok(reports.raw.sinadDb<33)
  assert.ok(reports.calibrated.sinadDb>57)
  assert.ok(reports.calibrated.sinadDb-reports.raw.sinadDb>25)
})

test('aperture jitter follows the sine-wave jitter limit', () => {
  const adc=compile(ideal(14)),length=16384,sampleRate=1e6,bin=3217
  const toneFrequency=bin*sampleRate/length,jitterRms=10e-9
  const capture=simulateCodes(adc,{length,sampleRate,toneFrequency,amplitude:8000,jitterRms,seed:91})
  const report=analyzeCodes(capture.codes,{sampleRate,toneFrequency,window:'rectangular'})
  const expected=-20*Math.log10(2*Math.PI*toneFrequency*jitterRms)
  assert.ok(Math.abs(report.snrDb-expected)<.25,`${report.snrDb} versus ${expected}`)
})

test('per-comparison noise is seeded and degrades dynamic performance', () => {
  const adc=compile(ideal(12)),options={length:4096,sampleRate:4096,toneFrequency:31,amplitude:1900,comparatorNoiseRms:1,seed:88}
  const first=simulateCodes(adc,options),second=simulateCodes(adc,options)
  assert.deepEqual(first.codes,second.codes)
  const noisy=analyzeCodes(first.codes,{sampleRate:4096,toneFrequency:31,window:'rectangular'})
  const quiet=analyzeCodes(simulateCodes(adc,{...options,comparatorNoiseRms:0}).codes,{sampleRate:4096,toneFrequency:31,window:'rectangular'})
  assert.ok(quiet.sinadDb-noisy.sinadDb>9)
})

test('a high-dynamic-range window exposes noncoherent leakage', () => {
  const adc=compile(ideal(12)),sampleRate=4096,toneFrequency=31.37
  const capture=simulateCodes(adc,{length:4096,sampleRate,toneFrequency,amplitude:1900,seed:3})
  const rectangular=analyzeCodes(capture.codes,{sampleRate,toneFrequency,window:'rectangular'})
  const shaped=analyzeCodes(capture.codes,{sampleRate,toneFrequency,window:'blackmanHarris92'})
  assert.ok(rectangular.sinadDb<3)
  assert.ok(shaped.sinadDb>40)
  assert.ok(shaped.equivalentNoiseBandwidthBins>rectangular.equivalentNoiseBandwidthBins)
})

test('measured code streams and center LUTs fail explicitly at their boundaries', () => {
  const codes=Uint16Array.from({length:64},(_,i)=>i%8)
  assert.deepEqual(windowNames,['rectangular','hann','blackmanHarris92'])
  assert.throws(()=>analyzeCodes(codes,{sampleRate:64,toneFrequency:8,centers:[.5]}),/cover every code/)
  assert.throws(()=>analyzeCodes(codes,{sampleRate:64,toneFrequency:32}),/below Nyquist/)
  assert.throws(()=>analyzeCodes(codes,{sampleRate:64,toneFrequency:.5}),/one FFT bin/)
  assert.throws(()=>analyzeCodes(codes.subarray(0,63),{sampleRate:64,toneFrequency:8}),/power of two/)
  assert.throws(()=>simulateCodes(compile(ideal(8)),{length:64,sampleRate:64,toneFrequency:8,amplitude:129}),/input span/)
  assert.throws(()=>analyzeCodes(new Uint16Array(64).fill(4),{sampleRate:64,toneFrequency:8}),/no AC power/)
  const wrongTone=analyzeCodes(Uint16Array.from({length:64},(_,i)=>Math.round(20+10*Math.sin(2*Math.PI*7*i/64))),{sampleRate:64,toneFrequency:11,harmonics:2})
  assert.deepEqual(wrongTone.warnings,['specified-tone-band-does-not-contain-largest-line'])
})
