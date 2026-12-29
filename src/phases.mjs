import { check, convert, transfer, rng } from './sar.mjs'
import { bound, schema } from './silicon.mjs'
import { analyzeHistogram } from './density.mjs'

export const phaseDefaults=Object.freeze({samples:32768,cycles:1376,phaseDeg:0})

function gcd(a,b) {
  while (b) [a,b]=[b,a%b]
  return a
}

// Search inside the open Nyquist interval. Prefer the higher tone on a tie.
function neighbor(n,c) {
  for (let delta=1;delta<c;delta++) {
    if (2*(c+delta)<n && gcd(n,c+delta)===1) return c+delta
    if (gcd(n,c-delta)===1) return c-delta
  }
  return 1
}

// The two crossings of one code interval give two arcs of equal length.
// Express the arcs in grid cells and wrap modulo one: a shared random
// start hits the code if it falls in either arc. Count their overlap once.
function missProbability(lo,hi,phases) {
  const width=phases*(hi-lo)
  if (width>=1) return 0
  const shift=phases*(.5-hi-lo)
  const gap=shift-Math.floor(shift)
  return Math.max(0,gap-width)+Math.max(0,1-gap-width)
}

// Fold to [-90°,90°] in units of 1/n degree before converting to radians.
// Subtract whole grid steps first so the start retains its fractional part
// near zero. sin(π/6) rounds below 0.5 and would break exact comparator ties.
function unitSine(i,n,start) {
  const step=360*i
  const angle=start<=90*n-step ? step+start :
    start<=270*n-step ? (180*n-step)-start : (step-360*n)+start
  if (Math.abs(angle)===30*n) return Math.sign(angle)*.5
  if (Math.abs(angle)===90*n) return Math.sign(angle)
  return Math.sin(Math.PI*angle/(180*n))
}

function geometry(adc,test,plan) {
  schema(plan,['samples','cycles','phaseDeg'],'phase plan')
  const {samples,cycles,phaseDeg}=plan
  bound(samples,4,1048576,'Record length',true)
  bound(cycles,1,Math.floor((samples-1)/2),'Tone cycles',true)
  bound(phaseDeg,0,360,'Start phase')
  const {size,offset}=adc
  const center=size*bound(test.centerPct,0,100,'Sine center')/100
  const amplitude=size*bound(test.spanPct,100,400,'Sine span')/200
  check(center-amplitude<0 && center+amplitude>size,'Sine must cross both rails')
  const stimulus={kind:'sine',center,amplitude}
  const {edges}=transfer({...adc,offset:0})
  const arcs=new Float64Array(size+1)
  arcs[0]=-.25
  arcs[size]=.25
  for (let k=1;k<size;k++) {
    const level=(edges[k]+offset-center)/amplitude
    arcs[k]=Math.asin(Math.max(-1,Math.min(1,level)))/(2*Math.PI)
  }
  return {stimulus,arcs}
}

export function phaseStudy(adc,test,plan=phaseDefaults) {
  const {stimulus,arcs}=geometry(adc,test,plan)
  const {samples,cycles,phaseDeg}=plan,{size}=adc,{center,amplitude}=stimulus
  function run(cycles) {
    const repeats=gcd(samples,cycles),phases=samples/repeats
    const start=phases*phaseDeg%360
    const counts=new Array(size).fill(0)
    // Time ordering is immaterial only for this noiseless, reset-per-sample SAR.
    for (let i=0;i<phases;i++) {
      const input=center+amplitude*unitSine(i,phases,start)
      counts[convert(adc,input)]+=repeats
    }
    const iid=analyzeHistogram(counts,stimulus)
    const miss=new Array(size)
    let missedReachable=0,zeroSupport=0,meanMissedReachable=0
    for (let k=0;k<size;k++) {
      miss[k]=missProbability(arcs[k],arcs[k+1],phases)
      if (arcs[k+1]===arcs[k]) { zeroSupport++; continue }
      if (!counts[k]) missedReachable++
      meanMissedReachable+=miss[k]
    }
    return {cycles,phases,repeats,empty:iid.zeroHits.length,zeroSupport,
      missedReachable,meanMissedReachable,iidFlagsIfMisapplied:iid.familyZeroHits.length,
      counts,miss}
  }
  const cases=[run(cycles)]
  if (cases[0].repeats>1) cases.push(run(neighbor(samples,cycles)))
  return {samples,phaseDeg,stimulus,cases}
}

// Fold the two sine crossings onto the finer lattice. The two starts
// partition one cell into gaps s and 1-s. Shrinking each arc by e on
// either side still covers the cell when width - 2e > max(s,1-s).
function clearance(arcs,phases,records) {
  const n=phases*records,stepDeg=360/n
  // The two folded starts can touch exactly (e.g. at 30°). Do not turn
  // last-bit differences from asin and the wrapping into a gap or margin.
  const roundoff=32*Number.EPSILON*n
  let slack=Infinity,code=null,missPhaseDeg=null
  for(let k=0;k+1<arcs.length;k++) {
    const lo=arcs[k],hi=arcs[k+1]
    if(hi===lo) continue
    const width=n*(hi-lo),offset=n*(.5-hi-lo),s=offset-Math.floor(offset)
    const gap=Math.max(s,1-s)
    if(width-gap>=slack) continue
    slack=width-gap
    code=k
    // A strict gap has an interior point, independent of tie handling.
    const middle=n*lo+(s<.5?s:0)+(gap+width)/2
    const fraction=middle-Math.floor(middle)
    missPhaseDeg=slack>=-roundoff?null:Math.min(fraction,1-fraction)<(-slack-roundoff)/2?0:fraction*stepDeg
  }
  const toleranceDeg=Math.max(0,(slack-roundoff)*stepDeg/2)
  return {records,stepDeg,code,toleranceDeg,missPhaseDeg}
}

// One independent start per record. Each record is internally coherent.
// All captures keep the same tone and have exactly the same sample count.
export function triggerStudy(adc,test,plan=phaseDefaults,records=4) {
  bound(records,1,32,'Trigger count',true)
  const {stimulus,arcs}=geometry(adc,test,plan)
  const {samples,cycles,phaseDeg}=plan,{center,amplitude}=stimulus
  const repeats=gcd(samples,cycles),phases=samples/repeats
  const random=rng(test.seed)
  const sweep=Array.from({length:32},(_,i)=>clearance(arcs,phases,i+1))
  const guard=sweep[records-1]
  const zeroSupport=[]
  let sameMean=0,randomMean=0,steppedMean=0
  for(let k=0;k<adc.size;k++) {
    const lo=arcs[k],hi=arcs[k+1]
    if(hi===lo) {zeroSupport.push(k);continue}
    const p=missProbability(lo,hi,phases)
    sameMean+=p
    randomMean+=p**records
    steppedMean+=missProbability(lo,hi,phases*records)
  }
  function capture(kind,meanMissedReachable) {
    const counts=new Array(adc.size).fill(0),triggers=[]
    let missedReachable=adc.size-zeroSupport.length
    for(let j=0;j<records;j++) {
      const startDeg=kind==='random'?random.uniform()*360/phases:
        kind==='stepped'?(phaseDeg+j*guard.stepDeg)%360:phaseDeg
      const before=missedReachable
      if(kind==='repeat' && j>0) {
        // The DAC resets before each sample. Replaying this exact record
        // only changes the multiplicity of its existing hits.
        triggers.push({startDeg,newReachable:0,missedReachable})
        continue
      }
      // Keep the stepped offsets as integers on the fine lattice, including
      // when one trigger lands exactly on a comparator transition.
      const stride=kind==='stepped'?records:1,n=phases*stride
      const origin=(kind==='stepped'?phaseDeg:startDeg)*n
      const start=origin%360,shift=(Math.floor(origin/360)+j)%stride
      for(let i=0;i<phases;i++) {
        const input=center+amplitude*unitSine(i*stride+shift,n,start)
        const k=convert(adc,input)
        if(!counts[k] && arcs[k+1]>arcs[k]) missedReachable--
        counts[k]+=repeats
      }
      triggers.push({startDeg,newReachable:before-missedReachable,missedReachable})
    }
    if(kind==='repeat') for(let k=0;k<counts.length;k++) counts[k]*=records
    const empty=counts.filter(x=>x===0).length
    return {kind,meanMissedReachable,empty,missedReachable,triggers,counts}
  }
  const cases=[capture('repeat',sameMean),capture('random',randomMean),capture('stepped',steppedMean)]
  return {...plan,records,seed:test.seed,stimulus,phases,repeats,zeroSupport,
    firstGuarded:sweep.find(r=>r.toleranceDeg>0)?.records??null,sweep,guard,cases}
}
