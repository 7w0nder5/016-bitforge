import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { preset, inspect, train } from '../src/project.mjs'
import { convert, rng } from '../src/sar.mjs'
import { encodeRom } from '../src/rom.mjs'
import { createFixed, correctCode } from '../src/fixed.mjs'

const [source,out]=process.argv.slice(2)
if(!source || !out) throw Error('node tools/vectors.mjs BITS_OR_PROJECT NEW_DIRECTORY')
const automatic=/^([3-9]|1[0-4])$/.test(source)
const project=automatic?preset('gradient'):JSON.parse(readFileSync(source,'utf8').replace(/^\uFEFF/,''))
if(automatic) {
  const bits=Number(source)
  Object.assign(project.die,{bits,trim:Array(bits).fill(0),memory:.00025,offset:.08})
}
const {adc}=inspect(project)
const {size,bits}=adc
const fit=train(adc,(project.test.seed+1)>>>0)
const fixed=createFixed(bits,fit.coefficients)
const hex=v=>v.toString(16)
const fixedWords=Array.from({length:size},(_,code)=>{
  const r=correctCode(code,fixed)
  return hex(r.word+r.saturated*64*size)
})
const random=rng(2316)
const pairs=Array.from({length:512},(_,i)=>{
  const vin=i===0 ? size*.49834 : i===1?0:i===2?size:random.uniform()*size
  return vin+' '+convert(adc,vin)
})
mkdirSync(out)
function save(file,data) { writeFileSync(join(out,file),data+'\n') }
save('params.vh',fixed.verilogParameters)
save('centers.mem',encodeRom(fit.lut).text.trimEnd())
save('weighted.mem',fixedWords.join('\n'))
save('device.txt',[adc.offset,adc.memory,...adc.weights].join('\n'))
save('analog.txt',pairs.join('\n'))
save('project.json',JSON.stringify(project,null,2))
