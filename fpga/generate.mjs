import { readFileSync, writeFileSync } from 'node:fs'
import { inspect, train } from '../src/project.mjs'
import { createFixed, correctCode } from '../src/fixed.mjs'

const project = JSON.parse(readFileSync(new URL('../examples/gradient.json', import.meta.url)))
const { adc } = inspect(project)
const fit = train(adc, (project.test.seed + 1) >>> 0)
const fixed = createFixed(adc.bits, fit.coefficients)
if (fixed.size !== 1024 || fixed.outputWidth !== 16) throw Error('Expected 10-bit gradient preset, Q10.6')
writeFileSync('weights.vh', fixed.verilogParameters + '\n')
const frame = Buffer.alloc(8 + fixed.size * 4)
frame.write('BF16v001')
let clipped = 0
for (let code = 0; code < fixed.size; code++) {
  const { word, saturated } = correctCode(code, fixed)
  clipped += Number(saturated)
  frame.writeUInt32BE((code << 17) | (Number(saturated) << 16) | word, 8 + code * 4)
}
writeFileSync('expected.bin', frame)
console.log({ codes: fixed.size, clipped })
