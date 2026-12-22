import { readFileSync } from 'node:fs'
import { inspect, train } from '../src/project.mjs'
import { createFixed, correctCodes, compareFixed } from '../src/fixed.mjs'

const [file,mode='report']=process.argv.slice(2)
if (!file || !['report','parameters','memory'].includes(mode)) throw Error('Use node tools/fixed.mjs PROJECT.json [report|parameters|memory]')
const project=JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''))
const device=inspect(project), learned=train(device.adc,(project.test.seed+1)>>>0)
const fixed=createFixed(device.adc.bits,learned.coefficients)
if (mode==='parameters') process.stdout.write(fixed.verilogParameters+'\n')
else if (mode==='memory') process.stdout.write(fixed.memoryText)
else {
  const all=correctCodes(Uint16Array.from({length:fixed.size},(_,code)=>code),fixed)
  const report={format:fixed.format,bits:fixed.bits,size:fixed.size,
    outputFractionBits:fixed.outputFractionBits,coefficientFractionBits:fixed.coefficientFractionBits,
    coefficientWidth:fixed.coefficientWidth,outputWidth:fixed.outputWidth,
    coefficients:Array.from(learned.coefficients),quantized:Array.from(fixed.quantized),
    peakCoefficientError:fixed.peakCoefficientError,verilogParameters:fixed.verilogParameters,
    memoryText:fixed.memoryText,words:Array.from(all.words),saturated:Array.from(all.saturated),
    comparison:compareFixed(learned.coefficients,fixed)}
  process.stdout.write(JSON.stringify(report,null,2)+'\n')
}
