import { check, rng, compile, transfer } from './sar.mjs'
import { mask, score } from './silicon.mjs'

// Work on the 16 x 16 upper left quadrant. Every orbit contains one site
// from each quadrant and has vanishing x, y, xy and x²−y² moments.
const side=32, n=1024
function orbit(i) {
  const x=i%16,y=i>>4
  const a=y*side+x, b=x*side+(side-1-y)
  return [a,b,n-1-a,n-1-b]
}
const orbits=Array.from({length:256},(_,i)=>orbit(i))
const sites=Array.from({length:n},(_,i)=>{
  const x=(i%side+.5)/16-1, y=((i>>5)+.5)/16-1
  return {x,y,q:x*x+y*y,h:x**4+y**4}
})
const q0=sites.reduce((sum,a)=>sum+a.q,0)/n
const h0=sites.reduce((sum,a)=>sum+a.h,0)/n
const second=orbits.map(o=>4*(sites[o[0]].q-q0))
const fourth=orbits.map(o=>4*(sites[o[0]].h-h0))
const quadrant=new Uint16Array(n)
orbits.forEach((o,i)=>o.forEach(k=>quadrant[k]=i))
const links=orbits.map(()=>new Set())
for (let i=0;i<n;i++) {
  for(const j of [i+1,i+32]) if(j<n && (j!==i+1 || j%32)) {
    const a=quadrant[i], b=quadrant[j]
    if(a!==b) { links[a].add(b); links[b].add(a) }
  }
}
const neighbors=links.map(set=>[...set])
export function expand(groups) {
  check(groups.length===256,'Expected 256 rotation orbits')
  const banks=new Uint8Array(n)
  for (let i=0;i<256;i++) {
    const g=groups[i], o=orbits[i]
    for (let j=0;j<4;j++) banks[o[j]]=g===8?[8,9,8,10][j]:g
  }
  return banks
}
export function describe(banks) {
  check(banks.length===n,'Expected 32 × 32 mask')
  let cuts=0
  const sums=Array.from({length:11},()=>({cells:0,x:0,y:0,xy:0,q:0,h:0}))
  for(let i=0;i<n;i++) {
    const a=banks[i], g=sums[a]
    check(g,'Invalid bank')
    const {x,y,q,h}=sites[i]
    g.cells++; g.x+=x; g.y+=y; g.xy+=x*y; g.q+=q-q0; g.h+=h-h0
    if (i%32 && banks[i-1]!==a) cuts++
    if (i>=32 && banks[i-32]!==a) cuts++
  }
  check(sums.every((g,i)=>g.cells===(i===10?1:512>>i)),'Wrong capacitance per bank')
  const moments=sums.slice(0,8).reduce((sum,g)=>sum+g.q*g.q+g.h*g.h,0)
  return {cuts,moments,sums}
}
export function optimize(seed,penalty,steps) {
  check(Number.isInteger(steps) && steps>=1000 && steps<=2000000 && Number.isFinite(penalty) && penalty>=0,'Invalid search settings')
  const {uniform}=rng(seed), pick=()=>Math.floor(uniform()*256)
  const groups=new Uint8Array(256)
  let pos=0
  for(let g=0;g<=8;g++) for(let k=0;k<Math.max(1,128>>g);k++) groups[pos++]=g
  for(let i=255;i>0;i--) {
    const j=Math.floor(uniform()*(i+1))
    const a=groups[i]; groups[i]=groups[j];groups[j]=a
  }
  const q=new Float64Array(9), h=new Float64Array(9)
  for(let k=0;k<256;k++) { q[groups[k]]+=second[k]; h[groups[k]]+=fourth[k] }
  function cost(g,a,b) { return (g>=7 ? .125 : 1)*(a*a+b*b) }
  function local(i,j,a,b) {
    let delta=i===255 ? Number(b===8)-Number(a===8) : 0
    for(const k of neighbors[i]) if(k!==j) delta+=Number(groups[k]===a)-Number(groups[k]===b)
    return delta
  }
  let temperature=4+4*penalty, decay=Math.exp(Math.log(.00001/temperature)/steps)
  for(let it=0;it<steps;it++) {
    temperature*=decay
    const i=pick(),j=pick(),a=groups[i],b=groups[j]
    if(a===b) continue
    const dq=second[j]-second[i],dh=fourth[j]-fourth[i]
    let change=cost(a,q[a]+dq,h[a]+dh)+cost(b,q[b]-dq,h[b]-dh)-cost(a,q[a],h[a])-cost(b,q[b],h[b])
    if(penalty) change+=penalty*4*(local(i,j,a,b)+local(j,i,b,a))
    if (change<=0 || uniform()<Math.exp(-change/temperature)) {
      groups[i]=b; groups[j]=a
      q[a]+=dq; q[b]-=dq; h[a]+=dh; h[b]-=dh
    }
  }
  const banks=expand(groups)
  const {cuts,moments,sums}=describe(banks)
  const loss=cuts*penalty+q.reduce((v,x,g)=>v+cost(g,x,h[g]),0)
  return {seed,penalty,steps,loss,cuts,moments,sums,groups:Array.from(groups)}
}
export function field(seed,{sigma,slope,bow,twist,quartic}) {
  const {normal}=rng(seed)
  return Float64Array.from(sites,({x,y,q,h})=>1+(sigma*normal()+slope*y+bow*(q-q0)+twist*x*y+quartic*(h-h0))/100)
}
export function layoutResult(banks,units) {
  const caps=Array(11).fill(0)
  for(let k=0;k<n;k++) caps[banks[k]]+=units[k]
  const dummy=caps.pop()
  const adc=compile({caps,dummy,memory:0,offset:0})
  const t=transfer(adc)
  return {score:score(t),missing:t.missing,peakDnl:t.peakDnl,peakInl:t.peakInl}
}
export function comparePlacement(plans,seed,params) {
  const all=['packed','mirror','woven'].map(layout=>({layout,banks:mask(10,layout).banks}))
  for (const plan of plans) all.push({layout:'rot'+plan.penalty,banks:expand(plan.groups)})
  const units=field(seed,params)
  return all.map(({layout,banks})=>({layout,banks,...describe(banks),...layoutResult(banks,units)}))
}
