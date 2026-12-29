import { readFileSync } from 'node:fs'
import { check, convert } from './src/sar.mjs'
import { stats, tune, bound } from './src/silicon.mjs'
import { inspect, readCsv, csv } from './src/project.mjs'
import { histogram, calibration, crossValidate, spectrum, exportStatic, exportHistogram, exportSpectrum } from './src/lab.mjs'
import { phaseDefaults, phaseStudy, triggerStudy, clockStudy } from './src/phases.mjs'
import { study } from './src/study.mjs'
import { encodeRom } from './src/rom.mjs'
import { carryAttribution, carryBudget } from './src/carry-budget.mjs'
import { carryGroups, carryReport } from './src/carry.mjs'
import { pico } from './src/pico.mjs'
import { circuit, rcDefaults } from './src/rc.mjs'
import { biasCapture, biasReplay } from './src/bias.mjs'
import { combineReadings, requestsCsv, envelopeCsv } from './src/bench.mjs'
import { measure, replay, compactProbe, limitsCsv, verificationCsv, sweepTest, refineReport, refinedCsv } from './src/experiments.mjs'

const usage = `BitForge 1.0 · node cli.mjs COMMAND PROJECT.json [ARG]
  summary       capacitor weights and static error
  trace LSB     trial voltages and bit decisions
  rc [JSON]     coupled switched-capacitor step response and edge shifts
  tune          write a new two-bank tuned project to stdout
  grid          enumerate two-bank trim settings
  static-csv    exact code widths and errors
  counts-csv    simulated histogram
  density [CSV] simulated or imported code,count
  phases [N C DEG] coherent sine, N samples and C cycles starting at DEG degrees
  triggers [N C DEG R] compare R fixed-tone captures (1–32) with three trigger schedules
  clocks N C DEG R PPM NS compare free-running and rephased records under bounded errors
  calibrate     compare reconstruction errors on a separate record
  pairs-csv     reference pairs for bit fitting
  fit CSV       split code,inputLsb into fit and holdout halves
  rom [CSV]     six fractional bits, one hexadecimal word per line
  codes-csv     simulated sine record
  fft [CSV]     dynamic metrics on simulated or imported code
  bins-csv [CSV] spectrum
  probe [CSV]   select trim and verify, or assess external code,inputLsb
  probe-csv     export independent verification capture
  refine        adaptive verification of the frozen trim
  refine-csv    combined coarse and focused capture
  bounds-csv [CSV] per-code bounds on thresholds, DNL and INL
  envelope-csv [CSV] best simultaneous fit to the closed bounds
  plan-csv CSV   next set of test voltages for one fixed trim
  merge-csv CSV ANSWERS  validate and append a batch of code,inputLsb
  sweep [axis]  jitterRms, comparatorNoiseRms or requestedFrequency
  carry [CSV]   carry groups from exact DNL or measured counts
  pico          published Pico carry-group replay (no project argument)
  pico-budget   fixed-point prediction with a limited table (no project argument)
  pico-ablation cross-validated carry-class attribution (no project argument)
  bias          fixed reference bias and declared bounds (no project argument)
  bias-csv      export the biased capture (no project argument)
  study         built-in matched study (no project argument)`
const read=file=>readFileSync(file,'utf8').replace(/^\uFEFF/,'')
const metrics=({frequencyHz,magnitudeDbc,...rest})=>rest
function run(args) {
  const [cmd,file,arg]=args
  if (!cmd || cmd==='--help') return usage+'\n'
  if (cmd==='study' && args.length===1) return study
  if (cmd==='pico' && args.length===1) return carryReport(pico)
  if (cmd==='pico-budget' && args.length===1) {
    return [4,8,12].flatMap(bits=>[0,1,2,4,8,12].map(slots=>carryBudget(pico,slots,bits)))
  }
  if (cmd==='pico-ablation' && args.length===1) return carryAttribution(pico)
  if (['bias','bias-csv'].includes(cmd) && args.length===1) {
    const capture=biasCapture()
    const {log,...settings}=capture
    if(cmd==='bias-csv') return csv(['code','inputLsb'],[log.codes,log.inputs])
    return {...settings,replays:[0,1/64,1/32,1/16,1/8,1/4].map(e=>biasReplay(capture,e))}
  }
  if (cmd==='phases') {
    check(file && (args.length===2 || args.length===5 && args.slice(2).every(v=>v.trim())),usage)
    const project=JSON.parse(read(file)),{adc}=inspect(project)
    const plan=args.length===2?phaseDefaults:{samples:+arg,cycles:+args[3],phaseDeg:+args[4]}
    return {project,result:phaseStudy(adc,project.test,plan)}
  }
  if (cmd==='triggers'||cmd==='clocks') {
    check(file && (cmd==='triggers' && args.length===2 || args.length===(cmd==='triggers'?6:8) &&
      args.slice(2).every((v,i)=>i===2||i>=4?/^\d+(?:\.\d+)?$/.test(v):/^\d+$/.test(v))),usage)
    const project=JSON.parse(read(file)),{adc}=inspect(project)
    const plan=args.length===2?phaseDefaults:{samples:+arg,cycles:+args[3],phaseDeg:+args[4]}
    const records=args.length===2?4:+args[5]
    if(cmd==='clocks') return {project,result:clockStudy(adc,project.test,plan,records,project.fft.sampleRate,
      {ppm:+args[6],triggerNs:+args[7]})}
    return {project,result:triggerStudy(adc,project.test,plan,records)}
  }
  check(file && (cmd==='merge-csv'?args.length===4:args.length<=3),usage)
  if (cmd==='plan-csv') check(arg,usage)
  if (!['trace','rc','density','fit','fft','bins-csv','rom','probe','bounds-csv','envelope-csv','plan-csv','merge-csv','sweep','carry'].includes(cmd)) check(args.length===2,usage)
  const p=JSON.parse(read(file))
  const d=inspect(p), {adc}=d
  const parse=header=>readCsv(read(arg),header,adc.size)
  switch (cmd) {
    case 'rc': {
      const options=arg?JSON.parse(read(arg)):{input:adc.size*.49834,settings:rcDefaults}
      check(options && Object.keys(options).length===2 && options.settings && Number.isFinite(options.input),'Expected input and settings')
      const net=circuit(p,options.settings)
      const {edges,error,...summary}=net.linearity()
      return {project:p,network:net,trace:net.trace(options.input),summary,edges:Array.from(edges),error:Array.from(error)}
    }
    case 'carry': return carryReport(carryGroups(arg?histogram(p,adc,parse('code,count').values).dnl:d.static.dnl))
    case 'sweep': return sweepTest(p,adc,arg)
    case 'probe-csv': return verificationCsv(measure(p))
    case 'refine': return refineReport(p)
    case 'refine-csv': return refinedCsv(p)
    case 'merge-csv': {
      const combined=combineReadings(p,parse('code,inputLsb'),readCsv(read(args[3]),'code,inputLsb',adc.size))
      return csv(['code','inputLsb'],[combined.codes,combined.values])
    }
    case 'envelope-csv':
    case 'plan-csv':
    case 'bounds-csv':
    case 'probe': {
      const r=arg?replay(p,parse('code,inputLsb')):measure(p)
      if (cmd==='envelope-csv') return envelopeCsv(r)
      if (cmd==='plan-csv') return requestsCsv(p,r)
      return cmd==='probe'?{project:p,result:compactProbe(r)}:limitsCsv(r)
    }
    case 'summary': return {adc,...stats(d.static)}
    case 'trace': {
      check(arg && arg.trim(),'Specify input in ideal LSB')
      const trace=[], input=bound(Number(arg),0,adc.size,'Input')
      return {input,code:convert(adc,input,trace),trace}
    }
    case 'tune': return {...p,die:{...p.die,trim:tune(p.die).best.trim}}
    case 'grid': return tune(p.die)
    case 'static-csv': return exportStatic(d.static)
    case 'counts-csv': return exportHistogram(histogram(p,adc))
    case 'density': {
      const h=histogram(p,adc,arg?parse('code,count').values:null)
      const {kind,samples,peakDnl,peakInl,zeroHits,zeroHitUpperProbability}=h
      return {kind,stimulus:h.stimulus,samples,peakDnl,peakInl,zeroHits,zeroHitUpperProbability,
        sampling:arg?'unverified-import':'independent-simulation',requiresIndependentDraws:true,
        confidence:h.confidence,perCodeRisk:h.perCodeRisk,familyZeroHits:h.familyZeroHits,coverageSamples:h.coverageSamples}
    }
    case 'calibrate':
    case 'pairs-csv': {
      const {learned,...result}=calibration(p,d,histogram(p,adc))
      if (cmd==='pairs-csv') return csv(['code','inputLsb'],[learned.codes,learned.inputs])
      return {...result,coefficients:learned.coefficients,reversals:learned.reversals}
    }
    case 'rom':
    case 'fit': {
      if (cmd==='rom' && !arg) return encodeRom(calibration(p,d,histogram(p,adc)).learned.lut).text
      check(arg,'Specify pairs CSV')
      const {codes,values}=parse('code,inputLsb')
      const fit=crossValidate(adc,codes,values)
      if (cmd==='rom') return encodeRom(fit.lut).text
      return {...fit,lut:Array.from(fit.lut)}
    }
    case 'fft':
    case 'bins-csv':
    case 'codes-csv': {
      const s=spectrum(p,adc,arg?parse('code').codes:null)
      if (cmd==='bins-csv') return exportSpectrum(s)
      if (cmd==='codes-csv') return csv(['code'],[s.codes])
      return {raw:metrics(s.raw),calibrated:s.calibrated && metrics(s.calibrated)}
    }
    default: throw Error(usage)
  }
}
try {
  const output=run(process.argv.slice(2))
  process.stdout.write(typeof output==='string'?output:JSON.stringify(output,(_,v)=>typeof v==='number'&&!Number.isFinite(v)?String(v):v,2)+'\n')
} catch(e) {
  console.error(e.message)
  process.exitCode=1
}
