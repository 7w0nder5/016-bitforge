"""Replay RC decisions from a bank of unit-step responses at all code prefixes."""
import os
os.environ["OPENBLAS_NUM_THREADS"]="1"
os.environ["MKL_NUM_THREADS"]="1"
from pathlib import Path
import subprocess
from time import perf_counter
from datetime import datetime,timezone
from hashlib import sha256
from platform import python_version
import json
import scipy
from scipy.linalg import expm
import numpy as np

root=Path(__file__).resolve().parents[1]
source=root/"validation"/"settling"
def hashes():
    files=["validation/superposition.py","validation/settling/config.json","validation/settling/report.json",
           "src/silicon.mjs","src/sar.mjs"]
    return {name:sha256((root/name).read_bytes().replace(b"\r\n",b"\n")).hexdigest() for name in files}
def now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")
node=subprocess.check_output(["node","--version"],text=True).strip()
started=now()
inputs=hashes()
plan=json.loads((source/"config.json").read_text())
report=json.loads((source/"report.json").read_text())
start=perf_counter()
# Share the placement draws only. Solve all electrical states independently.
script="""
import {readFileSync} from 'node:fs'
import {fabricate} from './src/silicon.mjs'
const {first,total,die}=JSON.parse(readFileSync('validation/settling/config.json','utf8'))
for(let i=0;i<total;i++) {
  const {design}=fabricate({...die,seed:first+i})
  console.log([design.dummy,...design.caps].join(','))
}
"""
from io import StringIO
draws=np.loadtxt(StringIO(subprocess.check_output(["node","--input-type=module","-e",script],cwd=root,text=True)),delimiter=",")
total,n=plan["total"],plan["die"]["bits"]
assert draws.shape==(total,n+1)
assert plan["die"]["offset"]==0
size=2**n
prefix=[((np.arange(2**j)[:,None]>>np.arange(j-1,-1,-1))&1).astype(float) for j in range(n)]
def solve(response):
    # A rejected bit supplies a one-clock pulse, a kept bit supplies
    # a permanent step. Form all prefix thresholds by superposition.
    batch=len(response)
    lo=np.zeros((batch,1))
    hi=np.full((batch,1),float(size))
    for j in range(n):
        cols=np.arange(j)
        keep=response[:,j-1-cols,cols]
        pulse=response[:,j-cols,cols]-keep
        level=response[:,0,j]+pulse.sum(axis=1)
        thresholds=level[:,None]+keep@prefix[j].T
        # Intersect the two alternative path inequalities separately.
        lo=np.stack((lo,np.maximum(lo,thresholds)),axis=-1).reshape(batch,-1)
        hi=np.stack((np.minimum(hi,thresholds),hi),axis=-1).reshape(batch,-1)
    widths=np.maximum(0,hi-lo)
    edges=np.cumsum(widths,axis=1)
    assert np.max(abs(edges[:,-1]-size))<1e-6
    score=np.maximum(np.max(abs(widths-1),axis=1),np.max(abs(edges-np.arange(1,size+1)),axis=1))
    return edges,score,(widths==0).any(axis=1)

def step_responses(caps,s):
    units=caps*s["unitFf"]
    c=np.zeros((len(units),n+1,n+1))
    c[:,0,0]=units.sum(axis=1)+s["topFf"]
    c[:,0,1:]=c[:,1:,0]=-units[:,1:]
    k=np.arange(1,n+1)
    c[:,k,k]=units[:,1:]*(1+s["bottomPct"]/100)
    conductance=np.diag(np.r_[0,2.**(np.arange(n-1,-1,-1)*s["scaling"])/s["rKohm"]])
    matrix=-np.linalg.solve(c,np.broadcast_to(conductance,c.shape))
    propagator=expm(matrix*s["stepPs"])
    first=propagator[:,:1,:]
    result=[]
    for _ in range(n):
        result.append(-size*first[:,0,1:])
        first=first@propagator
    return np.stack(result,axis=1)

summary=[]
limit=plan["limit"]
for setting,expected in zip(plan["settings"],report["rows"],strict=True):
    shift=[]
    scores=[]
    gained=lost=missing=0
    for i in range(0,total,128):
        raw=draws[i:i+128]
        assert setting["topFf"]==0
        dc=np.broadcast_to((size*raw[:,1:]/raw.sum(axis=1)[:,None])[:,None,:],(len(raw),n,n))
        equilibrium,reference,_=solve(dc)
        edges,score,empty=solve(step_responses(raw,setting))
        shift.extend(np.max(abs(edges-equilibrium),axis=1))
        scores.extend(score)
        gained+=int(np.sum((reference>limit)&(score<=limit)))
        lost+=int(np.sum((reference<=limit)&(score>limit)))
        missing+=int(np.sum(empty))
    measured={"pass":int(np.sum(np.array(scores)<=limit)),"gained":gained,"lost":lost,"missing":missing,
              "stable":int(np.sum(np.array(shift)<=plan["shiftLimit"]))}
    for key,value in measured.items():
        assert value==expected[key],(setting,key,value,expected[key])
    p50,p95,maximum=np.quantile(shift,[.5,.95,1],method="inverted_cdf")
    difference=max(abs(p50-expected["p50"]),abs(p95-expected["p95"]),abs(maximum-expected["maximum"]))
    assert difference<1e-5,(setting,difference)
    summary.append(dict(index=expected["index"],**measured,maxSummaryErrorLsb=float(difference),
                        medianScoreLsb=float(np.median(scores))))
    print(expected["index"],measured["pass"],difference,flush=True)
assert inputs==hashes()
output=dict(startUtc=started,utc=now(),inputs=inputs,node=node,python=python_version(),numpy=np.__version__,
            scipy=scipy.__version__,draws=total,curves=total*len(summary),seconds=perf_counter()-start,
            maximumDifferenceLsb=max(x["maxSummaryErrorLsb"] for x in summary),rows=summary)
print(json.dumps({k:v for k,v in output.items() if k!="rows"}))
(root/"validation"/"superposition.json").write_text(json.dumps(output,indent=2)+"\n",encoding="utf8")
