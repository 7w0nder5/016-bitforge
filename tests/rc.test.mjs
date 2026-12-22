import { strict as assert } from 'node:assert'
import test from 'node:test'
import { preset, inspect } from '../src/project.mjs'
import { circuit, rcDefaults } from '../src/rc.mjs'

test('each reachable code is reproduced by its physical trajectory and conserves energy',()=>{
  for(const bits of [3,5,7,10,12,14]) {
    const p=preset('gradient')
    Object.assign(p.die,{bits,trim:Array(bits).fill(0),offset:-.11})
    const net=circuit(p)
    const {edges,meanFj}=net.linearity()
    assert.ok(meanFj>0)
    let sum=0
    for(let k=0;k<edges.length-1;k+=bits>=10?71:1) {
      const width=edges[k+1]-edges[k]
      if(width<=1e-9) continue
      const r=net.trace(edges[k]+width/2)
      assert.equal(r.code,k)
      assert.ok(Math.abs(r.balanceFj)<Math.max(1,r.supplyFj)*1e-10)
      assert.ok(r.steps.every(s=>s.heatFj>=-1e-8))
      assert.equal(r.steps.at(-1).dac,r.wave.at(-1).dac)
      sum+=width*r.supplyFj/(edges.length-1)
    }
    if(bits<10) assert.ok(Math.abs(sum-meanFj)<1e-8)
  }
})

test('with proportional conductance, the ideal first trial is a single exponential',()=>{
  const p=preset('ideal')
  for(const stepPs of [.05,.5,2,8]) {
    const c=circuit(p,{...rcDefaults,scaling:1,stepPs})
    const tau=rcDefaults.rKohm*rcDefaults.unitFf*(.05+1/1024)
    const value=c.trace(505).steps[0].dac
    assert.ok(Math.abs(value-512*(1-Math.exp(-stepPs/tau)))<1e-9)
  }
})

test('late sampling reaches the original DC transfer and bypasses scalar settling',()=>{
  for(const id of ['gradient','slow','recover']) {
    const p=preset(id)
    const {edges,peakShift}=circuit(p,{...rcDefaults,stepPs:1e6}).linearity()
    p.die.memory=0
    const reference=inspect(p).static
    assert.ok(peakShift<1e-10)
    assert.deepEqual(edges,reference.edges)
  }
})
test('physical units, parasitics and invalid settings are handled explicitly',()=>{
  const p=preset('ideal')
  const net=circuit(p)
  const a=net.trace(510.3)
  p.vref*=2
  const b=circuit(p).trace(510.3)
  assert.equal(b.supplyFj,a.supplyFj*4)
  const slower=circuit(p,{...rcDefaults,stepPs:1000,rKohm:2})
  assert.ok(Math.abs(slower.trace(510.3).supplyFj-b.supplyFj)<1e-6)
  const attenuated=circuit(p,{...rcDefaults,topFf:80}).linearity().dc
  assert.equal(attenuated.missing,0)
  assert.ok(Math.abs(attenuated.peakInl-1023*80/(8192+80))<1e-10)
  assert.throws(()=>circuit(p,{...rcDefaults,stepPs:0}))
  assert.throws(()=>circuit(p,{...rcDefaults,scaling:1.1}))
  assert.throws(()=>net.trace(Infinity))
})
