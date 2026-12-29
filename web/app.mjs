import { bindFinder, findButton, labEnglish, rememberLanguage } from './finder.mjs'
import { check, convert } from '../src/sar.mjs'
import { tune, bound } from '../src/silicon.mjs'
import { preset, presets, inspect, csv, readCsv } from '../src/project.mjs'
import { histogram, calibration, crossValidate, spectrum, exportStatic, exportHistogram, exportSpectrum } from '../src/lab.mjs'
import { phaseDefaults, phaseStudy, triggerStudy, clockDefaults, clockStudy } from '../src/phases.mjs'
import { study } from '../src/study.mjs'
import { chip, graph, colors, palette } from './plots.mjs'
import { encodeRom } from '../src/rom.mjs'
import { measure, limitsCsv, replay, compactProbe, verificationCsv, fixedTest, sweepTest, refineReport, refinedCsv } from '../src/experiments.mjs'
import { carryGroups, carryReport } from '../src/carry.mjs'
import { correctCode } from '../src/fixed.mjs'
import { pico } from '../src/pico.mjs'
import { trace } from '../src/trace.mjs'
import { layoutData } from '../src/layout-data.mjs'
import { comparePlacement } from '../src/placement.mjs'
import { combineReadings, requestsCsv, schedule, envelopeCsv } from '../src/bench.mjs'
import { bestEnvelope } from '../src/feasible.mjs'
import { biasCapture, biasReplay } from '../src/bias.mjs'
import { campaign } from '../src/campaign.mjs'
import { assess } from '../src/probe.mjs'
import { circuit, rcDefaults } from '../src/rc.mjs'

const $=sel=>document.querySelector(sel)
const sequence=n=>Array.from({length:n},(_,i)=>i)
const tabs=['array','rc','static','density','phases','fit','fft','trim','probe','carry','sweep','fixed','layout','study']
const intro={gradient:'array',curve:'trim',woven:'array',slow:'static',sparse:'density',leak:'fft',noise:'fft',ideal:'static',recover:'probe',ambiguous:'probe'}
const chapters=['study','budget','retest','bias']
function readLabRoute() {
  const [key,view,extra]=location.hash.slice(1).split('/')
  if (extra!==undefined) return null
  const known=value=>tabs.includes(value)||chapters.includes(value)
  if (presets.includes(key)&&(view===undefined||known(view))) return {key,view:view??intro[key]}
  if (view===undefined&&known(key)) return {key:null,view:key}
  return null
}
const entry=readLabRoute()
let en=labEnglish(), id=entry?.key??'gradient'
const firstView=entry?.view??intro[id]
let chapter=chapters.includes(firstView)?firstView:'study'
let tab=chapters.includes(firstView)?'study':firstView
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
const bilingual=(keys,zh,us)=>keys.map((key,i)=>[key,zh[i],us[i]])
const viewList=bilingual(tabs,['阵列与判决','RC 瞬态','静态线性','码密度','相干采样','数字校准','动态频谱','电容修调','逐片验收','进位诊断','噪声扫描','定点 RTL','版图优化','批次实验'],['Array & SAR','RC transient','Linearity','Histogram','Coherent sampling','Calibration','Spectrum','Trim','Verify','Carry','Sweeps','RTL','Placement','Study'])
const chapterList=bilingual(chapters,['布局与修调','量测预算','选择性补测','误差界失效'],['Symmetry','Test budget','Retest','Bound violation'])
const demoList=bilingual(presets,
  ['纵向梯度与缺码','镜像阵列的二次偏差','交织阵列','理想量化器','DAC 建立不足','零命中的陷阱','非相干泄漏','采样抖动与噪声','两次补测确认通过','仍然无法判定'],
  ['Gradient & missing codes','Curved field','Interleaved pairs','Ideal quantizer','DAC settling','Empty bins','Spectral leakage','Jitter & noise','Two extra readings','Unresolved after retest'])
const labNames=()=>viewList.map(row=>l(row[1],row[2]))
function controls() {
  const {bits,layout,sigma,slope,bow,offset,memory,seed,trim}=p.die
  const names=demoList.map(row=>l(row[1],row[2]))
  $('header').innerHTML=`<div class="width"><div class="brand"><svg viewBox="0 0 46 46" aria-hidden="true"><rect width="46" height="46" rx="12" fill="#184fd8"/><path d="M8 33H15V24H23V16H32V10H38" stroke="white" fill="none" stroke-width="3.5"/><path d="M24 33H36" stroke="#65ebcf" stroke-width="4"/></svg><div><h1>BitForge</h1><small>016 / SAR ADC LAB</small></div></div>
  <div class="actions">${findButton(en)}${btn('lang',en?'中文':'EN')}${btn('open',l('导入工程','Open JSON'))}${btn('save',l('导出工程 ↓','Save JSON ↓'),'primary')}</div></div>`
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
  $('#metrics').style.display=['study','carry','probe','layout','rc'].includes(tab)?'none':'grid'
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
  const budget=h.coverageSamples===null?'—':grouped(h.coverageSamples)
  return panel(l('码密度测试','Code density'),`<div class="controls"><label>${l('激励','Source')}${select('kind',p.test.kind,[['uniform',l('均匀随机','Uniform')],['sine',l('随机相位正弦','Sine')]])}</label>
    ${field('samples',l('模拟样本数','Simulated N'),p.test.samples,1)}${field('testSeed',l('采样种子','Test seed'),p.test.seed,1)}</div>`+
    (p.test.kind==='sine'? `<div class="controls">${field('spanPct',l('峰峰值 / %FS','Peak to peak / %FS'),p.test.spanPct,.1)}${field('centerPct',l('中心 / %FS','Center / %FS'),p.test.centerPct,.1)}</div>`:'')+
    hint(l('均匀输入覆盖满量程。正弦需越过两端，先设定实际峰峰值和中心。CSV 需使用相同激励，表头 code,count。','Uniform input covers full scale. Set actual sine span and center to cross both rails. Match the stimulus for code,count CSV.'))+
    (imports.counts?note(l('已导入计数。文件无法验证采样独立性。相干采样时请勿使用下方概率界和筛查结果。顶部指标来自阵列模型。','Counts alone cannot verify independence. Ignore the probability bounds and flags for coherent records. Top metrics refer to the array model.'),true):'')+
    cells([[l('总样本','Samples'),grouped(h.samples)],[l('零命中码','Empty bins'),h.zeroHits.length],[l('估计峰值 |DNL|','Estimated peak |DNL|'),num(h.peakDnl)],[l('估计峰值 |INL|','Estimated peak |INL|'),num(h.peakInl)]]),
    btn('countsImport',l('导入计数','Load counts'))+btn('countsCsv','CSV ↓')+(imports.counts?btn('simulation',l('返回仿真','Simulate')):''))+
    panel(l('观测与期望','Observed vs expected'),cursorBar()+legend(keys)+graph(chart,{...span(),title:'Counts'})+
    cells([[l('计数 / 理想期望','Count / ideal'),h.counts[k]+' / '+num(h.expected[k],2)],[l('估计码宽 / LSB','Width / LSB'),num(h.dnl[k]+1)]])+
    note(l(`零命中不证明缺码。对预先指定的一个码，若独立采样中零命中，命中概率的单侧 95% 上限为 ${num(100*h.zeroHitUpperProbability,7)}%。`,`An empty bin does not establish a missing code. For one preselected code with zero hits in independent draws, the 95% upper probability bound is ${num(100*h.zeroHitUpperProbability,7)}%.`))+
    note(l(`同时筛查 ${grouped(h.size)} 个码，按 Bonferroni 校正后有 ${h.familyZeroHits.length} 个空码值得复查。理想 ADC 在当前激励下独立采样 ${budget} 次，可将出现任一空码的概率上界压至 5%。`,
      `Screening all ${grouped(h.size)} codes flags ${h.familyZeroHits.length} empty bins after Bonferroni correction. For an ideal ADC with this source, ${budget} independent draws bound the risk of any empty bin at 5%.`))+
    `<div class="actions">${first.map(i=>btn('code-'+i,i)).join('')}${first.length<h.zeroHits.length?'…':''}</div>`,
    btn('tab-phases',l('相位重复时 →','Repeated phases →'),'link')+btn('tab-fit',l('比较校准 →','Calibration →'),'link'))
}
let phasePlan=phaseDefaults,triggerCount=4
let clockErrors=clockDefaults
const getPhases=()=>cache.phases??=phaseStudy(d.adc,p.test,phasePlan)
const getTriggers=()=>cache.triggers??=triggerStudy(d.adc,p.test,phasePlan,triggerCount)
const getClocks=()=>cache.clocks??=clockStudy(d.adc,p.test,phasePlan,triggerCount,p.fft.sampleRate,clockErrors)
function clockPanel() {
  const r=getClocks()
  const modes=[r.continuous,r.rephased]
  const rows=modes.map((v,i)=>[i?l('逐条重同步','Rephase each record'):l('连续运行','Free-running'),
    v.lowMissed,v.trial.missed.length,v.highMissed,num(v.driftDeg,7),
    v.guaranteed?l('有保证','Guaranteed'):l('余量不足','No guarantee'),v.firstGuarded??'—'])
  const selected=r.rephased.firstGuarded
  return panel(l('频偏会抵消触发步长吗？','Can clock offset cancel the trigger step?'),
    '<div class="controls">'+field('clockPpm',l('频率比偏差上限 / ppm','Ratio error bound / ppm'),r.ppm)+
      field('clockNs',l('单次起相误差上限 / ns','Start error bound / ns'),r.triggerNs)+'</div>'+
    note((r.cancels?l('连续运行时，以下频偏恰好抵消相邻记录间的触发步长。','This offset exactly cancels the phase step between free-running records. '):
      l('复算采用频偏下限。','Replay uses the lower frequency bound. '))+num(r.trialPpm,10)+' ppm',r.continuous.trial.missed.length>0)+
    table([l('触发方式','Timing'),l('下限漏码','Low misses'),l('复算漏码','Trial misses'),l('上限漏码','High misses'),
      l('漂移界 / °','Drift bound / °'),l('全范围覆盖','Full range'),l('首个达标 R','First safe R')],rows)+
    hint(l('三组漏码数都只计正宽度码，按当前起相复算，附加起相误差为零。覆盖保证允许任意共同起相、范围内任一恒定频偏及各次独立有界起相误差。余量不足时须另行核对。',
      'Miss counts use the current start and zero extra timing error. They exclude zero-width bins. Coverage bounds allow any shared start, a constant ratio error anywhere in range, and bounded per-record errors. A failed bound is inconclusive.'))+
    hint(l('连续运行按记录长度加计划延时触发。逐条重同步要求每条记录恢复到同一相位基准，再施加计划延时。首个达标次数只搜索 1–32 次。',
      'Free-running starts are spaced by a record plus the programmed delay. Rephasing restores a shared reference before applying the delay. The search covers 1–32 records.')),
    (selected && selected!==triggerCount?btn('useClockCount',l('重同步 ','Rephase ')+selected+l(' 次',' records')):'')+
    btn('clockJson',l('频偏与覆盖 JSON ↓','Clock limits JSON ↓')))
}
function triggerPanel() {
  const {cases,guard,firstGuarded,records,samples,cycles,zeroSupport,seed}=getTriggers()
  const tone=p.fft.sampleRate*cycles/samples
  const labels=l(['原地重复','独立随机','等间隔'],['Same start','Independent','Equally spaced'])
  const interval=guard.stepDeg*1e9/(360*tone)
  const error=guard.toleranceDeg*1e9/(360*tone)
  const precision=value=>value!==0 && Math.abs(value)<.000001?value.toExponential(4):num(value,9)
  const lower=value=>{
    const scale=10**(5-Math.floor(Math.log10(value)))
    return String(Math.floor(value*scale)/scale)
  }
  const message=guard.toleranceDeg>0?
    l('任意共同起相下，每次触发的附加相位误差绝对值严格小于 ','For any common start, keep each additional trigger error strictly below ')+
      lower(guard.toleranceDeg)+'° ('+lower(error)+' ns)'+l('，即可覆盖所有正宽度码。限制码 ',' to cover every positive-width bin. Limiting code ')+guard.code:
    guard.missPhaseDeg===null?l('没有正误差余量，临界点取决于等号判决。','No positive margin. Boundary ties can affect coverage.'):
      l('存在漏采起相。例如 ','One start that misses a reachable bin is ')+guard.missPhaseDeg+'° · '+l('遗漏码 ','misses code ')+guard.code
  return panel(l('频率固定时，怎样安排多次触发？','How should I trigger a fixed tone?'),
    '<div class="controls">'+field('triggerCount',l('触发次数 R（1–32）','Records R (1–32)'),records,1)+'</div>'+
    cells([[l('总采样点数','Total samples'),grouped(records*samples)],[l('等间隔步长','Phase step'),precision(guard.stepDeg)+'°'],
      [l('等效延时','Time step'),precision(interval)+' ns'],[l('首个有正余量的 R','First R with margin'),firstGuarded??'—']])+
    table([l('起相方案','Schedule'),l('空码','Empty'),l('可达码漏采','Reachable missed'),l('期望漏采数','Mean missed'),l('当前码计数','Count at cursor')],
      cases.map((r,i)=>[labels[i],r.empty,r.missedReachable,num(r.meanMissedReachable,5),grouped(r.counts[cursor])]))+
    note(message,guard.toleranceDeg===0)+
    hint(l('每组频率和总采样点数相同。原地和等间隔方案的均值对共同起相取平均，随机方案每条记录独立抽起相。固定种子 ',
      'All schedules use the same frequency and sample budget. Means average over a shared uniform start for repeated and stepped captures, and independent starts for random captures. Seed ')+seed+
      l('。零概率码 ',' · Zero-probability bins ')+zeroSupport.length)+
    table([l('记录','Record'),l('等间隔起相 / °','Stepped start / °'),l('新增可达码','New bins'),l('仍未覆盖','Still missed')],
      cases[2].triggers.map((r,i)=>[i+1,precision(r.startDeg),r.newReachable,r.missedReachable]))+
    hint(l('误差界基于无噪声、逐样本复位模型。不同 R 会重新排列全部相位，须分别核对。延时按输入正弦频率折算。','The bound assumes a noiseless converter reset before each sample. Changing R redistributes all phases. Recheck each schedule. Delays refer to the input sine.')),
    (firstGuarded && firstGuarded!==records?btn('useTriggerCount',l('采用 ','Use ')+firstGuarded+l(' 次触发',' records')):'')+
      btn('triggerJson',l('触发方案 JSON ↓','Trigger plan JSON ↓')))
}
function phaseView() {
  const {samples,stimulus,cases}=getPhases()
  const first=cases[0], k=cursor, tones=cases.map(r=>grouped(r.cycles)+l(' 周期',' cycles'))
  return panel(l('正弦同步采样，空码来自哪里？','Why are coherent sine bins empty?'),
    `<div class="controls">${field('phaseN',l('记录点数 N','Samples N'),samples,1)}${field('phaseC',l('周期数 C','Cycles C'),first.cycles,1)}${field('phaseStart',l('起相 / °','Start / °'),phasePlan.phaseDeg)}</div>`+
    hint(l(`按工程正弦设置，中心 ${num(stimulus.center)} LSB，振幅 ${num(stimulus.amplitude)} LSB，无抖动和比较器噪声。只使用模型，不读取导入记录。请用本区 JSON 保存采样设置。`,
      `Project sine at ${num(stimulus.center)} LSB center and ${num(stimulus.amplitude)} LSB amplitude. No jitter or comparator noise. The model ignores imports. Save these capture settings with this panel’s JSON.`))+
    table([l('周期','Cycles'),l('频率 / Hz','Tone / Hz'),l('不同相位','Phases'),l('每相位次数','Repeats'),l('空码','Empty'),l('漏掉的可达码','Reachable missed'),l('误用独立筛查','Misapplied IID flags')],
      cases.map(r=>[grouped(r.cycles),num(p.fft.sampleRate*r.cycles/samples,4),grouped(r.phases),grouped(r.repeats),r.empty,r.missedReachable,r.iidFlagsIfMisapplied]))+
    note(l(`采样率 ${grouped(p.fft.sampleRate)} Hz。N 和 C 的最大公约数为 ${first.repeats}，所以 ${grouped(samples)} 点仅访问 ${grouped(first.phases)} 个相位。最后一列故意套用独立抽样的全码筛查，不能用于验收。`,
      `At ${grouped(p.fft.sampleRate)} Hz, gcd(N, C) = ${first.repeats}. The ${grouped(samples)} samples visit ${grouped(first.phases)} distinct phases. The last column deliberately assumes independent draws. Do not use it for acceptance.`))+
    hint(cases.length>1?l('第二行选最近的互素周期数，等距时取较高频率。改为 0.1° 起相，再对照两行。','The second row uses the nearest coprime cycle count, favoring the higher tone on ties. Try a 0.1° start.'):
      l('周期数和点数已互素。不同相位也会落到同一码内，仍可能遗漏窄码。','N and C are coprime. Distinct phases can still hit the same code and miss narrow bins.')),
    btn('phaseReset',l('恢复采样','Reset capture'))+btn('phaseJson','JSON ↓'))+
    triggerPanel()+
    clockPanel()+
    panel(l('随机起相时，哪些码容易漏掉？','Which bins depend on the trigger phase?'),
      cells([[l('激励下零概率码','Zero source probability'),first.zeroSupport],
        [l('平均漏掉的可达码','Mean reachable bins missed'),cases.map(r=>num(r.meanMissedReachable)).join(' / ')]])+
      hint(l('每条记录只随机一次起相。按码宽在正弦上升段和下降段求交，合并覆盖的起相区间。曲线给出每个码的漏采概率，零概率码也会显示为 1。','One shared random start per record. The curves show miss probabilities after merging the rising and falling phase intervals. Codes with no source probability also show 1.'))+
      cursorBar()+legend(tones)+graph(cases.map(r=>r.miss),{...span(),title:l('空码概率','Empty-bin probability'),min:0,max:1})+
      table([l('周期','Cycles'),l('当前码计数','Count at cursor'),l('随机起相漏采率','Miss probability')],cases.map((r,i)=>[tones[i],grouped(r.counts[k]),num(100*r.miss[k],5)+'%'])),
      btn('tab-static',l('核对精确码宽 →','Check widths →'),'link'))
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
let rcSettings={...rcDefaults},rcTime=500,rcBottom=5
function rcBatch() {
  const {settings,conductance,draws,dcPass,rows}=campaign.rc
  const choices=name=>Array.from(new Set(settings.map(s=>s[name]))).map(v=>[v,v])
  const shown=rows.filter(({index})=>settings[index].stepPs===rcTime && settings[index].bottomPct===rcBottom)
  return panel(l('固定总电导，怎样分配开关？','Allocate a fixed total conductance'),
    hint(l(`独立批次 · ${grouped(draws)} 片 10 位交织阵列，总电导 ${num(conductance,4)} mS，充分建立时 ${grouped(dcPass)} 片通过。单位电容 8 fF，顶板寄生为零。`,
      `Separate batch · ${grouped(draws)} interleaved 10-bit arrays, ${num(conductance,4)} mS total, ${grouped(dcPass)} DC passes. 8 fF unit and no top stray.`))+
    `<div class="controls"><label>${l('建立 / ps','Step / ps')}${select('rcTime',rcTime,choices('stepPs'))}</label><label>${l('底板寄生 / %','Bottom stray / %')}${select('rcBottom',rcBottom,choices('bottomPct'))}</label></div>`+
    table(['α','R₀ / kΩ',l('位移 P95','Shift P95'),l('通过','Pass'),l('有缺码','Missing'),l('平均 pJ','Mean pJ'),l('首片','First die')],
      shown.map(row=>{
        const s=settings[row.index]
        return [s.scaling,num(s.rKohm,5),num(row.p95,5),grouped(row.pass),grouped(row.missing),num(row.meanPj,4),btn('inspectRc-'+row.index,l('载入','Load'))]
      }))+
    hint(l('评分限值 0.75 LSB。位移 P95 的单位为 LSB。载入首片会替换工程并清空外部数据。','Limit 0.75 LSB. Shift P95 is in LSB. Loading the first die replaces the project and clears imported data.')),btn('rcBatchJson','JSON ↓'))
}
function rcView() {
  const net=cache.net??=circuit(p,rcSettings)
  const curve=cache.rcCurve??=net.linearity()
  const r=net.trace(input),s=rcSettings,step=r.steps[bit]
  const {dc,settled,worst,peakShift,meanFj}=curve
  const wave=r.wave
  const inputs=[
    ['unitFf',l('单元电容','Unit C')+' / fF'],['rKohm',l('最低位开关','LSB switch')+' / kΩ'],
    ['scaling',l('电导指数 α','Exponent α')],['stepPs',l('每拍建立','Step')+' / ps'],
    ['topFf',l('顶板寄生','Top stray')+' / fF'],['bottomPct',l('底板寄生','Bottom stray')+' / %']
  ]
  return panel(l('逐位切换时，顶板电压能跟上吗？','Does the top plate settle before each decision?'),
    `<div class="controls">${inputs.map(([key,name])=>field(key,name,s[key])).join('')}</div>`+
    hint(l('独立 RC 网络沿用工程电容和失调，替代左侧残留系数。各位开关电导正比于标称权重的 α 次方。切换工程重置本页参数，请单独导出。','Uses project capacitors and offset, replacing scalar residual with a coupled RC network. Conductance scales as nominal weight to power α. Export these settings separately before changing projects.'))+
    cells([[l('本次转换','Output'),r.code],[l('时常数范围','Mode time constants'),num(Math.min(...net.tau))+' … '+num(Math.max(...net.tau))+' ps'],
      [l('最大边界位移','Max edge shift'),num(peakShift,5)+' LSB'],[l('均匀输入平均供能','Mean supply energy'),num(meanFj/1000,5)+' pJ']]),
    btn('rcReset',l('恢复 RC 默认值','Reset RC'))+btn('rcSetup',l('瞬态参数 ↓','Settings ↓')))+
    panel(l('开关响应与判决','Switch response and decision'),
      `<div class="row">${field('input',l('输入','Input')+' / LSB',input)}<b>B${step.bit} · ${num(step.ps,4)} ps</b></div>`+
      legend([l('顶板 / LSB','Top / LSB'),l('稳态目标 / LSB','DC target / LSB'),l('输入减失调','Input minus offset')])+
      graph([wave.map(x=>x.dac),wave.map(x=>x.target),wave.map(()=>input-net.offset)],
        {title:'DAC / LSB',cursor:(bit+1)*32,axis:i=>wave[i].ps,stepSeries:1})+
      hint(l('横轴为时间 / ps，每拍 32 个显示点。选择位查看该拍结束时的电压。','Time in ps, 32 display samples per step. Select a bit to inspect the final sample.'))+
      `<div class="actions">${r.steps.map((v,i)=>btn('bit-'+i,'B'+v.bit,i===bit?'active':'')).join('')}</div>`+
      table([l('开关 / kΩ','R / kΩ'),l('目标','Target'),l('顶板','Top'),l('阈值','Threshold'),l('建立误差','Error'),l('保留','Keep')],
        [[num(net.resistance[bit],6),num(step.target,6),num(step.dac,6),num(step.threshold,6),num(step.error,6),Number(step.keep)]])+
      hint(l(`本次参考源供能 ${num(r.supplyFj/1000,6)} pJ，开关耗散 ${num(r.heatFj/1000,6)} pJ，复位前储能 ${num(r.resetFj/1000,6)} pJ。只计阵列充放电。`,
        `Reference ${num(r.supplyFj/1000,6)} pJ, switch loss ${num(r.heatFj/1000,6)} pJ, stored before reset ${num(r.resetFj/1000,6)} pJ. Array only.`)),btn('rcSteps',l('波形 ↓','Waveform ↓')))+
    panel(l('相对充分建立的边界位移','Shift from fully settled boundaries'),
      table([l('状态','State'),l('缺码','Missing'),'|DNL|','|INL|','RMS / LSB'],[dc,settled].map((a,i)=>[i?l('当前时长','Timed'):l('充分建立','DC'),a.missing,num(a.peakDnl,5),num(a.peakInl,5),num(a.rawRms,5)]))+
      graph([curve.error],{...span(),title:'Edge shift / LSB'})+
      `<div class="row">${field('cursor',l('边界','Edge'),cursor,1)}<b>${num(curve.error[cursor],7)} LSB</b>${btn('zoom',zoom?l('全图','Full'):l('放大','Zoom'))}${btn('code-'+worst,l('最大位移','Worst edge'))}</div>`,
      btn('rcLimits',l('边界 ↓','Edges ↓')))+rcBatch()
}

function studyView() {
  const names=chapterList.map(row=>l(row[1],row[2]))
  const controls=`<div class="actions">${chapters.map((key,i)=>btn('chapter-'+key,names[i],chapter===key?'active':'')).join('')}</div>`
  return controls+({study:symmetryView,bias:biasView,budget:budgetView,retest:retestView})[chapter]()
}

const campaigns=()=>layouts().slice(1)
const campaignSave=()=>btn('campaignJson','JSON ↓')
function budgetView() {
  const {budget,total}=campaign
  return panel(l('多测几个档位，还是提高参考分辨率？','Scan more trims or improve resolution?'),
    note(l(`同一批 ${grouped(total)} 片，10 bit、单元 σ 2.4%，参考源误差界 1/64 LSB。每组独立验收，限值 0.75 LSB。`,
      `Same ${grouped(total)} simulated draws, 10 bits, cell σ 2.4%, reference bound 1/64 LSB. Separate verification at 0.75 LSB.`))+
    hint(l('F 为参考源附加位数，B 为全扫档位预算。「真实达标」在锁定后用模型精确计算，包含部分无法判定的样本。读数均值含筛查和独立验收。','F = extra source bits, B = full scan budget. True passes use the frozen trim and include some unresolved cases. Mean reads include screening and verification.')),campaignSave())+
    campaigns().map(([key,title])=>{
      const cells=budget.cells.filter(c=>c.layout===key), row=budget.pairs.find(c=>c.layout===key && c.x===5 && c.y===7)
      return panel(title,table(['F','B',l('通过','Pass'),l('未通过','Fail'),l('无法判定','Unresolved'),l('真实达标','True pass'),l('平均读数','Mean reads')],
        cells.map(c=>[c.fraction,c.budget,grouped(c.pass),grouped(c.fail),grouped(c.unresolved),grouped(c.selectedPass),grouped(Math.round(c.reads/total))]),4)+
        hint(l(`同片配对，只有 F4/B12 确认通过的有 ${grouped(row.onlyX)} 片，只有 F7/B4 确认通过的有 ${grouped(row.onlyY)} 片。`,
          `Paired draws confirmed by F4/B12 alone: ${grouped(row.onlyX)}. Confirmed by F7/B4 alone: ${grouped(row.onlyY)}.`)))
    }).join('')
}

function retestView() {
  return panel(l('固定档位后，还需多少次转换？','How many extra conversions after trim lock?'),
    note(l(`每行 ${grouped(campaign.total)} 片。首轮用 F4/B4，仅在无法判定时补测。分两路独立比较，分别追加局部读数和整轮 F7 扫描，都保留首轮约束。`,
      `${grouped(campaign.total)} draws per row. Retest unresolved F4/B4 cases only. Each arm combines the original bounds with either targeted readings or an independent full F7 scan.`))+
    hint(l('三列「待定」均为剩余无法判定的片数。新增读数取整批总和。两路使用不同的参考源误差序列。','Unresolved counts are shown after each strategy. Read totals exclude the initial scan. The arms use different reference error sequences.')),campaignSave())+
    campaign.retest.groups.map(({name,sigma,slope,bow,offset,memory})=>{
      const data=campaign.retest.cells.filter(c=>c.group===name)
      const label=key=>campaigns().find(([k])=>k===key)[1]
      return panel(name==='matched'?l('原批次','Matched cohort'):l('改变误差分布','Shifted cohort'),
        hint(`σ ${sigma}%　·　y ${slope}%　·　r² ${bow}%　·　offset ${offset} LSB　·　ρ ${memory}`)+
        table([l('布局','Layout'),l('首轮待定','Initial'),l('补测待定','Targeted'),l('全扫待定','Full'),l('补测读数','Extra reads'),l('全扫读数','Full reads')],
          data.map(c=>[label(c.layout),...[c.initial.unresolved,c.focused.unresolved,c.full.unresolved,c.fineReads,c.fullReads].map(grouped)]))+
        hint(l('只有局部补测能判定 / 只有整轮复扫能判定','Decided by targeted only / full only')+'　'+data.map(c=>label(c.layout)+' '+c.focusedOnly+' / '+c.fullOnly).join('　')))
    }).join('')+panel(l('逐片查看原批次','Inspect a matched die'),
      `<div class="actions">${btn('recovery',l('两次补测确认通过','Pass after two reads'))}${btn('ambiguous',l('仍无法判定','Still unresolved'))}</div>`)
}

function stressTable() {
  const labels={constant:l('固定','Constant'),alternating:l('交替','Alternating'),drift:l('线性漂移','Drift'),
    understated:l('低报','Understated'),restored:l('如实声明','Restored')}
  return panel(l('批次反例检查','Batch stress test'),
    hint(l(`每行 ${grouped(campaign.total)} 片，统计补测后的判定。前三种误差在 ±1/64 LSB 内。后两种均固定偏置 +1/8 LSB，分别声明 1/64 和 1/8。两组各自按声明值制定补测计划。`,
      `After retest, ${grouped(campaign.total)} draws each. The first three profiles stay within ±1/64 LSB. The last two apply +1/8 LSB with bounds 1/64 and 1/8. Each bound drives its own retest plan.`))+
    campaigns().map(([key,title])=>`<h3>${title}</h3>`+table([l('误差','Error'),l('误通过','False pass'),l('误拒绝','False fail'),l('真值越界','Outside'),l('无法判定','Unresolved')],
      campaign.stress.filter(c=>c.layout===key).map(({name,focused:r})=>[labels[name],r.falsePass,r.falseFail,r.outside,grouped(r.unresolved)]),3)).join(''),campaignSave())
}

function biasView() {
  const data=cache.bias??=biasCapture(), {project,actual,bias,coarse,extra}=data
  const rows=[0,1/64,1/32,1/16,1/8,1/4].map(e=>biasReplay(data,e))
  return panel(l('同一份读数，能给出错误的通过结论吗？','Can one record lead to a false pass?'),
    note(l('固定仿真反例。参考源始终多输出 0.125 LSB，但首次分析只声明 ±0.015625 LSB。所有行都使用同一份已锁档记录。','Fixed simulation. The source delivers 0.125 LSB too much, while the initial analysis declares only ±0.015625 LSB. Every row reuses one frozen capture.'),true)+
    cells([[l('模型真实峰值','True peak'),num(actual,6)+' LSB'],[l('验收限值','Limit'),project.probe.limit+' LSB'],
      [l('阵列种子','Die seed'),project.die.seed],[l('读数 / 其中补测','Reads / extra'),grouped(coarse+extra)+' / '+extra]])+
    table([l('声明 ±ε','Declared ±ε'),l('满足假设','Assumption'),l('下界','Lower'),l('上界','Upper'),l('判定','Decision')],
      rows.map(r=>[r.epsilon,r.assumption?l('是','Yes'):l('否','No'),r.lower,r.upper,
      r.decision==='pass'?l('误通过','False pass'):l('无法判定','Unresolved')]),1)+
    hint(l(`声明实际偏置大小 ${bias} LSB 后，区间覆盖真值，但还不足以证明超限。下载档位和记录，修改误差界后在「逐片验收」重新导入 CSV。`,
      `With the actual ${bias} LSB bound, the interval covers the truth but cannot establish failure. Download the project and record, change the bound in Verify, then reload the CSV.`)),
    btn('biasProject',l('锁档工程 ↓','Project ↓'))+btn('biasCsv',l('偏置记录 ↓','Biased CSV ↓')))+stressTable()
}

function symmetryView() {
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

const currentProbe=()=>cache.measure??=(imports.probe?replay(p,imports.probe):measure(p))
const hardware=()=>cache.hardware??=fixedTest(p,d.adc,imports.pairs,precision)
let precision=12, direction='jitterRms', selectedPoint=0, carrySource='pico'
const getSweep=()=>cache.sweep??=sweepTest(p,d.adc,direction)

function refinement(initial) {
  const tools=btn('recovery',l('两次补测案例','Two readings'))+btn('ambiguous',l('仍未判定案例','Unresolved case'))
  if (initial.decision!=='unresolved') return panel(l('选择性补测','Targeted retest'),hint(l('首轮结论明确，无需补测。载入右侧案例，查看如何收窄跨越限值的区间。','The first verdict is conclusive. Load an example to see how targeted readings narrow the bounds.')),tools)
  const q=cache.refine??=refineReport(p)
  const status=v=>({pass:l('通过','Pass'),fail:l('未通过','Fail'),unresolved:l('无法判定','Unresolved')})[v]
  const last=q.history.at(-1)
  return panel(l('锁定档位，仅补测临界阈值','Retest with trim frozen'),
    `<div class="duo"><div class="stack">${cells([[l('补测结论','Retest'),status(q.decision)],[l('补测读数','Extra reads'),q.probes],[l('全量复扫读数','Full rescan'),grouped(q.fullCalls)],[l('全量复扫结论','Full verdict'),status(q.combined.decision)]])}
    ${hint(l(`参考源附加位提高至 ${q.fine}，误差界不变。补测与全量复扫各自合并首轮证据。`,`Fine resolution uses ${q.fine} extra bits with the same error bound. Each method retains the initial capture.`))}</div>
    <div class="stack">${q.history.map(step=>{
      const span=Math.max(.01,initial.verification.upper-initial.verification.lower)
      return `<div><div class="row"><b>${l('追加 ','Extra ')}${step.probes}</b><code>${num(step.lower,6)} … ${num(step.upper,6)}</code></div>
      <div class="interval"><div style="left:${100*(step.lower-initial.verification.lower)/span}%;width:${100*(step.upper-step.lower)/span}%;background:${step.decision==='pass'?colors[2]:colors[0]}"></div>
      <i style="left:${100*(p.probe.limit-initial.verification.lower)/span}%"></i></div></div>`
    }).join('')}${hint(l('橙线为限值。每行保留所有既有读数的约束。','Orange marks the limit. Each row retains all previous constraints.'))}</div></div>`+
    note(l(`补测后仍有 ${last.critical} 个码的误差上界越限。事后模型真值为 ${num(q.actual,6)} LSB。`,
      `${last.critical} code bounds still exceed the limit. Post-test model score is ${num(q.actual,6)} LSB.`),q.decision!=='pass')+
    `<div class="actions">${btn('refinedCsv',l('合并记录 ↓','Combined CSV ↓'))}${btn('refinedJson','JSON ↓')}</div>`,tools)
}
function benchView(r) {
  const {bits,criticalEdges,queries}=cache.plan??=schedule(p,r)
  const tools=btn('mergedCsv',l('当前记录 ↓','Capture ↓'))
  const title=l('外部补测计划','Bench retest plan')
  if(!queries.length) return panel(title,hint(r.decision==='unresolved'?
    l('当前精度和误差界下，无法再生成保证收窄区间的中点。','No guaranteed midpoint refinement remains at this resolution and error bound.'):
    l('这份记录已有结论，无需补测。','The record is conclusive. No retest needed.')),tools)
  return panel(title,
    note(l(`涉及 ${grouped(criticalEdges)} 条边界，下一轮共 ${grouped(queries.length)} 个电压点。请固定器件、档位和参考源，使用至少 ${bits} 个附加位，误差仍须在 ±ε 内。`,
      `${grouped(criticalEdges)} affected edges, ${grouped(queries.length)} test voltages. Keep the device, trim and reference fixed. Use at least ${bits} extra bits, still within ±ε.`))+
    table(['inputLsb','inputV',l('目标边界数','Edges')],queries.slice(0,6).map(q=>[q.inputLsb,num(q.inputLsb*p.vref/d.adc.size,10),q.edges.length]))+
    hint(l('表格最多展示前 6 点。下载完整计划，每点测一次，按 code,inputLsb 回传。顺序不限，保留计划中的精确 inputLsb。','First six shown. Download all points. Return one code,inputLsb per request, in any order, preserving the exact requested inputLsb.')),
    tools+btn('requestCsv',l('电压计划 ↓','Plan ↓'))+btn('answerImport',l('追加本轮读数','Append answers'),'primary'))
}

function displayedProbe() {
  const initial=currentProbe()
  if(!cache.after) return initial
  if(!cache.combined) {
    const {codes,inputs}=initial.verification.log
    const {capture,decision}=cache.refine
    const verification=assess(d.adc.size,codes.concat(capture.codes),inputs.concat(capture.inputs),p.probe.epsilon)
    cache.combined={decision,verification}
  }
  return cache.combined
}
function probeView() {
  const m=p.probe, r=currentProbe(), first=r.verification
  const verdict={pass:l('通过','PASS'),fail:l('未通过','FAIL'),unresolved:l('无法判定','UNRESOLVED')}[r.decision]
  const k=cursor
  const setup=panel(l('已知设定电压和输出码，能否验收？','Verify from requested voltages and output codes'),
    `<div class="controls">${field('fraction',l('参考源附加位','Extra bits'),m.fraction,1)}${field('epsilon',l('误差界 / LSB','Bound / LSB'),m.epsilon,1/64)}${field('budget',l('全扫预算','Full scans'),m.budget,1)}${field('limit',l('线性限值 / LSB','Limit / LSB'),m.limit,.05)}</div>`+
    hint(l('假设转换单调且稳定，所有输入误差都在 ±ε 内。导入前设置误差界。CSV 表头 code,inputLsb，一行一次读数。','Assumes a stationary monotone converter and input error within ±ε. Set the bound before importing code,inputLsb records.'))+
    note((imports.probe?l('回放结论','Replay'):l('首轮结论','Initial verdict'))+`　<b>${verdict}</b>　${num(first.lower,5)} ≤ max(|DNL|, |INL|) ≤ ${num(first.upper,5)} LSB`,r.decision!=='pass'),
    btn('probeImport',l('回放外部记录','Load capture'))+(imports.probe?btn('simulation',l('返回仿真','Simulate')):btn('probeCsv',l('验收记录 ↓','Capture ↓')))+btn('probeJson','JSON ↓'))
  const selection=imports.probe?note(l(`外部区间回放，共 ${grouped(r.calls)} 次读数。结果不依赖仿真阵列。CSV 无法证明器件身份、档位或采集独立性。`,`External interval replay of ${grouped(r.calls)} readings, independent of the simulation. The CSV cannot establish device identity, trim or independent acquisition.`),true):
    panel(l('先筛档，再锁定并独立复测','Screen, freeze and retest'),
      `<div class="duo"><div class="stack">${cells([[l('最高位 / 次高位','MSB / next'),r.choice.x+' / '+r.choice.y+' Cᵤ'],[l('总转换次数','Reads'),grouped(r.calls)],[l('排除 / 未全扫','Pruned / deferred'),r.pruned+' / '+r.deferred],[l('全扫 / 验收','Scans / retest'),r.scans+' / 1']])}
      <div>${hint(l('相对全档逐码扫描的读数比例','Reads vs exhaustive scan')+'　'+num(100*r.calls/r.exhaustive,1)+'%')}${bar(r.calls,r.exhaustive,colors[0])}</div></div>
      <div>${table([l('修调','Trim'),l('评分下界','Low'),l('上界','High')],r.grid.filter(c=>c.status==='measured').map(c=>[(c===r.choice?'✓ ':'')+c.x+' / '+c.y,num(c.lower,4),num(c.upper,4)]))}</div></div>`+
      hint(l('筛查主要进位附近的阈值，再逐码测量有潜力的档位。按评分上界选档，独立验收不参与选档。','Probe carry regions, then scan promising settings. Select the smallest upper bound. A new capture determines the verdict.'))+
      note(l(`事后核对 · 模型真值 ${num(r.actual,5)}，全档最优 ${num(r.oracle.value,5)}。这次选择比最优多 ${num(r.actual-r.oracle.value,5)} LSB，测量给出的损失上界为 ${num(r.regretBound,5)} LSB。`,
       `Post-test · True score ${num(r.actual,5)}, grid optimum ${num(r.oracle.value,5)}. Excess ${num(r.actual-r.oracle.value,5)} LSB vs a measured bound of ${num(r.regretBound,5)} LSB.`)),
      btn('takeProbe',l('应用档位 →','Apply trim →'),'primary'))
  const retest=imports.probe?benchView(r):refinement(r)
  const {verification:t,decision}=displayedProbe()
  const min=t.lo.slice(0,-1).map((v,i)=>v-i),max=t.hi.slice(0,-1).map((v,i)=>v-i)
  const minDnl=min.map((_,i)=>Math.max(0,t.lo[i+1]-t.hi[i])-1)
  const maxDnl=max.map((_,i)=>t.hi[i+1]-t.lo[i]-1)
  const metric=cache.dnl?'DNL':'INL'
  const switches=(cache.refine?.probes?
    btn('beforeBounds',l('首轮','Before'),cache.after?'':'active')+btn('afterBounds',l('补测后','After'),cache.after?'active':''):'')+
    btn('inlBounds','INL',cache.dnl?'':'active')+btn('dnlBounds','DNL',cache.dnl?'active':'')
  const fit=cache.envelope??=bestEnvelope(t)
  return setup+retest+selection+panel(l('逐码验收区间','Per-code bounds'),
    `<div class="row"><div class="actions">${switches}</div><code>${num(t.lower,7)} ≤ S ≤ ${num(t.upper,7)} LSB</code></div>`+
    cells([['INL / LSB',num(min[k],5)+' … '+num(max[k],5)],['DNL / LSB',num(Math.max(0,t.lo[k+1]-t.hi[k])-1,5)+' … '+num(t.hi[k+1]-t.lo[k]-1,5)],
      [l('最小码宽下界','Min. width bound'),num(t.minWidth,5)],[l('未证实正宽度的码','Possibly empty'),t.unresolved]])+
    legend([metric+l(' 下界',' lower'),metric+l(' 上界',' upper')])+graph(cache.dnl?[minDnl,maxDnl]:[min,max],{...span(),title:metric+' bounds'})+
    `<div class="row">${field('cursor',l('码值','Code'),cursor,1)}${btn('zoom',zoom?l('全图','Full'):l('放大','Zoom'))}${btn('code-'+(decision==='fail'?t.witness:t.worst),l('定位限制码','Limiting code'))}</div>`+
    range('cursor','Code',cursor,d.adc.size-1)+
    hint(l(`所有边界同时满足闭区间约束时，最低可达评分约为 ${num(fit.high,7)} LSB。拟合曲线只代表一种边界组合，不能作为实测值。`,`Minimum score under all closed bounds ≈ ${num(fit.high,7)} LSB. The fit is one possible curve under the relaxation, not a measurement.`)),
    btn('boundsCsv',l('区间 CSV ↓','Bounds CSV ↓'))+btn('envelopeCsv',l('联合拟合 ↓','Fit CSV ↓')))
}

let tickIndex=15
function timing() {
  const r=trace[tickIndex], count=20
  const first=Math.max(0,Math.min(trace.length-count,tickIndex-15))
  const data=trace.slice(first,first+count)
  let svg=`<svg role="img" aria-label="RTL trace" viewBox="0 0 875 294" data-cycle-start="${first}"><rect width="875" height="294" fill="#101f36"/>`
  const X=i=>112+37*i
  for (const [i,v] of data.entries()) {
    const x=X(i)
    svg+=`<path d="M${x} 26 v255" stroke="#29405b"/><text x="${x+18}" y="19" fill="#bdd0ed" text-anchor="middle">${v.cycle}</text>`
  }
  const signals=['reset','start','compare','busy','trial','valid','code','fixedReady','fixedWord','romWord']
  for (const [j,key] of signals.entries()) {
    const color=key==='reset'?'#ffc18b':j<3?'#a6b9ff':'#6cd7ec',y=43+25*j
    svg+=`<text x="10" y="${y+3}" fill="#dee9ff">${key}</text>`
    if (['code','trial','fixedWord','romWord'].includes(key)) {
      let start=0
      for(let end=1;end<=count;end++) {
        if(end<count && data[end][key]===data[start][key] && data[end].fixedReady===data[start].fixedReady) continue
        const x=X(start), w=X(end)-x
        const val=key.endsWith('Word')&&!data[start].fixedReady?'—':data[start][key]
        svg+=`<path d="M${x} ${y} l4 -9 h${w-8} l4 9 -4 9 h-${w-8}Z" fill="#1e3652" stroke="#486684"/><text fill="#e7f7ff" text-anchor="middle" font-size="10" x="${x+w/2}" y="${y+3}">${val}</text>`
        start=end
      }
    } else {
      let path=`M${X(0)} ${y+(data[0][key]?-7:7)}`
      data.forEach((v,i)=>path+=`V${y+(v[key]?-7:7)} H${X(i+1)}`)
      svg+=`<path d="${path}" stroke="${color}" stroke-width="1.6" fill="none"/>`
    }
  }
  svg+=`<rect x="${X(tickIndex-first)}" y="4" width="37" height="276" rx="4" fill="#f5b34f22" stroke="#ffbf68"/></svg>`
  const state=r.reset?l('同步复位','Reset'):r.valid?l('输出码有效','Valid code'):r.fixedReady?l('重建结果有效','Reconstruction ready'):r.busy?l('逐位转换','Converting'):l('空闲','Idle')
  return panel(l('时钟回放 · Icarus Verilog','Clock trace · Icarus Verilog'),
    hint(l('固定记录来自 gradient 工程的前 65 拍，包含中途复位及背靠背转换。每列是上升沿后 1 ns 的读数，不随左侧工程变化。','First 65 cycles of the gradient co-simulation, sampled 1 ns after each rising edge. Includes abort and consecutive conversions. Independent of the editor.'))+
    `<div class="timing">${svg}</div><div class="row"><b>${l('第 ','Cycle ')}${r.cycle} · ${state}</b><div class="actions">${btn('tick-3',l('复位','Reset'))}${btn('tick-14','valid') }${btn('tick-15','ready')}</div></div>`+
    range('tick','Clock sample',tickIndex,trace.length-1)+cells([['trial / code',r.trial+' / '+r.code],['fixed / ROM · LSB',r.fixedReady?(r.fixedWord/64)+' / '+(r.romWord/64):'—']])+
    hint(l('第 15 拍输出原码 512。第 16 拍，两条校准通路同时输出 32657 / 64 LSB，控制器也在这一拍接受下一次转换。','Cycle 15 delivers code 512. At cycle 16 both paths return 32657 / 64 LSB while the next conversion starts.')),
    btn('clockCsv','CSV ↓'))
}

function fixedView() {
  const control=`<label>${l('系数小数位 ','Fractional bits ')}${select('precision',precision,[6,8,10,12,14,16].map(i=>[i,i]))}</label>`
  let report
  try { report=hardware() } catch(e) { return panel('RTL',note(e.message,true),control) }
  const {fixed:f,metrics:r}=report
  const trace=correctCode(cursor,f)
  const value=trace.value
  const original=(imports.pairs||getFit().learned).lut[cursor]
  return panel(l('定点逐位校正器','Fixed-point bit correction'),
    hint((imports.pairs?l('使用外部配对系数。','Using imported pair coefficients. '):l('使用模拟配对系数。','Using simulated coefficients. '))+
      l('两条路径都输出 6 位小数。逐码等权比较与浮点校准的偏差。','Both paths use six output fractional bits. Each code has equal weight against floating-point correction.'))+
    table([l('实现','Path'),l('数据位数','Stored bits'),'RMS / LSB',l('峰值 / LSB','Peak / LSB'),l('饱和','Clipped')],
      [['ROM',grouped(r.romStorageBits),num(r.romRms,6),num(r.romPeak,6),r.romSaturated],
       [l('按位求和','Bit terms'),grouped(r.weightedStorageBits),num(r.fixedRms,6),num(r.fixedPeak,6),r.fixedSaturated]])+
    note(l(`两种实现有 ${r.disagreements} 个输出字不同。存储位数比 ${num(r.storageReduction,2)}∶1，仅统计系数与表项，不含加法器、布线或寄存器。`,
      `${r.disagreements} output words differ. Storage ratio ${num(r.storageReduction,2)}:1 counts table and coefficient bits only. Adders, registers and routing are excluded.`))+
    `<div class="actions">${btn('parameters','Verilog ↓','primary')}${btn('weights',l('系数 ↓','Coefficients ↓'))}${btn('rom','ROM ↓')}</div>`,control)+
    panel(l('按位累加','Bit contributions'),
      `<div class="row">${field('cursor',l('输入码','Input code'),cursor,1)}<b>${cursor.toString(2).padStart(d.adc.bits,'0')}</b></div>`+range('cursor','Code',cursor,d.adc.size-1)+
      cells([[l('输出字','Output word'),'0x'+trace.word.toString(16)],[l('整数累加器','Accumulator'),trace.accumulator],[l('浮点 / LSB','Float / LSB'),num(original,6)],[l('定点 / LSB','Fixed / LSB'),num(value,6)]])+
      table(['Bit',l('浮点系数','Float'),l('有符号整数','Signed word'),l('带符号贡献','Contribution')],Array.from(f.quantized,(v,i)=>[i?'B'+(f.bits-i):'DC',num(f.sourceCoefficients[i],7),v,(!i||(cursor&(f.size>>i)))?v:-v])))
}
function sweepView() {
  const options=[['jitterRms',l('孔径抖动 / ps','Jitter / ps')],['requestedFrequency',l('输入频率 / kHz','Frequency / kHz')],['comparatorNoiseRms',l('比较噪声 / LSB','Noise / LSB')]]
  const tools=select('direction',direction,options).replace('<select','<select aria-label="Sweep"')
  let s
  try { s=getSweep() } catch(e) { return panel('ENOB',note(e.message,true),tools+btn('tab-fft','FFT')) }
  const x=i=>direction==='requestedFrequency'?s.points[i].tone.toneFrequency/1000:s.values[i]*(direction==='jitterRms'?1e12:1)
  const k=selectedPoint, a=s.points[k], target=s.threshold.targetEnobBits
  const hit=s.points.findIndex(point=>point.calibrated.enobBits.median<=target)
  const crossing=hit>0?num(x(hit-1),5)+' … '+num(x(hit),5):l('扫描内未达到','Not reached')
  const label=options.find(opt=>opt[0]===direction)[1]
  const raw=s.points.map(pt=>pt.raw.enobBits.median),cal=s.points.map(pt=>pt.calibrated.enobBits.median)
  const low=s.points.map(pt=>pt.calibrated.enobBits.p05),high=s.points.map(pt=>pt.calibrated.enobBits.p95)
  const lower=Math.floor(Math.min(...raw,...low,target)-.1),upper=Math.ceil(Math.max(...raw,...high)+.1)
  return panel(l('动态性能扫描','Dynamic sweeps'),
    hint(l(`纯仿真 · 每点 6 条独立噪声记录，${a.length} 点相干采样，矩形窗。横轴按测试点等距排列，点击读取实际值。`,
      `Simulation · Six noise records per point, ${a.length} coherent samples, rectangular window. The horizontal axis shows equally spaced tests. Select to inspect.`))+
    cells([[label,num(x(k),5)],[l('下降 1 bit 的首个区间','First 1-bit drop'),crossing],['ENOB · '+l('原始 → 校准','raw → fit'),num(raw[k])+' → '+num(cal[k])],['P05 … P95',num(low[k])+' … '+num(high[k])]])+
    legend([l('原始','Raw'),l('位校准','Corrected'),l('下降 1 bit','−1 bit')])+
    graph([raw,cal,cal.map(()=>target)],{title:'ENOB',axis:x,action:'point',cursor:k,min:lower,max:upper,height:246})+
    range('point',label,k,raw.length-1)+hint(l('分位数描述各次采集的离散程度。阈值相对首个校准中位数定义。改变频谱页的采样率、输入周期和固定噪声后可重跑。','Percentiles describe capture spread. Drop is relative to the first corrected median. Change rate, cycles or fixed noise on the spectrum tab.')),
    tools+btn('sweepJson','JSON ↓'))+panel(l('逐点读数','Readings'),
      table([label,'f / kHz','ENOB','ENOB*','P05*','P95*','SINAD* / dB'],s.points.map((pt,i)=>[btn('point-'+i,num(x(i),5),'link'),num(pt.tone.toneFrequency/1000),num(raw[i]),num(cal[i]),num(low[i]),num(high[i]),num(pt.calibrated.sinadDb.median)]),k)+
      hint(l('* 表示逐位回归后的结果，未标分位的列为中位数。','* denotes bit correction. Values are medians unless labeled otherwise.')),btn('tab-fft','FFT →'))
}
function currentCarry() {
  return carryReport(carrySource==='pico'?pico:carryGroups(carrySource==='hist'?getHist().dnl:d.static.dnl))
}
function carryView() {
  const r=currentCarry(), publicData=carrySource==='pico'
  const source=select('carrySource',carrySource,[['pico',l('Pico 公开数据','Published Pico')],['model',l('当前阵列','Current die')],['hist',l('码密度结果','Histogram')]]).replace('<select','<select aria-label="DNL source"')
  const max=Math.max(1,...r.rows.map(row=>Math.abs(row.mean)))
  const pretty=x=>x===null?'—':num(x,5)
  return panel(l('哪一位进位时，码宽突变？','Which carries predict wide codes?'),
    (publicData?note(l('独立公开记录 · Raspberry Pi Pico，12 位。仅使用原文 DNL 图的分组统计，不是本机实测。','Published 12-bit Raspberry Pi Pico ADC. Aggregated DNL chart values, measured by the source author.')):'')+
    cells([[l('最大绝对均值组','Largest mean magnitude'),'B'+r.peak.bit+' · '+pretty(r.peak.mean)+' LSB'],[l('留出覆盖','Tested / observed'),r.held+' / '+r.count],[l('预测 DNL = 0 的 RMS','Zero model RMS'),pretty(r.zero)],[l('分组预测 RMS','Carry model RMS'),pretty(r.rms)]])+
    `<div class="carry">${r.rows.map(q=>`<div><b>B${q.bit}</b><div><i style="width:${50*Math.abs(q.mean)/max}%;left:${q.mean<0?50-50*Math.abs(q.mean)/max:50}%;background:${q.mean<0?colors[1]:colors[0]}"></i></div><code>${pretty(q.mean)}</code></div>`).join('')}</div>`+
    hint(l('将码 k 按 k+1 末尾的二进制零个数分组。每次留出四分之一码域，用其余区域的同组均值预测。训练区没有同组数据时不评分。','Group code k by trailing zeroes in k+1. Hold out one quarter of the code range and predict from the other quarters. Unseen groups remain unscored.')),
    source+btn('carryJson','JSON ↓'))+
    panel(l('按区域复核','Regional check'),table(['Bit','N','μ','σ','Q1','Q2','Q3','Q4'],r.rows.map(g=>['B'+g.bit,g.count,pretty(g.mean),pretty(g.sd),...g.regions.map(pretty)]),r.peak.bit)+
      hint(l('Q1–Q4 是各四分之一码域中的分组均值。相同的异常模式可由多种电路效应引起，不能据此唯一确定电容值。','Q1–Q4 are regional means. Several circuit effects can produce a similar pattern. Capacitor values are not uniquely identified.'))+
      (publicData?`<a href="${pico.url}" target="_blank" rel="noreferrer">Markomo · ADC DNL · 2021 ↗</a>`:''))
}


let layoutIndex=6,layoutCase=2,layoutSeed=layoutData.report.first
const placementRows=()=>comparePlacement(layoutData.plans,layoutSeed,layoutData.report.cases[layoutCase].setting)
function exportMask(row) {
  const keys=['column','row','bit','dummy']
  const n=sequence(1024)
  return csv(keys,[n.map(i=>i%32),n.map(i=>Math.floor(i/32)),n.map(i=>9-row.banks[i]),n.map(i=>+(row.banks[i]===10))])
}
function layoutsView() {
  const {report,plans}=layoutData
  const current=report.cases[layoutCase]
  const {sigma,slope,bow,twist,quartic}=current.setting
  const names=layouts().map(x=>x[1]).concat(plans.map(p=>'λ = '+p.penalty))
  const data=placementRows()
  function card(i) {
    const r=data[i], s=current.rows[i]
    return panel(names[i],`<div class="eyebrow">${r.cuts} / 1984　${l('跨组邻接边','Bank boundaries')}</div>
      <div class="canvas"><canvas data-mask="${i}" role="img" aria-label="${names[i]}"></canvas></div>`+
      cells([[l('本片最坏误差','Die score'),num(r.score,5)],[l('本片缺码','Missing'),r.missing],[l('批次通过','Batch pass'),num(100*s.pass/report.total,2)+'%'],['P95 / LSB',num(s.p95,4)]]),
      btn('mask-'+i,'CSV ↓'),'dark')
  }
  const labels=l(['仅随机偏差','一次与二次项','加入交叉与四次项','反转部分空间项'],['Random only','Slope & curvature','Cross & quartic','Reversed field'])
  const row=current.rows[layoutIndex]
  return panel(l('同一片上，怎样分配 1,024 个电容？','Place 1,024 cells on the same field'),
    `<div class="controls"><label>${l('误差场','Field')}${select('layoutCase',layoutCase,labels.map((v,i)=>[i,v]))}</label>
    <label>${l('对照方案','Compare with')}${select('layoutIndex',layoutIndex,names.map((v,i)=>[i,v]).filter(([i])=>i!==2))}</label>${field('layoutSeed',l('位置误差种子','Site seed'),layoutSeed,1)}</div>`+
    hint(l('独立 10 位实验，固定为 32 × 32。λ 增大时，更重视减少不同组之间的相邻边数。颜色对应从最高位到哑元的不同分组。','Standalone 10-bit, 32 × 32 study. Larger λ favors fewer boundaries between banks. Colors denote bit groups and the dummy.'))+
    `<div class="legend">${palette.slice(0,10).map((c,i)=>`<span><i class="dot" style="background:${c}"></i>B${9-i}</span>`).join('')}<span>□ Dummy</span></div>`,
    btn('nextSite',l('下一片 →','Next die →')))+
    `<div class="duo">${card(2)}${card(layoutIndex)}</div>`+
    panel(l('位置误差配对复核','Paired site variations'),
      note(l(`同一批 ${grouped(report.total)} 组位置偏差中，仅右侧方案达标 ${grouped(row.onlyThis)} 组，仅交织达标 ${grouped(row.onlyWoven)} 组。判据为 DNL 和 INL 的绝对峰值均不超过 ${report.limit} LSB。`,
        `Among ${grouped(report.total)} shared draws, ${grouped(row.onlyThis)} passed only on the right and ${grouped(row.onlyWoven)} only with interleaving. Both absolute peaks must be ≤ ${report.limit} LSB.`))+
      table([l('分组','Layout'),l('跨组边数','Cuts'),l('达标','Pass'),l('有缺码','Missing'),l('均值','Mean'),'P95','Max'],current.rows.map((r,i)=>[names[i],r.cuts,grouped(r.pass),grouped(r.missing),num(r.mean),num(r.p95),num(r.max)]),layoutIndex)+
      hint(`σ = ${sigma}% · y = ${slope}% · x²+y² = ${bow}% · xy = ${twist}% · x⁴+y⁴ = ${quartic}%`)+
      hint(l('空间偶次项减去全阵列均值。跨组边数仅为几何统计，不等于实际布线长度、面积或寄生。表中误差单位为 LSB。','Even terms are mean-centered. Boundary counts are geometric and do not measure routing length, area or parasitics. Scores in LSB.')),btn('layoutJson','JSON ↓'))
}
function drawLayouts() {
  const maps=placementRows()
  for (const c of document.querySelectorAll('[data-mask]')) {
    const {banks}=maps[+c.dataset.mask]
    c.width=768; c.height=768
    const ctx=c.getContext('2d')
    for (let i=0;i<banks.length;i++) {
      ctx.fillStyle=banks[i]===10?'#fff':palette[banks[i]]
      ctx.fillRect(24*(i%32)+1,24*Math.floor(i/32)+1,22,22)
    }
  }
}

function syncLabRoute() {
  const viewKey=tab==='study'?chapter:tab
  const route=id?'#'+id+(viewKey===intro[id]?'':'/'+viewKey):'#'+viewKey
  if (location.hash!==route) history.replaceState(null,'',route)
}
function render(full=true) {
  const viewKey=tab==='study'?chapter:tab
  const selected=tab==='study'?chapterList.find(r=>r[0]===chapter):viewList.find(r=>r[0]===tab)
  document.title=l(selected[1],selected[2])+' · BitForge'
  syncLabRoute()
  const fold=$('#banks')?.open
  const active=document.activeElement
  const key=active?.dataset.field,action=active?.dataset.action
  if (full) { controls(); metrics(); if (fold) $('#banks').open=true }
  $('#view').innerHTML=({array:arrayView,rc:rcView,static:staticView,density:densityView,phases:phaseView,fit:fitView,fft:fftView,trim:trimView,study:studyView,
    probe:probeView,fixed:()=>timing()+fixedView(),carry:carryView,sweep:sweepView,layout:layoutsView})[tab]()
  if (tab==='array') drawMap()
  if (tab==='layout') drawLayouts()
  if (key||action) {
    const target=key?$(`[data-field="${key}"][type="${active.type}"]`)||$(`[data-field="${key}"]`):$(`[data-action="${action}"]`)
    target?.focus({preventScroll:true})
  }
}
function reset(next,name='',which=tab) {
  const checked=inspect(next)
  p=next; d=checked; id=name; tab=which
  rcSettings={...rcDefaults}
  phasePlan=phaseDefaults
  triggerCount=4
  clockErrors=clockDefaults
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
  if (key==='direction') { direction=value; selectedPoint=0; cache.sweep=null }
  else if (key==='layoutCase') layoutCase=Number(value)
  else if (key==='layoutIndex') layoutIndex=Number(value)
  else if (key==='layoutSeed') layoutSeed=bound(value,0,4294967295,'Site seed',true)
  else if (key==='precision') { precision=Number(value); cache.hardware=null }
  else if (key==='carrySource') carrySource=value
  else if (key==='point') selectedPoint=value
  else if (key==='tick') tickIndex=value
  else if (key==='rcTime') rcTime=Number(value)
  else if (key==='rcBottom') rcBottom=Number(value)
  else if (key==='clockPpm'||key==='clockNs') {
    const errors={...clockErrors,[key==='clockPpm'?'ppm':'triggerNs']:value}
    cache.clocks=clockStudy(d.adc,p.test,phasePlan,triggerCount,p.fft.sampleRate,errors)
    clockErrors=errors
  }
  else if (key==='triggerCount') {
    triggerCount=bound(value,1,32,'Trigger count',true)
    cache.triggers=null
    cache.clocks=null
  }
  else if (['phaseN','phaseC','phaseStart'].includes(key)) {
    const name={phaseN:'samples',phaseC:'cycles',phaseStart:'phaseDeg'}[key]
    const plan={...phasePlan,[name]:value}
    cache.clocks=clockStudy(d.adc,p.test,plan,triggerCount,p.fft.sampleRate,clockErrors)
    cache.phases=phaseStudy(d.adc,p.test,plan)
    cache.triggers=null
    phasePlan=plan
  }
  else if (Object.hasOwn(rcDefaults,key)) {
    const settings={...rcSettings,[key]:value}
    cache.net=circuit(p,settings)
    rcSettings=settings
    cache.rcCurve=null
  }
  else if (key==='cursor') cursor=bound(value,0,d.adc.size-1,'Code',true)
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
    } else if (Object.hasOwn(next.probe,key)) next.probe[key]=value
    else if (Object.hasOwn(next.test,key)) next.test[key]=value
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
  const {codes,values}=readCsv(body,({countsImport:'code,count',codesImport:'code',pairsImport:'code,inputLsb',probeImport:'code,inputLsb',answerImport:'code,inputLsb'})[kind],d.adc.size)
  if (kind==='answerImport') {
    imports={probe:combineReadings(p,imports.probe,{codes,values})}
  } else if (kind==='probeImport') {
    replay(p,{codes,values})
    imports={probe:{codes,values}}
  } else if (kind==='countsImport') {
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
  if(key.startsWith('inspectRc-')) {
    const example=preset('woven')
    example.die.seed=campaign.rc.first
    reset(example,'','rc')
    rcSettings={...campaign.rc.settings[Number(key.slice(10))]}
    cache={}
    render()
    $('#view').scrollIntoView({block:'start'})
    return
  }
  if (key.startsWith('chapter-')) { chapter=key.slice(8);return render(false) }
  if (key.startsWith('tab-')) { tab=key.slice(4); return render() }
  if (key.startsWith('mask-')) return download(key+'.csv',exportMask(placementRows()[Number(key.slice(5))]))
  if (key.startsWith('bit-')) { bit=Number(key.slice(4)); probeIndex=null }
  else if (key.startsWith('code-')) cursor=Number(key.slice(5))
  else if (key.startsWith('point-')) selectedPoint=Number(key.slice(6))
  else if (key.startsWith('tick-')) tickIndex=Number(key.slice(5))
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
    case 'lang': en=!en; rememberLanguage(en); return render()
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
    case 'phaseJson': return save('phases',{project:p,result:getPhases()})
    case 'triggerJson': return save('triggers',{project:p,result:getTriggers()})
    case 'clockJson': return save('clocks',{project:p,result:getClocks()})
    case 'useClockCount': return edit('triggerCount',getClocks().rephased.firstGuarded)
    case 'useTriggerCount': return edit('triggerCount',getTriggers().firstGuarded)
    case 'phaseReset':
      phasePlan=phaseDefaults; triggerCount=4; clockErrors=clockDefaults
      cache.phases=null; cache.triggers=null; cache.clocks=null
      break
    case 'codesCsv': return download('codes.csv',csv(['code'],[getSpectrum().codes]))
    case 'binsCsv': return download('spectrum.csv',exportSpectrum(getSpectrum()))
    case 'pairsCsv': {
      const m=getFit().learned
      return download('pairs.csv',csv(['code','inputLsb'],[m.codes,m.inputs]))
    }
    case 'lut': return download('lut.csv',csv(['code','centerLsb'],[sequence(d.adc.size),(imports.pairs||getFit().learned).lut]))
    case 'rom': return download('centers.mem',encodeRom((imports.pairs||getFit().learned).lut).text)
    case 'studyJson': return save('study',study)
    case 'rcReset': rcSettings={...rcDefaults};cache.net=cache.rcCurve=null;break
    case 'rcSetup': return save('rc',{input,settings:rcSettings})
    case 'rcBatchJson': return save('rc-batch',campaign.rc)
    case 'rcSteps': {
      const keys=['ps','dac','target']
      const {wave}=cache.net.trace(input)
      return download('transient.csv',csv(keys,keys.map(key=>wave.map(r=>r[key]))))
    }
    case 'rcLimits': {
      const {edges,error}=cache.rcCurve
      return download('edge-shift.csv',csv(['edge','dcLsb','transientLsb','shiftLsb'],[sequence(edges.length),edges.map((x,i)=>x-error[i]),edges,error]))
    }
    case 'campaignJson': return save('campaign',campaign)
    case 'biasCsv': {
      const {log}=cache.bias
      return download('bias.csv',csv(['code','inputLsb'],[log.codes,log.inputs]))
    }
    case 'biasProject': return save('bias',cache.bias.project)
    case 'nextSite': layoutSeed=(layoutSeed+1)>>>0; break
    case 'layoutJson': return save('placement',layoutData)
    case 'clockCsv': {
      const keys=Object.keys(trace[0])
      return download('clock.csv',csv(keys,keys.map(k=>trace.map(r=>r[k]))))
    }
    case 'answerImport': case 'probeImport': return pickFile(key)
    case 'inlBounds': case 'dnlBounds': cache.dnl=key==='dnlBounds';break
    case 'beforeBounds': case 'afterBounds': cache.after=key==='afterBounds';cache.envelope=null;break
    case 'envelopeCsv': return download('envelope.csv',envelopeCsv(displayedProbe()))
    case 'requestCsv': return download('plan.csv',requestsCsv(p,currentProbe()))
    case 'mergedCsv': return download('capture.csv',csv(['code','inputLsb'],[imports.probe.codes,imports.probe.values]))
    case 'recovery': return reset(preset('recover'),'recover','probe')
    case 'ambiguous': return reset(preset('ambiguous'),'ambiguous','probe')
    case 'refinedCsv': return download('refined.csv',refinedCsv(p))
    case 'refinedJson': return save('refinement',cache.refine)
    case 'probeCsv': return download('verification.csv',verificationCsv(currentProbe()))
    case 'probeJson': return save('verification',{project:p,result:compactProbe(currentProbe())})
    case 'boundsCsv': return download('bounds.csv',limitsCsv(displayedProbe()))
    case 'takeProbe': {
      const next=structuredClone(p), {x,y}=currentProbe().choice
      next.die.trim.splice(0,2,x,y)
      return reset(next,'','static')
    }
    case 'carryJson': return save('carry',{source:carrySource,report:currentCarry()})
    case 'sweepJson': return save('sweep',{project:p,result:getSweep()})
    case 'parameters': return download('coefficients.vh',hardware().fixed.verilogParameters+'\n')
    case 'weights': return download('coefficients.mem',hardware().fixed.memoryText)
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
    const timingPlot=el.closest('[data-cycle-start]')
    if (timingPlot) {
      const rect=timingPlot.getBoundingClientRect()
      const pos=((event.clientX-rect.left)*875/rect.width-112)/37
      if (pos>=0 && pos<20) return edit('tick',Number(timingPlot.dataset.cycleStart)+Math.floor(pos))
      return
    }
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
    if (el.tagName==='CANVAS' && tab==='array') {
      const rect=el.getBoundingClientRect()
      const index=(value,n)=>Math.min(n-1,Math.max(0,Math.floor(value*n)))
      const x=index((event.clientX-rect.left-6)/(rect.width-12),d.cols)
      const y=index((event.clientY-rect.top-6)/(rect.height-12),d.rows)
      probe(y*d.cols+x)
    }
  } catch(e) { alertError(e) }
})
window.addEventListener('hashchange',()=>{
  const route=readLabRoute()
  if (!route) return syncLabRoute()
  const {key,view}=route
  chapter=chapters.includes(view)?view:'study'
  const next=chapters.includes(view)?'study':view
  if (!key||key===id) return act('tab-'+next)
  reset(preset(key),key,next)
})
bindFinder(()=>({
  english:en,views:[...viewList,...chapterList.slice(1)],examples:demoList,
  go(key) {
    if(chapters.includes(key)) chapter=key
    act('tab-'+(chapters.includes(key)?'study':key))
    $('#view').scrollIntoView({block:'start'})
  }
}))
window.matchMedia('(max-width:760px)').addEventListener('change',()=>render(false))
render()
