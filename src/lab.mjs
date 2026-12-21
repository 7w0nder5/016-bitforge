import { check } from './sar.mjs'
import { train, fitBits, csv } from './project.mjs'
import { simulateSine, simulateUniform, analyzeHistogram, validateLut, evaluateLut } from './density.mjs'
import { simulateCodes, compareReconstructions, analyzeCodes } from './spectrum.mjs'

export function histogram(p,adc,counts=null) {
  const {kind,samples,seed}=p.test
  const sine=kind==='sine'
  const range=sine ? {center:adc.size*p.test.centerPct/100,amplitude:adc.size*p.test.spanPct/200} : {low:0,high:adc.size}
  const capture=counts ? null : (sine?simulateSine:simulateUniform)(adc,{samples,seed,...range})
  return {...analyzeHistogram(counts || capture.counts,{kind,...range}),stimulus:{kind,...range},theory:capture?.transferExpected}
}

export function calibration(p,device,hist) {
  const {adc}=device
  const seed=p.test.seed
  const learned=train(adc,(seed+1)>>>0)
  const holdout={samples:65536,seed:(seed+2)>>>0}
  const verify=lut=>validateLut(adc,lut,holdout)
  return {learned,reference:verify(device.static.centers),bits:verify(learned.lut),density:verify(hist.centers)}
}

export function crossValidate(adc,codes,values) {
  check(values.length===codes.length,'Expected paired inputs and codes')
  check(codes.length>=2*(adc.bits+1),'Need two records per parameter')
  const split=Math.floor(codes.length/2)
  for (const [begin,end,role] of [[0,split,'Training'],[split,codes.length,'Holdout']]) {
    const basis=[]
    let low=adc.size, high=0, minCode=adc.size, maxCode=0
    for (let j=begin;j<end;j++) {
      const c=codes[j]
      low=Math.min(low,values[j]); high=Math.max(high,values[j])
      minCode=Math.min(minCode,c); maxCode=Math.max(maxCode,c)
      if (basis.length===adc.bits+1) continue
      const row=Array.from({length:adc.bits+1},(_,i)=>i===adc.bits ? 1 : 2*((c>>i)&1)-1)
      for (const v of basis) {
        const dot=v.reduce((sum,x,i)=>sum+x*row[i],0)
        for (let i=0;i<v.length;i++) row[i]-=dot*v[i]
      }
      const norm=Math.hypot(...row)
      if (norm>1e-8) basis.push(row.map(x=>x/norm))
    }
    check(basis.length===adc.bits+1,role+' record does not identify all bits')
    check(high-low>=.8*adc.size && maxCode-minCode>=.8*(adc.size-1),role+' span below 80%')
  }
  const model=fitBits(adc.bits,codes.slice(0,split),values.slice(0,split))
  const holdout=evaluateLut(codes.slice(split),values.slice(split),model.lut)
  return {...model,holdout,split}
}

export function spectrum(p,adc,record=null,lut=null) {
  const f=p.fft
  const {sampleRate,length,cycles,amplitudePct,noise,jitterPs,window}=f
  const toneFrequency=sampleRate*cycles/length
  const options={sampleRate,toneFrequency,window}
  const codes=record || simulateCodes(adc,{length,sampleRate,toneFrequency,
    amplitude:adc.size*amplitudePct/200,phase:.31,jitterRms:jitterPs*1e-12,
    comparatorNoiseRms:noise,seed:(p.test.seed+3)>>>0}).codes
  check(codes.length===length,'Record must match FFT length')
  if (record && !lut) return {codes,raw:analyzeCodes(codes,options)}
  const centers=lut || train(adc,(p.test.seed+1)>>>0).lut
  return {codes,...compareReconstructions(codes,{...options,centers})}
}

export function exportStatic(t) {
  const codes=Array.from(t.dnl.keys())
  return csv(['code','lowLsb','highLsb','dnl','inl','centerLsb'],[codes,t.edges.slice(0,-1),t.edges.slice(1),t.dnl,t.inl.slice(0,-1),t.centers])
}
export function exportHistogram(h) {
  return csv(['code','count'],[Array.from(h.counts.keys()),h.counts])
}
export function exportSpectrum(s) {
  const keys=['frequencyHz','rawDbc'], cols=[s.raw.frequencyHz,s.raw.magnitudeDbc]
  if (s.calibrated) { keys.push('calibratedDbc'); cols.push(s.calibrated.magnitudeDbc) }
  return csv(keys,cols)
}
