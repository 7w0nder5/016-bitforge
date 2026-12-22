"""Exercise 3–14 bit SAR, ROM and bit correction jointly in Icarus Verilog."""
import csv
import json
from pathlib import Path
import subprocess
import tempfile

root=Path(__file__).resolve().parents[1]
out=root/'out'
out.mkdir(exist_ok=True)
def run(args,work=root):
    process=subprocess.run(args,cwd=work,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
    if process.returncode:
        raise RuntimeError(process.stdout[-2000:])
    return process.stdout

def bench(source,bits,folder):
    work=Path(folder)/str(source).split('/')[-1]
    run(['node','tools/vectors.mjs',str(source),str(work)])
    # Use plain local file names for all supported compiler hosts.
    files=['sar_control.v','reconstruct.v','bit_corrector.v','bench.sv']
    for path in files:
        (work/path).write_bytes((root/'rtl'/path).read_bytes())
    run(['iverilog','-g2012','-s','bench','-Pbench.BITS='+str(bits),'-o','run.vvp',*files],work)
    output=run(['vvp','run.vvp'],work)
    result=next(line for line in output.splitlines() if line.startswith('PASS '))
    _,b,cycles,accepts=result.split()
    assert int(b)==bits and int(accepts)==2**bits+512
    assert int(cycles)==5+(bits+1)*int(accepts)
    with (work/'trace.csv').open() as f:
        trace=[{key:int(value) for key,value in row.items()} for row in csv.DictReader(f)]
    assert len(trace)==6*(bits+1)-1
    return {'source':source,'bits':bits,'cycles':int(cycles),'conversions':int(accepts)},trace

with tempfile.TemporaryDirectory(dir=out) as folder:
    reports=[bench(bits,bits,folder)[0] for bits in range(3,15)]
    gradient,trace=bench('examples/gradient.json',10,folder)
    reports.append(gradient)
    result={'compiler':run(['iverilog','-V']).splitlines()[0],'runs':reports,
            'cycles':sum(r['cycles'] for r in reports),'conversions':sum(r['conversions'] for r in reports)}
    print(json.dumps(result,indent=2))
    (out/'trace.json').write_text(json.dumps(trace,indent=2)+'\n',encoding='utf8')
