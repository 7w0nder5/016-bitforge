import { readFileSync, writeFileSync } from 'node:fs'
import { check } from '../src/sar.mjs'
const [plansFile,reportFile]=process.argv.slice(2)
const {runs,first,steps,best}=JSON.parse(readFileSync(plansFile,'utf8'))
const plans=best.map(({groups,seed,penalty,cuts,loss})=>({groups,seed,penalty,cuts,loss}))
const report=JSON.parse(readFileSync(reportFile,'utf8'))
for(const c of report.cases) for(const [i,p] of plans.entries()) {
  check(c.rows[i+3].cuts===p.cuts && c.rows[i+3].key==='rot'+p.penalty,'Mismatched study')
}
writeFileSync(new URL('../src/layout-data.mjs',import.meta.url),'export const layoutData = '+JSON.stringify({runs,first,steps,plans,report})+'\n')
