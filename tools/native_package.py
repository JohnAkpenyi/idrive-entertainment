"""Build an isolated, opt-in YouTube service from a verified RideTube release."""
import hashlib, io, gzip, json, os, tarfile, urllib.request
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
NAME='entertainment-yt'
VERSION='0.1.0'
BASE,NODE=json.loads((ROOT/'native/pins.json').read_text())
NOTE='Entertainment adaptation, 2026-12-31. Separate player, private control socket, fixed dependencies.'
def digest(b):
    return hashlib.sha256(b).hexdigest()

def verified(item,local=None):
    a=item['artifact']
    if local:
        raw=Path(local).read_bytes()
    else:
        with urllib.request.urlopen(a['url'], timeout=60) as f:
            raw=f.read(a['size']+1)
    if len(raw)!=a['size'] or digest(raw)!=a['sha256']:
        raise ValueError('Unexpected package for '+item['id'])
    return raw

def once(s,before,after):
    if s.count(before)!=1:
        raise ValueError('Upstream service changed: '+before[:52])
    return s.replace(before,after)

def adapt(s):
    return (s.replace('jap-ridetube-d',NAME).replace('jap-ridetube-media','entertainment-media')
             .replace('jap_ridetube.json','mgu_browser.json').replace('mgu-video-ridetube','mgu-video-entertainment'))

def daemon(s):
    s=adapt(s)
    # No group-wide access on an unknown registration, no shared account with RideTube.
    s=once(s,'const u = this.knownAppUid(), sock','const u = this.appUid() || 0, sock')
    s=once(s,'if (u === null) { fs.chmodSync(sock, 0o660); fs.chownSync(sock, 0, this.opts.sockGid); }\n        else ','')
    s=once(s,'Daemon.prototype.onClient = function (c) {','''Daemon.prototype.onClient = function (c) {
    if (!this.sockUid || this.appUid() !== this.sockUid) return c.destroy();''')
    # Only the commands used by the local parked player. No remote control,
    # download library, third-party reporting or external update command.
    s=once(s,'    this.usedAt = Date.now();\n    if (typeof m.id', '''    if (!['hello','status','positions','auth_status','auth','sign_out','search','feed','thumb',
          'play','seek','pause','resume','video','stop'].includes(m.cmd))
        return this.emit({ev:'error',msg:'unsupported command'});
    if (m.cmd === 'play') m = {cmd:'play', id:m.id, rect:'1280x720', noUpscale:true,
        quality:m.quality===720 ? 720 : m.quality===360 ? 360 : 480, at:m.at};
    this.usedAt = Date.now();
    if (typeof m.id''')
    start=s.index('Daemon.prototype.ytdlpAuto = function () {')
    end=s.index('\n};',start)
    s=s[:start]+'Daemon.prototype.ytdlpAuto = function () { return false;'+s[end:]
    s=once(s,"return c;\n};\n// a helper (ytfetch.py","return null;\n};\n// a helper (ytfetch.py")
    s=s.replace('certificate dates not checked','correct the head unit clock before playback')
    return '// '+NOTE+'\n'+s

def package(out,url):
    raw=verified(BASE,os.getenv('RIDE_SERVICE'))
    with tarfile.open(fileobj=io.BytesIO(raw),mode='r:gz') as t:
        parts={adapt(m.name):t.extractfile(m).read() for m in t if m.isfile()}
    m=json.loads(adapt(parts.pop('component.json').decode()))
    details=dict(id=NAME, title='Entertainment YouTube',version=VERSION,
                 description='Optional native YouTube playback for Entertainment 2.0. Adapted from RideTube. Requires a parked ID7 vehicle.')
    m.update(details)
    for entry in m['files']:
        key='files/'+entry['path']
        b=parts[key]
        if digest(b)!=entry['sha256']:
            raise ValueError('Component mismatch: '+key)
        if key=='files/ytdec':
            b=(ROOT/'native/ytdec/build/target/ytdec').read_bytes()
            if not b.startswith(b'\x7fELF') or b'/dev/shm/mgu-video-entertainment\0' not in b:
                raise ValueError('Wrong decoder')
        elif key=='files/ytd.js':
            b=daemon(b.decode()).encode()
        elif key.endswith(('.js','.py')):
            updated=adapt(b.decode())
            if updated!=b.decode():
                updated+='\n'+('# ' if key.endswith('.py') else '// ')+NOTE+'\n'
                b=updated.encode()
        entry['sha256']=digest(b)
        parts[key]=b
    unit='units/'+NAME+'.service'
    parts[unit]=('# '+NOTE+'\n'+adapt(parts[unit].decode())).encode()
    parts['component.json']=(json.dumps(m,indent=2)+'\n').encode()
    name=NAME+'@'+VERSION+'.tgz'
    executable={'files/'+x['path'] for x in m['files'] if x['mode']=='0755'}
    with (out/name).open('wb') as f, gzip.GzipFile(fileobj=f,mode='wb',filename='',mtime=0) as gz, tarfile.open(fileobj=gz,mode='w') as t:
        for p,b in sorted(parts.items()):
            i=tarfile.TarInfo(p)
            i.mode=0o755 if p in executable else 0o644
            i.size=len(b)
            t.addfile(i,io.BytesIO(b))
    b=(out/name).read_bytes()
    component=dict(BASE,**details,optional=True,artifact=dict(name=name,url=url+name.replace('@','%40') if url else name,size=len(b),sha256=digest(b)))
    if not url:
        a=NODE['artifact']
        (out/a['name']).write_bytes(verified(NODE,os.getenv('RIDE_NODE')))
        a['url']=a['name']
    return [NODE,component]
