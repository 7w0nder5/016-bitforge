import { check } from './sar.mjs'
import { bound, schema } from './silicon.mjs'

const measuredKinds = ['hardware-measurement','public-hardware-measurement']
const licenses = ['CC0-1.0','CC-BY-4.0','CC-BY-SA-4.0','MIT','Apache-2.0','BSD-3-Clause','public-domain','owner-permission']

function text(value,label) {
  check(typeof value==='string' && value.length>0 && value.length<=1024,label+' must be nonempty text')
  return value
}

function date(value,label) {
  text(value,label)
  const instant=Date.parse(value+'T00:00:00Z')
  check(/^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(instant) &&
    new Date(instant).toISOString().slice(0,10)===value,label+' must be a real YYYY-MM-DD date')
}

function digest(value) {
  check(typeof value==='string' && /^[0-9a-f]{64}$/.test(value),'Source SHA-256 must be 64 lowercase hex digits')
}

function inspectSource(source,kind) {
  schema(source,['location','sha256','license','authorizationUrl','retrieved'],'source')
  text(source.location,'Source location')
  digest(source.sha256)
  date(source.retrieved,'Retrieval date')
  if (measuredKinds.includes(kind)) {
    check(licenses.includes(source.license),'Measurement license is not explicitly supported')
    check(typeof source.authorizationUrl==='string' && /^https:\/\/[^\s]+$/.test(source.authorizationUrl),'Measurement authorization URL must use HTTPS')
  } else {
    check(source.license==='repository-code','Simulation license must be repository-code')
    check(source.authorizationUrl===null,'Simulation authorization URL must be null')
  }
}

function inspectConditions(conditions) {
  schema(conditions,['subject','quantity','unit','bits','sampleRateHz','stimulus','stimulusFrequencyHz','sampleCount'],'conditions')
  text(conditions.subject,'Subject')
  check(conditions.quantity==='dnl','Only DNL evidence is supported')
  check(conditions.unit==='LSB','DNL unit must be LSB')
  bound(conditions.bits,3,14,'Evidence bits',true)
  bound(conditions.sampleRateHz,1,1e10,'Sample rate (Hz)')
  text(conditions.stimulus,'Stimulus')
  bound(conditions.stimulusFrequencyHz,0,conditions.sampleRateHz/2,'Stimulus frequency (Hz)')
  bound(conditions.sampleCount,1,4294967295,'Sample count',true)
}

export function inspectEvidence(record) {
  schema(record,['format','kind','source','conditions','values'],'evidence')
  check(record.format==='bitforge.evidence.v1','Expected bitforge.evidence.v1')
  check([...measuredKinds,'simulation'].includes(record.kind),'Unknown evidence kind')
  inspectSource(record.source,record.kind)
  inspectConditions(record.conditions)
  const {bits}=record.conditions, size=2**bits
  check(Array.isArray(record.values) && record.values.length>0 && record.values.length<=size,'Expected 1–'+size+' evidence values')
  const seen=new Set()
  for (const [i,point] of record.values.entries()) {
    schema(point,['code','value'],'evidence value '+i)
    bound(point.code,0,size-1,'Evidence code',true)
    check(!seen.has(point.code),'Duplicate evidence code '+point.code)
    seen.add(point.code)
    check(Number.isFinite(point.value),'Evidence value must be finite')
  }
  return record
}

function sameConditions(a,b) {
  const fields=['subject','quantity','unit','bits','sampleRateHz','stimulus','stimulusFrequencyHz','sampleCount']
  for (const field of fields) check(Object.is(a[field],b[field]),'Condition mismatch: '+field)
}

export function compareEvidence(measured,simulated) {
  inspectEvidence(measured)
  inspectEvidence(simulated)
  check(measuredKinds.includes(measured.kind),'First record must be a hardware measurement')
  check(simulated.kind==='simulation','Second record must be a simulation')
  sameConditions(measured.conditions,simulated.conditions)
  check(measured.values.length===simulated.values.length,'Evidence code sets differ')
  const expected=new Map(simulated.values.map(point=>[point.code,point.value]))
  let sum=0, squares=0, absolute=0, measuredSquares=0, maxAbsolute=0, maxCode=null
  for (const point of measured.values) {
    check(expected.has(point.code),'Simulation lacks code '+point.code)
    const error=expected.get(point.code)-point.value
    const magnitude=Math.abs(error)
    sum+=error
    squares+=error*error
    absolute+=magnitude
    measuredSquares+=point.value*point.value
    if (magnitude>maxAbsolute || (magnitude===maxAbsolute && magnitude>0 && point.code<maxCode)) {
      maxAbsolute=magnitude
      maxCode=point.code
    }
  }
  check(expected.size===measured.values.length,'Evidence code sets differ')
  const count=measured.values.length
  const rmse=Math.sqrt(squares/count)
  const measuredRms=Math.sqrt(measuredSquares/count)
  return {
    format:'bitforge.evidence-comparison.v1',
    convention:'simulated-minus-measured',
    conditions:measured.conditions,
    measuredSource:measured.source,
    simulatedSource:simulated.source,
    metrics:{count,meanError:sum/count,meanAbsoluteError:absolute/count,rmse,maxAbsolute,maxCode,
      relativeRmse:measuredRms===0?null:rmse/measuredRms}
  }
}
