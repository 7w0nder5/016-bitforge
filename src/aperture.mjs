import { check } from './sar.mjs'
import { analyzeCodes, simulateCodes } from './spectrum.mjs'

const variables=Object.freeze(['requestedFrequency','jitterRms','comparatorNoiseRms'])
const metrics=Object.freeze(['enobBits','sinadDb','snrDb','thdDb','sfdrDb'])
const pointKeys=Object.freeze(['length','sampleRate','requestedFrequency','amplitude','common','phase','repetitions','jitterRms','comparatorNoiseRms','seed','centers','window','harmonics','mainLobeBins'])
const finite=(x,name)=>check(Number.isFinite(x),name+' must be finite')
const quantile=(sorted,p)=>{
  const at=(sorted.length-1)*p,lo=Math.floor(at),hi=Math.ceil(at),part=at-lo
  return sorted[lo]*(1-part)+sorted[hi]*part
}
const splitSeed=(seed,index)=>{
  let x=(seed^Math.imul(index+1,0x9e3779b9))>>>0
  x=Math.imul(x^(x>>>16),0x85ebca6b)
  x=Math.imul(x^(x>>>13),0xc2b2ae35)
  return (x^(x>>>16))>>>0
}

export const apertureVariables=variables

export function coherentTone(sampleRate, length, requestedFrequency) {
  finite(sampleRate,'Sample rate')
  finite(requestedFrequency,'Requested frequency')
  check(sampleRate>0,'Sample rate must be positive')
  check(Number.isSafeInteger(length) && length>=64 && length<=65536 && (length&(length-1))===0,'Length must be a power of two from 64 to 65,536')
  check(requestedFrequency>0 && requestedFrequency<sampleRate/2,'Requested frequency must be below Nyquist')
  const exact=requestedFrequency*length/sampleRate
  let lower=Math.floor(exact)
  if (!(lower&1)) lower--
  let upper=Math.ceil(exact)
  if (!(upper&1)) upper++
  lower=Math.max(1,Math.min(length/2-1,lower))
  upper=Math.max(1,Math.min(length/2-1,upper))
  const bin=Math.abs(exact-lower)<=Math.abs(upper-exact) ? lower : upper
  const toneFrequency=bin*sampleRate/length
  return {requestedFrequency,toneFrequency,bin,cycles:bin,relativeError:(toneFrequency-requestedFrequency)/requestedFrequency}
}

export function jitterLimitDb(frequencyHz, jitterRms) {
  finite(frequencyHz,'Frequency')
  finite(jitterRms,'Jitter RMS')
  check(frequencyHz>0,'Frequency must be positive')
  check(jitterRms>=0,'Jitter RMS must be nonnegative')
  return jitterRms===0 ? Infinity : -20*Math.log10(2*Math.PI*frequencyHz*jitterRms)
}

function summarize(values) {
  const sorted=[...values].sort((a,b)=>a-b),mean=values.reduce((a,b)=>a+b,0)/values.length
  const variance=values.reduce((a,b)=>a+(b-mean)**2,0)/Math.max(1,values.length-1)
  return {values:[...values],min:sorted[0],p05:quantile(sorted,.05),median:quantile(sorted,.5),p95:quantile(sorted,.95),max:sorted.at(-1),mean,standardDeviation:Math.sqrt(variance)}
}

function summarizeReports(reports) {
  const result={}
  for (const metric of metrics) result[metric]=summarize(reports.map(report=>report[metric]))
  return result
}

function validatePointOptions(options) {
  check(options && typeof options==='object','Expected aperture options')
  check(Object.keys(options).every(key=>pointKeys.includes(key)),'Unknown aperture option')
  const required=['length','sampleRate','requestedFrequency','amplitude','repetitions']
  check(required.every(key=>Object.hasOwn(options,key)),'Missing aperture option')
  check(Number.isSafeInteger(options.repetitions) && options.repetitions>=2 && options.repetitions<=64,'Repetitions must be 2–64')
  return options
}

export function runAperturePoint(adc, supplied) {
  check(adc && Number.isInteger(adc.bits) && Number.isInteger(adc.size),'Expected a compiled ADC')
  const options=validatePointOptions(supplied)
  const {length,sampleRate,requestedFrequency,amplitude,common=adc.size/2,phase=0,repetitions,jitterRms=0,comparatorNoiseRms=0,seed=16001,centers,window='rectangular',harmonics=5,mainLobeBins}=options
  const tone=coherentTone(sampleRate,length,requestedFrequency),rawReports=[],calibratedReports=[],captures=[]
  for (let repetition=0;repetition<repetitions;repetition++) {
    const captureSeed=splitSeed(seed,repetition)
    const capture=simulateCodes(adc,{length,sampleRate,toneFrequency:tone.toneFrequency,amplitude,common,phase,jitterRms,comparatorNoiseRms,seed:captureSeed})
    const analysis={sampleRate,toneFrequency:tone.toneFrequency,window,harmonics}
    if (mainLobeBins!==undefined) analysis.mainLobeBins=mainLobeBins
    const raw=analyzeCodes(capture.codes,analysis)
    rawReports.push(raw)
    let calibrated=null
    if (centers!==undefined) {
      calibrated=analyzeCodes(capture.codes,{...analysis,centers})
      calibratedReports.push(calibrated)
    }
    captures.push({repetition,seed:captureSeed,clippedLow:capture.clippedLow,clippedHigh:capture.clippedHigh,rawWarnings:raw.warnings,calibratedWarnings:calibrated?.warnings??[]})
  }
  return {tone,length,sampleRate,amplitude,common,phase,repetitions,jitterRms,comparatorNoiseRms,seed,window,harmonics,mainLobeBins:rawReports[0].mainLobeBins,
    jitterLimitDb:jitterRms===0 ? null : jitterLimitDb(tone.toneFrequency,jitterRms),captures,raw:summarizeReports(rawReports),calibrated:centers===undefined ? null : summarizeReports(calibratedReports)}
}

export function runApertureSweep(adc, supplied) {
  check(supplied && typeof supplied==='object','Expected sweep options')
  const allowed=['variable','values',...pointKeys]
  check(Object.keys(supplied).every(key=>allowed.includes(key)),'Unknown sweep option')
  const {variable,values,...base}=supplied
  check(variables.includes(variable),'Unknown aperture variable')
  check(Array.isArray(values) && values.length>=2 && values.length<=64,'Sweep values must contain 2–64 points')
  for (const value of values) finite(value,'Sweep value')
  for (let i=1;i<values.length;i++) check(values[i]>values[i-1],'Sweep values must be strictly increasing')
  const points=values.map((value,index)=>runAperturePoint(adc,{...base,[variable]:value,seed:splitSeed(base.seed??16001,index)}))
  for (let i=0;i<points.length;i++) points[i].variableValue=values[i]
  if (variable==='requestedFrequency') check(new Set(points.map(point=>point.tone.bin)).size===points.length,'Frequency sweep maps multiple values to one FFT bin')
  return {variable,values:[...values],points,constant:{...base,centers:base.centers===undefined ? null : 'provided'}}
}

export function findEnobDrop(points, supplied={}) {
  check(Array.isArray(points) && points.length>=2,'Expected at least two sweep points')
  check(supplied && typeof supplied==='object','Expected threshold options')
  check(Object.keys(supplied).every(key=>['dropBits','reconstruction'].includes(key)),'Unknown threshold option')
  const {dropBits=1,reconstruction='raw'}=supplied
  finite(dropBits,'ENOB drop')
  check(dropBits>0,'ENOB drop must be positive')
  check(reconstruction==='raw' || reconstruction==='calibrated','Unknown reconstruction')
  for (let i=0;i<points.length;i++) {
    finite(points[i].variableValue,'Sweep value')
    check(i===0 || points[i].variableValue>points[i-1].variableValue,'Sweep points must be strictly increasing')
    check(points[i][reconstruction]?.enobBits,'Missing reconstruction summary')
  }
  const baselineEnobBits=points[0][reconstruction].enobBits.median,targetEnobBits=baselineEnobBits-dropBits
  for (let i=1;i<points.length;i++) {
    const upper=points[i],lower=points[i-1],upperEnobBits=upper[reconstruction].enobBits.median,lowerEnobBits=lower[reconstruction].enobBits.median
    if (upperEnobBits<=targetEnobBits) {
      const portion=lowerEnobBits===upperEnobBits ? 1 : (lowerEnobBits-targetEnobBits)/(lowerEnobBits-upperEnobBits)
      const threshold=lower.variableValue+Math.max(0,Math.min(1,portion))*(upper.variableValue-lower.variableValue)
      return {reconstruction,dropBits,baselineEnobBits,targetEnobBits,threshold,lowerValue:lower.variableValue,upperValue:upper.variableValue,lowerEnobBits,upperEnobBits,observed:true}
    }
  }
  return {reconstruction,dropBits,baselineEnobBits,targetEnobBits,threshold:null,lowerValue:points.at(-2).variableValue,upperValue:points.at(-1).variableValue,
    lowerEnobBits:points.at(-2)[reconstruction].enobBits.median,upperEnobBits:points.at(-1)[reconstruction].enobBits.median,observed:false}
}
