import { train, csv } from './project.mjs'
import { assess, probeTrim, verdict } from './probe.mjs'
import { runApertureSweep, findEnobDrop } from './aperture.mjs'
import { createFixed, compareFixed } from './fixed.mjs'
import { check } from './sar.mjs'
import { retest } from './refine.mjs'
import { bestEnvelope } from './feasible.mjs'

export function measure(p) {
  return probeTrim(p.die,{...p.probe,seed:p.test.seed})
}
export function refineReport(p) {
  const {initial,focused,combined,fullCalls,fine,actual,trim}=retest(p.die,p.probe,p.test.seed,true)
  const {history,decision,probes,capture}=focused
  return {project:p,trim,initial:compactProbe(initial),fine,decision,history,probes,capture,combined,fullCalls,actual}
}
export function refinedCsv(p) {
  const {initial,focused}=retest(p.die,p.probe,p.test.seed,true)
  const coarse=initial.verification.log,extra=focused.capture
  return csv(['code','inputLsb'],[coarse.codes.concat(extra.codes),coarse.inputs.concat(extra.inputs)])
}
export function replay(p,record) {
  const size=2**p.die.bits
  const upper=new Float64Array(size).fill(Infinity)
  const lower=new Float64Array(size).fill(-Infinity)
  for(let i=0;i<record.codes.length;i++) {
    const code=record.codes[i],x=record.values[i]
    upper[code]=Math.min(upper[code],x+p.probe.epsilon)
    lower[code]=Math.max(lower[code],x-p.probe.epsilon)
  }
  let last=-Infinity
  for(let i=0;i<size;i++) {
    check(last<upper[i],'Inconsistent code order under the stated error bound')
    last=Math.max(last,lower[i])
  }
  const verification=assess(2**p.die.bits,record.codes,record.values,p.probe.epsilon)
  return {source:'external-replay',acquisitionVerified:false,decision:verdict(verification,p.probe.limit),calls:record.codes.length,verification}
}
export function compactProbe(result) {
  const {lo,hi,log,...verification}=result.verification
  return {...result,verification,minimumScore:bestEnvelope(result.verification).high}
}
export function verificationCsv(result) {
  const {codes,inputs}=result.verification.log
  return csv(['code','inputLsb'],[codes,inputs])
}
export function limitsCsv(r) {
  const {lo,hi}=r.verification
  const codes=Array.from({length:lo.length-1},(_,i)=>i)
  return csv(['code','minLeft','maxLeft','minRight','maxRight','minDnl','maxDnl','minInl','maxInl'],
    [codes,lo.slice(0,-1),hi.slice(0,-1),lo.slice(1),hi.slice(1),
      codes.map(i=>Math.max(0,lo[i+1]-hi[i])-1),codes.map(i=>hi[i+1]-lo[i]-1),
      codes.map(i=>lo[i]-i),codes.map(i=>hi[i]-i)])
}
export function fixedTest(p,adc,model=null,precision=12) {
  const {coefficients}=model || train(adc,(p.test.seed+1)>>>0)
  const fixed=createFixed(adc.bits,coefficients,{coefficientWidth:24,coefficientFractionBits:precision})
  return {fixed,metrics:compareFixed(coefficients,fixed)}
}

export function sweepTest(p,adc,variable='jitterRms') {
  const f=p.fft, length=Math.min(f.length,4096)
  const values={
    requestedFrequency:Array.from({length:10},(_,i)=>f.sampleRate*(i+1)*.045),
    comparatorNoiseRms:[0,.05,.1,.15,.2,.3,.4,.6,.8,1,1.5,2],
    jitterRms:[0,50,100,200,500,1000,2000,5000,10000,20000,50000,100000].map(x=>x*1e-12)
  }[variable]
  const q=runApertureSweep(adc,{length,sampleRate:f.sampleRate,requestedFrequency:f.cycles*f.sampleRate/f.length,
    amplitude:adc.size*f.amplitudePct/200,phase:.31,repetitions:6,seed:(p.test.seed+4)>>>0,jitterRms:f.jitterPs*1e-12,
    comparatorNoiseRms:f.noise,centers:train(adc,(p.test.seed+1)>>>0).lut,window:'rectangular',variable,values})
  const threshold=findEnobDrop(q.points,{dropBits:1,reconstruction:'calibrated'})
  return {...q,threshold}
}
