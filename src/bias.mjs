import { preset } from './project.mjs'
import { fabricate, score, bound } from './silicon.mjs'
import { transfer, convert } from './sar.mjs'
import { probeTrim, probeEdges, assess, verdict } from './probe.mjs'
import { refine } from './refine.mjs'

// Reproduce the first mirrored false pass after targeted measurements.
// Freeze one record before varying the declared bound.
export function biasCapture() {
  const p=preset('recover'), index=104
  p.die.seed=2616001+index
  p.test.seed=16000001+index*256
  const {choice}=probeTrim(p.die,{...p.probe,seed:p.test.seed,record:false,audit:false})
  p.die.trim.splice(0,2,choice.x,choice.y)
  const {adc}=fabricate(p.die)
  const bias=1/8
  const read=x=>convert(adc,x+bias)
  const {fraction,epsilon,limit}=p.probe
  const scan=probeEdges(adc.size,read,fraction,epsilon,true)
  const extra=refine(scan,read,limit,7,epsilon,8,true)
  const log={codes:scan.log.codes.concat(extra.capture.codes),inputs:scan.log.inputs.concat(extra.capture.inputs)}
  return {project:p,bias,actual:score(transfer(adc)),coarse:scan.calls,extra:extra.probes,log}
}

export function biasReplay(capture,epsilon) {
  bound(epsilon,0,1,'Reference bound')
  const {project,log,actual,bias}=capture
  const {lower,upper}=assess(2**project.die.bits,log.codes,log.inputs,epsilon)
  return {epsilon,lower,upper,decision:verdict({lower,upper},project.probe.limit),
    assumption:epsilon>=bias,covered:lower<=actual && actual<=upper}
}
