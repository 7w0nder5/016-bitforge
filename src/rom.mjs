import { check } from './sar.mjs'

export function encodeRom(lut) {
  const bits=Math.log2(lut.length)
  check(Number.isInteger(bits) && bits>=3 && bits<=14,'Invalid LUT size')
  const max=64*lut.length-1
  const rows=[]
  let saturated=0,peak=0
  for (const value of lut) {
    check(Number.isFinite(value),'Invalid ROM value')
    const rounded=Math.round(64*value)
    const word=Math.max(0,Math.min(max,rounded))
    saturated+=Number(word!==rounded)
    peak=Math.max(peak,Math.abs(word/64-value))
    rows.push(word.toString(16).padStart(Math.ceil((bits+6)/4),'0'))
  }
  return {text:rows.join('\n')+'\n',bits,saturated,peak}
}
