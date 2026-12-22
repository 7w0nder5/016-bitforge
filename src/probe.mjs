import { check, compile, convert, rng, transfer } from './sar.mjs'
import { bound, fabricate, score } from './silicon.mjs'

// Probe results constrain a monotone transfer, even if the reference at
// each conversion differs from its programmed value by up to epsilon.
function envelope(size,epsilon) {
  const lo=new Float64Array(size+1), hi=new Float64Array(size+1).fill(size)
  lo[size]=size; hi[0]=0
  function observe(code,input) {
    if (code) hi[code]=Math.min(hi[code],input+epsilon)
    if (code<size-1) lo[code+1]=Math.max(lo[code+1],input-epsilon)
  }
  function finish() {
    for (let k=1;k<size;k++) lo[k]=Math.max(lo[k],lo[k-1])
    for (let k=size-1;k>0;k--) hi[k]=Math.min(hi[k],hi[k+1])
    let lower=0, upper=0, worst=0, witness=0
    let minWidth=size, unresolved=0
    for (let k=0;k<size;k++) {
      check(lo[k]<=hi[k],'Inconsistent monotone capture at edge '+k)
      const a=Math.max(0,lo[k+1]-hi[k]), b=hi[k+1]-lo[k]
      minWidth=Math.min(minWidth,a)
      if (!a) unresolved++
      const high=Math.max(k-lo[k],hi[k]-k,1-a,b-1)
      const low=Math.max(lo[k]-k,k-hi[k],1-b,a-1)
      if (high>upper) { upper=high; worst=k }
      if (low>lower) { lower=low; witness=k }
    }
    return {lo,hi,lower,upper,worst,witness,minWidth,unresolved}
  }
  return {observe,finish}
}

export function assess(size,codes,inputs,epsilon) {
  bound(Math.log2(size),3,14,'Resolution',true)
  bound(epsilon,0,1,'Bound')
  check(codes.length===inputs.length && codes.length>0,'Expected input/code pairs')
  const limits=envelope(size,epsilon)
  for (let i=0;i<codes.length;i++) {
    limits.observe(bound(codes[i],0,size-1,'Code',true),bound(inputs[i],0,size,'Input'))
  }
  return limits.finish()
}

export function verdict(result,limit) {
  bound(limit,0,100,'Linearity limit')
  return result.upper<=limit?'pass':result.lower>limit?'fail':'unresolved'
}

// Explicitly separate stimulus control from the device under test.
// Search and selection only see requested voltages and observed integers.
export function probeEdges(size,read,fraction,epsilon,record=false,screen=false) {
  const bits=bound(Math.log2(size),3,14,'Resolution',true)
  const scale=2**bound(fraction,0,10,'Fraction bits',true)
  bound(epsilon,0,1,'Bound')
  const log=record?{codes:[],inputs:[]}:null
  let calls=0
  function sample(k) {
    let a=0, b=size*scale
    for (let j=0;j<bits+fraction;j++) {
      const q=(a+b)>>>1, v=q/scale
      const code=read(v)
      check(Number.isInteger(code) && code>=0 && code<size,'Bad conversion')
      calls++
      if (record) { log.codes.push(code); log.inputs.push(v) }
      if (code>=k) b=q
      else a=q
      if (!screen) limits.observe(code,v)
    }
    return [Math.max(0,a/scale-epsilon),Math.min(size,b/scale+epsilon)]
  }
  const limits=screen ? null : envelope(size,epsilon)
  if (screen) {
    let lower=0
    const step=Math.max(2,size/8)
    for (let k=step;k<size;k+=step) {
      const [la,ha]=sample(k-1), [lb,hb]=sample(k), [lc,hc]=sample(k+1)
      lower=Math.max(lower,lb-k,k-hb,1-hb+la,lb-ha-1,1-hc+lb,lc-hb-1)
    }
    return {lower,calls}
  }
  for (let k=1;k<size;k++) sample(k)
  return {...limits.finish(),calls,log}
}

function simulateReader(adc,seed,epsilon) {
  const {uniform}=rng(seed)
  return input=>convert(adc,input+epsilon*(2*uniform()-1))
}

export function probeTrim(die,{fraction=4,epsilon=.02,budget=4,limit=.75,seed=62017,record=true,audit=true}={}) {
  bound(budget,1,81,'Full scans',true)
  bound(seed,0,4294967295,'Seed',true)
  bound(limit,0,100,'Limit')
  const {design,sums,adc}=fabricate(die)
  const grid=[], devices=[]
  let scans=0, calls=0, pruned=0, choice=null
  for(let i=0;i<81;i++) {
    const x=Math.floor(i/9)*.5-2, y=(i%9)*.5-2
    const caps=design.caps.slice()
    caps[0]=sums[0]+x; caps[1]=sums[1]+y
    if (caps[0]<.01 || caps[1]<.01 || caps[0]>2*adc.size || caps[1]>2*adc.size) continue
    devices[i]=compile({...design,caps})
    const partial=probeEdges(adc.size,simulateReader(devices[i],(seed+i)>>>0,epsilon),fraction,epsilon,false,true)
    grid.push({i,x,y,lower:partial.lower,screen:partial.lower,status:'deferred'})
    calls+=partial.calls
  }
  grid.sort((a,b)=>a.lower-b.lower || Math.abs(a.x)+Math.abs(a.y)-Math.abs(b.x)-Math.abs(b.y) || a.i-b.i)
  for (const point of grid) {
    if (choice && point.lower>=choice.upper) {
      point.status='pruned'
      pruned++
      continue
    }
    if (scans>=budget) continue
    const run=probeEdges(adc.size,simulateReader(devices[point.i],(seed+81+point.i)>>>0,epsilon),fraction,epsilon)
    calls+=run.calls
    scans++
    point.status='measured'
    point.lower=Math.max(run.lower,point.lower)
    point.upper=run.upper
    if (!choice || point.upper<choice.upper) choice=point
  }
  const verification=probeEdges(adc.size,simulateReader(devices[choice.i],(seed+162)>>>0,epsilon),fraction,epsilon,record)
  calls+=verification.calls
  const globalLower=Math.min(...grid.map(c=>c.lower))
  const regretBound=Math.max(0,Math.min(verification.upper,choice.upper)-globalLower)
  const decision=verdict(verification,limit)
  let oracle=null, actual=null, baseline=null
  // Reveal the noiseless transfer only once the setting and verdict are frozen.
  if (audit) {
    for (const point of grid) {
      const t=transfer(devices[point.i])
      const value=score(t)
      check(value>=point.lower-1e-9 && (point.upper===undefined || value<=point.upper+1e-9),'Screen enclosure failed')
      if (point.i===40) baseline=value
      if (point===choice) {
        actual=value
        for (let i=0;i<=adc.size;i++) check(t.edges[i]>=verification.lo[i]-1e-9 && t.edges[i]<=verification.hi[i]+1e-9,'Verification edge outside envelope')
      }
      if (!oracle || value<oracle.value) oracle={i:point.i,x:point.x,y:point.y,value}
    }
    check(actual-oracle.value<=regretBound+1e-9,'Regret bound violated')
  }
  const exhaustive=grid.length*(adc.size-1)*(adc.bits+fraction)+verification.calls
  return {fraction,epsilon,budget,limit,seed,grid,choice,verification,decision,calls,exhaustive,scans,pruned,
    deferred:grid.length-pruned-scans,globalLower,regretBound,actual,baseline,oracle}
}
