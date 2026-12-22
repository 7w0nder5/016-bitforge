"""Independent full-node transient solve, including supply current integration."""
import os
os.environ["OPENBLAS_NUM_THREADS"]="1"
from pathlib import Path
import subprocess
import tempfile
import json
import scipy
from scipy.linalg import expm
import numpy as np

root=Path(__file__).resolve().parents[1]

def calculate(name, options, work):
    file=work/"rc.json"
    file.write_text(json.dumps(options),encoding="utf8")
    data=json.loads(subprocess.check_output(["node","cli.mjs","rc","examples/"+name+".json",str(file)],cwd=root))
    p=data["project"]
    vref=p["vref"]
    n=p["die"]["bits"]
    size=2**n
    cfg=options["settings"]
    network=data["network"]
    caps=np.array(network["caps"])
    resist=cfg["rKohm"]*2.**(-cfg["scaling"]*np.arange(n-1,-1,-1))
    assert np.allclose(resist,network["resistance"],atol=1e-12)
    # Node 0 is floating. Keep it as a state throughout instead of
    # eliminating it to form the reduced symmetric eigensystem.
    c=np.zeros((n+1,n+1))
    c[0,0]=network["total"]
    c[0,1:]=c[1:,0]=-caps
    c[1:,1:]=np.diag(caps*(1+cfg["bottomPct"]/100))
    g=np.diag(np.r_[0,1/resist])
    a=np.zeros((2*n+1,2*n+1))
    a[:n+1,:n+1]=-np.linalg.solve(c,g)
    a[n+1:,:n+1]=-g[1:]
    h=expm(a*cfg["stepPs"])
    def step(prev,trial):
        drive=np.column_stack((np.zeros(len(trial)),trial))
        z=(prev-drive)@h[:,:n+1].T
        return z[:,:n+1]+drive,np.sum(z[:,n+1:]*trial,axis=1)*vref**2

    words=np.arange(size)
    power=np.zeros(size)
    state=np.zeros((size,n+1))
    lower=np.zeros(size)
    upper=np.full(size,float(size))
    positions=np.arange(n-1,-1,-1)
    bits=((words[:,None]>>positions)&1)
    trace=data["trace"]
    selected=trace["code"]
    deviations=[]
    trial=np.zeros((size,n))
    for bit,row in enumerate(trace["steps"]):
        trial[:,bit]=1
        state,work_fj=step(state,trial)
        power+=work_fj
        threshold=state[:,0]*size+p["die"]["offset"]
        mask=bits[:,bit]==1
        lower[mask]=np.maximum(lower[mask],threshold[mask])
        upper[~mask]=np.minimum(upper[~mask],threshold[~mask])
        trial[:,bit]=bits[:,bit]
        assert (options["input"]>=threshold[selected])==row["keep"]
        deviations.append(abs(threshold[selected]-row["threshold"]))
    widths=np.maximum(0,upper-lower)
    diff=np.max(abs(np.diff(data["edges"])-widths))
    mean_fj=widths@power/size
    err=max(abs(mean_fj-data["summary"]["meanFj"]),abs(power[selected]-trace["supplyFj"]))
    assert abs(widths.sum()-size)<1e-6
    assert diff<2e-7 and max(deviations)<2e-7 and err<1e-4,(name,diff,max(deviations),err)
    return dict(project=name,options=options,code=selected,intervals=size,
                worstWidthLsb=float(diff),worstThresholdLsb=float(max(deviations)),worstEnergyFj=float(err))

base=dict(unitFf=8,rKohm=1,scaling=.5,topFf=0,bottomPct=5,stepPs=500)
with tempfile.TemporaryDirectory() as temp:
    cases=[calculate(name,dict(input=x,settings={**base,**mods}),Path(temp)) for name,x,mods in [
        ("gradient",510.3,{}),("ideal",310.2,dict(scaling=1,stepPs=3)),
        ("ideal",710.65,dict(bottomPct=0,stepPs=100,scaling=0)),
        ("curve",520.73,dict(rKohm=2,topFf=15,stepPs=800)),
        ("woven",110.1,dict(unitFf=4,stepPs=90,topFf=2,scaling=.25)),
        ("recover",703.4,dict(topFf=4.3,bottomPct=15,stepPs=800)),
    ]]
print(json.dumps(dict(scipy=scipy.__version__,cases=cases),indent=2))
