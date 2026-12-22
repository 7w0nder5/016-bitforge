import { check, convert, rng, transfer } from './sar.mjs'
import { schema, bound, fabricate } from './silicon.mjs'
import { windowNames } from './spectrum.mjs'

export const presets=['gradient','curve','woven','ideal','slow','sparse','leak','noise','recover','ambiguous']

export function preset(id='gradient') {
  check(presets.includes(id),'Unknown preset')
  const die={bits:10,layout:'packed',sigma:1.2,slope:.8,bow:0,seed:16,trim:Array(10).fill(0),offset:0,memory:0}
  const fft={length:4096,sampleRate:1e6,cycles:173,amplitudePct:96,noise:0,jitterPs:0,window:'rectangular'}
  const test={kind:'uniform',samples:262144,seed:62017,centerPct:50,spanPct:103}
  if (['curve','woven'].includes(id)) Object.assign(die,{layout:id==='curve'?'mirror':'woven',bow:.6})
  if (['ideal','slow','sparse','leak','noise'].includes(id)) Object.assign(die,{sigma:0,slope:0})
  if (id==='slow') die.memory=.004
  if (id==='sparse') test.samples=4096
  if (id==='leak') fft.cycles=173.33
  if (id==='noise') Object.assign(fft,{noise:.5,jitterPs:5000,cycles:1327})
  if (id==='recover' || id==='ambiguous') {
    const j=id==='recover'?17:7
    Object.assign(die,{sigma:2.4,layout:'mirror',bow:.6,offset:.08,memory:.00025,seed:2616001+j})
    test.seed=16000001+j*256
  }
  const probe={fraction:4,epsilon:1/64,budget:4,limit:.75}
  return {format:'bitforge.v1',vref:2.048,die,fft,test,probe}
}

export function inspect(p) {
  schema(p,['format','vref','die','fft','test','probe'],'project')
  schema(p.probe,['fraction','epsilon','budget','limit'],'probe')
  bound(p.probe.fraction,0,8,'Reference fraction bits',true)
  bound(p.probe.epsilon,0,1,'Reference error')
  bound(p.probe.budget,1,12,'Scan budget',true)
  bound(p.probe.limit,0,100,'Linearity limit')
  check(p.format==='bitforge.v1','Expected bitforge.v1')
  bound(p.vref,.01,100,'Reference (V)')
  const die=fabricate(p.die)
  const f=p.fft, t=p.test
  schema(f,['length','sampleRate','cycles','amplitudePct','noise','jitterPs','window'],'FFT')
  bound(f.length,64,65536,'FFT length',true)
  check((f.length & (f.length-1))===0,'Expected a power of two')
  bound(f.sampleRate,1,1e10,'Sample rate (Hz)')
  bound(f.cycles,1,f.length/2-1,'Record cycles')
  bound(f.amplitudePct,.01,100,'Amplitude (%)')
  bound(f.noise,0,100,'Comparator noise')
  bound(f.jitterPs,0,1e8,'Aperture jitter')
  check(windowNames.includes(f.window),'Unknown window')
  schema(t,['kind','samples','seed','centerPct','spanPct'],'density')
  bound(t.centerPct,0,100,'Sine center (%)')
  bound(t.spanPct,100,400,'Sine span (%)')
  check(t.centerPct-t.spanPct/2<0 && t.centerPct+t.spanPct/2>100,'Sine must cross both rails')
  bound(t.samples,64,4194304,'Samples',true)
  bound(t.seed,0,4294967295,'Test seed',true)
  check(['uniform','sine'].includes(t.kind),'Unknown stimulus')
  return {...die,static:transfer(die.adc)}
}

// Train only the residual from ideal code-center reconstruction. Each
// feature is -1 or +1. A small ridge prior stabilizes sparse records.
export function fitBits(bits,codes,volts) {
  bound(bits,3,14,'Bits',true)
  const n=bits+1, size=2**bits
  check(codes.length===volts.length && codes.length>=n,'Insufficient paired measurements')
  const counts=new Float64Array(size), residual=new Float64Array(size)
  for (let k=0;k<codes.length;k++) {
    const c=bound(codes[k],0,size-1,'Code',true)
    counts[c]++
    residual[c]+=bound(volts[k],0,size,'Input (LSB)')-c-.5
  }
  const features=c=>Array.from({length:n},(_,i)=>!i || (c & (size>>i)) ? 1 : -1)
  const matrix=Array.from({length:n},()=>new Float64Array(n+1))
  for (let c=0;c<size;c++) {
    if (!counts[c]) continue
    const x=features(c)
    for (let i=0;i<n;i++) {
      for (let j=0;j<n;j++) matrix[i][j]+=x[i]*x[j]*counts[c]
      matrix[i][n]+=x[i]*residual[c]
    }
  }
  for (let i=0;i<n;i++) matrix[i][i]+=1
  // The ridge term makes every leading principal submatrix positive definite.
  for (let i=0;i<n;i++) {
    const divisor=matrix[i][i]
    for (let k=i;k<=n;k++) matrix[i][k]/=divisor
    for (let j=0;j<n;j++) {
      if (i===j) continue
      const factor=matrix[j][i]
      for (let k=i;k<=n;k++) matrix[j][k]-=factor*matrix[i][k]
    }
  }
  const coefficients=matrix.map(row=>row[n])
  const lut=Float64Array.from({length:size},(_,c)=>features(c).reduce((v,x,i)=>v+x*coefficients[i],c+.5))
  let reversals=0
  for (let k=1;k<size;k++) if (lut[k]<lut[k-1]) reversals++
  return {lut,coefficients,reversals}
}

export function train(adc,seed,samples=2048) {
  bound(samples,16,65536,'Training count',true)
  const {uniform}=rng(seed)
  const inputs=Float64Array.from({length:samples},()=>uniform()*adc.size)
  const codes=Uint16Array.from(inputs,x=>convert(adc,x))
  return {inputs,codes,...fitBits(adc.bits,codes,inputs)}
}

export function readCsv(text,header,size) {
  check(typeof text==='string' && text.length<=8*1024*1024,'CSV exceeds 8 MiB')
  const [first,...rows]=text.replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/)
  check(first===header && ['code','code,count','code,inputLsb'].includes(header),'Expected '+header)
  const maxRows=header==='code,inputLsb'?400000:65536
  check(rows.length>0 && rows.length<=maxRows,'Expected 1–'+maxRows+' rows')
  const codes=[],values=[]
  for (const [i,row] of rows.entries()) {
    const fields=row.split(',')
    const msg='CSV line '+(i+2)
    check(fields.length===(header==='code'?1:2) && /^\d+$/.test(fields[0]),msg)
    const code=bound(+fields[0],0,size-1,msg,true)
    codes.push(code)
    if (header==='code,count') {
      check(code===i && /^\d+$/.test(fields[1]),msg)
      values.push(bound(+fields[1],0,4294967295,msg,true))
    } else if (header==='code,inputLsb') {
      check(/^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(fields[1]),msg)
      values.push(bound(+fields[1],0,size,msg))
    }
  }
  if (header==='code,count') check(rows.length===size,'Expected all codes in order')
  return {codes,values}
}

export function csv(keys,columns) {
  check(columns.length===keys.length && columns.every(c=>c.length===columns[0].length),'Mismatched columns')
  const lines=[keys.join(',')]
  for (let k=0;k<columns[0].length;k++) lines.push(columns.map(col=>Number.isFinite(col[k])?col[k]:'').join(','))
  return lines.join('\n')+'\n'
}
