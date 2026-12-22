import { check } from './sar.mjs'

function integer(value,low,high,name) {
  check(Number.isSafeInteger(value) && value>=low && value<=high,'Invalid '+name)
}

function exact(options) {
  check(options && typeof options==='object' && !Array.isArray(options),'Expected fixed-point options')
  check(Object.keys(options).every(key=>['outputFractionBits','coefficientFractionBits','coefficientWidth'].includes(key)),'Unknown fixed-point option')
}

function roundPositive(value) {
  return Math.floor(value+.5)
}

function roundShift(value,bits) {
  return bits ? Math.floor((value+2**(bits-1))/2**bits) : value
}

function signedLiteral(width,value) {
  return value<0 ? `-${width}'sd${-value}` : `${width}'sd${value}`
}

function hexWord(width,value) {
  const modulus=1n<<BigInt(width)
  const word=value<0 ? modulus+BigInt(value) : BigInt(value)
  return word.toString(16).padStart(Math.ceil(width/4),'0')
}

export function createFixed(bits, coefficients, options = {}) {
  exact(options)
  integer(bits,3,14,'resolution')
  check(coefficients && coefficients.length===bits+1,'Expected one offset and one coefficient per bit')
  const outputFractionBits=options.outputFractionBits ?? 6
  const coefficientFractionBits=options.coefficientFractionBits ?? 12
  const coefficientWidth=options.coefficientWidth ?? 24
  integer(outputFractionBits,1,12,'output fractional width')
  integer(coefficientFractionBits,outputFractionBits,24,'coefficient fractional width')
  integer(coefficientWidth,8,32,'coefficient word width')
  const scale=2**coefficientFractionBits
  const minimum=-(2**(coefficientWidth-1)), maximum=2**(coefficientWidth-1)-1
  const quantized=new Int32Array(bits+1), sourceCoefficients=new Float64Array(bits+1)
  let peakCoefficientError=0
  for (let i=0;i<=bits;i++) {
    const value=coefficients[i]
    check(Number.isFinite(value),'Coefficient must be finite')
    const word=roundPositive(value*scale)
    check(word>=minimum && word<=maximum,'Coefficient exceeds signed word width')
    quantized[i]=word
    sourceCoefficients[i]=value
    peakCoefficientError=Math.max(peakCoefficientError,Math.abs(word/scale-value))
  }
  const params=[`.BITS(${bits})`,`.OUT_FRAC(${outputFractionBits})`,
    `.COEFF_FRAC(${coefficientFractionBits})`,`.COEFF_WIDTH(${coefficientWidth})`]
  for (let i=0;i<15;i++) params.push(`.C${i}(${signedLiteral(coefficientWidth,quantized[i]??0)})`)
  const verilogParameters='#(\n  '+params.join(',\n  ')+'\n)'
  const memoryText=Array.from(quantized,value=>hexWord(coefficientWidth,value)).join('\n')+'\n'
  return {format:'bitforge.fixed.v1',bits,size:2**bits,outputFractionBits,
    coefficientFractionBits,coefficientWidth,outputWidth:bits+outputFractionBits,
    quantized,sourceCoefficients,peakCoefficientError,verilogParameters,memoryText}
}

function checkedFixed(fixed) {
  check(fixed && fixed.format==='bitforge.fixed.v1','Expected bitforge.fixed.v1')
  integer(fixed.bits,3,14,'resolution')
  check(fixed.quantized && fixed.quantized.length===fixed.bits+1,'Invalid quantized coefficients')
  return fixed
}

export function correctCode(code, fixed) {
  checkedFixed(fixed)
  integer(code,0,fixed.size-1,'code')
  const scale=2**fixed.coefficientFractionBits
  let accumulator=code*scale+scale/2+fixed.quantized[0]
  for (let i=0;i<fixed.bits;i++) {
    const coefficient=fixed.quantized[i+1]
    accumulator+=(code & (fixed.size>>(i+1))) ? coefficient : -coefficient
  }
  check(Number.isSafeInteger(accumulator),'Fixed-point accumulator overflow')
  const rounded=roundShift(accumulator,fixed.coefficientFractionBits-fixed.outputFractionBits)
  const maximum=2**fixed.outputWidth-1
  const word=Math.max(0,Math.min(maximum,rounded))
  return {word,value:word/2**fixed.outputFractionBits,saturated:word!==rounded,accumulator,rounded}
}

export function correctCodes(codes, fixed) {
  checkedFixed(fixed)
  check(codes && Number.isSafeInteger(codes.length),'Expected digital codes')
  const words=new Uint32Array(codes.length), saturated=new Uint8Array(codes.length)
  for (let i=0;i<codes.length;i++) {
    const result=correctCode(codes[i],fixed)
    words[i]=result.word
    saturated[i]=Number(result.saturated)
  }
  return {words,saturated}
}

function floatValue(code,coefficients,bits) {
  let value=code+.5+coefficients[0]
  const size=2**bits
  for (let i=0;i<bits;i++) value+=(code & (size>>(i+1))) ? coefficients[i+1] : -coefficients[i+1]
  return value
}

export function compareFixed(coefficients, fixed) {
  checkedFixed(fixed)
  check(coefficients && coefficients.length===fixed.bits+1,'Coefficient count does not match fixed contract')
  const outputScale=2**fixed.outputFractionBits, maximum=2**fixed.outputWidth-1
  let fixedSquare=0,romSquare=0,fixedPeak=0,romPeak=0,disagreements=0,fixedSaturated=0,romSaturated=0
  for (let code=0;code<fixed.size;code++) {
    const reference=floatValue(code,coefficients,fixed.bits)
    check(Number.isFinite(reference),'Coefficient must be finite')
    const fixedResult=correctCode(code,fixed)
    const romRounded=roundPositive(reference*outputScale)
    const romWord=Math.max(0,Math.min(maximum,romRounded))
    const fixedError=fixedResult.value-reference, romError=romWord/outputScale-reference
    fixedSquare+=fixedError*fixedError
    romSquare+=romError*romError
    fixedPeak=Math.max(fixedPeak,Math.abs(fixedError))
    romPeak=Math.max(romPeak,Math.abs(romError))
    disagreements+=Number(fixedResult.word!==romWord)
    fixedSaturated+=Number(fixedResult.saturated)
    romSaturated+=Number(romWord!==romRounded)
  }
  const romStorageBits=fixed.size*fixed.outputWidth
  const weightedStorageBits=(fixed.bits+1)*fixed.coefficientWidth
  return {codes:fixed.size,fixedRms:Math.sqrt(fixedSquare/fixed.size),fixedPeak,
    romRms:Math.sqrt(romSquare/fixed.size),romPeak,disagreements,fixedSaturated,romSaturated,
    romStorageBits,weightedStorageBits,storageReduction:romStorageBits/weightedStorageBits,
    signedTerms:fixed.bits+1}
}
