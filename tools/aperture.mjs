import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { setTimeout as pause } from 'node:timers/promises'
import { runApertureStudy } from '../src/aperture-study.mjs'

const [mode='--batches',limitText='2',folder='validation/aperture-scan',dutyText='.15',seedText='16016001']=process.argv.slice(2)
const limit=Number(limitText),dutyCycle=Number(dutyText),firstSeed=Number(seedText)
if (!['--seconds','--batches'].includes(mode)) throw new RangeError('Use --seconds N or --batches N output-folder [duty-cycle] [seed]')
if (!Number.isSafeInteger(limit) || limit<1) throw new RangeError('Limit must be a positive integer')
if (!Number.isFinite(dutyCycle) || dutyCycle<=0 || dutyCycle>1) throw new RangeError('Duty cycle must be in (0, 1]')
if (!Number.isInteger(firstSeed) || firstSeed<0 || firstSeed>=4294967296) throw new RangeError('Seed must be an unsigned 32-bit integer')
mkdirSync(folder)
const digest=path=>createHash('sha256').update(readFileSync(new URL(path,import.meta.url),'utf8').replaceAll('\r\n','\n')).digest('hex')
const sources={sar:digest('../src/sar.mjs'),spectrum:digest('../src/spectrum.mjs'),aperture:digest('../src/aperture.mjs'),study:digest('../src/aperture-study.mjs'),runner:digest('./aperture.mjs')}
const start=performance.now(),startCpu=process.cpuUsage(),thresholds={}
let batches=0,peakRssMiB=0,lastStudy=null
const elapsed=()=> (performance.now()-start)/1000
const splitSeed=index=>{
  let x=(firstSeed^Math.imul(index+1,0x9e3779b9))>>>0
  x=Math.imul(x^(x>>>16),0x85ebca6b)
  x=Math.imul(x^(x>>>13),0xc2b2ae35)
  return (x^(x>>>16))>>>0
}
const compact=study=>({
  frequency:study.frequency.points.map(point=>({value:point.variableValue,actualHz:point.tone.toneFrequency,raw:point.raw.enobBits.median,calibrated:point.calibrated.enobBits.median})),
  jitter:study.jitter.points.map(point=>({value:point.variableValue,raw:point.raw.enobBits.median,calibrated:point.calibrated.enobBits.median,theoryDb:point.jitterLimitDb})),
  comparator:study.comparator.points.map(point=>({value:point.variableValue,raw:point.raw.enobBits.median,calibrated:point.calibrated.enobBits.median})),
  thresholds:study.thresholds
})
const observe=study=>{
  for (const [name,result] of Object.entries(study.thresholds)) {
    const row=thresholds[name]??={observed:0,open:0,min:Infinity,max:-Infinity}
    if (result.observed) {
      row.observed++
      row.min=Math.min(row.min,result.threshold)
      row.max=Math.max(row.max,result.threshold)
    } else row.open++
  }
}
const snapshot=()=>{
  const cpu=process.cpuUsage(startCpu)
  return {seconds:elapsed(),batches,cpuSeconds:(cpu.user+cpu.system)/1e6,peakRssMiB,utc:new Date().toISOString()}
}
writeFileSync(folder+'/config.json',JSON.stringify({mode,limit,dutyCycle,firstSeed,startUtc:new Date().toISOString(),sources},null,2)+'\n')
try {
  do {
    const tick=performance.now(),seed=splitSeed(batches)
    lastStudy=runApertureStudy({seed})
    observe(lastStudy)
    batches++
    peakRssMiB=Math.max(peakRssMiB,Math.ceil(process.memoryUsage.rss()/1048576))
    appendFileSync(folder+'/batches.jsonl',JSON.stringify({...snapshot(),seed,...compact(lastStudy)})+'\n')
    const work=(performance.now()-tick)/1000
    const rest=work*(1/dutyCycle-1)
    if ((mode==='--seconds' && elapsed()<limit) || (mode==='--batches' && batches<limit)) await pause(Math.max(0,rest*1000))
  } while(mode==='--seconds' ? elapsed()<limit : batches<limit)
} catch (error) {
  writeFileSync(folder+'/failure.json',JSON.stringify({...snapshot(),message:error.message},null,2)+'\n')
  throw error
}
for (const row of Object.values(thresholds)) if (!row.observed) {
  row.min=null
  row.max=null
}
writeFileSync(folder+'/last-study.json',JSON.stringify(lastStudy,null,2)+'\n')
const result={...snapshot(),endUtc:new Date().toISOString(),mode,limit,dutyCycle,firstSeed,sources,thresholds,status:'complete'}
writeFileSync(folder+'/summary.json',JSON.stringify(result,null,2)+'\n',{flag:'wx'})
console.log(JSON.stringify(result,null,2))
