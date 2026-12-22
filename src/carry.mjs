import { check } from './sar.mjs'

// k labels the interval before the carry to word k+1. Exclude the
// endpoint codes and absent readings. Never impute an unseen bit class.
export function carryGroups(dnl) {
  const size=dnl.length, bits=Math.log2(size)
  check(Number.isInteger(bits) && bits>=3 && bits<=14,'Invalid DNL record length')
  const groups=Array.from({length:bits},(_,bit)=>({bit,count:0,sum:0,squares:0,quarters:Array.from({length:4},()=>({count:0,sum:0,squares:0}))}))
  let count=0
  for(let k=1;k<size-1;k++) {
    const y=dnl[k]
    if(y===null) continue
    check(Number.isFinite(y) && y>=-1 && y<=size-1,'Invalid DNL reading')
    const carry=31-Math.clz32((k+1)&-(k+1))
    const group=groups[carry], q=group.quarters[Math.floor(4*k/size)]
    for(const row of [group,q]) {
      row.sum+=y; row.squares+=y*y; row.count++
    }
    count++
  }
  check(count>0,'No interior readings')
  return {bits,count,groups}
}

export function carryReport(data) {
  const {bits,count,groups}=data
  const folds=[]
  let squared=0, baseline=0, held=0
  for (let i=0;i<4;i++) {
    let error=0, zero=0, n=0, skipped=0
    for (const g of groups) {
      const out=g.quarters[i], training=g.count-out.count
      if (!training) { skipped+=out.count; continue }
      const prediction=(g.sum-out.sum)/training
      error+=Math.max(0,out.squares-2*prediction*out.sum+out.count*prediction**2)
      zero+=out.squares
      n+=out.count
    }
    folds.push({quarter:i+1,count:n,skipped,rms:n?Math.sqrt(error/n):null,zero:n?Math.sqrt(zero/n):null})
    held+=n; squared+=error; baseline+=zero
  }
  const rows=groups.map(g=>({bit:g.bit,count:g.count,mean:g.count?g.sum/g.count:null,
    sd:g.count?Math.sqrt(Math.max(0,g.squares/g.count-(g.sum/g.count)**2)):null,
    regions:g.quarters.map(q=>q.count?q.sum/q.count:null)}))
  const peak=rows.reduce((a,b)=>Math.abs(b.mean)>Math.abs(a.mean)?b:a,rows.find(r=>r.count))
  return {bits,count,held,folds,rows,peak,rms:held?Math.sqrt(squared/held):null,zero:held?Math.sqrt(baseline/held):null}
}
