import { check } from './sar.mjs'
import { csv } from './project.mjs'
import { bestEnvelope } from './feasible.mjs'
import { replay } from './experiments.mjs'

// Plan a simultaneous batch. Do not consult the simulated die, use previous
// answers for a different trim or invent output codes for missing readings.
export function schedule(p,result) {
  const {epsilon,limit,fraction}=p.probe
  const bits=Math.max(7,fraction), grid=2**bits
  const {lo,hi}=result.verification, n=lo.length-1
  check(n===2**p.die.bits,'Capture resolution mismatch')
  const selected=new Set(), points=new Map()
  if(result.decision==='unresolved') {
    for(let i=0;i<n;i++) {
      if(Math.max(i-lo[i],hi[i]-i)>limit) selected.add(i)
      const min=Math.max(0,lo[i+1]-hi[i]), max=hi[i+1]-lo[i]
      if(Math.max(1-min,max-1)>limit) {
        selected.add(i)
        selected.add(i+1)
      }
    }
    selected.delete(0)
    selected.delete(n)
    for(const edge of selected) {
      const inputLsb=Math.round(grid*(lo[edge]+hi[edge])/2)/grid
      if(inputLsb-epsilon<=lo[edge] || inputLsb+epsilon>=hi[edge]) continue
      if(!points.has(inputLsb)) points.set(inputLsb,[])
      points.get(inputLsb).push(edge)
    }
  }
  const queries=Array.from(points,([inputLsb,edges])=>({inputLsb,edges}))
  return {bits,criticalEdges:selected.size,queries}
}

export function requestsCsv(p,result) {
  const {queries}=schedule(p,result)
  return csv(['inputLsb','inputV','edgeCount'],[queries.map(q=>q.inputLsb),
    queries.map(q=>q.inputLsb*p.vref/2**p.die.bits),queries.map(q=>q.edges.length)])
}

export function combineReadings(p,prior,readings) {
  const {queries}=schedule(p,replay(p,prior))
  check(queries.length>0,'No readings requested')
  const pending=new Set(queries.map(q=>q.inputLsb))
  check(readings.codes.length===queries.length && readings.values.length===queries.length,'Expected one answer per requested input')
  for(const x of readings.values) check(pending.delete(x),'Duplicate or unrequested input')
  const codes=prior.codes.concat(readings.codes),values=prior.values.concat(readings.values)
  check(codes.length<=400000,'Combined capture exceeds 400000 rows')
  check(csv(['code','inputLsb'],[codes,values]).length<=8388608,'Combined capture exceeds 8 MiB')
  const record={codes,values}
  replay(p,record)
  return record
}

export function envelopeCsv(result) {
  const {lo,hi}=result.verification
  const {edges}=bestEnvelope(result.verification)
  const indices=Array.from(edges.keys())
  return csv(['edge','low','relaxedFit','high','residual'],[indices,lo,edges,hi,edges.map((x,i)=>x-i)])
}
