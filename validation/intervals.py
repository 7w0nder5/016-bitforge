"""Cross-check the full-record minimax score with SciPy/HiGHS."""
import json
import subprocess
from pathlib import Path
import numpy as np
from scipy import __version__ as scipy_version
from scipy.sparse import diags, vstack, hstack, eye
from scipy.optimize import linprog
from io import StringIO

root=Path(__file__).resolve().parents[1]
def cli(mode,example):
    return subprocess.check_output(['node','cli.mjs',mode,f'examples/{example}.json'],text=True,cwd=root)

def solve(example):
    project=json.loads((root/f'examples/{example}.json').read_text('utf8'))
    eps=project['probe']['epsilon']
    n=2**project['die']['bits']
    pairs=np.loadtxt(StringIO(cli('probe-csv',example)),delimiter=',',skiprows=1)
    codes=pairs[:,0].astype(int)
    x=pairs[:,1]
    # Collect *all* observations compatible with each side, independently
    # of the JavaScript prefix/suffix envelope.
    lo=[0.]
    hi=[0.]
    for k in range(1,n):
        lo.append(max(0.,np.max(x[codes<k],initial=0)-eps))
        hi.append(min(n,np.min(x[codes>=k],initial=n)+eps))
    lo=np.array(lo+[float(n)])
    hi=np.array(hi+[float(n)])
    record=np.loadtxt(StringIO(cli('bounds-csv',example)),delimiter=',',skiprows=1)
    diff=np.max(abs(np.stack([lo[:-1],hi[:-1],lo[1:],hi[1:]],axis=1)-record[:,1:5]))
    assert diff<1e-10
    # Variables are all edge residuals and a single objective t.
    delta=diags([-np.ones(n),np.ones(n)],[0,1],shape=(n,n+1))
    ident=eye(n+1)
    err=vstack([delta,-delta,ident,-ident])
    constraints=vstack([hstack([err,-np.ones((err.shape[0],1))]),hstack([-delta,np.zeros((n,1))])])
    rhs=np.r_[np.zeros(err.shape[0]),np.ones(n)]
    limits=list(zip(lo-np.arange(n+1),hi-np.arange(n+1)))+[(0,None)]
    lp=linprog(np.r_[np.zeros(n+1),1.],A_ub=constraints,b_ub=rhs,bounds=limits,method='highs')
    assert lp.success
    report=json.loads(cli('probe',example))['result']
    error=abs(lp.fun-report['minimumScore'])
    assert error<1e-8
    return dict(example=example,rows=len(codes),maxBoundError=float(diff),lpScore=lp.fun,
                maxScore=report['verification']['upper'],scoreDifference=error)

print(json.dumps(dict(scipy=scipy_version,cases=[solve(x) for x in ['gradient','curve','recover','ambiguous','slow','ideal']]),indent=2))
