import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { compile, ideal, transfer, convert, rng } from '../src/sar.mjs'
import { mask, fabricate, tune } from '../src/silicon.mjs'
import { preset, presets, inspect, readCsv, train, fitBits } from '../src/project.mjs'
import { calibration, spectrum, histogram, crossValidate, exportHistogram } from '../src/lab.mjs'
import { analyzeCodes, windowNames } from '../src/spectrum.mjs'
import { expectedHistogram } from '../src/density.mjs'
import { encodeRom } from '../src/rom.mjs'
import { study } from '../src/study.mjs'

test('all supported depths decide ideal boundary ties high',()=>{
  for (let bits=3;bits<=14;bits++) {
    const adc=compile(ideal(bits)), t=transfer(adc)
    assert.equal(t.missing+t.peakInl+t.peakDnl,0)
    assert.ok(Math.abs(t.rawRms-Math.sqrt(1/12))<1e-12)
    for (let k=0;k<adc.size;k++) {
      assert.equal(convert(adc,k),k)
      assert.equal(convert(adc,k+1-1e-8),k)
    }
    assert.equal(convert(adc,-1),0)
    assert.equal(convert(adc,adc.size),adc.size-1)
  }
})
test('an underweighted MSB can erase complete output words',()=>{
  const adc=compile({...ideal(3),caps:[2,2,1]})
  const t=transfer(adc)
  assert.equal(t.missing,2)
  assert.deepEqual(Array.from(t.dnl.keys()).filter(i=>t.dnl[i]===-1),[2,3])
  assert.equal(convert(adc,t.edges[4]),4)
})
test('seeded uniforms stay inside the open interval and normals are finite',()=>{
  const r=rng(0), copy=rng(0)
  for(let i=0;i<100000;i++) {
    const x=r.uniform()
    assert.ok(x>0 && x<1)
    assert.equal(x,copy.uniform())
    assert.equal(r.normal(),copy.normal())
  }
})
test('layouts preserve physical sites, bank cardinality and mirrored pairs',()=>{
  for (let bits=3;bits<=14;bits++) for (const layout of ['packed','mirror','woven']) {
    const {banks}=mask(bits,layout)
    const counts=Array(bits+1).fill(0)
    banks.forEach((v,i)=>{
      counts[v]++
      if (layout!=='packed' && v<bits-1) assert.equal(banks.at(-1-i),v)
    })
    assert.deepEqual(counts,[...ideal(bits).caps,1])
  }
  assert.deepEqual(fabricate(preset('curve').die).units,fabricate(preset('woven').die).units)
})
test('mirrored pairs cancel linear gradients but the LSB has no pair',()=>{
  const die={...preset('curve').die,bow:0,sigma:0}
  const built=fabricate(die)
  built.sums.slice(0,-1).forEach((c,i)=>assert.ok(Math.abs(c-2**(9-i))<1e-9))
  assert.notEqual(built.sums.at(-1),1)
})
test('grid search enumerates every setting and preserves lower banks',()=>{
  const p=preset('curve')
  p.die.trim[5]=.03
  const {grid,best}=tune(p.die)
  assert.equal(grid.length,81)
  assert.equal(best.trim[5],.03)
  assert.equal(best.score,Math.min(...grid.filter(c=>c.missing===best.missing).map(c=>c.score)))
  assert.ok(best.score<.4)
})
test('strict fields and physical bounds reject malformed projects',()=>{
  for (const change of [{Sigma:1},{layout:'Packed'},{bits:15},{memory:1},{offset:NaN},{trim:[1]},{seed:-1}]) {
    const p=preset()
    Object.assign(p.die,change)
    assert.throws(()=>inspect(p))
  }
  const p=preset()
  p.test.spanPct=100
  assert.throws(()=>inspect(p))
  assert.throws(()=>compile({...ideal(8),dummy:-1}))
})
test('overdriven sine sees offset thresholds outside the nominal input span',()=>{
  const adc=compile({...ideal(3),offset:2})
  const r=expectedHistogram(adc,{kind:'sine',center:4,amplitude:6},1000)
  assert.ok(Math.abs(r[7]-1000*(.5-Math.asin(5/6)/Math.PI))<1e-10)
  const p=preset()
  Object.assign(p.test,{kind:'sine',centerPct:49,spanPct:105})
  assert.equal(histogram(p,inspect(p).adc).stimulus.center,501.76)
})
test('independent calibration holdout and regression ROM agree with the headline case',()=>{
  const p=preset(), d=inspect(p)
  const h=histogram(p,d.adc)
  const f=calibration(p,d,h)
  assert.equal(d.static.missing,6)
  assert.equal(f.bits.correctedRms.toFixed(5),'0.29176')
  assert.ok(f.bits.correctedRms>f.reference.correctedRms)
  assert.equal(f.bits.seed,62019)
  assert.equal(f.learned.reversals,3)
  const mem=encodeRom(f.learned.lut)
  assert.equal(mem.text.trim().split('\n').length,1024)
  assert.ok(mem.peak<=1/128)
  assert.equal(encodeRom([-1,1,2,3,4,5,6,9]).saturated,2)
  assert.throws(()=>encodeRom([1,2]))
  assert.equal(exportHistogram(h),readFileSync(new URL('../examples/counts.csv',import.meta.url),'utf8'))
})
test('rank failure, narrow references and holdout collapse cannot produce an external calibration',()=>{
  const adc=inspect(preset()).adc, {codes,inputs}=train(adc,16,2048)
  assert.ok(crossValidate(adc,codes,inputs).holdout.correctedRms<.31)
  assert.throws(()=>crossValidate(adc,codes,inputs.map(()=>1)),/span/)
  const empty=codes.slice()
  empty.fill(0,1024)
  assert.throws(()=>crossValidate(adc,empty,inputs),/Holdout/)
  assert.throws(()=>crossValidate(adc,codes.map(c=>c&~1),inputs),/Training/)
  assert.throws(()=>fitBits(3,[0],[0]))
})
test('CSV uses explicit headers, ordered counts and bounded unsigned codes',()=>{
  for(const input of ['Code\n1','code\n1.5','code\n8','code\n','code\n1,2','code\n=1']) {
    assert.throws(()=>readCsv(input,'code',8))
  }
  assert.throws(()=>readCsv('code,count\n1,42','code,count',8))
  assert.deepEqual(readCsv('\ufeffcode\r\n7\r\n','code',8).codes,[7])
})
test('all windows measure a 40 dB coherent spur using equal integration radii',()=>{
  const n=16384
  const codes=Array.from({length:n},(_,i)=>Math.round(8000+7000*Math.cos(2*Math.PI*41*i/n)+70*Math.sin(2*Math.PI*703*i/n)))
  for(const window of windowNames) {
    const m=analyzeCodes(codes,{sampleRate:n,toneFrequency:41,window})
    assert.equal(m.spurBin,703)
    assert.ok(Math.abs(m.sfdrDb-40)<.01)
  }
})
test('examples are current and split between model and measurements',()=>{
  for (const key of presets) {
    const p=preset(key)
    assert.deepEqual(JSON.parse(readFileSync(new URL('../examples/'+key+'.json',import.meta.url))),p)
    const {adc}=inspect(p)
    const result=spectrum(p,adc)
    assert.ok(Number.isFinite(result.raw.sinadDb))
    assert.equal(spectrum(p,adc,result.codes).calibrated,undefined)
  }
})
test('matched study totals reconcile for both curvatures',()=>{
  for(const s of study.scenarios) for(const entry of Object.values(s.summary)) {
    assert.equal(Object.values(entry.trim).reduce((a,b)=>a+b,0),study.n)
    assert.equal(entry.before.pass,entry.trim.both+entry.trim.onlyA)
    assert.equal(entry.after.pass,entry.trim.both+entry.trim.onlyB)
  }
})
test('CLI rejects an unknown command and reproduces the example FFT',()=>{
  const run=cmd=>spawnSync(process.execPath,['cli.mjs',cmd,'examples/gradient.json'],{encoding:'utf8',cwd:new URL('../',import.meta.url)})
  assert.equal(run('unknown').status,1)
  assert.equal(JSON.parse(run('fft').stdout).raw.sinadDb.toFixed(3),'51.660')
})
