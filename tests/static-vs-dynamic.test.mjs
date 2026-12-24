import test from 'node:test'
import assert from 'node:assert/strict'
import { preset, inspect } from '../src/project.mjs'
import { spectrum } from '../src/lab.mjs'

test('check the static transfer independently of sine-wave calibration', () => {
  const p = preset()
  const device = inspect(p)
  const { edges } = device.static
  const missing = []
  for (let code = 0; code + 1 < edges.length; code++) {
    if (edges[code] === edges[code + 1]) missing.push(code)
  }
  const { raw, calibrated, codes } = spectrum(p, device.adc)
  const observed = new Set(codes)
  const unseen = device.adc.size - observed.size
  console.log({ samples: codes.length, unseen, missing,
    rawEnob: raw.enobBits, calibratedEnob: calibrated.enobBits })
  assert.deepEqual(missing, [255, 508, 509, 510, 511, 767])
  assert.ok(missing.every(code => !observed.has(code)))
  assert.ok(unseen > missing.length)
  assert.ok(calibrated.enobBits > raw.enobBits + 1.5)
})
