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

function countCode(adc, input, counts, noise) {
  const code = convert(adc,input,null,noise)
  counts[code]++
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
  for (let i=0;i<samples;i++) countCode(adc,low+(high-low)*random.uniform(),counts,noise)
  const stimulus={kind:'uniform',low,high}
  return {...stimulus,counts,samples,seed,noiseSigma,
    sampling:'independent-random',transferExpected:expectedHistogram(adc,stimulus,samples)}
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
  for (let i=0;i<samples;i++) {
    const input=center+amplitude*Math.sin(2*Math.PI*random.uniform())
    countCode(adc,input,counts,noise)
  }
  const stimulus={kind:'sine',center,amplitude}
  return {...stimulus,counts,samples,noiseSigma,seed,
    sampling:'independent-random-phase',transferExpected:expectedHistogram(adc,stimulus,samples)}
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
    const cdf=x=>Math.max(0,Math.min(1,(x-low)/(high-low)))
    const inverse=p=>low+(high-low)*p
    return {kind:'uniform',low,high,cdf,inverse}
  }
  if (stimulus.kind === 'sine') {
    const {center,amplitude}=stimulus
    finite(center,'sine center')
    finite(amplitude,'sine amplitude')
    check(amplitude>0 && center-amplitude<0 && center+amplitude>size, 'Sine stimulus must overdrive both rails')
    const cdf=x=>.5+Math.asin(Math.max(-1,Math.min(1,(x-center)/amplitude)))/Math.PI
    const inverse=p=>center-amplitude*Math.cos(Math.PI*p)
    return {kind:'sine',center,amplitude,cdf,inverse}
  }
  throw new RangeError('Stimulus kind must be uniform or sine')
}

export function expectedHistogram(adc, stimulus, samples) {
  integer(samples,1,100000000,'sample count')
  // Before offset, every trial lies inside the nominal rails. Translate
  // these edges before integration so overdrive can exercise shifted codes.
  const model=stimulusModel(stimulus,adc.size), shape=transfer({...adc,offset:0})
  const expected=new Float64Array(adc.size)
  for (let code=0;code<adc.size;code++) {
    const below=code===0 ? 0 : model.cdf(shape.edges[code]+adc.offset)
    const above=code===adc.size-1 ? 1 : model.cdf(shape.edges[code+1]+adc.offset)
    expected[code]=samples*Math.max(0,above-below)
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
  edges[size]=size
  let cumulative=0
  for (let code=0;code<size;code++) {
    const lower=code===0 ? 0 : code
    const upper=code===size-1 ? size : code+1
    const p=(code===size-1 ? 1 : model.cdf(upper))-(code===0 ? 0 : model.cdf(lower))
    probabilities[code]=Math.max(0,p)
    expected[code]=samples*probabilities[code]
    expectedZeroProbability[code]=Math.exp(samples*Math.log1p(-Math.min(probabilities[code],1)))
    cumulative+=copy[code]
    if (code<size-1) edges[code+1]=Math.max(edges[code],Math.min(size,model.inverse(cumulative/samples)))
    if (copy[code]===0) {
      zeroHits.push(code)
      if (expectedZeroProbability[code] < 1-confidence) statisticallyUnexpectedZeroHits.push(code)
    }
  }
  const shape=characterize(edges)
  const zeroHitUpperProbability=-Math.expm1(Math.log1p(-confidence)/samples)
  return {kind:model.kind,size,samples,confidence,counts:copy,expected,probabilities,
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
  let raw=0, corrected=0
  for (let i=0;i<samples;i++) {
    const reference=low+(high-low)*random.uniform()
    const code=convert(adc,reference,null,noise)
    finite(lut[code],'LUT center')
    raw+=(code+.5-reference)**2
    corrected+=(lut[code]-reference)**2
  }
  const rawRms=Math.sqrt(raw/samples), correctedRms=Math.sqrt(corrected/samples)
  const improvementDb=correctedRms===rawRms ? 0 : 20*Math.log10(rawRms/correctedRms)
  return {samples,seed,low,high,noiseSigma,rawRms,correctedRms,improvementDb,holdout:true}
}
