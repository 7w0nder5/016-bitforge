import { check, convert } from '../src/sar.mjs'
import { tune, bound } from '../src/silicon.mjs'
import { preset, presets, inspect, csv, readCsv } from '../src/project.mjs'
import { histogram, calibration, crossValidate, spectrum, exportStatic, exportHistogram, exportSpectrum } from '../src/lab.mjs'
import { study } from '../src/study.mjs'
import { chip, graph, colors, palette } from './plots.mjs'
import { encodeRom } from '../src/rom.mjs'

const $=sel=>document.querySelector(sel)
const sequence=n=>Array.from({length:n},(_,i)=>i)
const tabs=['array','static','density','fit','fft','trim','study']
const intro={gradient:'array',curve:'trim',woven:'array',slow:'static',sparse:'density',leak:'fft',noise:'fft',ideal:'static'}
let en=false, id=presets.includes(location.hash.slice(1))?location.hash.slice(1):'gradient'
let tab=tabs.includes(location.hash.slice(1))?location.hash.slice(1):intro[id]
let p=preset(id), d=inspect(p), cache={}, imports={}, cursor=511, input=510.3, bit=0, mode='banks', bin=173, zoom=false, focusCell=null
const l=(zh,english)=>en?english:zh
const num=(x,n=3)=>Number.isFinite(x)?(+x.toFixed(n)).toString():String(x)
const grouped=x=>x.toLocaleString('en-US')
const btn=(key,label,style='')=>`<button data-action="${key}" class="${style}">${label}</button>`
const select=(key,value,options)=>`<select data-field="${key}">${options.map(([v,label])=>`<option value="${v}" ${v===value?'selected':''}>${label}</option>`).join('')}</select>`
const field=(key,label,value,step='any')=>`<label class="line">${label}<input data-field="${key}" type="number" value="${value}" step="${step}" required></label>`
const range=(key,label,value,max,step=1)=>`<input aria-label="${label}" data-field="${key}" type="range" min="0" max="${max}" step="${step}" value="${value}">`
const panel=(title,body,tools='',cls='')=>`<section class="panel ${cls}"><div class="row"><h2>${title}</h2><div class="actions">${tools}</div></div>${body}</section>`
const table=(header,rows,current=-1)=>`<div class="scroll"><table><thead><tr>${header.map(c=>`<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map((row,i)=>`<tr class="${current===i?'selected':''}">${row.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
const cells=rows=>`<div class="datagrid">${rows.map(([a,b])=>`<div><small>${a}</small><b>${b}</b></div>`).join('')}</div>`
const note=(text,warning=false)=>`<div class="callout ${warning?'alert':''}">${text}</div>`
const hint=text=>`<p class="note">${text}</p>`
const legend=labels=>`<div class="legend">${labels.map((v,i)=>`<span><i class="dot" style="background:${colors[i]}"></i>${v}</span>`).join('')}</div>`
const bar=(v,max,color)=>`<div class="bar"><div style="width:${100*v/max}%;background:${color}"></div></div>`
const layouts=()=>[['packed',l('连续排列','Packed')],['mirror',l('中心镜像','Mirrored')],['woven',l('镜像交织','Interleaved')]]
const labNames=()=>l(['阵列与判决','静态线性','码密度','数字校准','动态频谱','电容修调','批次实验'],['Array & SAR','Linearity','Histogram','Calibration','Spectrum','Trim','Study'])
function controls() {
  const {bits,layout,sigma,slope,bow,offset,memory,seed,trim}=p.die
  const names=l(['纵向梯度与缺码','镜像阵列的二次偏差','交织阵列','理想量化器','DAC 建立不足','零命中的陷阱','非相干泄漏','采样抖动与噪声'],['Gradient & missing codes','Curved field','Interleaved pairs','Ideal quantizer','DAC settling','Empty bins','Spectral leakage','Jitter & noise'])
  $('header').innerHTML=`<div class="width"><div class="brand"><svg viewBox="0 0 46 46" aria-hidden="true"><rect width="46" height="46" rx="12" fill="#184fd8"/><path d="M8 33H15V24H23V16H32V10H38" stroke="white" fill="none" stroke-width="3.5"/><path d="M24 33H36" stroke="#65ebcf" stroke-width="4"/></svg><div><h1>BitForge</h1><small>016 / SAR ADC LAB</small></div></div>
  <div class="actions">${btn('lang',en?'中文':'EN')}${btn('open',l('导入工程','Open JSON'))}${btn('save',l('导出工程 ↓','Save JSON ↓'),'primary')}</div></div>`
  $('aside').innerHTML=`<div class="row"><h3>${l('实验工程','Experiment')}</h3>${btn('fold',l('参数设置','Settings')) .replace('<button','<button id="fold"')}${btn('reset',l('重置','Reset'),'link')}</div>
  <div class="wide"><label><small>${l('载入示例','Load preset')}</small>${select('preset',id,[...(id===''?[['',l('自定义','Custom')]]:[]),...presets.map((v,i)=>[v,names[i]])])}</label></div>
  <div class="settings"><section><h3>${l('电荷再分配阵列','Charge array')}</h3>
  <label>${l('分辨率','Resolution')}${select('bits',bits,sequence(12).map(i=>[i+3,(i+3)+' bit']))}</label>
  <label>${l('版图布局','Placement')}${select('layout',layout,layouts())}</label>
  ${field('vref',l('参考电压','Reference')+' / V',p.vref,.001)}
  </section><section><h3>${l('工艺偏差','Process variation')}</h3>
  ${field('sigma',l('单元 σ','Cell σ')+' / %',sigma,.1)}
  ${field('slope',l('纵向梯度','Y slope')+' / %',slope,.1)}
  ${field('bow',l('二次系数','Curvature')+' / %',bow,.1)}
  ${field('seed',l('阵列种子','Die seed'),seed,1)}
  ${btn('next',l('下一片 →','Next die →'),'link')}
  </section><section><h3>${l('比较与建立','Decision & settling')}</h3>
  ${field('offset',l('失调','Offset')+' / LSB',offset,.05)}
  ${field('memory',l('残留系数','Residual'),memory,.001)}
  ${hint(l('0 表示完全建立。每次试探保留上一拍与目标之差的指定比例。','Zero means settled. Each trial retains a fraction of the prior DAC error relative to its new target.'))}
  </section><section><details id="banks"><summary>${l('逐位修调','Bank trim')} / Cᵤ</summary>${trim.map((v,i)=>field('cap'+i,'B'+(bits-1-i),v,.05)).join('')}${btn('clearTrim',l('全部归零','Clear all'))}</details></section></div>`
  $('nav').innerHTML=tabs.map((k,i)=>btn('tab-'+k,labNames()[i],tab===k?'active':'')).join('')
  $('footer').innerHTML=`BitForge 1.0.0　·　${l('离线行为级仿真，文件仅在本机处理。更改工程参数会清除已导入的测量记录。','Offline behavioral model. Files stay on device. Project edits clear imported records.')}`
  document.documentElement.lang=en?'en':'zh-CN'
}

function metrics() {
  const t=d.static
  const rows=[[l('模型缺码','Missing codes'),t.missing,'/ '+grouped(d.adc.size),t.missing>0],
    ['|DNL| '+l('峰值','peak'),num(t.peakDnl),'LSB'],['|INL| '+l('峰值','peak'),num(t.peakInl),'LSB'],
    [l('原始重建 RMS','Raw RMS'),num(t.rawRms),'LSB']]
  $('#metrics').innerHTML=rows.map(([a,b,c,w])=>`<div class="metric"><small>${a}</small><strong class="${w?'warn':''}">${b}<em>${c}</em></strong></div>`).join('')
  $('#metrics').hidden=tab==='study'
  $('#metrics').style.display=tab==='study'?'none':'grid'
}
function arrayView() {
  const {adc}=d,n=adc.size,b=adc.bits
  const trace=[],code=convert(adc,input,trace),step=trace[bit]
  const word=code.toString(2).padStart(b,'0'),v=x=>num(x*p.vref/n,6)+' V'
  const switches=['banks','errors'].map((x,i)=>btn(x,i?l('偏差','Error'):l('分组','Banks'),mode===x?'active':'')).join('')
  const map=panel(l('单位电容版图','Unit capacitors'),`<div class="row"><small>${d.cols} × ${d.rows}　/　${layouts().find(x=>x[0]===p.die.layout)[1]}</small><b class="eyebrow">CDAC</b></div>
    <div class="canvas"><canvas tabindex="0" role="grid" aria-label="${l('电容分组图，方向键移动','Bank map, move with arrow keys')}" aria-describedby="probe"></canvas></div>
    <div id="key" class="legend"></div>
    <div id="probe" class="note" aria-live="polite">${l('点击单元或用方向键查看电容值与所属位。','Click or use arrow keys to inspect a cell.')}</div>`,switches,'dark')
  const steps=panel(l('逐次逼近','Successive approximation'),`
    <div><div class="row">${field('input',l('输入 / LSB','Input / LSB'),input,.01)}<b class="blue">${v(input)}</b></div>${range('input',l('输入','Input'),input,n,.01)}</div>
    <div class="row"><div><small>${l('输出码','Output code')}</small><b class="num">${code}</b></div><div><small>${l('重建电压','Reconstruction')}</small><b class="num">${v(code+.5)}</b></div></div>
    <div class="bits" style="grid-template-columns:repeat(${b},1fr)">${trace.map((x,i)=>btn('bit-'+i,`<small>B${x.bit}</small>${word[i]}`,i===bit?'active':x.keep?'one':'')).join('')}</div>
    <div class="row"><h3>${l('第 ','Trial ')}${bit+1} / ${b}　B${step.bit} · ${step.keep?l('保留','Keep'):l('清除','Clear')}</h3><div class="actions">${btn('prevBit','←') .replace('<button','<button aria-label="Previous bit"')}${btn('nextBit','→').replace('<button','<button aria-label="Next bit"')}</div></div>
    ${cells([[l('试探目标','Trial target'),v(step.trial)],[l('比较阈值','Threshold'),v(step.threshold)],[l('输入减阈值','Overdrive'),num(input-step.threshold)+' LSB'],[l('阵列权重','Bank weight'),num(adc.weights[bit])+' LSB']])}
    <div>${legend([l('阈值 / LSB','Threshold / LSB'),l('输入','Input')])}${graph([trace.map(r=>r.threshold),trace.map(()=>input)],{title:'SAR',cursor:bit,action:'bit',axis:i=>i+1,stairs:true,height:211})}</div>`,btn('trace',l('判决记录 ↓','Trace ↓'),'link'))
  return `<div class="duo die">${map}${steps}</div>`+panel(l('同一组单元，改变连线','Same cells, different wiring'),
    `<div class="switch">${layouts().map(([k,v])=>btn('layout-'+k,v,p.die.layout===k?'active':'')).join('')}</div>`+
    hint(l('切换版图时，空间位置的随机偏差保持不变。选择上方任一位可高亮对应的电容组。','Switching layouts preserves each site’s variation. Select a bit above to light its bank.'))+
    table(['Bit',l('标称 Cᵤ','Nominal Cᵤ'),l('实际 Cᵤ','Built Cᵤ'),l('修调 Cᵤ','Trim Cᵤ'),l('权重 LSB','Weight LSB')],trace.map((x,i)=>['B'+x.bit,2**x.bit,num(d.sums[i],5),p.die.trim[i],num(adc.weights[i],5)]),bit),btn('tab-static',l('定位缺码 →','Inspect codes →'),'link'))
}
let probeIndex=null
function drawMap() {
  const canvas=$('canvas')
  const extent=chip(canvas,d,mode,bit)
  if (probeIndex!==null) {
    const pitch=canvas.width/d.cols,x=probeIndex%d.cols,y=Math.floor(probeIndex/d.cols)
    const ctx=canvas.getContext('2d'), bank=d.banks[probeIndex]
    ctx.globalAlpha=1
    ctx.strokeStyle='#101f36'
    ctx.lineWidth=6
    ctx.strokeRect(x*pitch,y*pitch,pitch,pitch)
    ctx.strokeStyle='#fff'
    ctx.lineWidth=3
    ctx.strokeRect(x*pitch,y*pitch,pitch,pitch)
    $('#probe').textContent=`(${x}, ${y})　${bank===d.adc.bits?'Dummy':'B'+(d.adc.bits-1-bank)}　${num(d.units[probeIndex],6)} Cᵤ`
  }
  $('#key').innerHTML=mode==='banks'?palette.slice(0,d.adc.bits).map((c,i)=>`<span><i class="dot" style="background:${c}"></i>B${d.adc.bits-1-i}</span>`).join('')+'<span>□ Dummy</span>':
    `<span style="color:#77cfff">−${num(100*extent)}%</span><span>0</span><span style="color:#ffad75">+${num(100*extent)}%</span>`
}

const getHist=()=>cache.hist??=histogram(p,d.adc,imports.counts)
const getFit=()=>cache.fit??=calibration(p,d,getHist())
const getSpectrum=()=>cache.fft??=spectrum(p,d.adc,imports.codes,imports.pairs?.lut)
const getGrid=()=>cache.grid??=tune(p.die)
function cursorBar() {
  return `<div><div class="row">${field('cursor',l('码值','Code'),cursor,1)}<div class="actions">${btn('zoom',zoom?l('显示全图','Full span'):l('局部放大','Zoom'))}${btn('worst',l('最大 |DNL|','Peak |DNL|'))}</div></div>${range('cursor','Code',cursor,d.adc.size-1)}</div>`
}
function span() {
  return {cursor,action:'cursor',start:zoom?Math.max(0,cursor-24):0,end:zoom?Math.min(d.adc.size-1,cursor+24):d.adc.size-1}
}
function staticView() {
  const t=d.static, k=cursor
  const missing=Array.from(t.dnl.keys()).filter(i=>t.dnl[i]===-1)
  const lo=Math.max(0,k-4), hi=Math.min(d.adc.size,k+5)
  return panel(l('逐码线性误差','Linearity by code'),
    cursorBar()+cells([[l('输入区间 / LSB','Input interval / LSB'),`[${num(t.edges[k])}, ${num(t.edges[k+1])})`],['DNL　/　INL',num(t.dnl[k])+'　/　'+num(t.inl[k])]])+
    legend(['DNL / LSB','INL / LSB'])+graph([t.dnl,t.inl],{...span(),title:'DNL / INL',height:246})+
    hint(l('点击曲线或拖动游标。INL 为左边界相对理想位置的偏移，包含增益和失调。','Select the plot or move the cursor. INL is the left boundary error including gain and offset.')),
    btn('staticCsv','CSV ↓'))+
    panel(l('零宽度区间','Zero-width intervals'),
      (missing.length?`<div class="actions">${missing.slice(0,32).map(i=>btn('code-'+i,i,k===i?'active':'')).join('')}${missing.length>32?'…':''}</div>`:note(l('整个输入范围内，每个码都可达。','Every code is reachable across the input span.')))+
      table([l('码值','Code'),l('下界','Low'),l('上界','High'),l('宽度','Width'),'DNL','INL'],sequence(hi-lo).map(i=>[lo+i,...[t.edges[lo+i],t.edges[lo+i+1],1+t.dnl[lo+i],t.dnl[lo+i],t.inl[lo+i]].map(v=>num(v,5))]),k-lo),
      btn('trial',l('跟踪该阈值 →','Trace threshold →'),'link')+btn('tab-density',l('模拟采集 →','Simulate →'),'link'))
}
function densityView() {
  const h=getHist(), k=cursor
  const chart=[h.counts,h.expected], keys=[l('采集计数','Counts'),l('理想期望','Ideal mean')]
  if (h.theory) { chart.push(h.theory); keys.push(l('模型期望','Model mean')) }
  const first=h.zeroHits.slice(0,20)
  return panel(l('码密度测试','Code density'),`<div class="controls"><label>${l('激励','Source')}${select('kind',p.test.kind,[['uniform',l('均匀随机','Uniform')],['sine',l('随机相位正弦','Sine')]])}</label>
    ${field('samples',l('模拟样本数','Simulated N'),p.test.samples,1)}${field('testSeed',l('采样种子','Test seed'),p.test.seed,1)}</div>`+
    (p.test.kind==='sine'? `<div class="controls">${field('spanPct',l('峰峰值 / %FS','Peak to peak / %FS'),p.test.spanPct,.1)}${field('centerPct',l('中心 / %FS','Center / %FS'),p.test.centerPct,.1)}</div>`:'')+
    hint(l('均匀输入覆盖满量程。正弦需越过两端，先设定实际峰峰值和中心。CSV 需使用相同激励，表头 code,count。','Uniform input covers full scale. Set actual sine span and center to cross both rails. Match the stimulus for code,count CSV.'))+
    (imports.counts?note(l('已导入计数。顶部指标始终来自阵列模型。','Imported counts. Top metrics always refer to the array model.')):'')+
    cells([[l('总样本','Samples'),grouped(h.samples)],[l('零命中码','Empty bins'),h.zeroHits.length],[l('估计峰值 |DNL|','Estimated peak |DNL|'),num(h.peakDnl)],[l('估计峰值 |INL|','Estimated peak |INL|'),num(h.peakInl)]]),
    btn('countsImport',l('导入计数','Load counts'))+btn('countsCsv','CSV ↓')+(imports.counts?btn('simulation',l('返回仿真','Simulate')):''))+
    panel(l('观测与期望','Observed vs expected'),cursorBar()+legend(keys)+graph(chart,{...span(),title:'Counts'})+
    cells([[l('计数 / 理想期望','Count / ideal'),h.counts[k]+' / '+num(h.expected[k],2)],[l('估计码宽 / LSB','Width / LSB'),num(h.dnl[k]+1)]])+
    note(l(`零命中不证明缺码。对预先指定的一个码，若独立采样中零命中，命中概率的单侧 95% 上限为 ${num(100*h.zeroHitUpperProbability,7)}%。`,`An empty bin does not establish a missing code. For one preselected code with zero hits in independent draws, the 95% upper probability bound is ${num(100*h.zeroHitUpperProbability,7)}%.`))+
    `<div class="actions">${first.map(i=>btn('code-'+i,i)).join('')}${first.length<h.zeroHits.length?'…':''}</div>`,
    btn('tab-fit',l('比较校准 →','Calibration →'),'link'))
}
function romHint(lut) {
  const r=encodeRom(lut)
  return hint(l(`ROM 为 ${r.bits+6} 位无符号数，小数 6 位。饱和 ${r.saturated} 项，量化最大偏差 ${num(r.peak,6)} LSB。`,
    `ROM uses ${r.bits+6} unsigned bits, 6 fractional. ${r.saturated} clipped words. Peak rounding and clipping error ${num(r.peak,6)} LSB.`))
}
function fitView() {
  if (imports.pairs) {
    const m=imports.pairs
    return panel(l('外部配对记录','Imported reference pairs'),note(l('前半段训练，后半段验证。请确认记录按时间分开且各自覆盖量程。','First half for training, second for testing. Verify independence and full-span coverage.'))+
      cells([[l('训练样本','Training'),m.split],[l('验证样本','Test'),m.holdout.samples],['RMS / LSB',num(m.holdout.rawRms)+' → '+num(m.holdout.correctedRms)],[l('相邻反转','LUT reversals'),m.reversals]])+
      romHint(m.lut)+`<div class="actions">${btn('lut','LUT ↓') }${btn('rom','ROM ↓')}${btn('tab-fft',l('分析频谱 →','Spectrum →'))}</div>`,btn('simulation',l('返回仿真','Simulate')))
  }
  const f=getFit(), h=getHist()
  const rows=[[l('原始码中心','Raw code center'),f.bits.rawRms],[l('直方图反演','Histogram inversion'),f.density.correctedRms],[l('逐位回归','Bit regression'),f.bits.correctedRms],[l('已知模型边界','Exact model edges'),f.reference.correctedRms]]
  const max=Math.max(...rows.map(r=>r[1]))
  return panel(l('独立验证集的重建误差','Holdout reconstruction error'),
    (imports.counts?note(l('外部计数得到的查找表在当前模拟阵列上交叉测试，结果不代表外部器件。','Imported histogram LUT tested against this simulated die only.'),true):'')+
    hint(l(`直方图用 ${grouped(h.samples)} 个样本。回归用 2,048 对已知输入与输出码。四种方案共用另外 65,536 次均匀随机输入。`,`Histogram with ${grouped(h.samples)} samples. Regression uses 2,048 known pairs. All four share 65,536 separate uniform test inputs.`))+
    rows.map(([name,rms],i)=>`<div><div class="row"><b>${name}</b><code>${num(rms,5)} LSB</code></div>${bar(rms,max,colors[i])}</div>`).join('')+
    note(l(`逐位校准增益 ${num(f.bits.improvementDb,2)} dB。查找表有 ${f.learned.reversals} 处相邻下降。数字映射无法恢复 ${d.static.missing} 个不可达码。`,`Regression gain ${num(f.bits.improvementDb,2)} dB. The LUT has ${f.learned.reversals} adjacent decreases. Digital mapping leaves ${d.static.missing} unreachable codes.`),f.learned.reversals>0),
    btn('pairsImport',l('导入配对 CSV','Open pairs'))+btn('pairsCsv',l('样本 ↓','Pairs ↓'))+btn('lut','LUT ↓')+btn('rom','ROM ↓'))+
    panel(l('逐码校正量','Correction per code'),legend([l('位回归','Regression'),l('直方图','Histogram'),l('模型','Model')])+
    graph([f.learned.lut,h.centers,d.static.centers].map(a=>a.map((v,i)=>v-i-.5)),{...span(),title:'LUT − code − 0.5'})+
    cursorBar()+cells([['Code '+cursor+' → LSB',num(f.learned.lut[cursor],6)],[l('直方图中心','Histogram center'),num(h.centers[cursor],6)]])+
    romHint(f.learned.lut)+hint(l('导入配对表头为 code,inputLsb。导出 LUT 对应逐位回归，保留浮点值。','Import code,inputLsb pairs. The LUT export contains floating-point regression outputs.')),btn('tab-fft',l('查看频谱 →','View spectrum →'),'link'))
}
function fftView() {
  const f=p.fft
  const config=panel(l('正弦采集','Sine capture'),`<div class="controls">
    <label>${l('记录长度','Length')}${select('length',f.length,sequence(11).map(i=>[2**(i+6),2**(i+6)]))}</label>
    ${field('sampleRate',l('采样率','Sample rate')+' / Hz',f.sampleRate)}
    ${field('cycles',l('记录内周期','Cycles'),f.cycles,.01)}
    <label>${l('窗函数','Window')}${select('window',f.window,[['rectangular',l('矩形','Rectangular')],['hann','Hann'],['blackmanHarris92','Blackman–Harris']])}</label>
    </div><div class="controls">
    ${field('amplitudePct',l('幅度 / %FS','Amplitude / %FS'),f.amplitudePct,.1)}
    ${field('noise',l('比较噪声 σ / LSB','Comparator σ / LSB'),f.noise,.05)}
    ${field('jitterPs',l('抖动 σ / ps','Jitter σ / ps'),f.jitterPs,1)}</div>`+
    hint(l('CSV 首行为 code。先设定记录长度、采样率和基波周期数。外部码流仅在导入配对表后执行回归校准。','CSV header code. Set length, rate and tone cycles first. Calibration on imported codes requires a reference-pair fit.'))+
    (imports.codes||imports.pairs?note((imports.codes?l('外部码流','External codes'):l('模拟码流','Simulated codes'))+' · '+(imports.pairs?l('外部配对校准','External fit'):l('未校准','Raw only'))):''),
    btn('codesImport',l('导入码流','Load codes'))+btn('codesCsv',l('码流 ↓','Codes ↓'))+((imports.codes||imports.pairs)?btn('simulation',l('返回仿真','Simulate')):''))
  let result
  try { result=getSpectrum() } catch (e) { return config+note(e.message,true) }
  const {raw,calibrated}=result, series=calibrated?[raw,calibrated]:[raw]
  const names=[l('原始','Raw'),l('位回归','Bit fit')].slice(0,series.length)
  const k=bin
  return config+panel(l('单边频谱','One-sided spectrum'),
    legend(names)+graph(series.map(s=>s.magnitudeDbc),{min:-140,max:5,cursor:k,axis:i=>raw.frequencyHz[i]/1000,title:'dBc / kHz',action:'bin',height:240})+
    `<div><div class="row"><code>Bin ${k} · ${num(raw.frequencyHz[k],2)} Hz</code><b>${series.map(s=>num(s.magnitudeDbc[k],2)).join(' / ')} dBc</b></div>${range('bin','FFT bin',bin,f.length/2)}</div>`+
    table(['','SINAD / dB','SNR / dB','SFDR / dBc','THD / dBc','ENOB'],series.map((s,i)=>[names[i],...[s.sinadDb,s.snrDb,s.sfdrDb,s.thdDb,s.enobBits].map(x=>num(x,3))]))+
    hint(l('横轴 kHz，纵轴 dBc，下限 −140。按基波积分功率归一化，ENOB 未补偿输入幅度。','Axes in kHz and dBc, clipped below −140. Relative to integrated tone power. ENOB has no amplitude correction.'))+
    (!Number.isInteger(f.cycles)?note(l('非相干采样会产生泄漏。对比矩形窗和 Blackman–Harris 窗的读数。','Noncoherent capture leaks energy. Compare rectangular and Blackman–Harris windows.'),true):'')+
    [...new Set(series.flatMap(s=>s.warnings))].map(w=>note(w,true)).join(''),
    btn('spur',l('最大杂散','Largest spur'))+btn('binsCsv','CSV ↓'))
}

function trimView() {
  const {best,grid,step}=getGrid()
  const chosen=focusCell===null?best:grid[focusCell]
  let heat='<span>↓ →</span>'+sequence(9).map(i=>`<span>${(i-4)*step}</span>`).join('')
  for (const [i,c] of grid.entries()) {
    if (i%9===0) heat+=`<span>${c.a*step}</span>`
    if (!c.valid) { heat+='<span>×</span>'; continue }
    const color=c.missing?'#f9c8b0':`hsl(${168+Math.min(1,c.score/2)*51} 68% ${65+Math.min(1,c.score/2)*26}%)`
    heat+=`<button data-action="pick-${i}" style="background:${color}" aria-label="${c.a*step}, ${c.b*step}, ${num(c.score)}" class="${c===chosen?'selected':''}">${c.missing?'×'+c.missing:num(c.score,2)}</button>`
  }
  const rows=[d.static,chosen,best]
  return `<div class="duo">`+panel(l('双位修调搜索','Two-bank trim search'),
    hint(l('行对应最高位，列对应次高位，单位 Cᵤ。选择方格预览。','Rows adjust the MSB, columns the next bit in Cᵤ. Select to preview.'))+
    `<div class="heat" style="grid-template-columns:repeat(10,1fr)">${heat}</div>`+
    hint(l('橙色 ×n 表示缺 n 个码，灰叉表示电容越界。其他格显示 |DNL|、|INL| 两个峰值中的较大值（LSB）。','Orange ×n counts unreachable codes. Gray × is invalid. Other entries show the larger absolute DNL or INL peak in LSB.')))+
    panel(l('搜索结果','Grid result'),cells([[l('当前选择','Selection'),chosen.trim.slice(0,2).join(' / ')],[l('最优设置','Grid optimum'),best.trim.slice(0,2).join(' / ')]] )+
    table(['',l('缺码','Missing'),'|DNL|','|INL|'],rows.map((r,i)=>[l(['当前','预览','最优'],['Current','Preview','Best'])[i],r.missing,num(r.peakDnl),num(r.peakInl)]))+
    note(l('先最小化缺码数，再比较最坏线性误差，最后选修调量绝对值之和最小的一组。仅替换最高两位的修调量。','Minimize missing codes, then worst linearity, then total absolute trim. Only the two highest trims are replaced.'))+
    `<div class="actions">${btn('apply',l('应用所选','Apply selection'))}${btn('best',l('应用最优','Apply best'),'primary')}${btn('clearTrim',l('清除修调','Clear trims'))}</div>`+
    hint(l('搜索直接使用模型边界，假设可以增减等效电容。实际步长、寄生参数与面积代价需要另行验证。','Uses exact model boundaries and signed changes in capacitance. Physical steps, parasitics and area require separate verification.'))+
    btn('tab-static',l('检查静态曲线 →','View linearity →'),'link'))+'</div>'
}
function studyView() {
  return panel(l('镜像布局能抵消哪些误差？','What does symmetry cancel?'),
    note(l('固定批次实验，独立于左侧参数。10 bit，单元 σ 为 1.2%，纵向梯度 0.8%。每种条件复用相同的 4,096 组单元偏差，比较布局和 81 组修调设置。','Fixed study independent of editor. 10 bits, 1.2% cell σ and 0.8% vertical slope. The same 4,096 draws are paired across layouts, curvature and 81 trim settings.'))+
    hint(l('达标条件为 |DNL| 和 |INL| 峰值均不超过 0.75 LSB。仅表示当前模型下的模拟达标率。','Both absolute peaks must be ≤ 0.75 LSB. These are simulated pass rates.')),btn('studyJson','JSON ↓'))+
    `<div class="duo">${study.scenarios.map(s=>panel(l('二次系数 ','Curvature ')+s.bow+'%',
      legend([l('未修调','Before'),l('修调后','Trimmed')])+layouts().map(([key,name])=>{
        const r=s.summary[key]
        return `<div><h3>${name}</h3>${[r.before,r.after].map((v,i)=>`<div class="row"><span>${grouped(v.pass)} / 4,096</span><b>${num(100*v.pass/study.n,2)}%</b></div>${bar(v.pass,study.n,colors[i])}`).join('')}</div>`
      }).join('')+hint(l('仅镜像 / 仅交织达标，修调前','Only mirror / only interleaved pass before trim')+'　'+s.mirrorVsWoven.onlyA+' / '+s.mirrorVsWoven.onlyB))).join('')}</div>`+
    panel(l('复查第一片','Inspect the first draw'),hint(l('加载二次系数 0.6%、种子 16001 的阵列。改变布局后，再搜索修调量。','Load the 0.6% curvature case at seed 16001. Change placement, then repeat trim search.'))+
    `<div class="actions">${layouts().map(([key,v])=>btn('study-'+key,v)).join('')}</div>`)
}
function render(full=true) {
  const fold=$('#banks')?.open
  const active=document.activeElement
  const key=active?.dataset.field,action=active?.dataset.action
  if (full) { controls(); metrics(); if (fold) $('#banks').open=true }
  $('#view').innerHTML=({array:arrayView,static:staticView,density:densityView,fit:fitView,fft:fftView,trim:trimView,study:studyView})[tab]()
  if (tab==='array') drawMap()
  if (key||action) {
    const target=key?$(`[data-field="${key}"][type="${active.type}"]`)||$(`[data-field="${key}"]`):$(`[data-action="${action}"]`)
    target?.focus({preventScroll:true})
  }
}
function reset(next,name='',which=tab) {
  const checked=inspect(next)
  p=next; d=checked; id=name; tab=which
  imports={}; cache={}; focusCell=null; zoom=false; bit=0; probeIndex=null
  input=+(d.adc.size*.49834).toFixed(2)
  cursor=d.adc.size/2-1; bin=Math.round(p.fft.cycles)
  render()
}
function download(file,body) {
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([body],{type:'application/octet-stream'}))
  a.download=file; a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
const save=(file,value)=>download(file+'.json',JSON.stringify(value,null,2)+'\n')
function edit(key,value) {
  if (key==='preset') return reset(preset(value),value,intro[value])
  if (key==='cursor') cursor=bound(value,0,d.adc.size-1,'Code',true)
  else if (key==='bin') bin=bound(value,0,p.fft.length/2,'Bin',true)
  else if (key==='input') input=bound(value,0,d.adc.size,'Input')
  else {
    const next=structuredClone(p)
    if (key==='vref') next.vref=value
    else if (key==='bits') { next.die.bits=value; next.die.trim=Array(value).fill(0) }
    else if (key.startsWith('cap')) next.die.trim[Number(key.slice(3))]=value
    else if (key==='testSeed') next.test.seed=value
    else if (Object.hasOwn(next.fft,key)) {
      next.fft[key]=value
      if (key==='length') next.fft.cycles=Math.min(value/2-1,next.fft.cycles)
    } else if (Object.hasOwn(next.test,key)) next.test[key]=value
    else if (Object.hasOwn(next.die,key)) next.die[key]=value
    else throw Error('Unknown control')
    if (key==='bits') return reset(next)
    const checked=inspect(next)
    if (key==='length'||key==='cycles') bin=Math.round(next.fft.cycles)
    p=next; d=checked; id=''; cache={}; focusCell=null
    if (key!=='window') imports={}
    probeIndex=null
    return render()
  }
  render(false)
}
function pickFile(kind) {
  const file=$('#file')
  file.accept=kind==='open'?'.json':'.csv'
  file.dataset.kind=kind
  file.value=''
  file.click()
}
async function loadFile(file,kind) {
  check(file.size<=8388608,'Maximum file size 8 MiB')
  const body=await file.text()
  if (kind==='open') return reset(JSON.parse(body.replace(/^\uFEFF/,'')))
  const {codes,values}=readCsv(body,({countsImport:'code,count',codesImport:'code',pairsImport:'code,inputLsb'})[kind],d.adc.size)
  if (kind==='countsImport') {
    histogram(p,d.adc,values)
    imports={counts:values}
  } else if (kind==='pairsImport') {
    const pairs=crossValidate(d.adc,codes,values)
    imports={pairs,codes:imports.codes}
  } else {
    spectrum(p,d.adc,codes,imports.pairs?.lut)
    imports={codes,pairs:imports.pairs}
  }
  cache={}
  render()
}
function act(key) {
  if (key.startsWith('tab-')) { tab=key.slice(4); return render() }
  if (key.startsWith('bit-')) { bit=Number(key.slice(4)); probeIndex=null }
  else if (key.startsWith('code-')) cursor=Number(key.slice(5))
  else if (key.startsWith('pick-')) focusCell=Number(key.slice(5))
  else if (key.startsWith('layout-')) return edit('layout',key.slice(7))
  else if (key.startsWith('study-')) {
    const next=preset('curve')
    next.die.seed=study.first; next.die.layout=key.slice(6)
    return reset(next,'','trim')
  } else switch(key) {
    case 'reset': return reset(preset(id||'gradient'),id||'gradient')
    case 'fold': $('aside').classList.toggle('open'); return
    case 'save': return save('BitForge',p)
    case 'open': case 'codesImport': case 'pairsImport': case 'countsImport': return pickFile(key)
    case 'simulation': imports={}; cache={}; break
    case 'lang': en=!en; return render()
    case 'banks': case 'errors': mode=key; return render(false)
    case 'next': return edit('seed',(p.die.seed+1)>>>0)
    case 'nextBit': bit=(bit+1)%d.adc.bits; probeIndex=null; break
    case 'prevBit': bit=(bit+d.adc.bits-1)%d.adc.bits; probeIndex=null; break
    case 'zoom': zoom=!zoom; break
    case 'worst': cursor=d.static.dnl.findIndex(v=>Math.abs(v)===d.static.peakDnl); break
    case 'spur': bin=getSpectrum().raw.spurBin; break
    case 'trial': input=d.static.edges[cursor]; tab='array'; return render()
    case 'trace': {
      const trace=[]
      convert(d.adc,input,trace)
      const keys=['bit','trial','dac','threshold','keep','code']
      return download('trace.csv',csv(keys,keys.map(k=>trace.map(s=>Number(s[k])))))
    }
    case 'staticCsv': return download('static.csv',exportStatic(d.static))
    case 'countsCsv': return download('counts.csv',exportHistogram(getHist()))
    case 'codesCsv': return download('codes.csv',csv(['code'],[getSpectrum().codes]))
    case 'binsCsv': return download('spectrum.csv',exportSpectrum(getSpectrum()))
    case 'pairsCsv': {
      const m=getFit().learned
      return download('pairs.csv',csv(['code','inputLsb'],[m.codes,m.inputs]))
    }
    case 'lut': return download('lut.csv',csv(['code','centerLsb'],[sequence(d.adc.size),(imports.pairs||getFit().learned).lut]))
    case 'rom': return download('centers.mem',encodeRom((imports.pairs||getFit().learned).lut).text)
    case 'studyJson': return save('study',study)
    case 'best': case 'apply': case 'clearTrim': {
      const next=structuredClone(p)
      next.die.trim=key==='clearTrim'?Array(d.adc.bits).fill(0):key==='best'||focusCell===null?getGrid().best.trim:getGrid().grid[focusCell].trim
      return reset(next)
    }
  }
  render(false)
}
function probe(i) {
  probeIndex=i
  const bank=d.banks[i]
  if (bank!==d.adc.bits) bit=bank
  render(false)
  $('canvas').focus({preventScroll:true})
}
document.addEventListener('keydown',event=>{
  if (event.target.tagName!=='CANVAS') return
  const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-d.cols,ArrowDown:d.cols}[event.key]
  if (!delta) return
  event.preventDefault()
  probe(Math.min(d.adc.size-1,Math.max(0,(probeIndex??0)+delta)))
})
function alertError(e) {
  $('#alert').hidden=false
  $('#alert').textContent=l('操作未完成 · ','Action failed · ')+e.message
  $('#alert').scrollIntoView({block:'nearest'})
}
document.addEventListener('change',async event=>{
  const el=event.target
  $('#alert').hidden=true
  try {
    if (el.id==='file') { if (el.files[0]) await loadFile(el.files[0],el.dataset.kind); return }
    const key=el.dataset.field
    if (!key) return
    const numeric=el.tagName==='INPUT'||['bits','length'].includes(key)
    if (numeric) check(el.value.trim()!=='','Missing number')
    edit(key,numeric?Number(el.value):el.value)
  } catch(e) { render(); alertError(e) }
})
document.addEventListener('click',event=>{
  const el=event.target
  $('#alert').hidden=true
  try {
    const button=el.closest('[data-action]')
    if (button) return act(button.dataset.action)
    const plot=el.closest('[data-chart]')
    if (plot) {
      const {chart,start,end}=plot.dataset
      const box=plot.getBoundingClientRect()
      const width=plot.viewBox.baseVal.width
      const f=Math.max(0,Math.min(1,((event.clientX-box.left)/box.width*width-61)/(width-79)))
      const k=Math.round(+start+f*(end-start))
      if (chart==='bit') return act('bit-'+k)
      return edit(chart,k)
    }
    if (el.tagName==='CANVAS') {
      const rect=el.getBoundingClientRect()
      const index=(value,n)=>Math.min(n-1,Math.max(0,Math.floor(value*n)))
      const x=index((event.clientX-rect.left-6)/(rect.width-12),d.cols)
      const y=index((event.clientY-rect.top-6)/(rect.height-12),d.rows)
      probe(y*d.cols+x)
    }
  } catch(e) { alertError(e) }
})
window.addEventListener('hashchange',()=>{
  const key=location.hash.slice(1)
  if (presets.includes(key)) reset(preset(key),key,intro[key])
  if (tabs.includes(key)) act('tab-'+key)
})
window.matchMedia('(max-width:760px)').addEventListener('change',()=>render(false))
render()
