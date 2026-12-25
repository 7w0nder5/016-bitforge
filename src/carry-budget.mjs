import { check } from './sar.mjs'

// Attribute cross-validated error reduction to each carry class. Every
// prediction is still learned from the other three code quarters; the held
// quarter never selects or fits its own mean.
export function carryAttribution(data) {
  const {bits,groups}=data
  const rows=[]
  let held=0, baselineSse=0, modelSse=0
  for (const group of groups) {
    let count=0, zero=0, error=0, skipped=0
    for (let fold=0;fold<4;fold++) {
      const out=group.quarters[fold], training=group.count-out.count
      if (!training) { skipped+=out.count; continue }
      const prediction=(group.sum-out.sum)/training
      zero+=out.squares
      error+=Math.max(0,out.squares-2*prediction*out.sum+out.count*prediction**2)
      count+=out.count
    }
    const gain=zero-error
    rows.push({bit:group.bit,count,skipped,baselineSse:zero,modelSse:error,gainSse:gain})
    held+=count; baselineSse+=zero; modelSse+=error
  }
  check(held>0,'No held readings')
  const totalGain=baselineSse-modelSse
  for (const row of rows) {
    row.gainPercent=totalGain===0?null:row.gainSse/totalGain*100
    row.withoutRms=Math.sqrt(Math.max(0,modelSse-row.modelSse+row.baselineSse)/held)
  }
  rows.sort((a,b)=>b.gainSse-a.gainSse || a.bit-b.bit)
  return {bits,held,baselineRms:Math.sqrt(baselineSse/held),modelRms:Math.sqrt(modelSse/held),
    totalGainSse:totalGain,rows}
}

// Fit from the three retained quarters directly. A held statistic cannot
// influence the ranking, even through cancellation in a whole-chip total.
export function fitCarryTable(data, fold, slots, fractionalBits) {
  check(Number.isInteger(fold) && fold>=0 && fold<4,'Invalid fold')
  check(Number.isInteger(slots) && slots>=0 && slots<=data.bits,'Invalid slot count')
  check(Number.isInteger(fractionalBits) && fractionalBits>=0 && fractionalBits<=12,'Invalid precision')
  const scale=2**fractionalBits
  const terms=[]
  for(const group of data.groups) {
    let n=0, sum=0
    for(let j=0;j<4;j++) if(j!==fold) {
      n+=group.quarters[j].count
      sum+=group.quarters[j].sum
    }
    if(!n) continue
    // Five integer bits including the sign. Minimize training SSE after
    // rounding and clipping, with zero as the unused-slot prediction.
    const q=Math.sign(sum)*Math.round(Math.abs(sum)*scale/n)
    const code=Math.min(16*scale-1,Math.max(-16*scale,q)) || 0
    const prediction=code/scale
    const benefit=2*sum*prediction-n*prediction**2
    if(benefit>0) terms.push({bit:group.bit,code,benefit})
  }
  return terms.sort((a,b)=>b.benefit-a.benefit || a.bit-b.bit)
    .slice(0,slots).map(({bit,code})=>({bit,code}))
}

export function carryBudget(data, slots, fractionalBits) {
  const folds=[]
  let total=0, held=0
  for(let fold=0;fold<4;fold++) {
    const table=fitCarryTable(data,fold,slots,fractionalBits)
    const weights=new Map(table.map(({bit,code})=>[bit,code/2**fractionalBits]))
    let sse=0, count=0
    for(const group of data.groups) {
      const out=group.quarters[fold]
      if(group.count===out.count) continue
      const value=weights.get(group.bit) ?? 0
      count+=out.count
      sse+=Math.max(0,out.squares-2*out.sum*value+out.count*value**2)
    }
    folds.push({quarter:fold+1,table,count,rms:count ? Math.sqrt(sse/count) : null})
    held+=count
    total+=sse
  }
  check(held>0,'No held readings')
  return {slots,fractionalBits,held,rms:Math.sqrt(total/held),folds}
}
