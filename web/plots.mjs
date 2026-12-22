export const colors=['#2055da','#d05a29','#058579','#794aca']
export const palette=['#55d4ef','#7089ff','#62e0b4','#f1b667','#c2a0ff','#fe826e','#fedc87','#92c5ff','#d391b3','#c0e7ae','#a6a0ff','#8cd4ca','#ff8cb7','#93a6bd','#fff']

export function chip(canvas,d,mode,selected) {
  const {banks,units,cols,rows,adc}=d
  canvas.width=1024
  canvas.height=1024*rows/cols
  const ctx=canvas.getContext('2d'), pitch=1024/cols, gap=Math.max(1,pitch*.085)
  let extent=0
  for (const v of units) extent=Math.max(extent,Math.abs(v-1))
  for (let i=0;i<banks.length;i++) {
    const x=i%cols*pitch, y=Math.floor(i/cols)*pitch
    const r=(units[i]-1)/(extent||1)
    ctx.fillStyle=mode==='banks' ? (banks[i]===adc.bits?'#fff':palette[banks[i]]) :
      r>0?`hsl(23 88% ${86-38*r}%)`:`hsl(201 91% ${86+46*r}%)`
    ctx.globalAlpha=mode==='banks' && selected!==banks[i] ? .56:1
    ctx.fillRect(x+gap/2,y+gap/2,pitch-gap,pitch-gap)
  }
  return extent
}

const label=x=>Math.abs(x)>=10000 ? (x/1000).toFixed(1)+'k' : +x.toFixed(2)
export function graph(series,options={}) {
  const {cursor=null,start=0,end=series[0].length-1,axis=i=>i,height=205,action='',stairs=false}=options
  const width=window.innerWidth<=760?370:action==='bit'?500:800
  const left=61,right=width-18,top=12,bottom=height-29
  let min=0,max=0
  for (const values of series) for (let i=start;i<=end;i++) {
    if (Number.isFinite(values[i])) {
      min=Math.min(min,values[i])
      max=Math.max(max,values[i])
    }
  }
  min=options.min??min
  max=options.max??max
  if (min===max) { min-=1; max+=1 }
  const X=i=>+(left+(right-left)*(i-start)/(end-start)).toFixed(2)
  const Y=v=>+(top+(bottom-top)*(max-Math.max(min,Math.min(max,v)))/(max-min)).toFixed(2)
  let svg=`<svg class="chart" role="img" aria-label="${options.title}" viewBox="0 0 ${width} ${height}" ${action?`data-chart="${action}" data-start="${start}" data-end="${end}"`:''}>`
  const ticks=Math.min(4,end-start)
  for (let i=0;i<=ticks;i++) {
    const v=min+(max-min)*i/ticks, k=Math.round(start+(end-start)*i/ticks)
    svg+=`<path d="M${left} ${Y(v)} H${right}" stroke="#dfe6ee"/><text x="52" y="${Y(v)+4}" text-anchor="end">${label(v)}</text><text y="${height-7}" x="${X(k)}" text-anchor="${i===ticks?'end':i===0?'start':'middle'}">${label(axis(k))}</text>`
  }
  for (let s=0;s<series.length;s++) {
    const values=series[s],group=Math.max(1,Math.ceil((end-start+1)/1400))
    let path=''
    for (let i=start;i<=end;i+=group) {
      let low=i,high=i
      for (let k=i+1;k<Math.min(i+group,end+1);k++) {
        if (values[k]<values[low]) low=k
        if (values[k]>values[high]) high=k
      }
      for (const k of low===high?[low]:[Math.min(low,high),Math.max(low,high)]) {
        const x=X(k),y=Y(values[k])
        path+=!path?`M${x} ${y}`:options.stepSeries===s?`V${y}H${x}`:stairs?`H${x}V${y}`:`L${x} ${y}`
      }
    }
    svg+=`<path d="${path}" stroke="${colors[s]}" stroke-width="1.45" fill="none" opacity="${s ? .82 : 1}" vector-effect="non-scaling-stroke"/>`
  }
  if (cursor!==null) {
    svg+=`<path d="M${X(cursor)} ${top}V${bottom}" stroke="#1d344e" stroke-dasharray="4 3"/>`
    series.forEach((a,i)=>svg+=`<circle cx="${X(cursor)}" cy="${Y(a[cursor])}" r="4" fill="${colors[i]}" stroke="white"/>`)
  }
  return svg+'</svg>'
}
