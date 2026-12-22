import { check, convert, rng, transfer } from './sar.mjs'
import { bound, fabricate, score } from './silicon.mjs'
import { probeEdges, probeTrim, verdict } from './probe.mjs'

function inspect(lo,hi,limit,mark) {
  let lower=0,upper=0,critical=0
  const n=lo.length-1
  if (mark) mark.fill(0)
  for (let i=1;i<n;i++) lo[i]=Math.max(lo[i],lo[i-1])
  for (let i=n-1;i>0;i--) hi[i]=Math.min(hi[i],hi[i+1])
  for(let k=0;k<n;k++) {
    check(lo[k]<=hi[k],'Empty interval at '+k)
    const a=Math.max(0,lo[k+1]-hi[k]),b=hi[k+1]-lo[k]
    lower=Math.max(lower,lo[k]-k,k-hi[k],1-b,a-1)
    const inl=Math.max(k-lo[k],hi[k]-k),dnl=Math.max(1-a,b-1)
    upper=Math.max(upper,inl,dnl)
    if (mark && inl>limit) mark[k]=1
    if (mark && dnl>limit) { mark[k]=1; mark[k+1]=1 }
    if (Math.max(inl,dnl)>limit) critical++
  }
  return {lower,upper,critical,decision:verdict({lower,upper},limit)}
}

// The trim is locked. Adapt voltage queries only, never the limit or trim.
// Every observation is a hard bound, so stopping on a conclusive enclosure
// needs no independence assumption or repeated-testing correction.
export function refine(initial,read,limit,fraction,epsilon,rounds=8,record=false) {
  bound(fraction,0,10,'Fine fractional bits',true)
  bound(epsilon,0,1,'Input error')
  bound(rounds,1,32,'Rounds',true)
  const lo=initial.lo.slice(),hi=initial.hi.slice(),n=lo.length-1
  const mark=new Uint8Array(n+1), scale=2**fraction
  const history=[], capture=record?{codes:[],inputs:[]}:null
  let probes=0
  for (let j=0;j<=rounds;j++) {
    const state=inspect(lo,hi,limit,mark)
    history.push({round:j,probes,...state})
    if (state.decision!=='unresolved' || j===rounds) break
    const before=probes
    for (let k=1;k<n;k++) {
      if (!mark[k]) continue
      const v=Math.round(scale*(hi[k]+lo[k])/2)/scale
      if (v-epsilon<=lo[k] || v+epsilon>=hi[k]) continue
      const code=bound(read(v),0,n-1,'Output code',true)
      if (record) { capture.codes.push(code);capture.inputs.push(v) }
      probes++
      if (code) hi[code]=Math.min(hi[code],v+epsilon)
      if (code<n-1) lo[code+1]=Math.max(lo[code+1],v-epsilon)
    }
    if (probes===before) break
  }
  return {lo,hi,probes,history,capture,...history.at(-1)}
}

export function retest(die,settings,seed,record=false) {
  const {limit,epsilon,fraction}=settings
  const fine=Math.max(7,fraction)
  const initial=probeTrim(die,{...settings,seed,record,audit:false})
  const trim=die.trim.slice()
  trim[0]=initial.choice.x; trim[1]=initial.choice.y
  const {adc}=fabricate({...die,trim})
  function reader(delta) {
    const {uniform}=rng((seed+delta)>>>0)
    return x=>convert(adc,x+epsilon*(2*uniform()-1))
  }
  const focused=refine(initial.verification,reader(163),limit,fine,epsilon,8,record)
  const full=probeEdges(adc.size,reader(164),fine,epsilon)
  const combined=inspect(full.lo.map((v,i)=>Math.max(initial.verification.lo[i],v)),
    full.hi.map((v,i)=>Math.min(initial.verification.hi[i],v)),limit)
  const truth=transfer(adc), actual=score(truth)
  for(const result of [initial.verification,focused,full,combined]) {
    check(actual>=result.lower-1e-9 && actual<=result.upper+1e-9,'Score enclosure failed')
    if(result.lo) for(let i=0;i<=adc.size;i++) {
      check(truth.edges[i]>=result.lo[i]-1e-9 && truth.edges[i]<=result.hi[i]+1e-9,'Edge enclosure failed')
    }
  }
  return {initial,focused,combined,fullCalls:full.calls,fine,actual,trim}
}
