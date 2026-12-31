"""Syntax-check the actual release files run by ID7's system Node."""
import json
import subprocess
import sys
import tarfile
from pathlib import Path

out = Path(sys.argv[1])
node = sys.argv[2]
version = subprocess.check_output([node, '--version'], text=True).strip()
if not version.startswith('v8.'):
    raise SystemExit('Use the ID7 Node 8 runtime for this check')
catalog = json.loads((out/'catalog.json').read_text())
sources = {}
for component in catalog['components']:
    if component['id'] not in ('mgu_browser', 'entertainment-yt'):
        continue
    with tarfile.open(out/component['artifact']['name']) as archive:
        for entry in archive.getmembers():
            # thumb.js and its JPEG library have their own Node 22 runtime.
            if not entry.name.endswith('.js') or entry.name.startswith(('files/thumb.js','files/vendor/')):
                continue
            sources[entry.name] = archive.extractfile(entry).read().decode()
if not {'javascript/app.js','files/ytd.js'}.issubset(sources):
    raise SystemExit('Missing app or service entry point')
# Compile CommonJS sources without executing them or printing private data.
check = """
const vm=require('vm'), wrap=require('module').wrap;
const sources=JSON.parse(require('fs').readFileSync(0,'utf8'));
for (const name of Object.keys(sources)) {
    try { new vm.Script(wrap(sources[name]),{filename:name}); }
    catch(e) { console.error(name, e.message); process.exitCode=1; }
}
"""
subprocess.run([node,'-e',check], input=json.dumps(sources), text=True, check=True)
print(f'Checked {len(sources)} packaged files on {version}.')
