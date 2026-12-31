'use strict';
// Entertainment edition of MGU Browser, using its registered frontend protocol.
const bridge=require('./native_image_bridge');bridge.install();
const mgu=require('./kit/mgu'),record=require('./kit/record'),drive=require('./drive');
const Browser=require('./browser_client'),Dial=require('./browser_controller'),Audio=require('./browser_vehicle_audio');
const shutdown=require('./browser_shutdown'),Connection=require('./connection');
const URL=require('url').URL, zlib=require('zlib');
const navigation=require('./dial_navigation');
const touch=require('./touch');
const keyLayout=require('./key_layout');
const youtube=require('./youtube'),webResume=require('./web_resume');
const playbackStatus=require('./playback');
const sessions=require('./sessions');
const services=[
 ['Movies','movie','#090a0d'],
 ['TV Shows','tv','#090a0d'],
 ['YouTube','https://m.youtube.com/','#23242b',['youtube.com','www.youtube.com','m.youtube.com','consent.youtube.com','accounts.google.com','accounts.youtube.com','consent.google.com','myaccount.google.com']],
 ['Sports','sports','#090a0d'],
 ['History','recent','#090a0d'],
 ['Netflix','https://www.netflix.com/gb/','#201118',['netflix.com','www.netflix.com']],
 ['Prime Video','https://www.primevideo.com/','#0b375e',['www.primevideo.com','primevideo.com','www.amazon.com','www.amazon.co.uk','amazon.co.uk','amazon.com']],
 ['Disney+','https://www.disneyplus.com/en-gb','#073944',['www.disneyplus.com','disneyplus.com','login.disney.com','my.disney.com','auth.disney.com']]
];
mgu.run({async start(ctx){
 const ui=ctx.ui, display=ctx.display;
 require('./browser_layout')(display);
 const check=new (require('./playback_check'))();
 const pacing=new (require('./frame_pacing'))();
 const uploadPending=()=>{
    const socket=display.gpu&&display.gpu.sock;
    return !!(socket&&(socket.writableLength||socket.bufferSize))
 };
 const monitor=drive.monitor(ctx),gate=monitor.gate,browser=new Browser({gate,uploadPending});
 const vault=require('./access')(ctx.dataDir);
 const store=require('./store_uplink')(ctx.dataDir,vault.read);
 const net=new Connection(browser,Date.now,store);
 let cursor=null,holding=false,preferredTool='';
 let direct=null,localTab='',popup='',failure='',closingTimer=null;
 let watching=false,resizeAfter=0,lastProgress=0,videoId='';
 function isYouTube(){return screen==='web'&&remote&&services[which][0]==='YouTube'}
 function ytNavigate(url){
    if(!isYouTube()||popup||!gate.check().allowed)return;
    cursor=null;editing=false;toolbar=false;index=0;
    return browser.navigate(url)
 }
 const autoplay=require('./autoplay')(()=>browser.mediaAction('play'),
    ()=>((watching&&!remote)||(isYouTube()&&videoId))&&screen==='web'&&!popup&&!failure&&gate.check().allowed);
 const library=require('./library')(ctx.dataDir,vault,()=>gate.check().allowed,home,active=>{
    if(direct||screen!=='web'||remote)return;
    // An embedded live feed can play without exposing its media clock.
    // Keep the selected feed running even when there are no time samples.
    if(services[which][1]==='sports'){
        if(active)check.begin('sports');else check.stop()
    }
    pacing.reset();watching=active;lastProgress=0;if(active)autoplay.start(services[which][1]==='sports'?undefined:startup.waitMs);else autoplay.stop();
 },openPlayer);
 require('./marks').forEach((v,i)=>record.setImage(800+i,420,218,zlib.inflateSync(Buffer.from(v,'base64'))));
 let wifiReturn=3,dialog=null,backdrop=false;
 let supportURL='',phoneOnly=false,phoneCode=null;
 let lastDRM='Widevine · Open a protected service to check';
 let playback='',probeTimer=null,probeId=0;
 let ready=false,overall=false,screen='apps',which=0,index=0,targets=[],lastRefresh=0,frame=null,viewport='',session=0,localURL='',remote=false;
 let toast='',until=0,keyboard=null,draft='',caps=false,symbols=false,ssid='',offset=0;
 let media={},mediaFocus=1,showUntil=0,toolbar=false,area=null,canBack=false;
 const audio=new Audio({signals:ctx.signals,visible:()=>gate.check().allowed&&screen==='web',
    requestFocus:async()=>{
        if(!gate.check().allowed||screen!=='web')throw Error('audio-not-visible');
        await ui.open('MAIN');
        if(!gate.check().allowed||screen!=='web'||(ui.hasFocus&&!ui.hasFocus('MAIN')))throw Error('audio-focus-unavailable')
    },
    start:()=>browser.request('audioRoute',{enabled:true}),
    stop:()=>browser.child&&gate.check().allowed?browser.request('audioRoute',{enabled:false}):Promise.resolve()});
 const sound=new (require('./sound'))({route:audio,status:()=>browser.request('audioStatus'),note,
    active:()=>screen==='web'&&!popup&&gate.check().allowed});
 function note(s){toast=s;until=Date.now()+3700}
 function safe(fn){return Promise.resolve().then(fn).catch(()=>note('Unavailable. Try again.'))}
 function mode(name,i){cursor=null;dialog=null;screen=name;index=i||0;targets=[];keyboard=null;draft='';toolbar=false;gesture.cancel();area=null;ctx.display.focusKey=null}
 function release(){return sound.stop()}
 const nativeSurface=require('./native_surface')(display);
 const drawYouTube=require('./native_youtube_ui');
 let cameraStatus='';
 const nativeYT=new (require('./native_youtube'))({
    allowed:()=>screen==='native'&&gate.check().allowed,
    canResume:()=>gate.canResume(),
    reversing:()=>gate.reverseConfirmed||gate.parkingShift,
    driving:()=>gate.forward,
    calling:()=>gate.inCall,
    // A notification can take input focus without replacing the app.
    overlay:()=>!gate.inCall&&!gate.reversing&&ui.isVisible('MAIN')&&ui.hasFocus&&!ui.hasFocus('MAIN'),
    reportReturn:reason=>{cameraStatus='YouTube return · '+reason},
    // An existing audio session can outlive the camera overlay. Picture
    // restoration still requires a fresh stationary sample and Park.
    keepAudio:()=>gate.gear==='P'||gate.parkingShift,
    drop:()=>{nativeSurface.drop();check.stop()},
    sync:nativeSurface.sync,
    displayReady:()=>!!(display.gpu&&display.gpu.ready&&display.gpu.native&&display.active('MAIN')),
    image:(i,w,h,data)=>record.setImage(901+i,w,h,data),
    fail:()=>check.fail(),
    begin:()=>{check.begin(0);check.active.name='YouTube · Native'},
    progress:p=>{if(p.picture)check.sample({currentTime:p.elapsed/1000,playing:p.state==='playing'&&p.picture,paused:p.state==='paused'})},
    focus:i=>{index=i;targets=[];display.focusKey=null},first:()=>nativeYT.signed?8:6,
    note,home,
    browser:(id,q)=>{
        if(screen!=='native'||!gate.check().allowed)return;
        mode('apps',2);
        const url=id?'https://m.youtube.com/watch?v='+id+'&hl=en-GB':youtube.search(q);
        return safe(()=>launch(2,url||services[2][1]))
    }
 });
 let testing=null,testStatus='',watchURL='',returnWeb=null;
 function webBookmark(){
    if(popup||failure||supportURL||!browser.channel||direct&&direct.leaving)return null;
    if(remote&&!(isYouTube()||pacing.optimized))return null;
    const selection=!remote&&watching?library.selection():null;
    return webResume.capture(services[which],remote?watchURL:'',selection,media,Date.now())
 }
 function resumeWeb(){
    if(!returnWeb||screen!=='return'||!ready||!gate.canResume()||!gate.check().allowed)return;
    const saved=returnWeb;returnWeb=null;
    return launch(which,saved.url||undefined,saved.selection)
 }
 function returnScreen(){
    const can=ready&&gate.canResume(),manual=can&&!returnWeb.automatic;
    text(services[which][0],800,168,36,null,'center');
    const status=!ready?'Connecting to browser…':!can?'Waiting for Park and a stationary vehicle':manual?'Playback interrupted':'Reopening…';
    text(status,800,242,25,'#acb8ca','center');
    if(manual)button(530,310,255,68,'Resume',resumeWeb,'return-web','#164d44');
    button(manual?815:670,310,255,68,'Apps',home,'return-cancel')
 }
 function reset(interruption=false){
    if(testing){clearTimeout(testing.timer);testing=null;testStatus=''}
    returnWeb=interruption?(screen==='web'?webBookmark():screen==='return'?returnWeb:null):null;
    if(returnWeb){returnWeb.since=null;if(gate.inCall)returnWeb.automatic=false}
    watchURL='';
    const saved=interruption&&screen==='native'&&nativeYT.cover(gate.reverseConfirmed);
    if(screen==='native'&&!saved)nativeYT.close();
    check.stop();
    clearTimeout(probeTimer);probeId++;playback='';supportURL='';
    startup.stop();clearTimeout(closingTimer);direct=null;localTab=popup=failure='';
    videoId='';pacing.reset();++session;watching=false;autoplay.stop();library.close();frame=null;localURL='';viewport='';media={};canBack=false;release();
    editing=false;mode(saved?'native':returnWeb?'return':'apps',saved||returnWeb?0:which);dial.reset()
 }
 // A late rejection from a cancelled start can close the next Chromium tab.
 // Drain both IPC replies before reusing the one browser process.
 let starting=null,closing=null;
 async function startBrowser(url){
    // Give Beem-Net the initial viewport before the first network request.
    const width=remote?pacing.width:1280;
    const height=Math.round(width*(520-68)/1600);
    const task=starting=browser.start(url,{restore:false,viewport:{width,height,zoom:100}});
    try{await task}finally{if(starting===task)starting=null}
 }
 function home(){
    const running=screen==='web'||browser.child||!!testing;
    reset();
    if(!running||closing)return closing;
    const pending=starting;
    closing=Promise.all([safe(()=>browser.stop('Closed')),pending&&pending.catch(()=>{})])
        .then(()=>{if(pending&&browser.child)return safe(()=>browser.stop('Closed'))})
        .then(()=>{closing=null});
    return closing
 }
 function showAccess(kind){
    const from=screen,focus=index;
    mode('access');toast='';
    caps=vault.personal;symbols=false;
    dialog={from,focus,kind:vault.personal?'code':kind,error:''}
 }
 function closeAccess(){
    const {from,focus}=dialog;
    mode(from,focus)
 }
 function saveAccess(){
    if(!dialog||!gate.check().allowed)return;
    const {kind,from}=dialog;
    try{
        const saved=kind==='code'?vault.unlock(draft):vault.set(kind,draft);
        if(!saved){
            dialog.error=kind==='code'?'Check your setup code.':kind==='cinema'?'Use 32 characters, 0-9 and A-F.':'Use 16-160 letters, numbers, - or _.';
            return
        }
    }catch(e){dialog.error='Could not save. Try again.';return}
    library.clear();closeAccess();
    if(from==='apps')return launch(which);
    note('Saved on this head unit')
 }
 function back(){
    if(cursor){cursor=null;return}
    if(dialog){closeAccess();return}
    if(keyboard){draft='';keyboard=null;index=0;targets=[];return}
    if(screen==='return')return home();
    if(screen==='native')return nativeYT.back();
    if(screen==='web'){
        if(media.fullscreen)return safe(()=>browser.mediaAction('exit'));
        if(direct)return leavePlayer('back');
        if(!remote&&library.send('back'))return;
        if(remote&&canBack)return safe(()=>browser.back());
        home()
    }else if(screen==='check'){if(testing)home();mode('wifi',5)}
    else if(screen==='scan')mode('wifi');
    else if(screen==='apps')safe(()=>ui.close('MAIN'));
    else mode('apps',which)
 }
 function typeField(kind,value){
    cursor=null;toolbar=false;keyboard=kind;caps=false;symbols=false;index=0;targets=[];draft=value||''
 }
 async function submit(){
    const purpose=keyboard,str=draft;draft='';keyboard=null;index=0;targets=[];
    if(purpose==='youtube'){
        const url=youtube.search(str);
        if(!url){typeField('youtube');note('Enter a search term.');return}
        if(screen==='native')return nativeYT.browse('search',str);
        return ytNavigate(url)
    }
    if(purpose==='web'){if(str)await browser.text(str);await browser.key('Enter');return}
    if(purpose==='ssid'){
        if(!Connection.validSSID(str)){typeField('ssid',str);note('Enter a valid Wi-Fi name');return}
        ssid=str;typeField('password');return
    }
    if(purpose==='password'){
        if(!/^[ -~]{8,63}$/.test(str)){typeField('password');note('Use 8–63 printable characters');return}
        mode('wifi',1);await net.run('connect',ssid,str);lastRefresh=Date.now();return
    }
 }
 function openNetwork(){
    mode('wifi',1);if(ready&&!net.busy)safe(()=>net.refresh(false))
 }
 async function scan(){
    if(net.busy)return;
    if(await net.run('scan')&&screen==='wifi'&&gate.check().allowed){offset=0;mode('scan',net.list.length?1:0)}
 }
 function phoneScreen(){
    // Only a fixed public service homepage is encoded. Never use the current tab URL.
    const url=services[which][1];
    phoneCode=require('./native_qr').encode(Buffer.from(url),{ecl:'M'});
    toast='';mode('phone')
 }
 async function launch(i,webURL,restore){
    which=i;
    if(!gate.check().allowed)return;
    const item=services[i],key=item[1]==='sports'?'sports':'cinema';
    const preflight=item[3]&&item[0]!=='YouTube'&&!webURL;
    if(preflight&&phoneOnly)return phoneScreen();
    if(!item[3]&&!vault.configured(key)){showAccess(key);return}
    if(i===2&&!webURL){
        // A previous browser session can still be releasing the screen and audio.
        if(browser.child&&!closing)home();
        if(closing){
            const ticket=++session;
            mode('switching');await closing;
            if(ticket!==session||screen!=='switching'||!gate.check().allowed)return
        }
        mode('native');toast='';nativeYT.open();return
    }
    if(!ready){note(require('./browser_service_status').explain()||'Check the Browser runtime in the Store');return}
    // A browser status snapshot must never gate the launch. The Store can
    // already have a working route, and History also works offline.
    if(net.pending)note('Network switch in progress');
    const seq=++session;
    if(closing){
        mode('switching');await closing;
        if(session!==seq||screen!=='switching'||!gate.check().allowed)return
    }
    mode('web');failure='';remote=!!item[3];frame=null;media={};viewport='';canBack=false;
    if(isYouTube())pacing.reset(800);
    try{
        const url=remote?(webURL||item[1]):await library.open(item[1],null,restore);
        if(seq!==session||!gate.check().allowed)return;
        localURL=remote?'':url;
        await browser.setLocale('en-GB');await browser.request('contentBlocking',{enabled:true});
        if(seq!==session||!gate.check().allowed)return;
        const active=()=>session===seq&&screen==='web'&&gate.check().allowed;
        const warning=remote?await sessions.prepare(browser,active):'';
        if(!active())return;
        // "restore" controls previously open tabs. The runtime restores the
        // encrypted browser profile independently before the selected URL.
        if(preflight){
            const local=await library.open('support');
            if(!active())return;
            supportURL=local;
            await startBrowser(local);
            if(!active())return;
            let caps;
            // Wait for the initial about:blank to commit the local page.
            await new Promise(done=>setTimeout(done,280));
            for(let n=0;n<3&&active();n++){
                try{caps=await browser.request('mediaCapabilities')}catch(e){}
                if(caps&&caps.secure)break;
                await new Promise(done=>setTimeout(done,180))
            }
            if(!active())return;
            lastDRM=playbackStatus.summary(caps);
            if(playbackStatus.unavailable(caps)){
                phoneOnly=true;
                home();phoneScreen();return
            }
            supportURL='';library.close();frame=null;
            await browser.navigate(url)
        }else await startBrowser(url);
        if(active()){if(warning)note(warning);queueProbe()}
    }catch(e){if(session===seq){home();note('Could not open this service. Check Wi-Fi or retry.')}}
 }
 const startup=require('./startup')(recoverPlayer);
 function recoverPlayer(item){
    if(item!==direct||item.leaving||!gate.check().allowed)return;
    check.fail();
    if(popup||!item.started){leavePlayer('failed');return}
    if(!item.progress&&item.page.primary&&library.send('primary')){
        const page=item.page.primary;
        note('Stream '+item.page.number+' unavailable. Trying Stream 1…');
        item.previous=item.page;item.page=page;item.second=false;lastProgress=0;frame=null;media={};
        startPlayer(item);
        navigatePlayer(item,page.url);
        return
    }
    if(!item.progress&&!item.second&&item.page.fallback){
        item.second=true;lastProgress=0;
        note('No video yet. Trying the other player…');
        startPlayer(item);
        navigatePlayer(item,item.page.fallback);
        return
    }
    leavePlayer('failed')
 }
 function respectPause(){
    if(direct&&media.playing&&!media.paused&&media.currentTime>0){
        startup.stop();direct.progress=true
    }
 }
 function reloadPlayer(){
    const item=direct;
    if(!item||item.leaving||!item.started)return;
    const resume=item.progress&&item.page.number===1&&Number.isFinite(media.currentTime)&&media.currentTime>=1;
    if(resume)item.page=item.page.resume(media.currentTime);
    startPlayer(item);
    if(!resume)return browser.reload();
    return navigatePlayer(item,item.second?item.page.fallback:item.page.url)
 }
 function startPlayer(item){
    check.begin(item.page.number,item.second);
    item.attempt=(item.attempt||0)+1;
    item.progress=false;startup.start(item);autoplay.start(startup.waitMs)
 }
 async function navigatePlayer(item,url){
    const attempt=item.attempt;
    try{await browser.navigate(url)}
    catch(error){
        if(item!==direct||item.attempt!==attempt||item.leaving||item.progress)return;
        if(!startup.pendingNavigation(error))recoverPlayer(item)
    }
 }
 function resetView(){
    check.stop();pacing.reset();
    startup.stop();
    cursor=null;frame=null;media={};viewport='';area=null;keyboard=null;draft='';editing=false;
    canBack=false;toolbar=false;index=0;targets=[];autoplay.stop();watching=false;release()
 }
 async function openPlayer(page){
    if(direct||remote||screen!=='web'||!localTab||!gate.check().allowed)return false;
    const item=direct={page,id:'',leaving:'',started:false};
    resetView();
    try{
        // Create an app-controlled blank target first. No URL from an embed
        // or its window.open calls can become the destination.
        const tab=await browser.newTab('');
        if(item!==direct||!gate.check().allowed)return false;
        if(!tab.id||tab.id===localTab||tab.detached)throw Error();
        item.id=tab.id;
        if(item.leaving){closePlayer(item);return true}
        item.started=true;watching=true;lastProgress=0;startPlayer(item);
        await navigatePlayer(item,page.url);
        return true
    }catch(e){
        if(item===direct){
            if(item.id){if(item.page===page&&!item.second)recoverPlayer(item);return true}
            else{direct=null;resetView();if(localTab)safe(()=>browser.selectTab(localTab))}
        }
        return false
    }
 }
 function playerHome(){
    const item=direct;
    if(!item||!item.progress||!Number.isFinite(media.currentTime)||!(media.duration>0))return home();
    if(item.leaving)return;
    // The catalogue owns history. Give it one final sample before closing its socket.
    if(!library.send({type:'progress',t:media.currentTime,d:media.duration,ended:!!media.ended,paused:true,home:true}))return home();
    item.leaving='apps';startup.stop();autoplay.stop();
    closingTimer=setTimeout(()=>{if(direct===item)home()},900)
 }
 function finishPlayer(item){
    if(item!==direct)return;
    if(item.leaving==='apps')return home();
    clearTimeout(closingTimer);direct=null;resetView();
    if((!item.leaving||item.leaving==='failed')&&item.page.number>1&&!item.progress)
        note('Stream '+item.page.number+' unavailable. Trying Stream 1…');
    if(!library.send(item.leaving||'failed')){home();note('Connection lost. Open the app again.')}
 }
 function closePlayer(item){
    if(!item.id||item.closing)return;
    item.closing=true;
    browser.closeTab(item.id).catch(()=>{if(direct===item){home();note('Player closed. Choose a different stream.')}})
 }
 function leavePlayer(action){
    const item=direct;if(!item||item.leaving)return;
    if(item.progress&&Number.isFinite(media.currentTime)&&media.duration>0)
        library.send({type:'progress',t:media.currentTime,d:media.duration,ended:!!media.ended,paused:true});
    item.leaving=action;resetView();closePlayer(item);
    closingTimer=setTimeout(()=>{if(direct===item){home();note('Player did not respond. Open the app again.')}},5500)
 }
 function needsDRM(){return !supportURL&&screen==='web'&&remote&&services[which][0]!=='YouTube'}
 function queueProbe(manual){
    if(!needsDRM())return;
    clearTimeout(probeTimer);
    const id=++probeId;
    probeTimer=setTimeout(async()=>{
       if(id!==probeId||!needsDRM()||!gate.check().allowed)return;
       let caps=null;
       try{caps=await browser.request('mediaCapabilities')}catch(e){}
       if(id!==probeId||!needsDRM()||!gate.check().allowed)return;
       const previous=playback;
       playback=playbackStatus(caps);
       lastDRM=playbackStatus.summary(caps);
       if(caps&&caps.widevine===true)phoneOnly=false;
       if(playbackStatus.unavailable(caps))phoneOnly=true;
       const warning=playbackStatus.warning(playback);
       if(manual||(warning&&previous!==playback))note(warning||playback);
    },manual?0:1800)
 }
 function checkURL(url){
    if(screen!=='web'||popup||!url||url==='about:blank'||url===supportURL)return;
    if(direct){
        if(!direct.leaving&&(url!==localURL||direct.started)&&!direct.page.matches(url))leavePlayer('failed');
        return
    }
    let allowed=false;
    try{const u=new URL(url);allowed=remote?(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&services[which][3].includes(u.hostname)):u.origin+u.pathname===localURL}catch(e){}
    if(!allowed){home();note('Outside link blocked')}
 }
 browser.on('privacy',state=>{
    const warning=sessions.status(state);
    if(warning&&gate.check().allowed)note(warning)
 });
 browser.on('ready',()=>{ready=true;lastRefresh=0;phoneOnly=false;lastDRM='Widevine · Open a protected service to check'});
 browser.on('fault',error=>{
    if(screen!=='web'||popup)return;
    cursor=null;
    if(direct){if(!startup.pendingNavigation(error))recoverPlayer(direct);return}
    if(!browser.child){home();note('Browser stopped. Open the app again.');return}
    autoplay.stop();failure='Page unavailable. Check Wi-Fi or try again.';frame=null;toolbar=true;index=0;release()
 });
 browser.on('blocked',()=>{if(!browser.channel)ready=false;if(screen==='web'&&gate.visible)reset()});
 browser.on('network',s=>{if(!net.pending&&!net.status.store&&s&&typeof s.https==='boolean')net.internet=s.https});
 function updatePlaybackCheck(){
    if(pacing.optimized)check.begin(services[which][0]);else check.stop()
 }
 function serviceLocation(url){
    if(screen==='web'&&remote&&!popup&&url&&url!=='about:blank')watchURL=webResume.watchURL(services[which],url);
    if(!popup&&needsDRM()&&pacing.setServiceURL(services[which][0],url))updatePlaybackCheck()
 }
 // Selecting a title can change the URL without loading a new document.
 browser.on('location',serviceLocation);
 browser.on('navigation',url=>{
    gesture.cancel();
    if(direct&&direct.page.matches(url)){
        direct.previous=null;
        if(check.active&&check.active.state==='No playback detected')check.active.state='Page opened'
    }
    cursor=null;checkURL(url);
    if(!popup&&needsDRM())queueProbe();
    serviceLocation(url);
    if(!popup&&isYouTube()){
        const next=youtube.video(url);
        if(next!==videoId){
            videoId=next;
            if(next){check.begin(0);autoplay.start()}else{check.stop();autoplay.stop()}
        }
    }
 });
 browser.on('navigationState',s=>{
    // A DNS failure can leave the previous URL in the history snapshot until
    // the replacement commits. Actual navigation events always use checkURL.
    if(direct&&direct.previous&&direct.previous.matches(s.url))return;
    canBack=!!s.canBack;checkURL(s.url)
 });
 browser.on('tabSelected',t=>{
    gesture.cancel();
    if(screen!=='web')return;
    if(t.popup){
        popup=t.id;
        const id=session;
        browser.closeTab(t.id).catch(()=>{if(id===session&&popup===t.id)home()});
        setTimeout(()=>{if(id===session&&popup===t.id)home()},3000);
        return
    }
    popup='';
    if(!remote){
        if(!direct)localTab=t.id;
        else if(t.id===localTab){if(t.url&&t.url!==localURL){home();return}finishPlayer(direct);return}
        else if(!direct.id)direct.id=t.id;
    }
    checkURL(t.url);serviceLocation(t.url)
 });
 browser.on('dialog',d=>{if(d&&d.id)safe(()=>browser.request('dialogReply',{dialogId:d.id,accept:d.type==='beforeunload'&&!!(popup||(direct&&direct.leaving))}))});
 let loop,missedFrame=false;
 browser.on('frame',f=>{
    if(screen!=='web'||popup||failure||(direct&&(!direct.started||direct.leaving))||!gate.check().allowed){missedFrame=true;return}
    // Differences are relative to the last browser frame. A suppressed
    // popup or a new view needs a full refresh before cropping again.
    const dirty=frame&&!missedFrame?f.dirty:null;
    missedFrame=false;frame=f;record.setImage(700,f.width,f.height,f.rgba);bridge.markDirty(700,dirty);
    const playing=needsDRM()
        ? pacing.optimized&&check.active&&check.active.moving
        : media.playing&&!media.paused&&(watching||media.playerMode||media.fullscreen||!!videoId);
    const gpu=display.active('MAIN')&&display.gpu;
    const now=Date.now();if(!pacing.optimized)check.frame(now,f.width);
    if(pacing.arrive(now,playing,gpu,display.tickT)&&loop)loop.kick()
 });
 let editing=false;
 browser.on('input',info=>{
    if(!remote||popup)return;
    if(screen==='web'&&info.editable&&!editing&&!keyboard){cursor=null;typeField('web');masked=!!info.password}
    editing=!!info.editable;
 });
 let masked=false;
 browser.on('media',s=>{
    if(screen!=='web'||popup||failure||(direct&&(!direct.started||direct.leaving)))return;
    if(!!media.fullscreen!==!!s.fullscreen){gesture.cancel();toolbar=false;cursor=null;index=0;viewport='';showUntil=Date.now()+3100;mediaFocus=1}
    const pausedNow=s.paused&&!media.paused;
    media=s;
    if(needsDRM()&&pacing.serviceMedia(s))updatePlaybackCheck();
    check.sample(s);
    if(direct&&startup.sample(s))direct.progress=true;
    autoplay.media(s);
    if(!remote&&watching&&(!direct||direct.progress)&&services[which][1]!=='sports'&&Number.isFinite(s.currentTime)&&Number.isFinite(s.duration)&&s.duration>0&&
        (s.ended||pausedNow||Date.now()-lastProgress>=4000)){
        lastProgress=Date.now();
        library.send({type:'progress',t:s.currentTime,d:s.duration,ended:!!s.ended,paused:!!s.paused});
    }
    sound.media(s)
 });
 function focus(d){
    if(!targets.length)return;
    index=(index+d%targets.length+targets.length)%targets.length;
    display.focusKey='tgt:'+targets[index].key
 }
 function press(){
    const target=targets[index];if(!target)return;
    // Apply the selection before the next detent is handled.
    try{Promise.resolve(target.run()).catch(()=>note('Unavailable. Try again.'))}
    catch(e){note('Unavailable. Try again.')}
 }
 const actions=['back','toggle','forward','mute','exit'];
 function transport(action){
    if(action!=='toggle')return browser.mediaAction(action);
    autoplay.stop();
    if(direct&&media.playing&&!media.paused){startup.stop();direct.progress=true}
    // Let YouTube's own player keep its play state and controls in sync.
    if(isYouTube()&&videoId&&media.playerMode&&!editing&&!keyboard){
        const id=videoId,seq=session;
        return browser.key('k').catch(()=>{
            if(seq===session&&id===videoId&&isYouTube()&&!popup)return browser.mediaAction('toggle')
        })
    }
    return browser.mediaAction('toggle')
 }
 function toolbarFocus(key){
    toolbar=true;browser.cancelController();
    const pos=targets.findIndex(t=>t.key===key);
    preferredTool=pos<0?key:'';
    index=Math.max(0,pos);focus(0)
 }
 function endTools(){
    cursor=null;toolbar=false;index=0;preferredTool='';display.focusKey=null
 }
 function startScroll(){
    if(!isYouTube()||!frame||!area||failure||media.fullscreen){note('Wait for the page to load.');return}
    endTools();browser.cancelController();toast='';
    cursor={scroll:true}
 }
 function wheel(steps,point){
    const v=browser.viewport||frame;
    if(!v||!area)return;
    const event=navigation.wheel(v,steps,point,area);
    return safe(()=>browser.scroll(event.delta,event.options))
 }
 function startPointer(){
    if(!frame||!area){note('Wait for the page to load.');return}
    endTools();browser.cancelController();
    if(isYouTube()){cursor=navigation.scrollPoint(area);toast='';return}
    cursor={x:area.w/2,y:area.h/2};
    note('Turn to move across. Tilt up or down. Press to click.')
 }
 function control(a,d){
    gesture.cancel();
    if(!gate.check().allowed||popup)return;
    if(a==='press'){autoplay.stop();if(direct&&!toolbar)respectPause()}
    if(cursor&&area&&frame&&!keyboard){
        if(a==='left')return endTools();
        if(cursor.scroll){
            if(a==='press'||a==='right')return startPointer();
            return wheel(a==='rotate'?d:a==='up'?-1:1)
        }
        if(a==='right')return isYouTube()?startScroll():endTools();
        if(a==='press'){
            const size=browser.viewport||frame,x=cursor.x*size.width/area.w,y=cursor.y*size.height/area.h;
            cursor=null;return safe(()=>browser.tap(x,y))
        }
        const next=navigation.move(cursor,a,d,area);
        if(isYouTube()&&next.y===cursor.y&&(a==='down'||a==='up'))
            return wheel(a==='down'?1:-1,{x:cursor.x,y:area.h*0.6});
        cursor=next;return
    }
    if(screen==='native'&&!keyboard){
        if(a==='left')return back();
        if(nativeYT.moveResults(index,a,d))return;
        if(nativeYT.view==='player'){
            if(nativeYT.sideOpen){
                if(a==='right')return nativeYT.hideSide();
                if(a==='press')return nativeYT.suggestions.length?nativeYT.chooseSide(nativeYT.suggestions[nativeYT.sideIndex]):nativeYT.hideSide();
                if(a==='rotate'||a==='up'||a==='down')return nativeYT.moveSide(a==='rotate'?d:a==='up'?-1:1);
                return
            }
            if(a==='right'&&nativeYT.watchNext)return nativeYT.openSide();
            if(a==='rotate'){index=0;return nativeYT.seek(d)}
            if(a==='press'&&(!targets.length||!index))return nativeYT.toggle();
            if(a==='up'||a==='down'||a==='right'){
                nativeYT.shown=Date.now()+4000;
                const count=nativeYT.watchNext?6:5;
                index=(index+(a==='up'?count-1:1))%count;return
            }
        }else if(a==='right'&&nativeYT.view==='list'){index=0;focus(0);return}
    }
    if(screen!=='web'||keyboard||toolbar){
        if(a==='press')return press();
        if(a==='rotate')return focus(d);
        if(keyboard||(dialog&&dialog.kind)){
            if(a==='left')return back();
            if(a==='right')index=Math.max(0,targets.length-1);
            else index=navigation.row(targets,index,a==='up'?-1:1);
            focus(0);return
        }
        if(toolbar&&(a==='down'||a==='left')){toolbar=false;index=0;return}
        if(a==='left'&&screen!=='apps')return back();
        if(screen==='apps'&&!keyboard){
            if(index===services.length){index=wifiReturn;focus(0);return}
            if(index<4&&a==='up'){wifiReturn=index;index=services.length;focus(0);return}
            if(a==='down'&&index>=4)return;
        }
        const next=drive.move(targets,index,a);
        if(next===index&&a==='left'&&!keyboard&&screen!=='apps')return back();
        index=next;focus(0);return
    }
    if(media.fullscreen){
        if(Date.now()>showUntil)mediaFocus=1;
        showUntil=Date.now()+3000;
        if(a==='rotate')mediaFocus=(mediaFocus+d%5+5)%5;
        if(a==='press')safe(()=>transport(actions[mediaFocus]));
        if(a==='left'||a==='right')safe(()=>browser.mediaAction(a==='left'?'back':'forward'));
        if(a==='down')safe(()=>browser.mediaAction('exit'));
        return
    }
    if(a==='left')return back();
    if(failure){toolbarFocus('retry');return}
    if(a==='right'){
        if(!remote&&!direct&&!watching&&services[which][1]!=='sports'&&library.send('shortcut'))return;
        return toolbarFocus(direct?'streams':isYouTube()?(videoId?'yt-play':'yt-search'):remote?'pointer':'toggle')
    }
    if(direct){
        if(direct.leaving||!direct.started)return;
        if(a==='press')return safe(()=>transport('toggle'));
        if(a==='up')return leavePlayer('streams');
        if(a==='down')return safe(()=>browser.mediaAction('fullscreen'));
        toolbarFocus('play-toggle');return focus(d)
    }
    if(isYouTube()&&frame&&area&&(a==='up'||a==='down')){
        if(!videoId&&!editing)startScroll();
        return wheel(a==='down'?1:-1)
    }
    if(!remote&&!direct&&library.send(a==='rotate'?d:a))return;
    safe(()=>a==='rotate'?browser.focusPage(d):a==='press'?browser.pressPage():browser.scroll(a==='up'?-220:220))
 }
 const dial=new Dial({focus:d=>control('rotate',d),press:()=>control('press'),toolbar:()=>control('left'),keyboard:()=>control('right'),scroll:d=>control(d<0?'up':'down')});
 function feed(v){if(!gate.check().allowed){dial.reset();return false}dial.feed(v);return true}
 ctx.controller.onInput(feed);bridge.setControllerHandler(feed);
 const oldTouch=display._touch.bind(display);
 const gesture=touch.handler((x,y)=>{
    const full=media.fullscreen&&!failure;
    const page=screen==='web'&&!keyboard&&!failure&&area&&frame&&touch.inside(area,x,y);
    if(page&&!(full&&showUntil>Date.now()&&y>=bottom-95)){
        endTools();
        const move=touch.pageGesture(area,browser.viewport||frame,x,y);
        return (px,py,end)=>{
            if(screen!=='web'||keyboard||failure||!frame||!area)return;
            const event=move(px,py,end);
            if(!event)return;
            if(full){
                // A tap reveals the app's controls without clicking the player underneath.
                if(event.tap){mediaFocus=1;showUntil=Date.now()+3500}
                return
            }
            if(event.tap){
                autoplay.stop();if(direct)respectPause();
                safe(()=>browser.tap(event.tap.x,event.tap.y))
            }else{
                const o=event.options;
                if(remote||direct||watching||!library.send({type:'swipe',x:o.x,y:o.y,dx:o.deltaX,dy:event.deltaY}))
                    safe(()=>browser.scroll(event.deltaY,o))
            }
            toolbar=false
        }
    }
    if(screen==='native'&&!keyboard&&nativeYT.view==='list'&&nativeYT.items.length&&y>=155){
        const gesture=nativeYT.listGesture(x,y,(px,py)=>{oldTouch(1,x,y);oldTouch(3,px,py)});
        return (px,py,end)=>{if(screen==='native'&&!keyboard)gesture(px,py,end)}
    }
    if(screen==='native'&&!keyboard&&nativeYT.view==='player'&&nativeYT.sideOpen){
        const id=nativeYT.id,page=nativeYT.sidePage;
        return (px,py,end)=>{
            if(!end||screen!=='native'||!nativeYT.sideOpen||nativeYT.id!==id||page!==nativeYT.sidePage)return;
            if(x>=1040&&Math.abs(py-y)>46)return nativeYT.moveSide(py<y?3:-3);
            if(Math.hypot(px-x,py-y)>20)return;
            if(x<1040)return nativeYT.hideSide();
            oldTouch(1,x,y);oldTouch(3,px,py)
        }
    }
    if(screen==='native'&&!keyboard&&nativeYT.view==='player'&&nativeYT.timelineVisible()&&
       x>=170&&x<=1410&&y>=bottom-76&&y<bottom){
        const id=nativeYT.id;
        const seek=px=>nativeYT.seekTo(Math.round((px-190)*nativeYT.total/1200));
        seek(x);
        return (px,py,end)=>{
            if(nativeYT.view!=='player'||nativeYT.id!==id)return;
            seek(px);if(end)nativeYT.commitSeek()
        }
    }
    oldTouch(1,x,y);
    let moved=false;
    return (px,py,end)=>{
        if(Math.hypot(px-x,py-y)>20)moved=true;
        if(!moved)oldTouch(end?3:2,px,py)
    }
 });
 display._touch=function(phase,x,y){
    if(!gate.check().allowed||popup){gesture.cancel();return}
    gesture(phase,x,y)
 };
 // If the renderer cannot grab the knob, the HMI still exposes
 // these actions in its own button bar. They use the same guarded path.
 const fallback={BTN_PREVIOUS:['rotate',-1],BTN_SELECT:['press'],BTN_NEXT:['rotate',1],BTN_UP:['up'],BTN_DOWN:['down'],BTN_TOOLS:['right']};
 for(const id of Object.keys(fallback))ui.onClick(id,()=>control(...fallback[id]));
 for(const id of Object.keys(fallback).concat(['BTN_OPEN','BTN_BACK','BTN_STOP']))ctx.hideButton(id);
 ui.onClick('BTN_OPEN',home);ui.onClick('BTN_BACK',back);ui.onClick('BTN_STOP',()=>{home();ui.close('MAIN')});
 function tick(){
    const ok=monitor.tick();
    if(screen==='native'){
        if(gate.inCall)nativeYT.holdPlayback();
        nativeYT.backgroundTick();
        if(ok)nativeYT.tick()
    }
    if(gate.inCall&&returnWeb)returnWeb.automatic=false;
    if(ok&&screen==='return'&&webResume.due(returnWeb,ready&&gate.canResume(),Date.now()))safe(resumeWeb);
    const want=navigation.wantsDial(display,ok);
    if(want!==holding){holding=want;dial.reset();ctx.controller.grab(want)}
    if(!ok&&overall){testStatus='';phoneOnly=false;check.clear();reset(true);draft='';net.list=[];ssid='';toast='';editing=false}
    overall=ok;
    if(ok&&ready&&screen!=='web'&&!keyboard&&!dialog&&!net.busy&&Date.now()-lastRefresh>(net.pending?2500:net.status.store?5000:screen==='wifi'?8000:25000)){
       lastRefresh=Date.now();safe(()=>net.refresh(false))
    }
 }
 gate.onCallChange=tick;
 ui.onVisible(tick);if(ui.onFocus)ui.onFocus(tick);setInterval(tick,150);tick();
 shutdown.register(()=>{nativeYT.close();if(holding)ctx.controller.grab(false);library.close();return release().then(()=>browser.stop('Closed'))});
 process.once('exit',()=>browser.destroy());
 let c,bottom;
 function text(label,x,y,size,colour,align){c.text(String(label),x,y,size,colour||'#f4f5fa',{align:align||'left'})}
 function button(x,y,w,h,label,run,key,colour){
    c.roundRect(x,y,w,h,13,colour||'#20242c');
    if(label)text(label,x+w/2,y+h/2+8,22,'#f6f7fa','center');
    if(backdrop)return;
    const currentDialog=dialog,at=targets.length,view=screen,overlay=keyboard,nativeView=nativeYT.view;
    const activate=()=>{
        if(currentDialog!==dialog||screen!==view||keyboard!==overlay||nativeYT.view!==nativeView||!gate.check().allowed)return;
        index=at;
        if(screen==='web'&&!keyboard){autoplay.stop();if(media.fullscreen)showUntil=Date.now()+3500}
        return run()
    };
    targets.push({x,y,w,h,key,run:activate});
    c.target(x,y,w,h,()=>safe(activate),key)
 }
 function header(title){text(title,54,65,34);button(1320,22,220,58,'Back',back,'back')}
 function launchpad(){
    text('Entertainment',64,71,36);
    text(display.own()?'Tap an app or use the iDrive controller':'Turn to move    ·    Press to select    ·    Tilt up for Wi-Fi',800,64,21,'#b2bdcc','center');
    const w=350,h=182,gap=24,top=106;
    services.forEach((s,i)=>{
       const x=64+(i%4)*(w+gap),y=top+Math.floor(i/4)*(h+gap);
       button(x,y,w,h,'',()=>launch(i),'app'+i,'#090a0d');
       c.image(800+i,x,y,w,h)
    });
    text(net.label(),1333,62,22,net.internet||net.status.store&&net.status.connected?'#82e2c6':'#acb1bb','right');
    button(1360,22,176,60,'',()=>{which=services.length;openNetwork()},'wifi','#17283e');
    const blue='#9bd2ff';
    for(const r of [10,17,24])c.arc(1402,63,r-3,r,-48,48,blue,{round:true});
    c.circle(1402,63,3,blue);
    text('Wi-Fi',1438,61,25,'#d9eeff')
 }
 function wifi(){
    header('Wi-Fi');
    const s=net.status;
    const label=net.busy?'Checking connection…':net.message||(net.internet?'Internet available':'Waiting for Store uplink');
    text(label,62,145,32,net.internet?'#82e2c6':'#f6f7fa');
    text(s.ssid?(s.connected?'Network · ':'Saved · ')+s.ssid.slice(0,32):s.store&&s.connected?'Internet uplink managed by MGU Store':'Use your iPhone Personal Hotspot or another Wi-Fi network.',62,196,23,'#b2bac6');
    button(60,246,344,72,'Choose network',scan,'scan','#175247');
    button(428,246,344,72,'Reconnect saved',()=>net.run('reconnect'),'reconnect');
    button(796,246,344,72,'Enter network',()=>typeField('ssid',''),'ssid');
    button(1164,246,366,72,'Check internet',()=>net.refresh(true),'probe');
    button(824,bottom-78,340,58,'Playback check',()=>mode('check'),'check');
    text('For open networks and saved passwords, use MGU Store > Settings > Wi-Fi.',62,387,21,'#acb1bb');
    button(1190,bottom-78,340,58,'Library access',()=>showAccess(null),'access')
 }
 async function testVideo(){
    if(testing||screen!=='check'||!gate.check().allowed)return;
    if(!ready){note('Check the Browser runtime in the Store');return}
    const run=testing={};
    const current=()=>testing===run&&screen==='check'&&gate.check().allowed;
    function finish(label){
        if(!current())return;
        home();mode('check',1);testStatus=label
    }
    run.timer=setTimeout(()=>finish('Browser test timed out'),22000);
    try{
        if(closing)await closing;
        if(!current())return;
        const url=await library.open('diagnostic',finish);
        if(current())await startBrowser(url)
    }catch(e){finish('Could not start the browser test')}
 }
 function playbackCheck(){
    header('Playback check');
    text('Last three attempts this session',60,133,25,'#bcc5cf');
    const installed=require('fs').existsSync('/run/entertainment-yt/ctl.sock');
    text(installed?'YouTube service detected':'YouTube service offline · Check Entertainment YouTube in Store',1532,132,22,installed?'#93ebd4':'#bcc5cf','right');
    if(!check.rows.length)text('Play a video first, then return here.',60,225,28);
    check.rows.forEach((r,i)=>{
        const y=208+i*70;
        text(r.name,60,y,27);
        text(r.state,417,y,26,r.state==='Playback advanced'?'#93ebd4':'#f7cb90');
        text(r.width?r.width+' px':'—',1035,y,25);
        text(check.rate(r),1320,y,25)
    });
    text(lastDRM,60,426,23,'#bcc5cf');
    text(testing?'Testing H.264 and H.265…':testStatus||cameraStatus||'Test video checks H.264 and H.265 offline with silent clips.',60,476,21,'#a6abb5');
    button(985,416,230,60,testing?'Testing…':'Test video',testVideo,'video-test','#175247');
    button(1240,416,288,60,'Clear',()=>{if(testing){home();mode('check',2)}testStatus=cameraStatus='';check.clear();lastDRM='Widevine · Open a protected service to check'},'clear-check')
 }
 function scanList(){
    header('Choose Wi-Fi');
    if(!net.list.length)text('No networks found. Try again or enter the name manually.',64,154,28);
    net.list.slice(offset,offset+4).forEach((n,i)=>{
       const tag=n.current?'Current':n.secure===false?'Open · use Store':n.saved?'Saved':'Secured';
       button(64,110+i*77,1460,64,n.ssid.slice(0,32)+'    ·    '+tag,()=>{
          ssid=n.ssid;
          if(n.current){openNetwork();return}
          if(n.secure===false){note('Open networks · use Wi-Fi in MGU Store');return}
          mode('wifi',1);
          if(n.saved&&n.ssid===net.status.ssid)return net.run('reconnect');
          typeField('password')
       },'network'+i)
    });
    button(655,431,290,56,'Scan again',async()=>{
       if(await net.run('scan')&&screen==='scan'){offset=0;index=net.list.length?1:0}
    },'rescan');
    if(offset>0)button(65,431,245,56,'Previous',()=>{offset-=4;index=0},'prev');
    if(offset+4<net.list.length)button(1280,431,245,56,'More',()=>{offset+=4;index=0},'next')
 }
 function access(){
    // Keep the underlying screen visible, without registering its touch targets.
    backdrop=true;
    try{if(dialog.from==='apps')launchpad();else wifi()}finally{backdrop=false}
    c.fillRect(0,0,1600,bottom,'#02040bba');
    const kind=dialog.kind;
    if(!kind){
        const y=(bottom-238)/2;
        c.roundRect(330,y,940,238,25,'#171b24');
        text('Library access',373,y+62,32);
        text('Select a key to add or replace.',373,y+103,23,'#b2bdcc');
        const choose=key=>{dialog=Object.assign({},dialog,{kind:key});caps=false;symbols=false;index=0;targets=[]};
        button(373,y+135,358,68,'Movies and TV Shows',()=>choose('cinema'),'chooseMovies','#175247');
        button(749,y+135,248,68,'Sports',()=>choose('sports'),'chooseSports','#175247');
        button(1015,y+135,210,68,'Cancel',back,'dismiss');
        return
    }
    const code=kind==='code',cinema=kind==='cinema';
    const max=code?18:cinema?32:160;
    const h=Math.min(496,bottom-16),y=(bottom-h)/2;
    c.roundRect(106,y,1388,h,25,'#171b24');
    c.strokeRoundRect(106,y,1388,h,25,1.5,'#333c4b');
    text(code?'Personal setup':cinema?'Movies and TV Shows':'Sports',140,y+43,30);
    const hint=code?'Enter your setup code to unlock all three apps.':cinema?'Enter your TMDB v3 API key.':'Enter your Sports API key.';
    text(dialog.error||hint,140,y+79,22,dialog.error?'#ffb499':'#b8c4d4');
    c.roundRect(817,y+17,643,69,13,'#0b0e15');
    text(draft?'*'.repeat(Math.min(draft.length,32)):code?'Setup code':cinema?'TMDB API key':'Sports API key',839,y+60,23,draft?'#e7eef9':'#8997ab');
    text(draft.length+' / '+max,1440,y+60,21,'#9bd2ff','right');
    inputKeys({x:140,y:y+104,w:1320,h:h-129},max,dialog.from==='apps'?'Save and open':'Save',saveAccess)
 }
 function inputKeys(box,max,submitLabel,commit){
    function set(value){
        draft=value;
        if(dialog)dialog.error=''
    }
    keyLayout.draw(button,box,{
        caps,symbols,submitLabel,submit:commit,cancel:back,
        insert:ch=>{
            if(draft.length>=max)return;
            set(draft+ch);
            if(dialog&&draft.length===max){index=targets.length-1;focus(0)}
        },
        changeCase:()=>{caps=symbols||!caps;symbols=false},
        changeLayer:()=>{symbols=!symbols},
        erase:()=>set(draft.slice(0,-1)),
        clear:()=>set('')
    })
 }
 function keys(){
    const titles={youtube:'Search YouTube',web:'Enter text',password:'Wi-Fi password',ssid:'Network name'};
    text(keyboard==='password'?'Join '+ssid.slice(0,21):titles[keyboard],60,55,27);
    const secret=keyboard==='web'?masked:keyboard!=='ssid'&&keyboard!=='youtube';
    text(secret?'*'.repeat(Math.min(draft.length,34)):draft.slice(-27),480,55,25,'#96ebd2');
    if(!display.own())text(keyboard==='youtube'?'Tilt right for Search':'Tilt right for Done',1530,55,22,'#b2bdcc','right');
    inputKeys({x:64,y:86,w:1472,h:Math.min(398,bottom-103)},keyboard==='password'?63:160,keyboard==='youtube'?'Search':'Done',submit)
 }
 function phone(){
    const name=services[which][0],code=phoneCode;
    const scale=Math.floor(320/(code.size+8)),size=scale*(code.size+8);
    const x=1210-Math.floor(size/2),y=Math.floor((bottom-size)/2);
    c.roundRect(x,y,size,size,16,'#ffffff');
    for(let row=0;row<code.size;row++)for(let col=0;col<code.size;col++)
        if(code.get(col,row))c.roundRect(x+(col+4)*scale,y+(row+4)*scale,scale,scale,0,'#000000');
    text(name,115,115,33,'#93ebd4');
    text('Watch on your phone',115,202,51);
    text('Scan the code to open '+name+' on your phone.',115,268,28);
    text(lastDRM,115,317,26,'#b2bdcc');
    button(115,383,200,70,'Apps',home,'phone-home','#175247');
    button(339,383,280,70,'Browse website',()=>launch(which,services[which][1]),'phone-browse');
    button(643,383,210,70,'Check again',()=>{phoneOnly=false;return launch(which)},'phone-check')
 }
 function player(fresh){
    if(supportURL){
        text('Checking playback…',800,bottom/2,32,'#c3c9d5','center');
        button(16,7,137,52,'Apps',home,'web-home');return
    }
    const full=media.fullscreen&&!failure,top=full||(!direct&&!remote&&!toolbar&&frame)?0:68;
    area={x:0,y:top,w:1600,h:bottom-top};
    if(failure){
        text(failure,800,230,30,null,'center');
        button(636,274,328,68,'Retry',async()=>{const i=which,seq=session+1;await home();if(seq===session&&screen==='apps')return launch(i)},'retry','#175247')
    }else if(frame){
        if(fresh&&pacing.optimized)check.frame(Date.now(),frame.width);
        if(pacing.optimized&&full){
            const r=pacing.fit(area,frame);
            c.fillRect(0,0,area.w,area.h,'#000000');
            c.image(700,r.x,r.y,r.w,r.h)
        }else c.image(700,0,top,1600,bottom-top)
    }
    else text('Opening '+services[which][0]+'…',800,bottom/2,27,'#c3c9d5','center');
    if(top&&isYouTube()&&cursor&&!keyboard&&!failure){
       button(16,7,150,52,'Done',endTools,'yt-done');
       button(180,7,160,52,'Scroll',startScroll,'yt-scroll',cursor.scroll?'#175247':null);
       button(354,7,160,52,'Pointer',startPointer,'pointer',cursor.scroll?null:'#175247');
       text(cursor.scroll?'Turn to scroll   ·   Press for pointer   ·   Tilt left to finish':
            'Turn across   ·   Tilt up or down   ·   Press to click',548,42,24);
    }else if(top){
       button(16,7,137,52,'Back',back,'web-back');
       button(170,7,137,52,'Apps',playerHome,'web-home');
       if(direct){
           button(330,7,237,52,'Stream '+direct.page.number+'  ·  Change',()=>leavePlayer('streams'),'streams','#174b45');
           button(584,7,123,52,'−10 s',()=>transport('back'),'seek-back');
           button(724,7,154,52,media.playing&&!media.paused?'Pause':'Play',()=>transport('toggle'),'play-toggle');
           button(895,7,123,52,'+10 s',()=>transport('forward'),'seek-forward');
           button(1035,7,150,52,'Reload',reloadPlayer,'retry-player')
       }else if(needsDRM()){
           button(323,7,158,52,'Pointer',startPointer,'pointer');
           button(509,7,502,52,playbackStatus.label(playback),()=>queueProbe(true),'capabilities')
       }else if(remote){
           button(323,7,132,52,'Pointer',startPointer,'pointer');
           button(468,7,120,52,'Scroll',startScroll,'yt-scroll');
           button(601,7,136,52,'Search',()=>typeField('youtube'),'yt-search','#175247');
           button(750,7,124,52,media.playing&&!media.paused?'Pause':'Play',()=>transport('toggle'),'yt-play');
           button(887,7,124,52,'Reload',()=>browser.reload(),'yt-reload')
       }
       else button(390,7,260,52,'Return to page',()=>{toolbar=false;index=0},'return-page');
       button(direct?1202:1027,7,direct?170:153,52,media.muted?'Unmute':sound.reason?'Retry audio':'Audio',()=>media.muted?browser.mediaAction('unmute'):sound.retry(),'audio',sound.reason?'#175247':null);
       if(remote)button(1193,7,179,52,'Keyboard',()=>{masked=true;typeField('web')},'keyboard');
       else if(!direct)button(1193,7,179,52,'Play / Pause',()=>transport('toggle'),'toggle');
       button(1390,7,186,52,'Full screen',()=>browser.mediaAction('fullscreen'),'full')
    }
    if(cursor&&!cursor.scroll&&frame&&!full&&!keyboard&&!failure){
        const x=cursor.x,y=top+cursor.y;
        c.circle(x,y,13,'#090a0d');c.circle(x,y,10,'#93ebd4');c.circle(x,y,5,'#090a0d')
    }
    if(full&&showUntil>Date.now()){
        ['-10s','Play / Pause','+10s','Mute','Exit'].forEach((t,i)=>button(270+i*215,bottom-85,198,62,t,()=>transport(actions[i]),'media'+i,mediaFocus===i?'#175247':null))
    }
    const {w,h}=pacing.viewport(area,full,remote||watching||full);
    const size=w+'x'+h;
    if(browser.child&&viewport!==size&&Date.now()>=resizeAfter){
        viewport=size;const token=session;
        safe(async()=>{try{await browser.resize(w,h,100)}
            catch(e){if(token===session&&viewport===size){viewport='';resizeAfter=Date.now()+4000}}})
    }
 }
 // The GPU path follows renderer ticks. On software displays allow
 // up to 24 fps for changing images and keep the idle UI at 12 fps.
 let lastSoft=0,lastSoftAllowed=null;
 loop=ctx.loop('MAIN',24,()=>{
    if(!display.active('MAIN')){
        const now=Date.now(),allowed=gate.check().allowed;
        if(allowed===lastSoftAllowed&&!pacing.pending&&now>=lastSoft&&now-lastSoft<78)return;
        lastSoft=now;lastSoftAllowed=allowed
    }
    const fresh=pacing.pending;
    pacing.draw();
    c=ctx.canvas(1600,520).clear('#090a0d');bottom=520+(c.extra||0);targets=[];
    if(!gate.check().allowed){
        text('Entertainment',64,70,36);
        text(gate.inCall?'Phone call':'Open Entertainment in the foreground',800,235,38,null,'center');
        text(gate.inCall?'Playback paused':'Playback pauses while the app is in the background',800,296,24,'#b3bac5','center')
    }else if(keyboard)keys();
    else if(screen==='native')drawYouTube(nativeYT,c,bottom,button,text,nativeSurface,()=>typeField('youtube'),back);
    else if(screen==='apps')launchpad();
    else if(screen==='return')returnScreen();
    else if(screen==='switching'){
        text('Opening '+services[which][0]+'…',800,bottom/2,32,'#c3c9d5','center');
        button(16,7,137,52,'Apps',home,'switch-home')
    }
    else if(screen==='phone')phone();
    else if(screen==='wifi')wifi();
    else if(screen==='check')playbackCheck();
    else if(screen==='scan')scanList();
    else if(screen==='access')access();
    else player(fresh);
    if(targets.length&&(screen!=='web'||toolbar||keyboard)){
        if(toolbar&&preferredTool){
            const first=targets.findIndex(t=>t.key===preferredTool);
            if(first>=0)index=first;
            preferredTool=''
        }
        index=Math.min(index,targets.length-1);
        display.focusKey='tgt:'+targets[index].key;
        if(!c.chrome){
            const t=targets[index];
            c.strokeRoundRect(t.x-3,t.y-3,t.w+6,t.h+6,14,4,'#93ebd4')
        }
    }else display.focusKey=null;
    if(toast&&until>Date.now()&&gate.check().allowed){
        c.roundRect(390,bottom-61,820,52,14,'#253343');text(toast,800,bottom-26,22,null,'center')
    }
    c.scroll=false;return ui.image('MAIN_GFX',c)
 });
}});
