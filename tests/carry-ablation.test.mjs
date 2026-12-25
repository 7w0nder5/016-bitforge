import assert from 'node:assert/strict'
import test from 'node:test'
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
