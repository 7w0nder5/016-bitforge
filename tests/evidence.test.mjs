import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { compareEvidence, inspectEvidence } from '../src/evidence.mjs'

const conditions={subject:'documented 3-bit SAR ADC run',quantity:'dnl',unit:'LSB',bits:3,
  sampleRateHz:1000000,stimulus:'coherent sine code-density',stimulusFrequencyHz:1000,sampleCount:800000}
const measured={format:'bitforge.evidence.v1',kind:'public-hardware-measurement',
  source:{location:'https://data.example.invalid/run.json',sha256:'1'.repeat(64),license:'CC-BY-4.0',
    authorizationUrl:'https://creativecommons.org/licenses/by/4.0/',retrieved:'2026-12-25'},
  conditions,values:[{code:3,value:.25},{code:1,value:.5},{code:0,value:-.25}]}
const simulated={format:'bitforge.evidence.v1',kind:'simulation',
  source:{location:'examples/ideal.json',sha256:'2'.repeat(64),license:'repository-code',authorizationUrl:null,retrieved:'2026-12-25'},
  conditions:{...conditions},values:[{code:3,value:.5},{code:0,value:0},{code:1,value:.25}]}

test('matched evidence reports signed, absolute and relative error without hiding sparse codes',()=>{
  const report=compareEvidence(measured,simulated)
  assert.equal(report.convention,'simulated-minus-measured')
  assert.equal(report.metrics.count,3)
  assert.equal(report.metrics.meanError,1/12)
  assert.equal(report.metrics.meanAbsoluteError,.25)
  assert.equal(report.metrics.rmse,.25)
  assert.equal(report.metrics.maxAbsolute,.25)
  assert.equal(report.metrics.maxCode,0)
  assert.ok(Math.abs(report.metrics.relativeRmse-1/Math.sqrt(2))<1e-15)
})

test('measurement provenance and exact acquisition conditions are mandatory',()=>{
  assert.throws(()=>inspectEvidence({...measured,source:{...measured.source,license:'unknown'}}),/license/)
  assert.throws(()=>inspectEvidence({...measured,source:{...measured.source,authorizationUrl:null}}),/authorization URL/)
  assert.throws(()=>inspectEvidence({...measured,source:{...measured.source,retrieved:'2026-02-30'}}),/real YYYY-MM-DD/)
  assert.throws(()=>compareEvidence(measured,{...simulated,conditions:{...conditions,sampleRateHz:500000}}),/sampleRateHz/)
  assert.throws(()=>compareEvidence(measured,{...simulated,values:[...simulated.values,{code:2,value:0}]}),/code sets/)
})

test('CLI reads two independent records and emits the same report',()=>{
  const dir=mkdtempSync(join(tmpdir(),'bitforge-evidence-'))
  const a=join(dir,'measured.json'), b=join(dir,'simulated.json')
  writeFileSync(a,JSON.stringify(measured))
  writeFileSync(b,JSON.stringify(simulated))
  const run=spawnSync(process.execPath,['tools/compare-evidence.mjs',a,b],{cwd:new URL('../',import.meta.url),encoding:'utf8'})
  assert.equal(run.status,0,run.stderr)
  assert.deepEqual(JSON.parse(run.stdout),compareEvidence(measured,simulated))
})

test('public survey verifier rejects an unpinned workbook before parsing it',()=>{
  const dir=mkdtempSync(join(tmpdir(),'bitforge-survey-'))
  const a=join(dir,'survey.xlsx'), b=join(dir,'LICENSE')
  writeFileSync(a,'not the pinned workbook')
  writeFileSync(b,'not the pinned license')
  const run=spawnSync('python',['tools/adc-survey.py',a,b],{cwd:new URL('../',import.meta.url),encoding:'utf8'})
  assert.notEqual(run.status,0)
  assert.match(run.stderr,/Workbook SHA-256 mismatch/)
})
