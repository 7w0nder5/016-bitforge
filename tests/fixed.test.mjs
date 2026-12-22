import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inspect, train } from '../src/project.mjs'
import { createFixed, correctCode, correctCodes, compareFixed } from '../src/fixed.mjs'

test('project bit coefficients map to the fixed weighted equation', () => {
  const project=JSON.parse(readFileSync(new URL('../examples/gradient.json',import.meta.url)))
  const device=inspect(project), learned=train(device.adc,(project.test.seed+1)>>>0)
  const fixed=createFixed(device.adc.bits,learned.coefficients)
  const comparison=compareFixed(learned.coefficients,fixed)
  assert.equal(fixed.format,'bitforge.fixed.v1')
  assert.equal(comparison.codes,1024)
  assert.equal(comparison.romStorageBits,16384)
  assert.equal(comparison.weightedStorageBits,264)
  assert.ok(comparison.storageReduction>62)
  assert.ok(comparison.fixedPeak<.0082)
  assert.ok(comparison.fixedRms<.0046)
  assert.equal(comparison.fixedSaturated,0)
})

test('all supported resolutions agree with an independent integer equation', () => {
  for (let bits=3;bits<=14;bits++) {
    const coefficients=Array.from({length:bits+1},(_,i)=>(i-3.25)/37)
    const fixed=createFixed(bits,coefficients)
    const codes=Uint16Array.from([0,1,2**(bits-1)-1,2**(bits-1),2**bits-2,2**bits-1])
    const batch=correctCodes(codes,fixed)
    for (let k=0;k<codes.length;k++) {
      const code=codes[k], scale=2**fixed.coefficientFractionBits
      let accumulator=code*scale+scale/2+fixed.quantized[0]
      for (let i=0;i<bits;i++) accumulator+=(code&(2**bits>>(i+1))) ? fixed.quantized[i+1] : -fixed.quantized[i+1]
      const rounded=Math.floor((accumulator+2**(fixed.coefficientFractionBits-fixed.outputFractionBits-1))/2**(fixed.coefficientFractionBits-fixed.outputFractionBits))
      const expected=Math.max(0,Math.min(2**fixed.outputWidth-1,rounded))
      assert.equal(batch.words[k],expected)
      assert.equal(batch.saturated[k],Number(expected!==rounded))
    }
  }
})

test('rounding is ties-to-positive-infinity and both rails saturate', () => {
  const upper=createFixed(3,[20,0,0,0],{outputFractionBits:2,coefficientFractionBits:3,coefficientWidth:16})
  const lower=createFixed(3,[-20,0,0,0],{outputFractionBits:2,coefficientFractionBits:3,coefficientWidth:16})
  assert.deepEqual(correctCode(7,upper),{word:31,value:7.75,saturated:true,accumulator:220,rounded:110})
  assert.deepEqual(correctCode(0,lower),{word:0,value:0,saturated:true,accumulator:-156,rounded:-78})
  const tie=createFixed(3,[.125,0,0,0],{outputFractionBits:2,coefficientFractionBits:3,coefficientWidth:8})
  assert.equal(correctCode(1,tie).word,7)
})

test('Verilog parameters and signed coefficient memory are deterministic', () => {
  const fixed=createFixed(3,[-.25,.5,-.75,1])
  assert.match(fixed.verilogParameters,/\.BITS\(3\)/)
  assert.match(fixed.verilogParameters,/\.C0\(-24'sd1024\)/)
  assert.match(fixed.verilogParameters,/\.C14\(24'sd0\)/)
  assert.deepEqual(fixed.memoryText.trim().split('\n'),['fffc00','000800','fff400','001000'])
  assert.equal(fixed.peakCoefficientError,0)
})

test('fixed contracts reject width, count, code and range errors', () => {
  assert.throws(()=>createFixed(2,[0,0,0]),/resolution/)
  assert.throws(()=>createFixed(3,[0,0]),/one offset/)
  assert.throws(()=>createFixed(3,[0,0,0,0],{outputFractionBits:7,coefficientFractionBits:6}),/coefficient fractional width/)
  assert.throws(()=>createFixed(3,[100,0,0,0],{coefficientWidth:8}),/signed word width/)
  const fixed=createFixed(3,[0,0,0,0])
  assert.throws(()=>correctCode(8,fixed),/code/)
  assert.throws(()=>createFixed(3,[0,0,0,0],{extra:1}),/Unknown/)
})
