import { check, ideal, compile, rng, transfer } from './sar.mjs'

export function schema(obj, keys, label) {
  check(obj && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.keys(obj).length === keys.length && keys.every(k=>Object.hasOwn(obj,k)), 'Invalid '+label+' fields: '+keys.join(', '))
}

export function bound(x, lo, hi, key, integer=false) {
  check(Number.isFinite(x) && x>=lo && x<=hi && (!integer || Number.isInteger(x)), key+' outside '+lo+' … '+hi)
  return x
}

// Each entry in the mask is the bank index, with B0 then dummy last.
export function mask(bits, layout) {
  const {caps}=ideal(bits)
  check(['packed','mirror','woven'].includes(layout), 'Unknown layout')
  const n=2**bits, cols=2**Math.ceil(bits/2), rows=n/cols
  const banks=new Uint8Array(n)
  if (layout==='packed') {
    let k=0
    for (const [bank,count] of [...caps,1].entries()) {
      banks.fill(bank,k,k+count)
      k+=count
    }
  } else {
    // One site per opposite pair, then the LSB and dummy on opposite sites.
    // Use bit reversal to interleave the pair indices in the woven layout.
    let pos=0
    for (let bank=0;bank<bits;bank++) {
      for (let j=0;j<Math.max(1,caps[bank]/2);j++) {
        let a=pos++
        if (layout==='woven') {
          let x=a
          a=0
          for (let i=1;i<bits;i++,x>>=1) a=a*2+(x&1)
        }
        banks[a]=bank
        banks[n-1-a]=bank===bits-1 ? bits : bank
      }
    }
  }
  return {banks,cols,rows}
}

export function fabricate(p) {
  schema(p,['bits','layout','sigma','slope','bow','seed','trim','offset','memory'],'die')
  const {bits,layout,sigma,slope,bow,seed,trim,offset,memory}=p
  const {banks,cols,rows}=mask(bits,layout)
  bound(sigma,0,8,'σ (%)')
  bound(slope,-10,10,'gradient (%)')
  bound(bow,-10,10,'curvature (%)')
  check(Array.isArray(trim) && trim.length===bits, 'One trim per bit required')
  const source=rng(seed)
  const units=new Float64Array(banks.length)
  const sums=Array(bits+1).fill(0)
  for (let k=0;k<banks.length;k++) {
    const y=2*(Math.floor(k/cols)+.5)/rows-1
    const x=2*((k%cols)+.5)/cols-1
    const shape=x*x+y*y-(2-1/rows**2-1/cols**2)/3
    const c=1+(sigma*source.normal()+slope*y+bow*shape)/100
    check(c>0,'Nonpositive cell')
    units[k]=c
    sums[banks[k]]+=c
  }
  const dummy=sums.pop()
  const caps=sums.map((c,i)=>c+bound(trim[i],-16,16,'Trim'))
  const design={caps,dummy,offset,memory}
  return {design,adc:compile(design),banks,cols,rows,units,sums}
}

export function stats(t) {
  const {missing,peakDnl,peakInl,rawRms,centerRms}=t
  return {missing,peakDnl,peakInl,rawRms,centerRms}
}

export function score(t) {
  return Math.max(t.peakDnl,t.peakInl)
}

// Enumerate two high-bit trim banks. Primary priority is the number of
// unreachable codes, then minimax absolute nonlinearity, then trim effort.
export function tune(p, step=.5, radius=4) {
  bound(step,.01,2,'Trim step')
  bound(radius,1,8,'Trim radius',true)
  const {design,sums}=fabricate(p)
  const grid=[]
  let best=null, base=null
  for (let a=-radius;a<=radius;a++) for (let b=-radius;b<=radius;b++) {
    const trim=p.trim.slice()
    trim[0]=a*step
    trim[1]=b*step
    const caps=design.caps.slice()
    caps[0]=sums[0]+trim[0]
    caps[1]=sums[1]+trim[1]
    if (caps[0]<.01 || caps[1]<.01 || caps[0]>2**(p.bits+1) || caps[1]>2**(p.bits+1)) {
      grid.push({a,b,valid:false})
      continue
    }
    const t=transfer(compile({...design,caps}))
    const cell={a,b,valid:true,trim,...stats(t),score:score(t)}
    grid.push(cell)
    if (!a && !b) base=cell
    if (!best || cell.missing<best.missing || (cell.missing===best.missing &&
      (cell.score<best.score || (cell.score===best.score && Math.abs(a)+Math.abs(b)<Math.abs(best.a)+Math.abs(best.b))))) best=cell
  }
  return {step,radius,grid,base,best}
}
