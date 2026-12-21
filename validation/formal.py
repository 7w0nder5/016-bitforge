"""Bounded digital checks. Run at the project root with yowasp-yosys on PATH."""
import json
from pathlib import Path
import re
import subprocess
import tempfile

def run(work, commands):
    result=subprocess.run(['yowasp-yosys','-p',commands],cwd=work,stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT,text=True)
    if result.returncode:
        raise RuntimeError(result.stdout[-2000:])
    return result.stdout

def check():
    version=subprocess.check_output(['yowasp-yosys','-V'],text=True).split(' (')[0].strip()
    proofs=[]
    for bits in range(3,15):
        cycles=2*bits+4
        output=run('.',f'read_verilog rtl/sar_control.v rtl/check.v; chparam -set BITS {bits} check_control; '
                   f'prep -top check_control -flatten; sat -seq {cycles} -set-init-zero -prove mismatch 0 -verify')
        assert 'SAT proof finished - no model found: SUCCESS!' in output
        variables,clauses=re.search(r'Solving problem with (\d+) variables and (\d+) clauses',output).groups()
        proofs.append(dict(bits=bits,cycles=cycles,variables=int(variables),clauses=int(clauses)))
    with tempfile.TemporaryDirectory(dir='out') as folder:
        work=Path(folder)
        for name in ['sar_control.v','reconstruct.v']:
            (work/name).write_bytes((Path('rtl')/name).read_bytes())
        words=subprocess.check_output(['node','cli.mjs','rom','examples/gradient.json'],text=True)
        (work/'centers.mem').write_text(words,encoding='ascii')
        run(work,'read_verilog reconstruct.v; prep -top reconstruct; check -assert; write_json net.json')
        net=json.loads((work/'net.json').read_text())
        rom=[v for v in net['modules']['reconstruct']['cells'].values() if v['type']=='$mem_v2']
        assert len(rom)==1
        packed=rom[0]['parameters']['INIT']
        assert len(packed)==16*1024
        assert packed==''.join(format(int(word,16),'016b') for word in reversed(words.splitlines()))
        run(work,'read_verilog sar_control.v; synth -top sar_control -noabc; check -assert')
    print(json.dumps(dict(yosys=version,proofs=proofs,romWords=1024,wordBits=16),indent=2))

if __name__=='__main__':
    Path('out').mkdir(exist_ok=True)
    check()
