import { check, rng, ideal, compile, convert, transfer } from '../src/sar.mjs'
import { readFileSync, mkdirSync, appendFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { setTimeout as pause } from 'node:timers/promises'

const [mode='--batches', count='3', folder, start='0'] = process.argv.slice(2)
const timed = mode === '--seconds', limit = Number(count), first = Number(start)
check(timed || mode === '--batches', 'Use --seconds N or --batches N [new directory] [first batch]')
check(Number.isSafeInteger(limit) && limit>0 && Number.isSafeInteger(first) && first>=0, 'Invalid range')
if (folder) mkdirSync(folder)
const digest = path => createHash('sha256').update(readFileSync(new URL(path,import.meta.url),'utf8').replaceAll('\r\n','\n')).digest('hex')
const report = {startUtc:new Date().toISOString(), node:process.version, first,
  sarSha256:digest('../src/sar.mjs'), testSha256:digest('./endurance.mjs'),
  batches:0, arrays:0, intervals:0, missing:0, samples:0, peaks:{}, peakRssMiB:0}
const begin = performance.now()
const elapsed = () => (performance.now()-begin)/1000
function near(key, delta, tol) {
  const error = Math.abs(delta)
  check(error<=tol, JSON.stringify({batch:first+report.batches,key,error,tol}))
  report.peaks[key] = Math.max(report.peaks[key]??0,error)
}

// Independent inverse: find the first analog value returning code >= k
// by comparing a running charge in C*LSB against the held input charge.
function inverse(d,total,k) {
  const n = 2**d.caps.length
  let a = 0, b = n
  for (let r=0; r<45; r++) {
    const v = (a+b)/2
    let q = 0, held = 0, result = 0
    for (const c of d.caps) {
      held = held*d.memory + (q+c)*(1-d.memory)
      const yes = (v-d.offset)*total >= held*n
      if (yes) q += c
      result = result*2 + Number(yes)
    }
    if (result>=k) b=v
    else a=v
  }
  return (a+b)/2
}
function batch(index) {
  const {normal,uniform} = rng((16001+index)>>>0)
  for (let j=0;j<16;j++) {
    const d = ideal(3+Math.floor(uniform()*10))
    const sigma = uniform()*.09
    d.caps = d.caps.map(c=>Math.max(.1,c+normal()*sigma*Math.sqrt(c)))
    d.dummy = .5+uniform()
    d.memory = [0,uniform()*.005,uniform()*.15,uniform()*.98][j%4]
    d.offset = normal()*1.2
    const adc = compile(d), t = transfer(adc), n = adc.size
    const total = d.dummy + d.caps.reduceRight((x,y)=>x+y,0)
    let sum=0, raw=0, corrected=0
    for (let k=0;k<n;k++) {
      const l=t.edges[k], h=t.edges[k+1], mid=t.centers[k]
      sum+=t.dnl[k]
      if (h-l>1e-9) {
        near('decision',convert(adc,mid)-k,0)
        report.samples++
      }
      // Two-point Gauss quadrature for each squared reconstruction error.
      for (const sign of [-1,1]) {
        const v=mid+sign*(h-l)/Math.sqrt(12)
        raw+=(v-k-.5)**2*(h-l)/2
        corrected+=(v-mid)**2*(h-l)/2
      }
    }
    near('dnlSum',sum,1e-8)
    near('rawRms',Math.sqrt(raw/n)-t.rawRms,1e-8)
    near('centerRms',Math.sqrt(corrected/n)-t.centerRms,1e-8)
    for (let i=0;i<8;i++) {
      const k = i===0 ? n/2 : 1+Math.floor(uniform()*(n-1))
      near('inverse',inverse(d,total,k)-t.edges[k],1e-8)
    }
    report.intervals+=n
    report.missing+=t.missing
    report.arrays++
  }
  report.batches++
  report.peakRssMiB=Math.max(report.peakRssMiB,Math.ceil(process.memoryUsage.rss()/1048576))
}
const snapshot = () => ({...report,seconds:elapsed(),cpuSeconds:Object.values(process.cpuUsage()).reduce((x,y)=>x+y)/1e6,utc:new Date().toISOString()})
let next = 60
try {
  do {
    const tick=elapsed()
    do { batch(first+report.batches) } while(timed && elapsed()-tick<.18 && elapsed()<limit)
    if (timed && elapsed()>=next) {
      if (folder) appendFileSync(folder+'/progress.jsonl',JSON.stringify(snapshot())+'\n')
      next+=60
    }
    if (timed && elapsed()<limit) await pause(25)
  } while (timed ? elapsed()<limit : report.batches<limit)
} catch (e) {
  if (folder) writeFileSync(folder+'/failure.json',JSON.stringify({...snapshot(),message:e.message}))
  throw e
}
const out=JSON.stringify(snapshot(),null,2)+'\n'
if (folder) writeFileSync(folder+'/summary.json',out,{flag:'wx'})
console.log(out)
