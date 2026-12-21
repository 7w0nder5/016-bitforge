"""Build and verify a deterministic, explicit offline distribution."""
from pathlib import Path
from hashlib import sha256
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import sys
import json

root=Path(__file__).resolve().parents[1]
target=Path(sys.argv[1])
target.mkdir(parents=True,exist_ok=True)
version=json.loads((root/'package.json').read_text('utf8'))['version']
archive=target/f'BitForge-{version}-offline.zip'
files={'BitForge.html':'docs/index.html','START.txt':'docs/offline.txt'}
for path in ['docs/manual.md','docs/methods.md','docs/spectrum.md','docs/density.md',
             'docs/rtl.md','rtl/sar_control.v','rtl/reconstruct.v','rtl/check.v',
             'validation/formal.json','validation/reference.json','validation/browser.json',
             'src/sar.mjs','src/spectrum.mjs','src/density.mjs','src/rom.mjs','src/lab.mjs',
             'src/silicon.mjs','src/study.mjs','src/project.mjs','cli.mjs']:
    files[path]=path
for name in ['gradient','ideal','curve','woven','slow','noise','leak','sparse']:
    files[f'examples/{name}.json']=f'examples/{name}.json'
for name in ['pairs','counts','codes']:
    files[f'examples/{name}.csv']=f'examples/{name}.csv'
data={k:(root/f).read_bytes().replace(b'\r\n',b'\n') for k,f in files.items()}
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
