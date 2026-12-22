import { check } from './sar.mjs'

// Are all the edge intervals simultaneously compatible with one monotone
// transfer whose absolute INL and DNL are at most t? Propagate the feasible
// residual interval one code at a time, then recover a concrete witness.
function validate(bounds) {
  const {lo,hi}=bounds,n=lo.length-1
  check(Number.isInteger(n) && n>0 && hi.length===lo.length,'Expected paired bounds')
  check(lo[0]===0 && hi[0]===0 && lo[n]===n && hi[n]===n,'Expected fixed endpoints')
  for(let i=1;i<n;i++) {
    check(Number.isFinite(lo[i]) && Number.isFinite(hi[i]) && lo[i]>=0 && lo[i]<=hi[i] && hi[i]<=n,'Invalid edge '+i)
  }
}

export function fitEnvelope(bounds,t) {
  validate(bounds)
  return propagate(bounds,t)
}

function propagate({lo,hi},t) {
  const n=lo.length-1
  check(t>=0 && Number.isFinite(t),'Expected finite limit')
  const left=new Float64Array(n+1),right=new Float64Array(n+1)
  for (let k=1;k<=n;k++) {
    left[k]=Math.max(lo[k]-k,-t,left[k-1]-Math.min(1,t))
    right[k]=Math.min(hi[k]-k,t,right[k-1]+t)
    if (left[k]>right[k]) return {feasible:false,conflict:k,gap:left[k]-right[k]}
  }
  const edges=new Float64Array(n+1)
  edges[n]=n
  let residual=0
  for(let k=n-1;k>=0;k--) {
    residual=Math.max(left[k],Math.min(right[k],residual))
    edges[k]=k+residual
  }
  return {feasible:true,edges}
}

export function bestEnvelope(bounds) {
  validate(bounds)
  let low=bounds.lower,high=bounds.upper
  check(Number.isFinite(low) && Number.isFinite(high) && low>=0 && low<=high,'Invalid score bounds')
  const exact=propagate(bounds,low)
  if(exact.feasible) return {low,high:low,edges:exact.edges}
  for (let i=0;i<48;i++) {
    const t=(low+high)/2
    if (t===low || t===high) break
    if (propagate(bounds,t).feasible) high=t
    else low=t
  }
  const fit=propagate(bounds,high)
  check(fit.feasible,'No monotone envelope')
  return {low,high,edges:fit.edges}
}
