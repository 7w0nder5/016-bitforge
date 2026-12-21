import { readFileSync } from 'node:fs'
import { check, convert } from './src/sar.mjs'
import { stats, tune, bound } from './src/silicon.mjs'
import { inspect, readCsv, csv } from './src/project.mjs'
import { histogram, calibration, crossValidate, spectrum, exportStatic, exportHistogram, exportSpectrum } from './src/lab.mjs'
import { study } from './src/study.mjs'
import { encodeRom } from './src/rom.mjs'

const usage = `BitForge 1.0 · node cli.mjs COMMAND PROJECT.json [ARG]
  summary       capacitor weights and static error
  trace LSB     trial voltages and bit decisions
  tune          write a new two-bank tuned project to stdout
  grid          enumerate two-bank trim settings
  static-csv    exact code widths and errors
  counts-csv    simulated histogram
  density [CSV] simulated or imported code,count
  calibrate     compare reconstruction errors on a separate record
  pairs-csv     reference pairs for bit fitting
  fit CSV       split code,inputLsb into fit and holdout halves
  rom [CSV]     six fractional bits, one hexadecimal word per line
  codes-csv     simulated sine record
  fft [CSV]     dynamic metrics on simulated or imported code
  bins-csv [CSV] spectrum
  study         built-in matched study (no project argument)`
const read=file=>readFileSync(file,'utf8').replace(/^\uFEFF/,'')
const metrics=({frequencyHz,magnitudeDbc,...rest})=>rest
function run(args) {
  const [cmd,file,arg]=args
  if (!cmd || cmd==='--help') return usage+'\n'
  if (cmd==='study' && args.length===1) return study
  check(file && args.length<=3,usage)
  if (!['trace','density','fit','fft','bins-csv','rom'].includes(cmd)) check(args.length===2,usage)
  const p=JSON.parse(read(file))
  const d=inspect(p), {adc}=d
  const parse=header=>readCsv(read(arg),header,adc.size)
  switch (cmd) {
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
      return {kind,stimulus:h.stimulus,samples,peakDnl,peakInl,zeroHits,zeroHitUpperProbability}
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
