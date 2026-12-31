"""Check the actual staged packages before publishing any release files."""
import hashlib,json,sys,tarfile
from pathlib import Path
out=Path(sys.argv[1])
catalog=json.loads((out/'catalog.json').read_text())
components={x['id']:x for x in catalog['components']}
def inspect_package(name):
    a=components[name]['artifact']
    path=out/a['name']
    assert path.stat().st_size==a['size']
    assert hashlib.sha256(path.read_bytes()).hexdigest()==a['sha256']
    return tarfile.open(path)
with inspect_package('mgu_browser') as app:
    for mod in ['browser_client','main','key_layout','dial_navigation','access','connection','store_uplink','downloads','library','playback','park_gate','touch','native_surface','native_youtube','native_youtube_ui','native_qr']:
        f=mod+'.js'
        assert app.extractfile('javascript/'+('app.js' if mod=='main' else f)).read()==(Path(__file__).resolve().parents[1]/'apps/mgu_browser'/f).read_bytes()
    assert app.extractfile('javascript/personal.js').read().strip()==b"'use strict';module.exports=null;"
with inspect_package('entertainment-yt') as service:
    c=components['entertainment-yt']
    manifest=json.load(service.extractfile('component.json'))
    assert c['optional'] and c['id']==manifest['id'] and c['version']==manifest['version']
    for file in manifest['files']:
        data=service.extractfile('files/'+file['path']).read()
        assert hashlib.sha256(data).hexdigest()==file['sha256']
    assert b'/dev/shm/mgu-video-entertainment\0' in service.extractfile('files/ytdec').read()
    daemon=service.extractfile('files/ytd.js').read()
    assert b'mgu_browser.json' in daemon and b'jap_ridetube.json' not in daemon
    assert b'/run/entertainment-yt/ctl.sock' in daemon
    assert b"this.setState('paused', true)" in daemon and b'o.vehicleStop = this.vehicleStop === true' in daemon
    assert (Path(__file__).resolve().parents[1]/'native/audio_notice.js').read_bytes() in daemon
    assert b'suspendPlayback: true' in daemon and (Path(__file__).resolve().parents[1]/'native/call_hold.js').read_bytes() in daemon
    assert b'watchNext: true, searchPages: true, feedPages: true' in daemon and b"'search','related','feed'" in daemon
    assert (Path(__file__).resolve().parents[1]/'native/search_pages.js').read_bytes() in daemon
print('Verified packaged app, QR encoder, native player, manifest and service files.')

from beem import CDM, SERVICE, ENGINE
# Ordinary release validation rejects private builds. The licensed module is
# never staged here: if listed at all it is optional and pinned to the vendor's
# published channel, and nothing requires it.
row=components.get(CDM)
if row is not None:
    assert row.get('optional') and 'waliworld/Beem-Net' in row['artifact']['url']
assert len(components)==len(catalog['components'])
assert not (set(p.name for p in out.glob('*.tgz'))-{c['artifact']['name'] for c in components.values()})
for c in components.values():
    assert CDM not in c.get('requires',{})
    for dep,version in c.get('requires',{}).items():
        if dep in components:
            assert components[dep]['version']==version, (dep,version)
    if '://' not in c['artifact']['url']:
        assert c['artifact']['url']==c['artifact']['name']
        with inspect_package(c['id']):
            pass
with inspect_package(SERVICE) as svc:
    meta=json.load(svc.extractfile('component.json'))
    for field in ('id','version','requires'):
        assert meta[field]==components[SERVICE][field]
    assert not any('widevinecdm' in name.lower() for name in svc.getnames())
    for entry in meta['files']:
        data=svc.extractfile('files/'+entry['path']).read()
        assert hashlib.sha256(data).hexdigest()==entry['sha256'],entry['path']
    server=svc.extractfile('files/backend/server.js').read()
    assert b'/var/opt/beem-net-cdm' in server and b'frameRects' in server
    assert b'case \'mediaCapabilities\'' in server
    assert components['mgu_browser']['requires'][SERVICE]==meta['version']
    assert meta['requires'][ENGINE]==components[ENGINE]['version']
print('Verified Beem-Net manifest, file hashes, dependencies and separate CDM provisioning.')
