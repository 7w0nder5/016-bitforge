"""Build and verify a deterministic, explicit offline distribution."""
from pathlib import Path
from hashlib import sha256
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import sys
import json
import subprocess
import re
import posixpath

root=Path(__file__).resolve().parents[1]
target=Path(sys.argv[1])
target.mkdir(parents=True,exist_ok=True)
version=json.loads((root/'package.json').read_text('utf8'))['version']
archive=target/f'BitForge-{version}-offline.zip'
files={'BitForge.html':'docs/index.html','START.txt':'docs/offline.txt'}
def add(folder,names,extension=''):
    for name in names.split():
        path=folder+name+extension
        if path in files: raise ValueError('Duplicate: '+path)
        files[path]=path
add('','README.md README.en.md package.json cli.mjs')
add('docs/','manual methods spectrum density rtl aperture fixed placement probing carry campaign validation rc','.md')
add('docs/','array english fit study recover carry fixed layout bias budget retest rc','.png')
add('docs/','offline.txt index.html')
add('web/','app.mjs finder.mjs plots.mjs index.html style.css')
add('examples/','gradient ideal curve woven slow noise leak sparse ambiguous recover','.json')
add('examples/','pairs counts codes answers','.csv')
add('rtl/','bench.sv carry_predictor.sv bit_corrector.v check.v reconstruct.v sar_control.v')
add('src/','''aperture aperture-study bench bias campaign carry carry-budget density experiments feasible fixed
    lab layout-data phases pico placement probe project rc refine rom sar silicon spectrum study trace''','.mjs')
add('tools/','aperture build campaign examples fixed layout-data layout-search study trace vectors','.mjs')
add('tools/','pico.py package.py')
add('validation/','carry_budget.py')
add('tests/','advanced aperture bench density fixed phases rc spectrum static-vs-dynamic system','.test.mjs')
add('validation/','browser cosim fixed formal intervals rc reference superposition','.json')
add('validation/','browser cosim fixed formal intervals public rc reference superposition','.py')
add('validation/','audit check endurance layout-study probe-study record refine-study stress settling','.mjs')
add('validation/settling/','config.json progress.jsonl report.json')
add('validation/seven-hours/','progress.jsonl summary.json')
add('validation/aperture-long/','batches.jsonl config.json last-study.json summary.json')
add('validation/metrology/','progress.jsonl report.json')
for name in ['layout','refine','stress']:
    add('validation/'+name+'/','progress.jsonl report.json run.json')
add('validation/layout/','search.jsonl plans.json')
add('','''docs/measurement-evidence.md
fpga/README.md
fpga/bench.py
fpga/board.sv
fpga/board_tb.sv
fpga/experiment.sv
fpga/generate.mjs
fpga/icebreaker.pcf
fpga/implementation.json
fpga/test_bench.py
src/evidence.mjs
tests/carry-ablation.test.mjs
tests/evidence.test.mjs
tools/adc-survey.py
tools/compare-evidence.mjs
validation/adc-survey.json''')
for folder in ['fpga','src','tools','tests','web','examples','rtl','docs','validation']:
    for f in (root/folder).rglob('*'):
        if f.is_file() and f.suffix in {'.mjs','.v','.sv','.py','.css','.md','.csv','.html','.json','.jsonl'}:
            if f.relative_to(root).as_posix() not in files: raise ValueError('Unlisted file: '+str(f))
for check in [['validation/check.mjs','validation/seven-hours'],['validation/audit.mjs']]:
    subprocess.run(['node',*check],cwd=root,check=True)
def read(path):
    value=(root/path).read_bytes()
    return value if path.endswith('.png') else value.replace(b'\r\n',b'\n')
data={k:read(f) for k,f in files.items()}
for name,body in data.items():
    if name.endswith('.md'):
        for url in re.findall(r'\]\(([^)]+)\)',body.decode('utf8')):
            if url.startswith(('https://','#')): continue
            path=posixpath.normpath(posixpath.join(posixpath.dirname(name),url.split('#')[0]))
            if path not in data: raise ValueError(f'Broken link in {name}: {url}')
data['SHA256SUMS.txt']=''.join(f'{sha256(v).hexdigest()}  {k}\n' for k,v in data.items()).encode()
with ZipFile(archive,'x') as z:
    for name,content in data.items():
        info=ZipInfo(name,date_time=(2026,12,22,0,0,0))
        info.create_system=3
        info.external_attr=0o100644<<16
        z.writestr(info,content,compress_type=ZIP_DEFLATED,compresslevel=9)
with ZipFile(archive) as z:
    assert z.namelist()==list(data) and z.testzip() is None
    assert all(z.read(key)==content for key,content in data.items())
print(sha256(archive.read_bytes()).hexdigest(),archive.name,len(data),'files')
