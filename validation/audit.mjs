// Audit saved campaigns. Timings and hashes document one execution,
// while regeneration checks the published numerical results.
import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { expand, describe } from '../src/placement.mjs'
import { biasCapture } from '../src/bias.mjs'
const read=file=>readFileSync(file,'utf8').replaceAll('\r\n','\n')
const digest=file=>createHash('sha256').update(read(file)).digest('hex')
const json=file=>JSON.parse(read(file))
const rows=file=>read(file).trimEnd().split('\n').map(line=>JSON.parse(line))
const elapsed=r=>assert(r.seconds>0 && Math.abs(Date.parse(r.utc)-Date.parse(r.startUtc)-r.seconds*1000)<5000)
function load(name) {
  const path='validation/'+name+'/'
  assert(!existsSync(path+'failure.json'))
  const report=json(path+'report.json'),progress=rows(path+'progress.jsonl')
  let previous=0
  for(const step of progress) {
    assert(step.seconds>previous)
    previous=step.seconds
  }
  if(name==='metrology') {
    elapsed(report)
    assert.equal(report.runs,report.total*18)
    for(const key of ['sar','probe','silicon']) assert.equal(report.source[key],digest('src/'+key+'.mjs'))
    assert.equal(progress.at(-1).observations,report.observations)
    assert.equal(report.completed,report.total)
  } else {
    const r=json(path+'run.json')
    elapsed(r)
    assert.equal(r.status,0)
    assert.deepEqual(r.changed,[])
    assert.equal(Number(r.args.at(-1)),report.total)
    assert(previous<=r.seconds)
    const sources=['validation/record.mjs','src/sar.mjs','src/silicon.mjs']
    if(name==='layout') sources.push('validation/layout-study.mjs','src/placement.mjs',path+'plans.json')
    else sources.push('validation/'+(name==='stress'?'stress':'refine-study')+'.mjs','src/probe.mjs','src/refine.mjs')
    assert.deepEqual(Object.keys(r.inputs).sort(),sources.sort())
    for(const f of sources) assert.equal(digest(f),r.inputs[f])
    for(const f of ['report.json','progress.jsonl']) assert.equal(digest(path+f),r.outputs[f])
  }
  const block={metrology:128,stress:128,refine:256,layout:2048}[name]
  assert.equal(report.total,name==='layout'?65536:24576)
  const count=report.total/block
  assert.equal(progress.length,name==='layout'?4*count:count)
  for(const [i,row] of progress.entries()) {
    assert.equal(row.completed,(i%count+1)*block)
    if(name==='layout') assert.equal(row.condition,report.cases[Math.floor(i/count)].setting.name)
    if(name==='metrology') assert.equal(row.runs,row.completed*18)
  }
  console.log(name,progress.length,'checkpoints')
  return report
}
function layout() {
  const report=load('layout')
  const plans=json('validation/layout/plans.json'),log=rows('validation/layout/search.jsonl')
  assert.equal(plans.runs,4096)
  assert.equal(plans.steps,700000)
  assert.equal(plans.best.length,6)
  assert.equal(log.length,256)
  for(const [i,step] of log.entries()) {
    assert.equal(step.starts,16*(i+1))
    if(i) for(const [j,entry] of step.best.entries()) assert(entry.loss<=log[i-1].best[j].loss)
  }
  for(const [i,entry] of plans.best.entries()) {
    const {seed,cuts,loss}=entry
    assert.deepEqual(log.at(-1).best[i],{seed,cuts,loss})
    const metrics=describe(expand(entry.groups))
    assert.equal(metrics.cuts,cuts)
    assert.deepEqual(metrics.sums,entry.sums)
  }
  for(const c of report.cases) {
    assert.equal(c.rows.length,9)
    for(const r of c.rows) {
      assert.equal(r.pass-c.rows[2].pass,r.onlyThis-r.onlyWoven)
      assert(r.pass+r.missing<=report.total)
      assert(r.max>=r.p95 && r.mean<=r.max)
    }
  }
}
function aperture() {
  const dir='validation/aperture-long/'
  const a=json(dir+'summary.json'), cfg=json(dir+'config.json'),log=rows(dir+'batches.jsonl')
  assert.equal(a.status,'complete')
  assert(!existsSync(dir+'failure.json'))
  assert(a.seconds>=1800)
  elapsed({...a,startUtc:cfg.startUtc})
  assert.equal(a.batches,log.length)
  assert.deepEqual(a.sources,cfg.sources)
  for(const [k,f] of Object.entries({sar:'src/sar',spectrum:'src/spectrum',aperture:'src/aperture',study:'src/aperture-study',runner:'tools/aperture'}))
    assert.equal(digest(f+'.mjs'),a.sources[k])
  assert.equal(new Set(log.map(r=>r.seed)).size,log.length)
  assert.equal(log.at(-1).seed,json(dir+'last-study.json').config.seed)
  for(const [i,r] of log.entries()) {
    assert.equal(r.batches,i+1)
    assert(r.seconds<=(a.seconds+.001) && (!i || r.seconds>log[i-1].seconds))
    assert.equal(r.frequency.length+r.jitter.length+r.comparator.length,22)
  }
  for(const [name,stats] of Object.entries(a.thresholds)) {
    const series=log.map(r=>r.thresholds[name]).filter(t=>t.observed).map(t=>t.threshold)
    assert.equal(stats.observed,series.length)
    assert.equal(stats.open+stats.observed,log.length)
    if(series.length) {
      assert.equal(stats.min,Math.min(...series))
      assert.equal(stats.max,Math.max(...series))
    }
  }
  console.log('aperture',log.length,'batches')
}
function settling() {
  const dir='validation/settling/'
  const c=json(dir+'config.json'),r=json(dir+'report.json'),log=rows(dir+'progress.jsonl')
  assert(!existsSync(dir+'failure.json'))
  for(const f of ['validation/settling.mjs','src/rc.mjs','src/sar.mjs','src/silicon.mjs']) assert.equal(c.source[f],digest(f))
  elapsed({...r,startUtc:c.startUtc})
  assert.equal(r.draws,8192)
  assert.equal(r.draws,c.total)
  assert.equal(r.runs,r.draws*60)
  assert.equal(log.length,256)
  for(const [i,step] of log.entries()) {
    assert.equal(step.draws,32*(i+1))
    assert.equal(step.runs,60*step.draws)
    if(i) assert(step.seconds>log[i-1].seconds && step.cpuSeconds>log[i-1].cpuSeconds)
  }
  assert.equal(r.rows.length,60)
  assert.equal(c.settings.length,60)
  assert.equal(new Set(c.settings.map(s=>[s.bottomPct,s.scaling,s.stepPs].join())).size,60)
  const independent=json('validation/superposition.json')
  elapsed(independent)
  for(const file of ['validation/superposition.py',dir+'config.json',dir+'report.json','src/silicon.mjs','src/sar.mjs'])
    assert.equal(digest(file),independent.inputs[file])
  assert.equal(independent.curves,r.runs)
  assert.equal(independent.rows.length,r.rows.length)
  assert(independent.maximumDifferenceLsb<1e-5)
  for(const [i,row] of r.rows.entries()) {
    for(const k of ['index','pass','missing','stable','lost','gained']) assert.equal(row[k],independent.rows[i][k])
    const settings=c.settings[i]
    const g=c.die.trim.reduce((sum,_,bit)=>sum+2**(bit*settings.scaling)/settings.rKohm,0)
    assert(Math.abs(g-c.conductance)<1e-10)
    assert.equal(row.index,i)
    assert.equal(row.pass,r.dcPass+row.gained-row.lost)
    assert(row.pass+row.missing<=r.draws && row.stable<=r.draws)
    assert(row.p50<=row.p95 && row.p95<=row.maximum && row.meanPj>0)
  }
  console.log('settling',r.runs,'curves')
}
const tasks={
  aperture,layout,settling,
  browser:()=>{
    const r=json('validation/browser.json')
    elapsed(r)
    assert.equal(r.pageSha256,digest('docs/index.html'))
    assert.equal(r.scriptSha256,digest('validation/browser.py'))
    assert.equal(r.engine,'Microsoft Edge')
    assert.deepEqual(r.consoleErrors,[])
    assert.deepEqual(r.widths,[1366,1024,768,390,320])
    assert.equal(r.tabs,14)
    assert.equal(r.phaseGridReplay,true)
    assert.equal(r.triggerReplay,true)
    assert.equal(r.clockReplay,true)
    assert.equal(r.responsiveViewChecks,r.tabs*r.widths.length)
    assert.equal(r.layoutViewChecks,r.widths.length)
    assert.equal(r.studyChapterChecks,4*r.widths.length)
    assert(r.offline && r.rcExports && r.benchRetest && r.biasReplay && r.invalidProjectRejected)
    console.log('browser',r.responsiveViewChecks,'responsive views,',r.studyChapterChecks,'study chapters')
  },
  refine:()=>load('refine'),
  metrology:()=>load('metrology'),
  stress:()=>{
    const s=load('stress'), ref=biasCapture()
    const row=s.rows.find(r=>r.layout==='mirror' && r.name==='understated').focused.firstFalsePass
    assert.equal(row.seed,ref.project.die.seed)
    assert(Math.abs(row.actual-ref.actual)<1e-10)
  }
}
if(process.argv[2]) tasks[process.argv[2]]()
else for(const run of Object.values(tasks)) run()
