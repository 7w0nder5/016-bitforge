import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { carryAttribution, carryBudget, fitCarryTable } from '../src/carry-budget.mjs'
import { carryReport } from '../src/carry.mjs'
import { pico } from '../src/pico.mjs'

test('predict unseen Pico code regions without selecting a carry on the test fold', () => {
  const full = carryReport(pico)
  const rows = []
  let remaining = 0, residual = 0, held = 0, elsewhere = 0
  for (let fold = 0; fold < 4; fold++) {
    const trained = []
    for (const group of pico.groups) {
      const out = group.quarters[fold]
      const count = group.count - out.count
      if (count === 0) continue
      const prediction = (group.sum - out.sum) / count
      trained.push({ bit: group.bit, out, prediction })
    }
    // Choose the largest mean on training codes alone, prior to scoring.
    const peak = trained.reduce((a,b) => Math.abs(a.prediction) > Math.abs(b.prediction) ? a : b)
    let selected = 0
    for (const row of trained) {
      const { out, prediction } = row
      const error = Math.max(0, out.squares - 2*prediction*out.sum + out.count*prediction**2)
      if (row === peak) selected += error
      else {
        selected += out.squares
        remaining += out.squares
        residual += error
        elsewhere += out.count
      }
      held += out.count
    }
    rows.push({ quarter: fold+1, bit: peak.bit, n: peak.out.count, selected })
  }
  const oneGroupRms = Math.sqrt(rows.reduce((s,r) => s + r.selected, 0) / held)
  const otherZero = Math.sqrt(remaining / elsewhere), otherGroups = Math.sqrt(residual / elsewhere)
  console.table(rows)
  console.log({ held, ideal: full.zero, oneGroupRms, allGroups: full.rms, elsewhere, otherZero, otherGroups })
  assert.equal(held, full.held)
  assert.equal(held, 4092)
  assert.ok(Math.abs(full.rms - pico.checkRms) < 1e-12)
  assert.ok(rows.every(r => r.bit === 9 && r.n === 1))
  assert.ok(full.rms < oneGroupRms && oneGroupRms < full.zero)
  assert.ok(otherGroups < otherZero)
})

test('attribute held-out improvement without refitting on the scored quarter',()=>{
  const report=carryAttribution(pico)
  const full=carryReport(pico)
  assert.equal(report.held,4092)
  assert.ok(Math.abs(report.baselineRms-full.zero)<1e-15)
  assert.ok(Math.abs(report.modelRms-full.rms)<1e-15)
  assert.ok(Math.abs(report.rows.reduce((sum,row)=>sum+row.gainSse,0)-report.totalGainSse)<1e-12)
  assert.equal(report.rows[0].bit,9)
  assert.equal(report.rows[0].count,4)
  assert.ok(report.rows.some(row=>row.bit!==9 && row.gainSse>0))
  assert.ok(report.rows.find(row=>row.bit===9).withoutRms>report.modelRms)
  const run=spawnSync(process.execPath,['cli.mjs','pico-ablation'],{encoding:'utf8'})
  assert.equal(run.status,0,run.stderr)
  assert.deepEqual(JSON.parse(run.stdout),report)
})

test('held values do not choose the sparse table, even at the rounding boundary',()=>{
  for(let fold=0;fold<4;fold++) {
    const table=fitCarryTable(pico,fold,2,8)
    assert.deepEqual(table.map(t=>t.bit),[9,3])
    const perturbed=structuredClone(pico)
    for(const group of perturbed.groups) {
      group.quarters[fold].sum+=1e9
      group.sum+=1e9
    }
    assert.deepEqual(fitCarryTable(perturbed,fold,2,8),table)
  }
})

test('quantized carry budgets report separate slot and precision limits',()=>{
  const raw=carryBudget(pico,0,8)
  assert.equal(raw.held,4092)
  assert.ok(Math.abs(raw.rms-carryReport(pico).zero)<1e-12)
  const rows=JSON.parse(spawnSync(process.execPath,['cli.mjs','pico-budget'],{encoding:'utf8'}).stdout)
  assert.equal(rows.length,18)
  for(const row of rows) {
    assert.equal(row.held,raw.held)
    for(const fold of row.folds) {
      assert.ok(fold.table.length<=row.slots)
      assert.ok(fold.table.every(t=>t.code>=-16*2**row.fractionalBits && t.code<16*2**row.fractionalBits))
    }
  }
  assert.equal(carryBudget(pico,8,8).rms.toFixed(5),'0.05155')
  assert.equal(carryBudget(pico,12,4).rms.toFixed(5),'0.04304')
  assert.throws(()=>fitCarryTable(pico,0,13,8),/slot/)
  assert.throws(()=>fitCarryTable(pico,0,1,-1),/precision/)
})
