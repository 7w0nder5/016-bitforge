import { check, characterize, transfer } from './sar.mjs'
import { fabricate, bound, stats, schema } from './silicon.mjs'

export const rcDefaults=Object.freeze({unitFf:8,rKohm:1,scaling:.5,topFf:0,bottomPct:5,stepPs:500})
const vector=(n,fn)=>Array.from({length:n},(_,i)=>fn(i))
const dot=(x,y)=>x.reduce((sum,v,i)=>sum+v*y[i],0)

// Symmetric Jacobi rotations on sqrt(R) C sqrt(R). Each eigenvalue
// is a positive time constant in ps when R is kΩ and C is fF.
function modes(b) {
  const n=b.length
  const q=vector(n,i=>vector(n,j=>Number(i===j)))
  const norm=Math.max(...b.map((row,i)=>row[i]))
  for(let pass=0;pass<64;pass++) {
    let peak=0
    for(let i=0;i<n;i++) for(let j=i+1;j<n;j++) {
      const cross=b[i][j]
      peak=Math.max(peak,Math.abs(cross))
      if(Math.abs(cross)<norm*1e-16) continue
      const angle=(b[j][j]-b[i][i])/(2*cross)
      const t=(angle<0?-1:1)/(Math.abs(angle)+Math.hypot(1,angle))
      const c=1/Math.hypot(1,t),s=t*c
      b[i][i]-=cross*t
      b[j][j]+=cross*t
      b[i][j]=b[j][i]=0
      for(let k=0;k<n;k++) {
        const a=q[k][i],d=q[k][j]
        q[k][i]=c*a-s*d
        q[k][j]=s*a+c*d
        if(k===i || k===j) continue
        const u=b[k][i],v=b[k][j]
        b[k][i]=b[i][k]=c*u-s*v
        b[k][j]=b[j][k]=s*u+c*v
      }
    }
    if(peak<=norm*1e-15) {
      const tau=b.map((row,i)=>row[i])
      check(tau.every(x=>Number.isFinite(x) && x>0),'Invalid RC time constant')
      return {tau,q}
    }
  }
  throw Error('RC eigenvectors did not converge')
}

export function circuit(project,settings=rcDefaults) {
  schema(settings,Object.keys(rcDefaults),'RC network')
  const {unitFf,rKohm,scaling,topFf,bottomPct,stepPs}=settings
  bound(unitFf,.1,100,'Unit capacitance')
  bound(rKohm,.01,100,'Switch resistance')
  bound(scaling,0,1,'Switch scaling')
  bound(topFf,0,10000,'Top parasitic')
  bound(bottomPct,0,100,'Bottom parasitic')
  bound(stepPs,.01,1e8,'Step time')
  const {design}=fabricate(project.die), n=design.caps.length, size=2**n
  const caps=design.caps.map(x=>unitFf*x)
  const total=caps.reduce((v,c)=>v+c,design.dummy*unitFf+topFf)
  const weight=caps.map(c=>size*c/total)
  const resistance=vector(n,i=>rKohm/(2**(n-1-i))**scaling)
  const root=resistance.map(Math.sqrt)
  const matrix=caps.map((ci,i)=>caps.map((cj,j)=>(i===j?ci*(1+bottomPct/100):0)-ci*cj/total))
  const {tau,q}=modes(matrix.map((row,i)=>row.map((c,j)=>c*root[i]*root[j])))
  function transition(ps) {
    const decay=tau.map(t=>Math.exp(-ps/t))
    const map=q.map((row,i)=>q.map((other,j)=>root[i]/root[j]*row.reduce((a,v,k)=>a+v*decay[k]*other[k],0)))
    return (prior,source)=>{
      const diff=prior.map((v,i)=>v-source[i])
      return map.map((row,i)=>source[i]+dot(row,diff))
    }
  }
  const advance=transition(stepPs)
  const offset=design.offset
  const top=v=>dot(weight,v)
  const zero=Array(n).fill(0)
  const v2=bound(project.vref,.01,100,'Vref')**2
  const charge=v=>matrix.map(row=>dot(row,v))
  const energy=v=>v2*dot(v,charge(v))/2
  const delta=(a,b)=>a.map((v,i)=>v-b[i])
  const shift=(a,b,u)=>v2*dot(u,charge(delta(b,a)))

  function trace(input) {
    bound(input,0,size,'Input')
    let prior=zero,code=0,delivered=0,heat=0
    const source=zero.slice(),steps=[],wave=[{ps:0,dac:0,target:0}]
    const segments=32
    const ticks=vector(segments,k=>transition(stepPs*(k+1)/segments))
    for(let i=0;i<n;i++) {
      source[i]=1
      const next=advance(prior,source),target=top(source),dac=top(next)
      for(const [k,tick] of ticks.entries()) {
        wave.push({ps:stepPs*(i+(k+1)/segments),dac:top(tick(prior,source)),target})
      }
      const supplyFj=shift(prior,next,source)
      const heatFj=energy(delta(prior,source))-energy(delta(next,source))
      delivered+=supplyFj; heat+=heatFj
      const keep=input>=dac+offset
      code=2*code+Number(keep)
      steps.push({bit:n-1-i,ps:stepPs*(i+1),target,dac,threshold:dac+offset,error:dac-target,keep,code,supplyFj,heatFj,bottom:next})
      if(!keep) source[i]=0
      prior=next
    }
    const resetFj=energy(prior)
    return {input,code,steps,wave,supplyFj:delivered,heatFj:heat,resetFj,balanceFj:delivered-heat-resetFj}
  }
  function linearity() {
    const edges=new Float64Array(size+1),source=zero.slice()
    edges[size]=size
    let meanFj=0
    function visit(i,left,right,prior) {
      const k=(left+right)>>1
      source[i]=1
      const next=advance(prior,source)
      meanFj+=shift(prior,next,source)*(edges[right]-edges[left])/size
      edges[k]=Math.min(edges[right],Math.max(edges[left],top(next)+offset))
      if(i+1<n) visit(i+1,k,right,next)
      source[i]=0
      if(i+1<n) visit(i+1,left,k,next)
    }
    visit(0,0,size,zero)
    const dc=transfer({bits:n,size,weights:weight,memory:0,offset})
    const curve=characterize(edges)
    const error=edges.map((v,k)=>v-dc.edges[k])
    let worst=0
    for(let k=1;k<size;k++) if(Math.abs(error[k])>Math.abs(error[worst])) worst=k
    return {meanFj,dc:stats(dc),settled:stats(curve),edges,error,worst,peakShift:Math.abs(error[worst])}
  }
  return {caps,resistance,total,matrix,tau,weight,offset,settings,trace,linearity}
}
