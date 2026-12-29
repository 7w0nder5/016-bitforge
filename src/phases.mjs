import { check, convert, transfer } from './sar.mjs'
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

export function phaseStudy(adc,test,plan=phaseDefaults) {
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
