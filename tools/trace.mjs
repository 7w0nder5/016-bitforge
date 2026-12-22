import { readFileSync, writeFileSync } from 'node:fs'
import { check } from '../src/sar.mjs'

const trace=JSON.parse(readFileSync(new URL('../out/trace.json',import.meta.url),'utf8'))
const keys=['cycle','reset','start','compare','busy','valid','trial','code','fixedReady','fixedWord','romReady','romWord']
check(trace.length===65,'Expected 65 captured cycles')
for (const [i,r] of trace.entries()) {
  check(keys.every(k=>Number.isSafeInteger(r[k])) && r.cycle===i+1,'Bad capture')
  check(r.fixedReady===r.romReady && (!i || r.fixedReady===trace[i-1].valid),'Ready timing')
}
writeFileSync(new URL('../src/trace.mjs',import.meta.url),'export const trace = '+JSON.stringify(trace)+'\n')
