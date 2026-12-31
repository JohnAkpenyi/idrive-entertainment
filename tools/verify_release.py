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
    for mod in ['native_surface','native_youtube','native_youtube_ui','native_qr']:
        f=mod+'.js'
        assert app.extractfile('javascript/'+f).read()==(Path(__file__).resolve().parents[1]/'apps/mgu_browser'/f).read_bytes()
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
print('Verified packaged app, QR encoder, native player, manifest and service files.')
