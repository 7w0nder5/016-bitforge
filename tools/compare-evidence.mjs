import { readFileSync, statSync } from 'node:fs'
import { compareEvidence } from '../src/evidence.mjs'

function read(path) {
  if (statSync(path).size>8*1024*1024) throw new RangeError('Evidence JSON exceeds 8 MiB')
  return JSON.parse(readFileSync(path,'utf8'))
}

if (process.argv.length!==4) throw new RangeError('Usage: node tools/compare-evidence.mjs MEASURED.json SIMULATED.json')
console.log(JSON.stringify(compareEvidence(read(process.argv[2]),read(process.argv[3])),null,2))
