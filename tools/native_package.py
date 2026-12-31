"""Build an isolated, opt-in YouTube service from a verified RideTube release."""
import hashlib, io, gzip, json, os, tarfile, urllib.request
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
NAME='entertainment-yt'
VERSION='0.1.7'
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
    s=once(s,'    this.usedAt = Date.now();\n    if (typeof m.id', '''    if (!['hello','status','positions','auth_status','auth','sign_out','search','related','feed','thumb',
          'play','seek','pause','resume','suspend','video','stop'].includes(m.cmd))
        return this.emit({ev:'error',msg:'unsupported command'});
    if (m.cmd === 'play') m = {cmd:'play', id:m.id, rect:'1280x720', noUpscale:true,
        quality:m.quality===480 ? 480 : m.quality===360 ? 360 : 720, at:m.at};
    this.usedAt = Date.now();
    if (typeof m.id''')
    s=once(s,"case 'feed': return this.account.feed(m.which);","case 'feed': return m.request===undefined ? this.account.feed(m.which) : this.feedPage(m.which, m.request, m.more === true);")
    s=once(s,"case 'search': return this.search(m.q);","case 'search': return this.search(m.q, m.request, m.more === true);")
    s=once(s,'    this.client = c;', '    this.client = c; this.searchSession = null;')
    s=once(s,'        this.client = null;\n', '        this.client = null; this.searchSession = null;\n')
    s=once(s,"case 'pause': return this.pause();","case 'pause': return this.pause();\n    case 'suspend': return this.suspendPlayback();")
    # suspendPlayback has already stopped the local file at its bookmark.
    s=once(s,"Audio.prototype.release = async function ()", "Audio.prototype.release = async function (stopped)")
    s=once(s,"this.releasing = this.disconnect(id);","this.releasing = this.disconnect(id, stopped);")
    s=once(s,"Audio.prototype.disconnect = async function (id) {\n    await this.button('STOP');",
           "Audio.prototype.disconnect = async function (id, stopped) {\n    if (!stopped) await this.button('STOP');")
    # Filter informational status and very short source changes before the
    # daemon can tear down a live file. Keep actual failures on its normal path.
    s=once(s,'Daemon.prototype.onPlaybackError = function (v) {',
           "Daemon.prototype.onPlaybackError = function (v) {\n"
           "    const event = v && typeof v === 'object' ? v.event : v;\n"
           "    if (event === 'NO_ERROR' || event === 0) return;\n"
           "    if ((event === 'ITEM_CHANGE_DELAYED' || event === 3) && this.ticking && this.sawPlay) return;")
    s=once(s,'Daemon.prototype.onPlayerState = function (v) {',
           (ROOT/'native/audio_notice.js').read_text()+"\nDaemon.prototype.applyPlayerState = function (v) {")
    start=s.index('Daemon.prototype.search = async function (q) {')
    end=s.index('Daemon.prototype.thumb =',start)
    s=s[:start]+(ROOT/'native/call_hold.js').read_text()+'\n'+(ROOT/'native/search_pages.js').read_text()+'\n'+s[end:]
    # Only the unexpected MediaPlayer STOP branch owns this marker. A
    # controller pause or microphone hold must never request auto-resume.
    s=once(s,'Daemon.prototype.setState = function (s) {',
           'Daemon.prototype.setState = function (s, vehicleStop) {\n    this.vehicleStop = vehicleStop === true;')
    s=once(s,'    if (this.ram && this.cur) o.stored',
           "    if (this.state === 'paused') o.vehicleStop = this.vehicleStop === true;\n    if (this.ram && this.cur) o.stored")
    stop="this.toYtdec('pause');\n        this.setState('paused');\n    }\n};\n// ITEM_BUFFER_UNDERRUN"
    s=once(s,stop,stop.replace("setState('paused')","setState('paused', true)"))
    # The car reports preparation progress, then a separate first decoded frame.
    # Shorten the initial buffer only. Keep the rebuffering and audio protections.
    s=once(s,'startVideoMs: 6000,','startVideoMs: 3000,')
    s=once(s,"const waits = this.opts.fetchRetryMs || [];","const waits = [1000, 2500];")
    marker="        if (headMs !== null && !this.fullReady) this.head = { ms: headMs };"
    s=once(s,marker,marker+"\n        this.emit({ev:'audioStart', id:id});")
    s=once(s,"service: VERSION, caps: caps","service: VERSION, caps: caps, pictureAck: true, watchNext: true, searchPages: true, feedPages: true, suspendPlayback: true")
    s=once(s,"this.emit({ ev: 'retry', id: id, n: k + 1, msg: e.message });","""if (this.cur.height === 720 && NET_RE.test(e.message)) {
                    this.cur.height = 480;
                    own.height = 480;
                }
                this.pct = 0;
                this.emit({ ev: 'retry', id: id, n: k + 1, quality: this.cur.height });""")
    s=once(s,'this.fetchedMs / this.opts.startVideoMs','Math.max(0, this.fetchedMs - (c.lowMs || 0)) / this.opts.startVideoMs')
    s=once(s,"    if (m.ev === 'stats') {","""    if (m.ev === 'picture' && this.cur) {
        this.emit({ ev: 'picture', id: this.cur.id });
    } else if (m.ev === 'stats') {""")
    # Do not forward diagnostics, URLs or titles in retry and failure messages.
    s=once(s,"    this.setState('error');","""    const issue = PERMANENT_RE.test(msg) ? 'unavailable' :
        NET_RE.test(msg) ? 'network' : /audio|sound|media.?player|E_NOT_POSSIBLE/i.test(msg) ? 'audio' : 'startup';
    this.emit({ ev: 'playError', id: this.cur && this.cur.id, issue: issue });
    this.setState('error');""")
    s=once(s,"this.emit(Object.assign({ ev: 'error', msg: msg }, offline ? { offline: true } : {}));",
           "this.emit({ ev: 'error', msg: issue, offline: offline });")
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
        elif key=='files/check.sh':
            # Parse the daemon with the same runtime named in the service unit.
            b=once(b.decode(),'set -eu\n','set -eu\n/usr/bin/node --check "$(dirname "$0")/ytd.js"\n').encode()
        elif key=='files/ytd.js':
            b=daemon(b.decode()).encode()
        elif key.endswith(('.js','.py')):
            updated=adapt(b.decode())
            if key=='files/ytfetch.py':
                # Check a smaller initial audio prefix. Keep the adaptive minimum
                # of 1.5 times the estimated remaining download duration.
                updated=once(updated,'HEAD_MIN_MS = 60000','HEAD_MIN_MS = 20000')
                updated=once(updated,'first=AUDIO_FIRST,\n                   chunk=AUDIO_CHUNK', 'first=512 << 10,\n                   chunk=AUDIO_CHUNK')
                updated=once(updated,'    while ranges[-1][1] < total:', '''    if gate is not None and first == 512 << 10 and first < total:
        ranges.append((first, min(first * 2, total)))
    while ranges[-1][1] < total:''')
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
