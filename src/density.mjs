import { check, convert, rng, characterize, transfer } from './sar.mjs'

function exactOptions(options, keys) {
  check(options && typeof options === 'object' && !Array.isArray(options), 'Expected an options object')
  check(Object.keys(options).every(key => keys.includes(key)), 'Unknown density option')
}

function integer(value, low, high, name) {
  check(Number.isSafeInteger(value) && value >= low && value <= high, `Invalid ${name}`)
}

function finite(value, name) {
  check(Number.isFinite(value), `Invalid ${name}`)
}

function noiseSource(random, sigma) {
  return sigma === 0 ? null : () => sigma * random.normal()
}

// Index the *translated* internal transitions by integer input LSB. A bin
// can cover many coincident thresholds, so use upper_bound, not rounding.
// Retain the bit trials when each comparison draws fresh noise.
function sampler(adc, noise, samples, edges) {
  const {size,offset}=adc
  if(noise || samples<4*size) return x=>convert(adc,x,null,noise)
  edges ??= transfer({...adc,offset:0}).edges
  const origin=Math.floor(offset)
  const first=new Uint16Array(size+2)
  for(let bin=0,k=0;bin<first.length;bin++){
    while(k+1<size && edges[k+1]+offset<=origin+bin) k++
    first[bin]=k
  }
  return x=>{
    const bin=Math.floor(x)-origin
    if(bin<0) return 0
    if(bin>size) return size-1
    let lo=first[bin],hi=first[bin+1]
    while(lo<hi){
      const mid=(lo+hi+1)>>>1
      if(edges[mid]+offset<=x) lo=mid
      else hi=mid-1
    }
    return lo
  }
}

export function simulateUniform(adc, options = {}) {
  exactOptions(options,['samples','seed','low','high','noiseSigma'])
  const samples = options.samples ?? 131072
  const seed = options.seed ?? 16001
  const low = options.low ?? 0
  const high = options.high ?? adc.size
  const noiseSigma = options.noiseSigma ?? 0
  integer(samples,1,100000000,'sample count')
  integer(seed,0,4294967295,'seed')
  finite(low,'lower input limit')
  finite(high,'upper input limit')
  finite(noiseSigma,'noise sigma')
  check(low <= 0 && high >= adc.size && Number.isFinite(high-low), 'Uniform stimulus must cover the converter range')
  check(noiseSigma >= 0 && noiseSigma <= adc.size, 'Noise sigma outside limits')
  const random = rng(seed), counts = new Float64Array(adc.size)
  const noise = noiseSource(random,noiseSigma)
  const {edges}=transfer({...adc,offset:0})
  const sample=sampler(adc,noise,samples,edges)
  for (let i=0;i<samples;i++) counts[sample(low+(high-low)*random.uniform())]++
  const stimulus={kind:'uniform',low,high}
  return {...stimulus,counts,samples,seed,noiseSigma,
    sampling:'independent-random',transferExpected:integrate(adc,stimulus,samples,edges)}
}

export function simulateSine(adc, options = {}) {
  exactOptions(options,['samples','center','amplitude','noiseSigma','seed'])
  const samples = options.samples ?? 131072
  const center = options.center ?? adc.size/2
  const amplitude = options.amplitude ?? adc.size*.515
  const noiseSigma = options.noiseSigma ?? 0
  const seed = options.seed ?? 16002
  integer(samples,1,100000000,'sample count')
  integer(seed,0,4294967295,'seed')
  finite(center,'sine center')
  finite(amplitude,'sine amplitude')
  finite(noiseSigma,'noise sigma')
  check(amplitude > 0 && amplitude <= adc.size*2, 'Sine amplitude outside limits')
  check(center-amplitude < 0 && center+amplitude > adc.size, 'Sine stimulus must overdrive both rails')
  check(noiseSigma >= 0 && noiseSigma <= adc.size, 'Noise sigma outside limits')
  const random = rng(seed), counts = new Float64Array(adc.size)
  const noise = noiseSource(random,noiseSigma)
  const {edges}=transfer({...adc,offset:0})
  const sample=sampler(adc,noise,samples,edges)
  for (let i=0;i<samples;i++) {
    const input=center+amplitude*Math.sin(2*Math.PI*random.uniform())
    counts[sample(input)]++
  }
  const stimulus={kind:'sine',center,amplitude}
  return {...stimulus,counts,samples,noiseSigma,seed,
    sampling:'independent-random-phase',transferExpected:integrate(adc,stimulus,samples,edges)}
}

function checkedCounts(counts) {
  check(counts && Number.isInteger(counts.length), 'Expected histogram counts')
  const size=counts.length, bits=Math.log2(size)
  check(Number.isInteger(bits) && bits>=3 && bits<=14, 'Histogram size must be a 3–14 bit code space')
  const copy=new Float64Array(size)
  let samples=0
  for (let i=0;i<size;i++) {
    check(Number.isSafeInteger(counts[i]) && counts[i]>=0, 'Histogram counts must be nonnegative safe integers')
    copy[i]=counts[i]
    samples+=counts[i]
  }
  check(Number.isSafeInteger(samples) && samples>0, 'Histogram must contain samples')
  return {copy,size,samples}
}

function stimulusModel(stimulus, size) {
  check(stimulus && typeof stimulus === 'object', 'Expected a stimulus description')
  if (stimulus.kind === 'uniform') {
    const {low,high}=stimulus
    finite(low,'lower input limit')
    finite(high,'upper input limit')
    check(low<=0 && high>=size && Number.isFinite(high-low), 'Uniform stimulus must span the full converter range')
    // Integrate the clipped physical interval before dividing. Subtracting
    // two CDF values can erase narrow bins on a very wide ramp.
    const mass=(left,right)=>Math.max(0,Math.min(high,right)-Math.max(low,left))/(high-low)
    const inverse=p=>low+(high-low)*p
    return {kind:'uniform',low,high,mass,inverse}
  }
  if (stimulus.kind === 'sine') {
    const {center,amplitude}=stimulus
    finite(center,'sine center')
    finite(amplitude,'sine amplitude')
    check(amplitude>0 && center-amplitude<0 && center+amplitude>size, 'Sine stimulus must overdrive both rails')
    const inverse=p=>center-amplitude*Math.cos(Math.PI*p)
    const low=center-amplitude,high=center+amplitude
    // Cosine of the crossing angle. Measure distance from the nearer
    // extremum before division to retain small intervals close to a rail.
    function cosine(x) {
      const d=Math.min(1,Math.min(x-low,high-x)/amplitude)
      return Math.sqrt(d*(2-d))
    }
    function mass(left,right) {
      const a=Math.max(left,low),b=Math.min(right,high)
      if (b<=a) return 0
      if (a===low && b===high) return 1
      // The tangent of half the angular difference equals the difference
      // of sines divided by the sum of cosines. Do not subtract two CDFs.
      const width=(b-a)/amplitude
      const delta=Number.isFinite(width)?width:
        (b===high?1:(b-center)/amplitude)-(a===low?-1:(a-center)/amplitude)
      return 2*Math.atan2(delta,(a===low?0:cosine(a))+(b===high?0:cosine(b)))/Math.PI
    }
    return {kind:'sine',center,amplitude,mass,inverse}
  }
  throw new RangeError('Stimulus kind must be uniform or sine')
}

export function expectedHistogram(adc, stimulus, samples) {
  integer(samples,1,100000000,'sample count')
  // Before offset, every trial lies inside the nominal rails. Translate
  // these edges before integration so overdrive can exercise shifted codes.
  return integrate(adc,stimulus,samples,transfer({...adc,offset:0}).edges)
}

function integrate(adc,stimulus,samples,edges) {
  const model=stimulusModel(stimulus,adc.size)
  const expected=new Float64Array(adc.size)
  let below=-Infinity
  for (let code=0;code<adc.size;code++) {
    const above=code===adc.size-1 ? Infinity : edges[code+1]+adc.offset
    expected[code]=samples*model.mass(below,above)
    below=above
  }
  return expected
}

export function analyzeHistogram(counts, stimulus, confidence = .95) {
  const checked=checkedCounts(counts), {copy,size,samples}=checked
  finite(confidence,'confidence')
  check(confidence>.5 && confidence<1, 'Confidence must be between 0.5 and 1')
  const model=stimulusModel(stimulus,size)
  const edges=new Float64Array(size+1), probabilities=new Float64Array(size)
  const expected=new Float64Array(size), expectedZeroProbability=new Float64Array(size)
  const zeroHits=[], statisticallyUnexpectedZeroHits=[]
  const familyZeroHits=[],perCodeRisk=(1-confidence)/size
  let leastProbable=1
  edges[size]=size
  let cumulative=0
  for (let code=0;code<size;code++) {
    probabilities[code]=model.mass(code===0?-Infinity:code,code===size-1?Infinity:code+1)
    leastProbable=Math.min(leastProbable,probabilities[code])
    expected[code]=samples*probabilities[code]
    expectedZeroProbability[code]=Math.exp(samples*Math.log1p(-Math.min(probabilities[code],1)))
    cumulative+=copy[code]
    if (code<size-1) edges[code+1]=Math.max(edges[code],Math.min(size,model.inverse(cumulative/samples)))
    if (copy[code]===0) {
      zeroHits.push(code)
      if (expectedZeroProbability[code] < 1-confidence) statisticallyUnexpectedZeroHits.push(code)
      if (expectedZeroProbability[code] <= perCodeRisk) familyZeroHits.push(code)
    }
  }
  const shape=characterize(edges)
  const zeroHitUpperProbability=-Math.expm1(Math.log1p(-confidence)/samples)
  // Union bound over all codes. It does not assume independent bin counts.
  const logMiss=Math.log1p(-leastProbable)
  let draws=Math.ceil(Math.log(perCodeRisk)/logMiss)
  // Align the integer boundary with the same rounded tail used above.
  if(Number.isSafeInteger(draws)){
    if(Math.exp(draws*logMiss)>perCodeRisk) draws++
    else if(draws>1 && Math.exp((draws-1)*logMiss)<=perCodeRisk) draws--
  }
  const coverageSamples=Number.isSafeInteger(draws) && draws>0 ? draws : null
  return {kind:model.kind,size,samples,confidence,counts:copy,expected,probabilities,
    familyZeroHits,perCodeRisk,coverageSamples,
    expectedZeroProbability,edges:shape.edges,centers:shape.centers,dnl:shape.dnl,inl:shape.inl,
    zeroHits,statisticallyUnexpectedZeroHits,zeroHitUpperProbability,
    peakDnl:shape.peakDnl,peakInl:shape.peakInl}
}

export function buildLut(analysis) {
  check(analysis && analysis.centers && analysis.centers.length===analysis.size, 'Expected analyzed code centers')
  const lut=new Float64Array(analysis.size)
  for (let i=0;i<lut.length;i++) {
    finite(analysis.centers[i],'LUT center')
    check(analysis.centers[i]>=0 && analysis.centers[i]<=analysis.size, 'LUT center outside code range')
    lut[i]=analysis.centers[i]
  }
  return lut
}

export function evaluateLut(codes, references, lut) {
  check(codes && references && lut && codes.length===references.length && codes.length>0, 'Codes and references must have equal nonzero length')
  let raw=0, corrected=0
  for (let i=0;i<codes.length;i++) {
    const code=codes[i], reference=references[i]
    check(Number.isInteger(code) && code>=0 && code<lut.length, 'Code outside LUT')
    finite(reference,'reference input')
    finite(lut[code],'LUT center')
    raw+=(code+.5-reference)**2
    corrected+=(lut[code]-reference)**2
  }
  const rawRms=Math.sqrt(raw/codes.length), correctedRms=Math.sqrt(corrected/codes.length)
  const improvementDb=correctedRms===rawRms ? 0 : 20*Math.log10(rawRms/correctedRms)
  return {samples:codes.length,rawRms,correctedRms,improvementDb}
}

export function validateLut(adc, lut, options = {}) {
  exactOptions(options,['samples','seed','low','high','noiseSigma'])
  check(lut && lut.length===adc.size, 'LUT size does not match converter')
  const samples=options.samples ?? 65536
  const seed=options.seed ?? 16003
  const low=options.low ?? 0
  const high=options.high ?? adc.size
  const noiseSigma=options.noiseSigma ?? 0
  integer(samples,1,10000000,'holdout sample count')
  integer(seed,0,4294967295,'seed')
  finite(low,'lower holdout limit')
  finite(high,'upper holdout limit')
  finite(noiseSigma,'noise sigma')
  check(0<=low && low<high && high<=adc.size, 'Holdout range must lie inside the converter range')
  check(noiseSigma>=0 && noiseSigma<=adc.size, 'Noise sigma outside limits')
  const random=rng(seed), noise=noiseSource(random,noiseSigma)
  const sample=sampler(adc,noise,samples)
  let raw=0, corrected=0
  for (let i=0;i<samples;i++) {
    const reference=low+(high-low)*random.uniform()
    const code=sample(reference)
    finite(lut[code],'LUT center')
    raw+=(code+.5-reference)**2
    corrected+=(lut[code]-reference)**2
  }
  const rawRms=Math.sqrt(raw/samples), correctedRms=Math.sqrt(corrected/samples)
  const improvementDb=correctedRms===rawRms ? 0 : 20*Math.log10(rawRms/correctedRms)
  return {samples,seed,low,high,noiseSigma,rawRms,correctedRms,improvementDb,holdout:true}
}
