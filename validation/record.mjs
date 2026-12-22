// Capture source checksums before and after a run. Use a fresh folder so
// partial data or failed checks cannot silently replace a prior record.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { strict as assert } from 'node:assert'

const [task,folder,...rest]=process.argv.slice(2)
const commands={
  layout:['validation/layout-study.mjs',rest[0],folder,rest[1]],
  refine:['validation/refine-study.mjs',folder,rest[0]],
  stress:['validation/stress.mjs',folder,rest[0]]
}
assert(Object.hasOwn(commands,task) && folder && !existsSync(folder),'Choose a study and a new folder')
const args=commands[task]
assert(args.every(Boolean),'Supply all arguments')
const digest=file=>createHash('sha256').update(readFileSync(file,'utf8').replaceAll('\r\n','\n')).digest('hex')
const names=['validation/record.mjs',args[0],'src/sar.mjs','src/silicon.mjs']
if(task==='layout') names.push('src/placement.mjs',rest[0])
else names.push('src/probe.mjs','src/refine.mjs')
const inputs=Object.fromEntries(names.map(file=>[file,digest(file)]))
const startUtc=new Date().toISOString(), start=performance.now()
const run=spawnSync(process.execPath,args,{encoding:'utf8'})
const seconds=(performance.now()-start)/1000, utc=new Date().toISOString()
const changed=names.filter(file=>!existsSync(file) || digest(file)!==inputs[file])
const ok=run.status===0 && !changed.length
const outputs={}
if(ok) for(const f of ['progress.jsonl','report.json']) outputs[f]=digest(folder+'/'+f)
const info={startUtc,utc,seconds,node:process.version,args,inputs,outputs,status:run.status,changed}
if(existsSync(folder)) writeFileSync(folder+(ok?'/run.json':'/failure.json'),JSON.stringify(info,null,2)+'\n',{flag:'wx'})
if(!ok) throw run.error || Error(run.stderr || 'Study failed or source files changed')
console.log(run.stdout,seconds)
