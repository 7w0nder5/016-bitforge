import { check, convert, rng } from './sar.mjs'

const windows = Object.freeze({
  rectangular: {bins:0, value:() => 1},
  hann: {bins:2, value:(i,n) => .5-.5*Math.cos(2*Math.PI*i/n)},
  blackmanHarris92: {bins:4, value:(i,n) => .35875-.48829*Math.cos(2*Math.PI*i/n)+.14128*Math.cos(4*Math.PI*i/n)-.01168*Math.cos(6*Math.PI*i/n)}
})

const finite = (x, name) => check(Number.isFinite(x), name+' must be finite')
const positive = (x, name) => {
  finite(x,name)
  check(x>0,name+' must be positive')
}
const powerOfTwo = n => Number.isSafeInteger(n) && n>=64 && n<=65536 && (n&(n-1))===0
const db = ratio => ratio>0 ? 10*Math.log10(ratio) : ratio===0 ? -Infinity : NaN

export const windowNames = Object.freeze(Object.keys(windows))

export function fftReal(values) {
  check(values && powerOfTwo(values.length), 'FFT length must be a power of two from 64 to 65,536')
  const n=values.length, re=new Float64Array(n), im=new Float64Array(n)
  for (let i=0;i<n;i++) {
    finite(values[i],'FFT sample')
    re[i]=values[i]
  }
  for (let i=1,j=0;i<n;i++) {
    let bit=n>>1
    for (;j&bit;bit>>=1) j^=bit
    j^=bit
    if (i<j) [re[i],re[j]]=[re[j],re[i]]
  }
  for (let size=2;size<=n;size*=2) {
    const half=size/2, angle=-2*Math.PI/size
    for (let start=0;start<n;start+=size) for (let j=0;j<half;j++) {
      const c=Math.cos(angle*j),s=Math.sin(angle*j),k=start+j,l=k+half
      const tr=c*re[l]-s*im[l],ti=s*re[l]+c*im[l]
      re[l]=re[k]-tr
      im[l]=im[k]-ti
      re[k]+=tr
      im[k]+=ti
    }
  }
  return {re,im}
}

export function simulateCodes(adc, options) {
  check(adc && Number.isInteger(adc.bits) && Number.isInteger(adc.size), 'Expected a compiled ADC')
  check(options && typeof options==='object', 'Expected simulation options')
  const allowed=['length','sampleRate','toneFrequency','amplitude','common','phase','jitterRms','comparatorNoiseRms','seed']
  check(Object.keys(options).every(k=>allowed.includes(k)), 'Unknown simulation option')
  const {length,sampleRate,toneFrequency,amplitude,common=adc.size/2,phase=0,jitterRms=0,comparatorNoiseRms=0,seed=16001}=options
  check(powerOfTwo(length), 'Length must be a power of two from 64 to 65,536')
  positive(sampleRate,'Sample rate')
  positive(toneFrequency,'Tone frequency')
  check(toneFrequency<sampleRate/2,'Tone frequency must be below Nyquist')
  positive(amplitude,'Amplitude')
  finite(common,'Common level')
  finite(phase,'Phase')
  finite(jitterRms,'Jitter RMS')
  finite(comparatorNoiseRms,'Comparator-noise RMS')
  check(jitterRms>=0,'Jitter RMS must be nonnegative')
  check(comparatorNoiseRms>=0,'Comparator-noise RMS must be nonnegative')
  check(common-amplitude>=0 && common+amplitude<=adc.size,'Nominal sine must remain in the ADC input span')
  const random=rng(seed),codes=new Uint16Array(length),input=new Float64Array(length),sampleTimes=new Float64Array(length)
  let clippedLow=0,clippedHigh=0
  for (let i=0;i<length;i++) {
    const t=i/sampleRate+(jitterRms ? random.normal()*jitterRms : 0)
    const v=common+amplitude*Math.sin(2*Math.PI*toneFrequency*t+phase)
    sampleTimes[i]=t
    input[i]=v
    if (v<0) clippedLow++
    if (v>adc.size) clippedHigh++
    codes[i]=convert(adc,v,null,comparatorNoiseRms ? ()=>random.normal()*comparatorNoiseRms : null)
  }
  return {codes,input,sampleTimes,clippedLow,clippedHigh,length,sampleRate,toneFrequency,amplitude,common,phase,jitterRms,comparatorNoiseRms,seed}
}

function foldedBin(bin, nyquist) {
  const period=2*nyquist
  const wrapped=((bin%period)+period)%period
  return wrapped>nyquist ? period-wrapped : wrapped
}

function markBand(mask, center, radius) {
  const first=Math.max(1,Math.round(center)-radius),last=Math.min(mask.length-1,Math.round(center)+radius)
  for (let k=first;k<=last;k++) mask[k]=1
}

export function analyzeCodes(codes, options) {
  check(codes && powerOfTwo(codes.length), 'Code count must be a power of two from 64 to 65,536')
  check(options && typeof options==='object', 'Expected analysis options')
  const allowed=['sampleRate','toneFrequency','centers','window','harmonics','mainLobeBins']
  check(Object.keys(options).every(k=>allowed.includes(k)), 'Unknown analysis option')
  const {sampleRate,toneFrequency,centers,window='hann',harmonics=5,mainLobeBins}=options
  positive(sampleRate,'Sample rate')
  positive(toneFrequency,'Tone frequency')
  check(toneFrequency<sampleRate/2,'Tone frequency must be below Nyquist')
  check(Object.hasOwn(windows,window),'Unknown window')
  check(Number.isInteger(harmonics) && harmonics>=2 && harmonics<=20,'Harmonic count must be 2–20')
  const radius=mainLobeBins===undefined ? windows[window].bins : mainLobeBins
  check(Number.isInteger(radius) && radius>=0 && radius<=32,'Main-lobe bins must be 0–32')
  let largest=-1
  for (const code of codes) {
    check(Number.isInteger(code) && code>=0,'Codes must be nonnegative integers')
    largest=Math.max(largest,code)
  }
  if (centers!==undefined) {
    check(centers && Number.isInteger(centers.length) && centers.length>largest,'Center LUT must cover every code')
    for (const center of centers) finite(center,'Center LUT value')
  }
  const n=codes.length,samples=new Float64Array(n),w=new Float64Array(n),frequencyHz=new Float64Array(n/2+1),magnitudeDbc=new Float64Array(n/2+1)
  const exactFundamentalBin=toneFrequency*n/sampleRate
  check(exactFundamentalBin>=1 && exactFundamentalBin<=n/2-1,'Tone must be at least one FFT bin from DC and Nyquist')
  let mean=0,windowSum=0,windowPower=0
  for (let i=0;i<n;i++) {
    samples[i]=centers===undefined ? codes[i]+.5 : centers[codes[i]]
    mean+=samples[i]
  }
  mean/=n
  const makeWindow=windows[window].value
  for (let i=0;i<n;i++) {
    const weight=makeWindow(i,n)
    w[i]=(samples[i]-mean)*weight
    windowSum+=weight
    windowPower+=weight*weight
  }
  const {re,im}=fftReal(w),nyquist=n/2,power=new Float64Array(nyquist+1)
  for (let k=0;k<=nyquist;k++) {
    power[k]=(re[k]*re[k]+im[k]*im[k])*(k===0 || k===nyquist ? 1 : 2)
    frequencyHz[k]=k*sampleRate/n
  }
  const fundamentalMask=new Uint8Array(nyquist+1)
  markBand(fundamentalMask,exactFundamentalBin,radius)
  let signalPower=0
  for (let k=1;k<=nyquist;k++) if (fundamentalMask[k]) signalPower+=power[k]
  check(signalPower>0,'Capture has no AC power in the specified fundamental band')
  const harmonicMask=new Uint8Array(nyquist+1)
  const harmonicBins=[],warnings=[]
  let harmonicOverlap=false
  for (let order=2;order<=harmonics;order++) {
    const center=foldedBin(exactFundamentalBin*order,nyquist)
    harmonicBins.push(center)
    if (center>=1) {
      const probe=new Uint8Array(nyquist+1)
      markBand(probe,center,radius)
      for (let k=1;k<=nyquist;k++) if (probe[k] && (fundamentalMask[k] || harmonicMask[k])) harmonicOverlap=true
      markBand(harmonicMask,center,radius)
    }
  }
  let harmonicPower=0,noisePower=0,spurPower=0,spurBin=1,totalAcPower=0,measuredPeakBin=1
  for (let k=1;k<=nyquist;k++) {
    totalAcPower+=power[k]
    if (power[k]>power[measuredPeakBin]) measuredPeakBin=k
    if (fundamentalMask[k]) continue
    if (harmonicMask[k]) harmonicPower+=power[k]
    else noisePower+=power[k]
    if (power[k]>spurPower) {
      spurPower=power[k]
      spurBin=k
    }
  }
  // Use the same bandwidth for the largest spur as for the carrier.
  // Skip any shared carrier bins when the peaks are too close to resolve.
  const spurMask=new Uint8Array(nyquist+1)
  markBand(spurMask,spurBin,radius)
  spurPower=0
  for (let k=1;k<=nyquist;k++) {
    if (spurMask[k] && !fundamentalMask[k]) spurPower+=power[k]
  }
  if (!fundamentalMask[measuredPeakBin]) warnings.push('specified-tone-band-does-not-contain-largest-line')
  if (harmonicOverlap) warnings.push('harmonic-band-overlap')
  for (let k=0;k<=nyquist;k++) magnitudeDbc[k]=db(power[k]/signalPower)
  const coherentGain=windowSum/n,equivalentNoiseBandwidthBins=n*windowPower/(windowSum*windowSum)
  return {length:n,sampleRate,toneFrequency,binWidthHz:sampleRate/n,exactFundamentalBin,fundamentalBin:Math.round(exactFundamentalBin),harmonicBins,
    window,mainLobeBins:radius,coherentGain,equivalentNoiseBandwidthBins,mean,frequencyHz,magnitudeDbc,warnings,measuredPeakBin,
    signalPower,harmonicPower,noisePower,totalAcPower,spurBin,spurPower,spurFrequencyHz:spurBin*sampleRate/n,
    snrDb:db(signalPower/noisePower),sinadDb:db(signalPower/(noisePower+harmonicPower)),thdDb:db(harmonicPower/signalPower),sfdrDb:db(signalPower/spurPower),
    enobBits:(db(signalPower/(noisePower+harmonicPower))-1.76)/6.02}
}

export function compareReconstructions(codes, options) {
  check(options && typeof options==='object','Expected comparison options')
  check(Object.hasOwn(options,'centers'),'Comparison requires a center LUT')
  const rawOptions={...options}
  delete rawOptions.centers
  return {raw:analyzeCodes(codes,rawOptions),calibrated:analyzeCodes(codes,options)}
}
