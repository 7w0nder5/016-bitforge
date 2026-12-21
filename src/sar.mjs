// Voltages expressed in ideal LSB. Capacitors ordered MSB first in unit C.
export function check(ok, message) {
  if (!ok) throw new RangeError(message)
}

export function rng(seed) {
  check(Number.isInteger(seed) && seed >= 0 && seed < 4294967296, 'Invalid 32-bit seed')
  let state = seed
  const uniform = () => {
    state = (state + 0x9e3779b9) >>> 0
    let x = state
    x = Math.imul(x ^ (x >>> 16), 0x21f0aaad)
    x = Math.imul(x ^ (x >>> 15), 0x735a2d97)
    return (((x ^ (x >>> 15)) >>> 0) + 0.5) / 4294967296
  }
  const normal = () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform())
  return { uniform, normal }
}

export function ideal(bits) {
  check(Number.isInteger(bits) && bits >= 3 && bits <= 14, 'Resolution must be 3–14 bits')
  return { caps: Array.from({length:bits}, (_,i) => 2 ** (bits-1-i)), dummy:1, offset:0, memory:0 }
}

export function compile(design) {
  check(design && Array.isArray(design.caps), 'Expected a capacitor array')
  const {caps, dummy, offset, memory} = design
  const bits = caps.length
  const nominal = ideal(bits)
  check(Object.keys(design).every(k => Object.hasOwn(nominal,k)), 'Unknown design field')
  const size = 2 ** bits
  const valid = x => Number.isFinite(x) && x >= 0.01 && x <= size * 2
  check([...caps,dummy].every(valid), 'Capacitance outside limits')
  check(Number.isFinite(offset) && Math.abs(offset) <= size, 'Invalid comparator offset')
  check(Number.isFinite(memory) && memory >= 0 && memory < 1, 'Invalid settling fraction')
  const total = caps.reduce((a,b) => a+b, dummy)
  const weights = caps.map(c => size * c / total)
  return {bits,size,total,weights,offset,memory}
}

// First-order settling: a trial starts at the preceding settled DAC voltage.
// Initial DAC voltage is zero on every conversion. Offset adds to threshold.
export function convert(adc, input, trace = null, noise = null) {
  check(Number.isFinite(input), 'Input must be finite')
  let code = 0, target = 0, dac = 0
  for (let i=0; i<adc.bits; i++) {
    const trial = target + adc.weights[i]
    dac = trial + adc.memory * (dac - trial)
    const threshold = dac + adc.offset + (noise ? noise() : 0)
    const keep = input >= threshold
    code = 2 * code + Number(keep)
    if (keep) target = trial
    if (trace) trace.push({bit:adc.bits-1-i,trial,dac,threshold,keep,code})
  }
  return code
}

// Intersect each branch with its inherited feasible interval. An unreachable
// subtree has coincident edges, even for a nonmonotone raw CDAC.
export function transfer(adc) {
  const {size,weights,offset,memory} = adc
  const edges = new Float64Array(size+1)
  edges[size] = size
  function visit(lo,hi,depth,target,last) {
    const mid = (lo+hi) >> 1
    const trial = target + weights[depth]
    const dac = trial + memory * (last-trial)
    edges[mid] = Math.min(edges[hi], Math.max(edges[lo], dac+offset))
    if (hi-lo > 2) {
      visit(lo,mid,depth+1,target,dac)
      visit(mid,hi,depth+1,trial,dac)
    }
  }
  visit(0,size,0,0,0)
  return characterize(edges)
}

export function characterize(edges) {
  const size = edges.length-1
  check(edges[0] === 0 && edges[size] === size, 'Expected full input span')
  const dnl = new Float64Array(size), inl = new Float64Array(size+1)
  const centers = new Float64Array(size)
  let missing = 0, peakDnl = 0, peakInl = 0, raw = 0, corrected = 0
  for (let k=0; k<size; k++) {
    const w = edges[k+1] - edges[k]
    check(w >= 0, 'Unordered boundaries')
    if (!w) missing++
    dnl[k] = w-1
    inl[k] = edges[k]-k
    centers[k] = (edges[k]+edges[k+1])/2
    peakDnl = Math.max(peakDnl,Math.abs(dnl[k]))
    peakInl = Math.max(peakInl,Math.abs(inl[k]))
    corrected += w*w*w/12
    raw += w*(centers[k]-k-0.5)**2
  }
  return {edges,dnl,inl,centers,missing,peakDnl,peakInl,
    rawRms:Math.sqrt((raw+corrected)/size), centerRms:Math.sqrt(corrected/size)}
}
