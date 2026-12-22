import { writeFileSync } from 'node:fs'
import { preset, presets, inspect, train, csv } from '../src/project.mjs'
import { histogram, spectrum, exportHistogram } from '../src/lab.mjs'
import { refineReport } from '../src/experiments.mjs'
const save=(file,data)=>writeFileSync(new URL('../examples/'+file,import.meta.url),data)
for (const id of presets) save(id+'.json',JSON.stringify(preset(id),null,2)+'\n')
const p=preset(),{adc}=inspect(p)
save('counts.csv',exportHistogram(histogram(p,adc)))
save('codes.csv',csv(['code'],[spectrum(p,adc).codes]))
const fit=train(adc,p.test.seed+1)
save('pairs.csv',csv(['code','inputLsb'],[fit.codes,fit.inputs]))
const {capture}=refineReport(preset('recover'))
save('answers.csv',csv(['code','inputLsb'],[capture.codes,capture.inputs]))
