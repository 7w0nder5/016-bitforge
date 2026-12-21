import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const [dir='validation/seven-hours',required='25200']=process.argv.slice(2)
const seconds=Number(required)
assert(Number.isSafeInteger(seconds) && seconds>0)
const digest=file=>createHash('sha256').update(readFileSync(new URL(file,import.meta.url),'utf8').replaceAll('\r\n','\n')).digest('hex')
const sar=digest('../src/sar.mjs'), test=digest('./endurance.mjs')
assert(!existsSync(dir+'/failure.json'))
const read=file=>readFileSync(dir+'/'+file,'utf8')
const summary=JSON.parse(read('summary.json'))
const records=read('progress.jsonl').trim().split(/\r?\n/).map(x=>JSON.parse(x))
assert(summary.seconds>=seconds)
assert(records.length>=Math.floor(seconds/60) && records.length<=Math.floor(summary.seconds/60))
assert(Date.parse(summary.utc)-Date.parse(summary.startUtc)>=seconds*1000)
let prev=null
const limits={decision:0,dnlSum:1e-8,rawRms:1e-8,centerRms:1e-8,inverse:1e-8}
for (const [index,r] of [...records,summary].entries()) {
  assert.equal(r.startUtc,summary.startUtc)
  assert.equal(r.node,summary.node)
  assert.equal(r.first,summary.first)
  assert.equal(r.sarSha256,sar)
  assert.equal(r.testSha256,test)
  assert.equal(r.batches*16,r.arrays)
  assert(r.intervals>=r.arrays*8 && r.intervals<=r.arrays*4096)
  assert(r.samples+r.missing<=r.intervals)
  assert(r.cpuSeconds>0 && r.seconds>0)
  assert(Math.abs((Date.parse(r.utc)-Date.parse(r.startUtc))/1000-r.seconds)<30)
  if (r!==summary) assert(r.seconds>=(index+1)*60 && r.seconds<(index+1)*60+10)
  for (const key of ['batches','samples','missing','arrays','intervals','peakRssMiB']) {
    assert(Number.isSafeInteger(r[key]) && r[key]>=0)
    if (prev) assert(r[key]>=prev[key])
  }
  if (prev) {
    assert(r.seconds>=prev.seconds && r.cpuSeconds>=prev.cpuSeconds)
    if (r!==summary) assert(r.batches>prev.batches)
  }
  for(const [k,limit] of Object.entries(limits)) {
    assert(r.peaks[k]>=0 && r.peaks[k]<=limit)
    if (prev) assert(r.peaks[k]>=prev.peaks[k])
  }
  prev=r
}
console.log('Verified',records.length,'minute records,',summary.seconds,'s,',summary.arrays,'arrays')
