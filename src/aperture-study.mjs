import { check, compile, ideal, transfer } from './sar.mjs'
import { findEnobDrop, runApertureSweep } from './aperture.mjs'

export const apertureStudyConfig=Object.freeze({
  length:4096,
  sampleRate:2000000,
  amplitude:1900,
  repetitions:7,
  seed:16016001,
  frequencyHz:Object.freeze([25000,100000,250000,450000,700000,900000]),
  jitterSeconds:Object.freeze([0,1e-10,2.5e-10,5e-10,1e-9,2e-9,5e-9,1e-8]),
  comparatorNoiseLsb:Object.freeze([0,.1,.25,.5,1,2,4,8])
})

export function createStudyAdc() {
  const design=ideal(12),deviation=[.52,-.91,.77,-.33,.26,-.68,.44,-.17,.58,-.39,.21,-.47]
  design.caps=design.caps.map((cap,index)=>cap+deviation[index]*.2*Math.sqrt(cap))
  design.dummy=.86
  const adc=compile(design),centers=transfer(adc).centers
  return {design,adc,centers}
}

export function runApertureStudy(supplied={}) {
  check(supplied && typeof supplied==='object','Expected study options')
  check(Object.keys(supplied).every(key=>['length','repetitions','seed'].includes(key)),'Unknown study option')
  const length=supplied.length??apertureStudyConfig.length,repetitions=supplied.repetitions??apertureStudyConfig.repetitions,seed=supplied.seed??apertureStudyConfig.seed
  const {design,adc,centers}=createStudyAdc()
  const base={length,sampleRate:apertureStudyConfig.sampleRate,amplitude:apertureStudyConfig.amplitude,repetitions,seed,centers,window:'rectangular',harmonics:5}
  const frequency=runApertureSweep(adc,{...base,variable:'requestedFrequency',values:[...apertureStudyConfig.frequencyHz],jitterRms:1e-9,comparatorNoiseRms:.25})
  const jitter=runApertureSweep(adc,{...base,variable:'jitterRms',values:[...apertureStudyConfig.jitterSeconds],requestedFrequency:700000,comparatorNoiseRms:.25})
  const comparator=runApertureSweep(adc,{...base,variable:'comparatorNoiseRms',values:[...apertureStudyConfig.comparatorNoiseLsb],requestedFrequency:250000,jitterRms:0})
  const thresholds={
    frequencyRaw:findEnobDrop(frequency.points,{dropBits:.5,reconstruction:'raw'}),
    frequencyCalibrated:findEnobDrop(frequency.points,{dropBits:.5,reconstruction:'calibrated'}),
    jitterRaw:findEnobDrop(jitter.points,{dropBits:.5,reconstruction:'raw'}),
    jitterCalibrated:findEnobDrop(jitter.points,{dropBits:.5,reconstruction:'calibrated'}),
    comparatorRaw:findEnobDrop(comparator.points,{dropBits:.5,reconstruction:'raw'}),
    comparatorCalibrated:findEnobDrop(comparator.points,{dropBits:.5,reconstruction:'calibrated'})
  }
  return {schema:'bitforge-aperture-study-v1',createdBy:'deterministic-simulation',config:{length,sampleRate:base.sampleRate,amplitude:base.amplitude,repetitions,seed},design,frequency,jitter,comparator,thresholds}
}
