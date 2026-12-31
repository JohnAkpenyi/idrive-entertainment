'use strict';
// Entertainment client for the local GPL RideTube service fork. No OAuth
// credentials, persistent search terms or provider URLs in the frontend.
const net=require('net');
const GEAR_GRACE_MS=2500;
const REPLAY_DELAYS=[2000,4000,8000];
const SOCKET='/run/entertainment-yt/ctl.sock';
const valid=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{11}$/.test(id);
const list=(a,limit=100)=>Array.isArray(a)?a.filter(x=>x&&valid(x.id)).slice(0,limit):[];
class NativeYouTube {
    constructor(ui,connect,clock){
        this.ui=ui;this.connect=connect||(()=>net.connect(SOCKET));this.now=clock||Date.now;
        this.quality=720;this.clear()
    }
    clear(){
        this.held=null;this.canSuspend=false;this.audioWarning=false;
        this.cameraUntil=0;this.resumeBy=0;
        this.audioOnly=false;this.interrupted=null;this.resumeSince=null;this.replays=0;this.resumeAt=0;this.pauseRequested=false;
        // Visibility is a session choice. Resetting a video only clears its data.
        this.sideHidden=false;
        this.clearSide();this.watchNext=false;this.chain=new Set();this.nextItem=null;this.relatedPending=false;this.asked=false;
        this.collection='history';this.feedPages=false;this.searchPages=false;this.request=0;this.resetResults();
        this.pictureAck=false;this.view='connecting';this.signed=false;this.code='';this.verification='';this.items=[];this.history=[];
        this.label='History';this.q='';this.page=0;this.focus=0;this.thumbs={};
        this.title='';this.id='';this.elapsed=this.total=0;this.state='';this.error='';
        this.seekDue=0;this.wait='';this.deadline=0;this.picture=false;this.shown=0;this.buffer='';
    }
    reportReturn(reason){
        if(this.ui.reportReturn)this.ui.reportReturn(reason)
    }
    // Focus can disappear before either selector reports Reverse. Detach the
    // picture immediately, then allow a bounded interval for the gear events.
    // Only a track which is already playing can use this path.
    cover(confirmed){
        if(this.held)return true;
        if(this.audioOnly){
            // An unrelated app switch must still release the route. Allow
            // the same short delay for a second reversing-camera handoff.
            if(this.interrupted.listening&&!confirmed){
                this.gearPending=true;this.gearUntil=this.now()+GEAR_GRACE_MS
            }
            if(confirmed)this.gearPending=false;
            this.interrupted.triedResume=false;
            return true
        }
        if(this.view==='player')this.reportReturn('Bookmark');
        return this.interrupt(confirmed,true)
    }
    interrupt(keepAudio=false,awaitGear=false){
        let saved=this.interrupted;
        if(this.audioOnly&&(keepAudio||this.ui.keepAudio&&this.ui.keepAudio())){
            this.resumeSince=null;
            return true
        }
        if(saved&&this.view==='player'&&(this.state==='paused'||this.pauseRequested))saved.automatic=false;
        if(!saved){
            if(this.view!=='player'||!valid(this.id))return false;
            const paused=this.state==='paused'||this.pauseRequested;
            saved={id:this.id,title:this.title,quality:this.playQuality,hidden:this.sideHidden,
                at:paused&&!this.seekDue?this.elapsed:this.resumeAt,automatic:!paused,until:this.now()+180000}
        }
        if((keepAudio||awaitGear)&&this.socket&&this.view==='player'&&this.state==='playing'&&
           saved.automatic&&this.advanced){
            this.gearPending=!keepAudio&&!(this.ui.reversing&&this.ui.reversing())&&this.now()>=this.cameraUntil;
            this.gearUntil=this.now()+GEAR_GRACE_MS;
            this.cameraUntil=this.resumeBy=0;
            try{
                saved.overlay=!!(awaitGear&&!keepAudio&&this.ui.overlay&&this.ui.overlay());
                if(!saved.overlay)this.socket.write('{"cmd":"video","on":false}\n');
                this.audioOnly=true;this.interrupted=saved;
                this.reportReturn(this.gearPending?'Waiting for Reverse':'Audio session held');this.resumeSince=null;
                this.ui.drop();this.picture=false;this.sideOpen=false;
                if(!saved.overlay){
                    this.sideThumbs=Object.create(null);this.relatedPending=false;this.asked=!!this.suggestions.length
                }
                this.change('interrupted');
                return true
            }catch(_){}
        }
        this.close();this.interrupted=saved;this.change('interrupted');
        return true
    }
    driving(){
        return !!(this.ui.driving&&this.ui.driving())
    }
    toggleAudio(){
        const saved=this.interrupted;
        if(!this.audioOnly||!saved||!this.socket||!this.ui.allowed()||!this.driving()||saved.command)return;
        const resume=saved.audioPaused||saved.vehicleStop;
        saved.command=resume?'resume':'pause';
        saved.commandUntil=this.now()+4000;
        if(!resume)saved.automatic=false;
        this.send(saved.command)
    }
    // A phone interruption owns the session until an explicit press, even
    // if focus, the camera, or the player's clock changes in the meantime.
    holdPlayback(){
        if(this.held)return;
        const prior=this.interrupted;
        if(!prior&&(!['player','recover'].includes(this.view)||!valid(this.id)))return;
        const live=this.canSuspend&&this.socket&&this.advanced&&(this.audioOnly||this.view==='player');
        const saved=prior||{id:this.id,title:this.title,quality:this.playQuality,hidden:this.sideHidden,
            at:this.state==='paused'&&!this.seekDue?this.elapsed:this.resumeAt};
        this.held={id:saved.id,title:saved.title,quality:saved.quality,hidden:saved.hidden,at:saved.at,
            automatic:false,audioPaused:true,ready:false,pendingUntil:live?this.now()+8000:0};
        this.interrupted=null;this.audioOnly=false;this.cameraUntil=this.resumeBy=0;
        this.pauseRequested=false;this.gearPending=false;this.resumeSince=null;
        this.clearSide();this.nextItem=null;this.relatedPending=this.asked=false;
        this.ui.drop();this.picture=false;this.change('held');
        if(!live)return this.disconnect();
        // The foreground gate is already closed. Only permit a stop operation here.
        try{this.socket.write('{"cmd":"suspend"}\n')}catch(_){this.dropHeld()}
    }
    dropHeld(){
        this.held.pendingUntil=0;this.held.ready=false;this.disconnect()
    }
    canResumeHeld(){
        return this.held&&!this.held.pendingUntil&&this.ui.allowed()&&
            (this.returnReady()||(this.driving()&&this.held.ready))
    }
    resumeHeld(){
        if(!this.canResumeHeld())return;
        const saved=this.held;this.held=null;
        if(!saved.ready||!this.socket)return this.open(saved);
        saved.until=this.now()+180000;
        this.state=saved.audioPaused?'paused':'playing';this.elapsed=saved.at;
        this.audioOnly=false;this.resumeAt=saved.at;
        this.cameraUntil=this.now()+5000;
        this.sideOpen=this.watchNext&&!this.sideHidden;
        this.change('player');this.shown=this.now()+3200;this.moved=this.now();
        this.waitFor('play',10000);this.ui.begin();this.send('video',{on:true});
        if(!this.socket||this.view!=='player')return;
        if(saved.audioPaused||saved.vehicleStop)this.send('resume');
        this.picture=(!this.pictureAck||this.decoded)&&this.ui.sync();
        if(this.sideOpen)this.openSide()
    }
    backgroundTick(){
        if(this.held){
            if(this.held.pendingUntil&&this.now()>=this.held.pendingUntil)this.dropHeld();
            return
        }
        if(!this.audioOnly)return;
        const now=this.now();
        const saved=this.interrupted;
        if(saved.overlay){
            // Keep the existing file and route while an input-only overlay is
            // up. A camera or a real app switch still takes the normal path.
            if(this.ui.overlay()||this.ui.allowed()){
                saved.until=now+180000;this.gearUntil=now+GEAR_GRACE_MS;
                return
            }
            saved.overlay=false;this.sideThumbs=Object.create(null);
            this.relatedPending=false;this.asked=!!this.suggestions.length;
            try{this.socket.write('{"cmd":"video","on":false}\n')}catch(_){return this.releaseAudio()}
        }
        if(now>=saved.until)return this.releaseAudio('Return timed out');
        if(saved.command&&now>=saved.commandUntil){
            saved.command=null;
            if(!saved.audioPaused&&!saved.vehicleStop)saved.automatic=true
        }
        // A camera can remain on screen in Park. A brief Neutral reading,
        // disagreement between selectors or missing clock sample isn't EOF.
        const reverse=this.ui.reversing&&this.ui.reversing();
        if(reverse)this.gearPending=false;
        // The handoff bridge stays alive until the picture can return.
        const driving=this.ui.driving&&this.ui.driving();
        if(reverse||(!this.gearPending&&(driving||(this.ui.keepAudio&&this.ui.keepAudio())))){
            this.gearUntil=now+GEAR_GRACE_MS;
        }else if(now>=this.gearUntil){
            if(this.gearPending){this.reportReturn('Reverse not detected');return this.holdPlayback()}
            this.releaseAudio('Gear signal lost')
        }
    }
    releaseAudio(reason){
        this.reportReturn(reason||'Audio connection closed');
        // Preserve the latest clock, but never keep an unusable socket.
        this.audioOnly=false;
        this.interrupt()
    }
    audioEvent(m){
        if(m.id&&m.id!==this.id)return;
        if(m.ev==='time'&&Number.isFinite(m.elapsed)&&m.elapsed>this.interrupted.at){
            this.interrupted.at=this.elapsed=m.elapsed
        }else if(m.ev==='state'&&m.state==='paused'&&this.interrupted.listening&&
                 (this.interrupted.command==='pause'||!m.vehicleStop)){
            this.interrupted.command=null;this.interrupted.audioPaused=true;
            this.interrupted.automatic=false;this.interrupted.vehicleStop=false
        }else if(m.ev==='state'&&m.state==='paused'&&m.vehicleStop===true){
            // iDrive stopped the file during the handoff. The service retains
            // the exact position. Wait for the camera to yield before resuming.
            this.interrupted.vehicleStop=true
        }else if(m.ev==='state'&&m.state==='playing'){
            const saved=this.interrupted;
            if(saved.command==='pause')return;
            saved.command=null;saved.vehicleStop=false;saved.audioPaused=false;saved.automatic=true
        }else if(m.ev==='state'&&m.state==='preparing'){
            // The service owns buffering and can continue on this connection.
            return
        }else if(m.ev==='state'&&m.state==='ended'){
            this.close();this.ui.home()
        }else if((m.ev==='state'&&m.state!=='playing')||m.ev==='playError'||(m.ev==='error'&&m.cmd!=='thumb')){
            if(m.state==='paused')this.interrupted.automatic=false;
            this.releaseAudio(m.state==='paused'?'Paused':'Player unavailable')
        }
    }
    returnReady(){
        if(this.ui.reversing&&this.ui.reversing())return false;
        return this.ui.allowed()&&(!this.ui.displayReady||this.ui.displayReady())
    }
    resumeInterrupted(){
        if(this.view!=='interrupted'||!this.interrupted||!this.returnReady())return;
        if(this.audioOnly&&this.socket){
            const stopped=this.interrupted.vehicleStop,paused=this.interrupted.audioPaused;
            const overlay=this.interrupted.overlay;
            this.audioOnly=false;this.resumeAt=this.interrupted.at;this.interrupted=null;
            this.cameraUntil=overlay?0:this.now()+5000;
            this.sideOpen=this.watchNext&&!this.sideHidden;
            this.change('player');this.shown=this.now()+3200;this.moved=this.now();
            this.waitFor('play',10000);this.ui.begin();
            if(!overlay)this.send('video',{on:true});
            if(!this.socket||this.view!=='player')return;
            if(stopped&&overlay){this.state='paused';this.waitFor('')}
            else if(stopped)this.resumeStoppedFile();
            else{
                if(paused)this.send('resume');
                this.reportReturn('Same session')
            }
            // Attach on this frame rather than flashing the loading screen
            // until the next controller tick. Never claim a missing picture.
            this.picture=(!this.pictureAck||this.decoded)&&this.ui.sync();
            if(this.sideOpen){if(overlay)this.loadSide();else this.openSide()}
            return
        }
        this.open(this.interrupted)
    }
    resumeStoppedFile(){
        // Only for a confirmed mid-file STOP. Sending PLAY while audio is
        // already running can itself make the BMW media player stop.
        this.cameraUntil=0;
        this.reportReturn('BMW audio stopped');
        this.resumeBy=this.now()+8000;
        this.send('resume')
    }
    open(bookmark){
        this.close();
        if(!this.ui.allowed())return;
        this.interrupted=bookmark||null;
        this.ui.focus(0);
        this.attempt=0;
        this.waitFor('display',4000);
        this.startWhenReady()
    }
    startWhenReady(){
        if(this.ui.displayReady&&!this.ui.displayReady())return;
        this.waitFor('hello',7000);
        this.attempt++;
        let socket;
        try{socket=this.socket=this.connect()}catch(e){return this.connectionFailed(e)}
        const active=()=>this.socket===socket;
        socket.setEncoding('utf8');
        socket.on('connect',()=>{if(active())this.send('hello',{app:'2.1.26',lang:'en',region:'GB'})});
        socket.on('data',part=>{
            if(!active())return;
            if(!this.held&&!this.audioOnly&&!this.ui.allowed())return this.close();
            this.buffer+=part;
            while(active()){
                const i=this.buffer.indexOf('\n');
                if(i<0){if(this.buffer.length>1048576)this.failed();return}
                const line=this.buffer.slice(0,i);this.buffer=this.buffer.slice(i+1);
                if(!line.trim())continue;
                try{this.receive(JSON.parse(line))}catch(_){this.failed();return}
            }
        });
        const end=e=>{if(active()){if(this.audioOnly)this.releaseAudio();else this.failed(e)}};
        socket.on('error',end);socket.on('close',end)
    }
    unavailable(reason){
        const id=this.id,q=this.q;
        this.close();this.id=id;this.q=q;
        this.change('lost',0);this.error=reason
    }
    connectionFailed(e){
        const code=e&&e.code;
        // A freshly installed service may still be starting or registering its socket.
        if(this.attempt<3&&['ENOENT','EACCES','ECONNREFUSED','ECONNRESET','EPIPE'].includes(code)){
            this.disconnect();this.buffer='';this.waitFor('retry',this.attempt*750);return
        }
        if(code==='ENOENT')return this.unavailable('Service missing. Check Entertainment YouTube in MGU Store.');
        if(code==='EACCES'||code==='EPERM')return this.unavailable('Access denied. Check the YouTube tool and restart iDrive.');
        if(code==='ECONNREFUSED')return this.unavailable('YouTube service stopped. Check for a pending Store restart.');
        this.unavailable('YouTube service disconnected. Check the tool in MGU Store.')
    }
    send(cmd,params){
        if(!this.socket||!this.ui.allowed())return;
        try{this.socket.write(JSON.stringify(Object.assign({cmd},params))+'\n')}catch(_){this.failed()}
    }
    disconnect(){
        const s=this.socket;this.socket=null;
        if(s){try{if(this.view==='login'&&!this.signed)s.write('{"cmd":"sign_out"}\n');s.end('{"cmd":"stop"}\n')}catch(_){s.destroy()}}
    }
    close(){
        this.disconnect();this.ui.drop();this.clear()
    }
    fallback(){
        const id=this.id,q=this.q;
        this.close();if(this.ui.allowed())this.ui.browser(id,q)
    }
    failed(e){
        if(this.held)return this.dropHeld();
        if(this.view==='connecting')return this.connectionFailed(e);
        this.unavailable('Native player disconnected.')
    }
    waitFor(kind,ms){this.wait=kind;this.deadline=kind?this.now()+ms:0}
    change(view,i){this.seekDue=0;this.view=view;this.error='';this.waitFor('');this.ui.focus(i||0)}
    tick(){
        if(this.held)return;
        if(!this.ui.allowed())return this.close();
        if(this.view==='interrupted'){
            const saved=this.interrupted;
            if(this.now()>=saved.until)saved.automatic=false;
            if(!saved.automatic||!this.returnReady()){this.resumeSince=null;return}
            if(this.audioOnly)return this.resumeInterrupted();
            if(this.resumeSince===null)this.resumeSince=this.now();
            if(this.now()-this.resumeSince>=1200)this.resumeInterrupted();
            return
        }
        if(this.interrupted&&!this.returnReady())return this.interrupt();
        if(this.wait==='display'||this.wait==='retry'){
            if(this.wait==='retry'&&this.now()<this.deadline)return;
            if(this.wait==='retry')this.waitFor('display',4000);
            this.startWhenReady();
            if(this.wait==='display'&&this.now()>=this.deadline)
                this.unavailable('Native display unavailable. Check mgu-render in MGU Store.');
            return
        }
        if(!this.socket)return;
        if(this.view==='player'&&this.resumeBy&&this.now()>=this.resumeBy){
            this.resumeBy=0;
            if(this.returnReady()&&!this.pauseRequested){
                this.reportReturn('Audio restart timed out');this.startAttempt(this.playQuality)
            }
            return
        }
        if(this.view==='recover'){
            if(this.now()>=this.deadline)this.startAttempt(this.retryQuality);
            return
        }
        if(this.view==='next'){
            if(this.now()>=this.deadline){
                if(this.nextItem)this.playNext();else this.back()
            }
            return
        }
        if(this.fetching&&this.now()>=this.fetching){
            this.fetching=0;this.retryMore=true;this.advance=null
        }
        if(this.view==='player'&&this.relatedPending&&this.now()>=this.relatedUntil){
            this.relatedPending=false
        }
        if(this.view==='player'&&['playing','paused'].includes(this.state)){
            if(this.seekDue&&this.now()>=this.seekDue)this.commitSeek();
            this.picture=(!this.pictureAck||this.decoded)&&this.ui.sync();
            if(this.picture&&this.wait==='play'&&this.advanced){
                this.interrupted=null;
                this.waitFor('');
                if(!this.seekDue)this.resumeAt=this.elapsed
            }
            if(this.state==='playing'&&this.advanced&&!this.wait&&this.now()-this.moved>20000)
                return this.problem('Playback stalled. Try the browser or another video.');
            if(!this.picture&&!this.wait)this.waitFor('play',10000)
        }
        if(this.deadline&&this.now()>=this.deadline){
            if(this.wait==='hello')return this.unavailable('YouTube service timed out. Retry or check MGU Store.');
            if(this.view==='player'&&this.state==='paused'&&this.picture){this.waitFor('');return}
            if(this.view==='player'){
                if(this.state==='preparing'&&this.audioStarting)return this.problem('Audio connection timed out. Pause other media and retry.','audio');
                if(this.state==='preparing')return this.problem('Video preparation timed out. Check Wi-Fi and retry.');
                if(!this.picture)return this.problem(this.decoded?'Video display unavailable. Retry playback.':'No video frame received. Try a lower quality.');
                return this.problem('Video clock stopped. Pause other audio and retry.','audio')
            }
            this.code='';this.waitFor('');this.error='No response. Check Wi-Fi or try the browser.'
        }
    }
    problem(msg,issue){
        if(this.ui.calling&&this.ui.calling())return this.holdPlayback();
        // Retry the whole player only after the service's own fetch attempts.
        // Keep one budget per selected video, even across brief starts.
        const retry=issue!=='unavailable'&&this.state!=='paused'&&!this.pauseRequested&&
            this.replays<REPLAY_DELAYS.length&&this.ui.allowed();
        if(!retry)this.interrupted=null;
        this.change(retry?'recover':'error');this.error=msg;
        if(retry){
            const limit=issue==='audio'||!this.replays?720:this.replays===1?480:360;
            this.retryQuality=Math.min(this.playQuality,limit);
            this.waitFor('replay',REPLAY_DELAYS[this.replays++])
        }
        this.clearSide();this.relatedPending=false;this.nextItem=null;
        this.ui.fail();this.ui.drop();this.send('stop')
    }
    recoveryLabel(){
        const seconds=Math.max(1,Math.ceil((this.deadline-this.now())/1000));
        return 'Retrying in '+seconds+' s  ·  '+this.replays+' of '+REPLAY_DELAYS.length+'  ·  '+this.retryQuality+'p'
    }
    receive(m){
        if(this.held){
            if(m.id&&m.id!==this.held.id)return;
            if(m.ev==='suspended'&&this.held.pendingUntil){
                if(m.ok!==true)return this.dropHeld();
                this.held.pendingUntil=0;this.held.ready=true;
                if(Number.isFinite(m.elapsed)&&m.elapsed>=0)this.held.at=m.elapsed
            }else if(m.ev==='playError'||(m.ev==='error'&&m.cmd!=='thumb')||
                     (m.ev==='state'&&['ended','error','idle'].includes(m.state)))this.dropHeld();
            return
        }
        // A diagnostic is not a transport command. The daemon follows a
        // terminal playError with state:error. A continuing clock clears it.
        if((this.view==='player'||this.audioOnly)&&this.advanced&&(!m.id||m.id===this.id)){
            const audio=m.ev==='playError'&&m.issue==='audio';
            if(audio||(m.ev==='error'&&/audio|sound|media.?player/i.test(m.msg))){
                if(this.ui.calling&&this.ui.calling())return this.holdPlayback();
                if(audio)this.audioWarning=true;
                return
            }
            if(m.ev==='time'&&Number.isFinite(m.elapsed)&&m.elapsed>this.elapsed)this.audioWarning=false;
            if(this.audioWarning&&m.ev==='state'&&m.state==='error'){
                // The service has already released the source. Keep the
                // bookmark without demanding the speakers back or retrying.
                this.audioWarning=false;this.canSuspend=false;
                return this.holdPlayback()
            }
        }
        const overlay=this.audioOnly&&this.interrupted.overlay;
        if(this.audioOnly&&!(overlay&&(m.ev==='related'||m.ev==='thumb')))return this.audioEvent(m);
        if(this.view==='connecting'){
            if(m.ev!=='hello')return;
            if(m.service!=='0.5.16')return this.unavailable('Incompatible YouTube service. Update Entertainment YouTube.');
            if(m.clock)return this.unavailable('Check the date and time in iDrive, then retry.');
            this.canSuspend=m.suspendPlayback===true;
            this.pictureAck=m.pictureAck===true;
            this.watchNext=m.watchNext===true;this.searchPages=m.searchPages===true;this.feedPages=m.feedPages===true;
            const saved=this.interrupted;
            if(saved&&!this.returnReady())return this.interrupt();
            this.change('list');this.send('positions');this.send('auth_status');
            if(saved&&this.socket&&this.interrupted===saved){
                this.id=saved.id;this.title=saved.title;this.sideHidden=saved.hidden;
                this.chain.add(this.id);this.resumeAt=saved.at;
                this.retryPlayback(saved.quality)
            }
            return
        }
        if(m.ev==='clock'&&m.clock)return this.unavailable('Check the date and time in iDrive, then retry.');
        if(m.ev==='positions'){
            this.history=list(m.items,300);
            if(this.collection==='history'&&this.view==='list'&&(!this.wait||this.wait==='positions'))this.show(this.history,true);
        }else if(m.ev==='auth'){
            this.signed=m.state==='signed_in';
            if(this.view==='login'){
                if(m.state==='code'&&/^[A-Z0-9 -]{4,32}$/i.test(m.code||'')){
                    this.verification=/^https:\/\/(?:www\.)?(?:google\.com\/device|youtube\.com\/activate)\/?$/.test(m.url||'')?m.url:'https://www.google.com/device';
                    this.code=m.code;this.waitFor('code',Math.max(1,Math.min(900,Number(m.expires)||180))*1000)
                }else if(this.signed){this.code='';this.browse('home')}
                else {this.code='';this.change('list');this.ui.note('Sign-in cancelled or expired.')}
            }else if(this.view==='logout'){
                this.change('list');this.browse('history')
            }
        }else if(m.ev==='related'){
            if(!this.relatedPending||m.id!==this.id||(!overlay&&!['player','next'].includes(this.view)))return;
            this.relatedPending=false;
            const seen=new Set(this.chain);
            this.suggestions=list(m.items,60).filter(x=>!x.live&&!x.members&&!seen.has(x.id)&&seen.add(x.id));
            this.nextItem=this.suggestions[0]||null;
            if(this.sideOpen)this.loadSide();
            if(this.view==='next')this.offerNext()
        }else if((m.ev==='results'&&this.collection==='search'&&m.q===this.q)||
                 (m.ev==='feed'&&this.collection===m.which&&['home','subs'].includes(m.which))){
            const search=this.collection==='search',paged=search?this.searchPages:this.feedPages;
            if(paged&&m.request!==this.request)return;
            if(m.append){if(paged&&this.more)this.appendResults(m);return}
            if(this.wait!==(search?'search':'feed:'+m.which))return;
            this.more=paged&&!!m.more;
            this.show(this.unique(m.items));
            if(m.error)this.error=search?'Search unavailable. Check Wi-Fi and try again.':'Could not load this feed. Check sign-in and Wi-Fi.'
        }else if(m.ev==='thumb'&&valid(m.id)){
            const slot=this.thumbs[m.id]===false?this.visible().findIndex(x=>x.id===m.id):-1;
            const side=this.sideThumbs[m.id]===false?this.sideItems().findIndex(x=>x.id===m.id):-1;
            if((slot<0&&side<0)||!((m.w===320&&m.h===180)||(m.w===160&&m.h===90)))return;
            const data=Buffer.from(m.rgba,'base64');
            if(data.length!==m.w*m.h*4)return;
            if(slot>=0){this.ui.image(slot,m.w,m.h,data);this.thumbs[m.id]=true}
            if(side>=0){this.ui.image(4+side,m.w,m.h,data);this.sideThumbs[m.id]=true}
        }else if(m.ev==='retry'&&this.view==='player'&&m.id===this.id&&this.state==='preparing'){
            if(!Number.isInteger(m.n)||m.n<=this.retries||m.n>2)return;
            this.retries=m.n;this.percent=0;
            if(m.quality===480&&this.playQuality===720)this.playQuality=480;
            this.extendStart()
        }else if(m.ev==='audioStart'&&this.view==='player'&&m.id===this.id&&this.state==='preparing'&&!this.audioStarting){
            this.audioStarting=true;this.extendStart()
        }else if(m.ev==='picture'&&this.view==='player'&&m.id===this.id){
            this.decoded=true
        }else if(m.ev==='playError'&&this.view==='player'&&m.id===this.id){
            const messages=new Map([
                ['network','Connection interrupted. Check Wi-Fi and retry.'],
                ['audio','Audio unavailable. Pause other media and retry.'],
                ['unavailable','YouTube could not provide this video. Try another.']
            ]);
            this.problem(messages.get(m.issue)||'Could not start playback. Try again.',m.issue)
        }else if(m.ev==='state'&&this.view==='player'&&(!m.id||m.id===this.id)){
            if(m.state==='error')return this.problem('Playback failed. Try another video or open the browser.');
            if(m.state==='ended'){
                this.sideOpen=false;
                if(!this.watchNext||m.id!==this.id||this.state!=='playing')return this.back();
                this.ui.drop();this.change('next');this.askNext();
                if(this.view==='next')this.offerNext();
                return
            }
            if(m.state==='idle')return;
            if(m.state==='preparing'){
                if(this.state!=='preparing')this.resetStart();
                if(Number.isFinite(m.pct)&&m.pct>this.percent&&m.pct<=100){
                    this.percent=Math.floor(m.pct);this.extendStart()
                }
            }else if(m.state==='playing'||m.state==='paused'){
                // Give the display its own deadline after the network phase.
                if(this.state==='preparing')this.extendStart();
                if(m.state==='playing'&&this.state!=='playing')this.moved=this.now();
            }else return;
            if(m.state==='paused'){
                const handoff=m.vehicleStop===true&&!this.pauseRequested&&this.returnReady();
                if(handoff&&this.resumeBy)return;
                if(handoff&&this.now()<this.cameraUntil)return this.resumeStoppedFile();
                this.cameraUntil=this.resumeBy=0;this.pauseRequested=false
            }
            this.state=m.state;this.buffering=!!m.buffering;
            // Let the video start before requesting recommendations and thumbnails.
            if(this.sideOpen&&this.state!=='preparing')this.askNext();
        }else if(m.ev==='time'&&this.view==='player'&&(!m.id||m.id===this.id)&&Number.isFinite(m.elapsed)){
            if(this.state==='playing'&&m.elapsed>this.elapsed){this.resumeBy=0;this.advanced=true;this.moved=this.now()}
            if(!this.seekDue)this.elapsed=Math.max(0,m.elapsed);this.total=Math.max(0,Number(m.total)||0);
            // Never advance the resume point on audio-only startup or a pending seek.
            if(this.picture&&this.advanced&&!this.seekDue&&this.state==='playing')this.resumeAt=this.elapsed;
            this.ui.progress(this);
            if(this.state==='playing'&&this.advanced&&this.total>0&&this.total-this.elapsed<=20000)this.askNext()
        }else if(m.ev==='error'){
            // The service sends playError, state:error and error for one failure.
            if(m.cmd==='thumb'||this.view==='recover')return;
            if(this.view==='player'){
                if(/audio|sound|media.?player/i.test(m.msg))return this.problem('Audio unavailable. Pause other media and retry.','audio');
                if(/network|timed out|connection|startup/i.test(m.msg))return this.problem('Connection interrupted. Check Wi-Fi and retry.','network');
                return this.problem('This video is unavailable. Try another or open the browser.','unavailable')
            }
            if(this.wait){this.waitFor('');this.error='Request failed. Check Wi-Fi or open the browser.'}
        }
    }
    clearSide(){
        this.suggestions=[];this.sideOpen=false;this.sideIndex=0;
        this.sidePage=0;this.sideThumbs=Object.create(null)
    }
    sideItems(){return this.suggestions.slice(this.sidePage*3,this.sidePage*3+3)}
    openSide(){
        if(!this.watchNext||this.view!=='player'||!this.ui.allowed())return;
        this.sideHidden=false;this.sideOpen=true;
        this.ui.focus(this.sideIndex%3);
        if(!this.suggestions.length&&!this.relatedPending)this.asked=false;
        this.askNext();
        if(this.suggestions.length)this.loadSide()
    }
    hideSide(){
        this.sideHidden=true;this.sideOpen=false;this.shown=0;this.ui.focus(0)
    }
    loadSide(){
        this.sideItems().forEach(x=>{
            if(this.sideThumbs[x.id]!==undefined)return;
            this.sideThumbs[x.id]=false;this.send('thumb',{id:x.id})
        })
    }
    moveSide(delta){
        if(!this.sideOpen||!this.suggestions.length)return;
        this.sideIndex=Math.max(0,Math.min(this.suggestions.length-1,this.sideIndex+delta));
        const page=Math.floor(this.sideIndex/3);
        if(page!==this.sidePage){
            this.sidePage=page;this.sideThumbs=Object.create(null);
            this.loadSide()
        }
        this.ui.focus(this.sideIndex%3)
    }
    chooseSide(item){
        if(!this.sideOpen||this.view!=='player'||!this.ui.allowed()||!this.sideItems().includes(item))return;
        this.ui.drop();this.play(item,this.quality,true)
    }
    askNext(){
        if(!this.watchNext||this.asked)return;
        this.asked=this.relatedPending=true;this.relatedUntil=this.now()+9000;this.send('related',{id:this.id})
    }
    offerNext(){
        if(this.relatedPending)this.waitFor('related',8000);
        else if(this.nextItem)this.waitFor('next',5000);
        else this.back()
    }
    playNext(){
        if(this.view!=='next'||!this.nextItem||!this.ui.allowed())return;
        this.play(this.nextItem,this.chosenQuality,true)
    }
    resetResults(){
        this.more=false;this.fetching=0;this.advance=null;this.retryMore=false;this.base=0;this.emptyPages=0
    }
    unique(items){
        const seen=new Set(this.items.map(x=>x.id));
        return list(items).filter(x=>!seen.has(x.id)&&seen.add(x.id))
    }
    moreResults(){
        if(!this.more||this.fetching||this.view!=='list')return;
        this.fetching=this.now()+15000;this.retryMore=false;
        const args={request:this.request,more:true};
        if(this.collection==='search')this.send('search',Object.assign(args,{q:this.q}));
        else this.send('feed',Object.assign(args,{which:this.collection}))
    }
    appendResults(m){
        this.fetching=0;
        if(m.error){this.advance=null;this.retryMore=true;return}
        const before=this.visible().length,added=this.unique(m.items);
        this.emptyPages=added.length?0:this.emptyPages+1;
        this.more=!!m.more&&this.emptyPages<3;
        this.items.push(...added);
        // Keep recent rows for scrolling back. Thumbnails use four fixed slots.
        const drop=Math.min(this.page*4,Math.max(0,Math.floor((this.items.length-200)/4)*4));
        if(drop){this.items.splice(0,drop);this.base+=drop;this.page-=drop/4}
        const advance=this.advance;this.advance=null;
        if(this.view!=='list')return;
        if(advance!==null&&this.visible().length===before)return this.scroll(1,advance);
        if(this.visible().length!==before)this.load();
        if(advance!==null)this.ui.focus(this.ui.first()+Math.min(this.visible().length-1,before+advance))
    }
    moveResults(index,action,steps){
        const column=index-this.ui.first();
        if(this.view!=='list'||!this.items.length)return false;
        if(column<0){
            if(action!=='down')return false;
            this.ui.focus(this.ui.first());return true
        }
        if(action==='down'){this.scroll(1,column);return true}
        if(action==='up'&&this.page){this.scroll(-1,column);return true}
        if(action!=='rotate')return false;
        if(column+steps>=this.visible().length){this.scroll(1);return true}
        if(column+steps<0&&this.page){this.scroll(-1,3);return true}
        this.advance=null;
        return false
    }
    listGesture(x,y,tap){
        const request=this.request,page=this.page;
        let moved=false;
        return (px,py,end)=>{
            if(this.view!=='list'||request!==this.request||page!==this.page)return;
            const dx=x-px,dy=y-py;
            if(Math.hypot(dx,dy)>20)moved=true;
            if(!end)return;
            const delta=Math.abs(dx)>Math.abs(dy)?dx:dy;
            if(Math.abs(delta)>=55)this.scroll(Math.sign(delta));
            else if(!moved)tap(px,py)
        }
    }
    scroll(direction,column=0){
        if(this.view!=='list'||!this.items.length)return;
        const page=this.page+direction;
        this.advance=null;
        if(page<0){this.ui.focus(0);return}
        if(page*4>=this.items.length){
            if(this.more){this.advance=column;this.moreResults()}
            return
        }
        this.page=page;
        this.ui.focus(this.ui.first()+Math.min(column,this.visible().length-1));
        this.load()
    }
    visible(){return this.items.slice(this.page*4,this.page*4+4)}
    show(items,keepRow=false){
        this.items=items;
        this.page=keepRow?Math.min(this.page,Math.max(0,Math.ceil(items.length/4)-1)):0;
        this.change('list',items.length?this.ui.first():0);this.load()
    }
    load(){
        this.thumbs=Object.create(null);
        this.visible().forEach(x=>{this.thumbs[x.id]=false;this.send('thumb',{id:x.id})});
        if(this.items.length<=this.page*4+8)this.moreResults()
    }
    browse(which,query){
        this.collection=which;this.resetResults();this.request++;this.change('list');this.q='';this.page=0;this.items=[];this.thumbs={};
        if(which==='history'){this.label='History';this.waitFor('positions',6000);this.send('positions');return}
        if(which==='search'){
            this.q=String(query||'').trim().slice(0,160);if(!this.q)return this.browse('history');
            this.label=this.q;this.waitFor('search',15000);this.send('search',{q:this.q,request:this.request});return
        }
        this.label=which==='subs'?'Subscriptions':'Home';
        this.waitFor('feed:'+which,15000);this.send('feed',this.feedPages?{which,request:this.request}:{which})
    }
    login(){
        this.code='';this.change(this.signed?'confirm':'login');
        if(!this.signed){this.waitFor('auth',15000);this.send('auth')}
    }
    signOut(){this.change('logout');this.waitFor('logout',10000);this.send('sign_out')}
    resetStart(){
        this.audioWarning=false;this.state='preparing';this.advanced=false;this.buffering=false;this.picture=false;
        this.percent=this.retries=0;this.decoded=false;this.audioStarting=false;
        this.startLimit=this.now()+38000;
        this.waitFor('play',22000)
    }
    extendStart(){
        // Only actual progress or a bounded network retry can earn more time.
        this.deadline=Math.min(this.startLimit,Math.max(this.deadline,this.now()+12000))
    }
    loading(){
        if(this.state!=='preparing')return this.decoded?'Connecting display…':'Waiting for video…';
        if(this.audioStarting)return 'Connecting audio…';
        const stage=this.percent?'Preparing video · '+this.percent+'%':this.retries?'Retrying connection…':'Opening video…';
        return stage+'   '+this.playQuality+'p'
    }
    play(item,quality=this.quality,automatic=false){
        if(!valid(item.id))return;
        if(!automatic)this.chain.clear();
        this.chain.add(item.id);this.advance=null;
        this.id=item.id;this.title=item.title||'YouTube';
        const last=this.history.find(x=>x.id===item.id);
        this.resumeAt=last&&!last.done&&Number.isFinite(last.ms)?Math.max(0,last.ms):0;
        this.retryPlayback(quality)
    }
    retryPlayback(quality){
        this.replays=0;this.chosenQuality=quality;
        this.startAttempt(quality)
    }
    startAttempt(quality){
        if(!this.socket||!this.ui.allowed()||!valid(this.id))return;
        this.cameraUntil=this.resumeBy=0;
        this.clearSide();this.nextItem=null;this.relatedPending=this.asked=false;
        this.sideOpen=this.watchNext&&!this.sideHidden;
        this.pauseRequested=false;this.change('player',0);
        this.elapsed=this.resumeAt;this.total=0;this.playQuality=quality;this.resetStart();
        this.shown=this.now()+3600;this.ui.begin();
        // The daemon retains its video switch across socket reconnects.
        this.send('video',{on:true});
        this.send('play',{id:this.id,quality:this.playQuality,at:this.elapsed})
    }
    back(){
        if(this.held)return this.ui.home();
        if(this.view==='player'&&this.sideOpen)return this.hideSide();
        this.interrupted=null;
        if(this.view==='interrupted')return this.ui.home();
        this.clearSide();
        if(this.view==='login'&&!this.signed)this.send('sign_out');
        if(this.view==='lost'||this.view==='list'||this.view==='connecting')return this.ui.home();
        this.chain.clear();this.relatedPending=false;this.nextItem=null;
        this.code='';this.id='';this.ui.drop();this.change('list',this.focus);
        this.send('stop');this.send('positions')
    }
    timelineVisible(){
        return this.state!=='playing'||!this.picture||this.now()<=this.shown||this.buffering
    }
    seek(delta){this.seekTo(this.elapsed+delta*10000)}
    seekTo(ms){
        if(!Number.isFinite(ms))return;
        this.shown=this.now()+3200;
        if(this.total>0&&['playing','paused'].includes(this.state)){
            this.elapsed=Math.max(0,Math.min(this.total-1000,ms));
            this.seekDue=this.now()+240
        }
    }
    commitSeek(){
        if(!this.seekDue)return;
        this.seekDue=0;this.moved=this.now();this.send('seek',{ms:this.elapsed})
    }
    toggle(){
        if(this.view==='recover')return this.back();
        if(this.view!=='player')return;
        this.cameraUntil=this.resumeBy=0;
        this.pauseRequested=this.state==='playing';
        this.commitSeek();
        this.shown=this.now()+3200;
        if(this.state==='playing'||this.state==='paused')this.send(this.state==='playing'?'pause':'resume')
    }
}
module.exports=NativeYouTube;
