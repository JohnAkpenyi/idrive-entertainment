'use strict';
// Entertainment edition of MGU Browser, using its registered frontend protocol.
const bridge=require('./native_image_bridge');bridge.install();
const mgu=require('./kit/mgu'),record=require('./kit/record'),drive=require('./drive');
const Browser=require('./browser_client'),Dial=require('./browser_controller'),Audio=require('./browser_vehicle_audio');
const shutdown=require('./browser_shutdown'),Connection=require('./connection');
const URL=require('url').URL, zlib=require('zlib');
const navigation=require('./dial_navigation');
const playbackStatus=require('./playback');
const sessions=require('./sessions');
const crunchyroll=require('./crunchyroll');
const services=[
 ['Movies','movie','#090a0d'],
 ['TV Shows','tv','#090a0d'],
 ['Sports','sports','#090a0d'],
 ['Crunchyroll','https://www.crunchyroll.com/','#362014',['www.crunchyroll.com','crunchyroll.com','sso.crunchyroll.com']],
 ['YouTube','https://m.youtube.com/','#23242b',['youtube.com','www.youtube.com','m.youtube.com','consent.youtube.com','accounts.google.com','accounts.youtube.com','consent.google.com','myaccount.google.com']],
 ['Netflix','https://www.netflix.com/gb/','#201118',['netflix.com','www.netflix.com']],
 ['Prime Video','https://www.primevideo.com/','#0b375e',['www.primevideo.com','primevideo.com','www.amazon.com','www.amazon.co.uk','amazon.co.uk','amazon.com']],
 ['Disney+','https://www.disneyplus.com/en-gb','#073944',['www.disneyplus.com','disneyplus.com','login.disney.com','my.disney.com','auth.disney.com']]
];
mgu.run({async start(ctx){
 const ui=ctx.ui, display=ctx.display;
 require('./browser_layout')(display);
 const pacing=new (require('./frame_pacing'))();
 const uploadPending=()=>{
    const socket=display.gpu&&display.gpu.sock;
    return !!(socket&&(socket.writableLength||socket.bufferSize))
 };
 const monitor=drive.monitor(ctx),gate=monitor.gate,browser=new Browser({gate,uploadPending}),net=new Connection(browser);
 const vault=require('./access')(ctx.dataDir);
 let cursor=null,holding=false,preferredTool='';
 let direct=null,localTab='',popup='',failure='',closingTimer=null,startupTimer=null;
 let watching=false,resizeAfter=0,lastProgress=0;
 const autoplay=require('./autoplay')(()=>browser.mediaAction('play'),
    ()=>watching&&screen==='web'&&!remote&&!popup&&!failure&&gate.check().allowed);
 const library=require('./library')(ctx.dataDir,vault,()=>gate.check().allowed,home,active=>{
    if(direct)return;
    pacing.reset();watching=active;lastProgress=0;if(active)autoplay.start();else autoplay.stop();
 },openPlayer);
 require('./marks').forEach((v,i)=>record.setImage(800+i,420,218,zlib.inflateSync(Buffer.from(v,'base64'))));
 let wifiReturn=3,dialog=null,backdrop=false;
 let playback='',probeTimer=null,probeId=0;
 let help=false,verifying=false,codeReady=false;
 let ready=false,overall=false,screen='apps',which=0,index=0,targets=[],lastRefresh=0,frame=null,viewport='',session=0,localURL='',remote=false;
 let toast='',until=0,keyboard=null,draft='',caps=false,symbols=false,ssid='',offset=0;
 let media={},mediaFocus=1,showUntil=0,toolbar=false,scrollPoint=null,area=null,canBack=false;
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
 function mode(name,i){help=verifying=false;preferredTool='';cursor=null;dialog=null;screen=name;index=i||0;targets=[];keyboard=null;draft='';toolbar=false;scrollPoint=null;area=null;ctx.display.focusKey=null}
 function release(){return sound.stop()}
 function reset(){
    clearTimeout(probeTimer);probeId++;playback='';
    clearTimeout(startupTimer);clearTimeout(closingTimer);direct=null;localTab=popup=failure='';
    pacing.reset();++session;watching=false;autoplay.stop();library.close();frame=null;localURL='';viewport='';media={};canBack=false;release();
    editing=false;mode('apps',which);dial.reset()
 }
 function home(){
    const running=screen==='web'||browser.child;
    reset();if(running)return safe(()=>browser.stop('Closed'))
 }
 function showAccess(kind){
    const from=screen,focus=index;
    mode('access');toast='';
    dialog={from,focus,kind:vault.personal?'code':kind,error:'',caps:false}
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
            dialog.error=kind==='code'?'Check your setup code.':kind==='cinema'?'Enter all 32 characters.':'Enter 16 to 160 characters.';
            return
        }
    }catch(e){dialog.error='Could not save. Try again.';return}
    library.clear();closeAccess();
    if(from==='apps')return launch(which);
    note('Saved on this head unit')
 }
 function back(){
    if(help){closeHelp();return}
    if(cursor){cursor=null;return}
    if(dialog){closeAccess();return}
    if(keyboard){draft='';keyboard=null;index=0;targets=[];return}
    if(screen==='web'){
        if(media.fullscreen)return safe(()=>browser.mediaAction('exit'));
        if(direct)return leavePlayer('back');
        if(!remote&&library.send('back'))return;
        if(remote&&canBack)return safe(()=>browser.back());
        home()
    }else if(screen==='scan')mode('wifi');
    else if(screen==='apps')safe(()=>ui.close('MAIN'));
    else mode('apps',which)
 }
 function typeField(kind,value){
    cursor=null;toolbar=false;keyboard=kind;caps=false;symbols=false;index=0;targets=[];draft=value||''
 }
 async function submit(){
    const purpose=keyboard,str=draft;draft='';keyboard=null;index=0;targets=[];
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
 async function launch(i){
    which=i;
    if(!gate.check().allowed)return;
    const item=services[i],key=item[1]==='sports'?'sports':'cinema';
    if(!item[3]&&!vault.configured(key)){showAccess(key);return}
    if(!ready){note(require('./browser_service_status').explain()||'Check the Browser runtime in the Store');return}
    if(net.pending||(net.internet===false&&net.status.connected===false)){openNetwork();return}
    const seq=++session;
    mode('web');failure='';remote=!!item[3];frame=null;media={};viewport='';canBack=false;
    try{
        const url=remote?item[1]:await library.open(item[1]);
        if(seq!==session||!gate.check().allowed)return;
        localURL=remote?'':url;
        await browser.setLocale('en-GB');await browser.request('contentBlocking',{enabled:true});
        if(seq!==session||!gate.check().allowed)return;
        const active=()=>session===seq&&screen==='web'&&gate.check().allowed;
        const warning=remote?await sessions.prepare(browser,active):'';
        if(!active())return;
        // "restore" controls previously open tabs. The runtime restores the
        // encrypted browser profile independently before the selected URL.
        await browser.start(url,{restore:false});
        if(active()){if(warning)note(warning);queueProbe()}
    }catch(e){if(session===seq){home();note('Could not open this service. Check Wi-Fi or retry.')}}
 }
 function startPlayer(item){
    clearTimeout(startupTimer);autoplay.start();
    startupTimer=setTimeout(()=>{
        if(item===direct&&!item.leaving&&!popup&&gate.check().allowed)
            note('If the video has stalled, select Reload or Change.')
    },18000)
 }
 function resetView(){
    pacing.reset();
    clearTimeout(startupTimer);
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
        await browser.navigate(page.url);
        return true
    }catch(e){
        if(item===direct){
            if(item.id)leavePlayer('failed');
            else{direct=null;resetView();if(localTab)safe(()=>browser.selectTab(localTab))}
        }
        return false
    }
 }
 function finishPlayer(item){
    if(item!==direct)return;
    clearTimeout(closingTimer);direct=null;resetView();
    if(!library.send(item.leaving||'failed')){home();note('Connection lost. Open the app again.')}
 }
 function closePlayer(item){
    if(!item.id||item.closing)return;
    item.closing=true;
    browser.closeTab(item.id).catch(()=>{if(direct===item){home();note('Player closed. Choose a different stream.')}})
 }
 function leavePlayer(action){
    const item=direct;if(!item||item.leaving)return;
    item.leaving=action;resetView();closePlayer(item);
    closingTimer=setTimeout(()=>{if(direct===item){home();note('Player did not respond. Open the app again.')}},5500)
 }
 function needsDRM(){return screen==='web'&&remote&&['Netflix','Prime Video','Disney+','Crunchyroll'].includes(services[which][0])}
 function animePage(){return screen==='web'&&remote&&services[which][0]==='Crunchyroll'}
 function openHelp(){
    if(!animePage()||popup||failure||media.fullscreen)return;
    if(!codeReady){
        const code=crunchyroll.phoneCode();
        record.setImage(810,code.size,code.size,code.rgba);codeReady=true
    }
    browser.cancelController();cursor=scrollPoint=null;toast='';targets=[];preferredTool='';
    help=toolbar=true;index=0
 }
 function closeHelp(){
    help=toolbar=false;targets=[];index=0;preferredTool='';scrollPoint=null
 }
 function queueProbe(manual,immediate){
    if(!needsDRM())return;
    clearTimeout(probeTimer);
    const id=++probeId;
    probeTimer=setTimeout(async()=>{
       if(id!==probeId||!needsDRM()||!gate.check().allowed)return;
       let caps=null;
       try{caps=await browser.request('mediaCapabilities')}catch(e){}
       if(id!==probeId||!needsDRM()||!gate.check().allowed)return;
       playback=playbackStatus(caps);
       if(manual)note(playback);
    },manual||immediate?0:1800)
 }
 function checkURL(url){
    if(screen!=='web'||popup||!url||url==='about:blank')return;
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
 browser.on('ready',()=>{ready=true;lastRefresh=0});
 browser.on('fault',()=>{
    if(screen!=='web'||popup)return;
    if(direct){leavePlayer('failed');return}
    if(!browser.child){home();note('Browser stopped. Open the app again.');return}
    if(help)closeHelp();
    autoplay.stop();failure='Page unavailable. Check Wi-Fi or try again.';frame=null;toolbar=true;index=0;release()
 });
 browser.on('blocked',()=>{if(!browser.channel)ready=false;if(screen==='web')reset()});
 browser.on('network',s=>{if(!net.pending&&s&&typeof s.https==='boolean')net.internet=s.https});
 browser.on('navigation',url=>{cursor=null;verifying=false;checkURL(url);if(!popup&&needsDRM())queueProbe()});
 browser.on('navigationState',s=>{
    canBack=!!s.canBack;checkURL(s.url);
    if(!popup&&animePage())verifying=crunchyroll.verification(s.title)
 });
 browser.on('tabSelected',t=>{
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
    checkURL(t.url)
 });
 browser.on('dialog',d=>{if(d&&d.id)safe(()=>browser.request('dialogReply',{dialogId:d.id,accept:d.type==='beforeunload'&&!!(popup||(direct&&direct.leaving))}))});
 let loop,missedFrame=false;
 browser.on('frame',f=>{
    if(screen!=='web'||popup||failure||(direct&&(!direct.started||direct.leaving))||!gate.check().allowed){missedFrame=true;return}
    // Differences are relative to the last browser frame. A suppressed
    // popup or a new view needs a full refresh before cropping again.
    const dirty=frame&&!missedFrame?f.dirty:null;
    missedFrame=false;frame=f;record.setImage(700,f.width,f.height,f.rgba);bridge.markDirty(700,dirty);
    const playing=media.playing&&!media.paused&&(watching||media.playerMode||media.fullscreen);
    const gpu=display.active('MAIN')&&display.gpu;
    if(pacing.arrive(Date.now(),playing,gpu,display.tickT)&&loop)loop.kick()
 });
 let editing=false;
 browser.on('input',info=>{
    if(!remote||popup||help)return;
    if(screen==='web'&&info.editable&&!editing&&!keyboard){typeField('web');masked=!!info.password}
    editing=!!info.editable;
 });
 let masked=false;
 browser.on('media',s=>{
    if(screen!=='web'||popup||failure||(direct&&(!direct.started||direct.leaving)))return;
    if(!!media.fullscreen!==!!s.fullscreen){if(help)closeHelp();toolbar=false;cursor=null;index=0;viewport='';showUntil=Date.now()+3100;mediaFocus=1}
    const pausedNow=s.paused&&!media.paused;
    media=s;
    if(direct&&s.playing&&s.currentTime>0)clearTimeout(startupTimer);
    autoplay.media(s);
    if(!remote&&watching&&services[which][1]!=='sports'&&Number.isFinite(s.currentTime)&&Number.isFinite(s.duration)&&s.duration>0&&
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
 function toolbarFocus(key){
    toolbar=true;browser.cancelController();
    const pos=targets.findIndex(t=>t.key===key);
    preferredTool=pos<0?key:'';
    index=Math.max(0,pos);focus(0)
 }
 function startPointer(){
    if(!frame||!area){note('Wait for the page to load.');return}
    cursor={x:area.w/2,y:area.h/2};toolbar=false;browser.cancelController();
    note('Turn to move across. Tilt up or down. Press to click.')
 }
 function control(a,d){
    if(!gate.check().allowed||popup)return;
    if(a==='press')autoplay.stop();
    if(help){
        if(a==='left')return closeHelp();
        if(a==='press')return press();
        return focus(a==='rotate'?d:a==='up'?-1:1)
    }
    if(cursor&&area&&frame&&!keyboard){
        if(a==='left'||a==='right'){cursor=null;return}
        if(a==='press'){
            const size=browser.viewport||frame,x=cursor.x*size.width/area.w,y=cursor.y*size.height/area.h;
            cursor=null;return safe(()=>browser.tap(x,y))
        }
        cursor=navigation.move(cursor,a,d,area);return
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
        if(a==='press')safe(()=>browser.mediaAction(actions[mediaFocus]));
        if(a==='left'||a==='right')safe(()=>browser.mediaAction(a==='left'?'back':'forward'));
        if(a==='down')safe(()=>browser.mediaAction('exit'));
        return
    }
    if(a==='left')return back();
    if(failure){toolbarFocus('retry');return}
    if(a==='right'){
        if(!remote&&!direct&&!watching&&services[which][1]!=='sports'&&library.send('shortcut'))return;
        return toolbarFocus(direct?'streams':remote?'pointer':'toggle')
    }
    if(direct){
        if(direct.leaving||!direct.started)return;
        if(a==='press')return safe(()=>browser.mediaAction('toggle'));
        if(a==='up')return leavePlayer('streams');
        if(a==='down')return safe(()=>browser.mediaAction('fullscreen'));
        toolbarFocus('play-toggle');return focus(d)
    }
    if(!remote&&!direct&&library.send(a==='rotate'?d:a))return;
    safe(()=>a==='rotate'?browser.focusPage(d):a==='press'?browser.pressPage():browser.scroll(a==='up'?-220:220))
 }
 const dial=new Dial({focus:d=>control('rotate',d),press:()=>control('press'),toolbar:()=>control('left'),keyboard:()=>control('right'),scroll:d=>control(d<0?'up':'down')});
 function feed(v){if(!gate.check().allowed){dial.reset();return false}dial.feed(v);return true}
 ctx.controller.onInput(feed);bridge.setControllerHandler(feed);
 const oldTouch=display._touch.bind(display);
 display._touch=function(phase,x,y){
    if(!gate.check().allowed||popup)return;
    if(phase===1){cursor=null;autoplay.stop()}
    if(screen==='web'&&!help&&!keyboard&&area&&frame&&y>=area.y&&!(media.fullscreen&&showUntil>Date.now()&&y>area.h-95)){
        const size=browser.viewport||frame,px=x*size.width/area.w,py=(y-area.y)*size.height/area.h;
        if(phase===1){scrollPoint={x:px,y:py,moved:false};toolbar=false}
        else if(phase===2&&scrollPoint){
            const dx=scrollPoint.x-px,dy=scrollPoint.y-py;
            if(scrollPoint.moved||Math.abs(dx)+Math.abs(dy)>10){
                scrollPoint={x:px,y:py,moved:true};safe(()=>browser.scroll(dy,{x:px,y:py,deltaX:dx}))
            }
        }else if(phase===3&&scrollPoint){
            if(!scrollPoint.moved)safe(()=>browser.tap(px,py));scrollPoint=null;
            if(media.fullscreen)showUntil=Date.now()+3000
        }
        return
    }
    return oldTouch(phase,x,y)
 };
 // If the renderer cannot grab the knob, the HMI still exposes
 // these actions in its own button bar. They use the same guarded path.
 const fallback={BTN_PREVIOUS:['rotate',-1],BTN_SELECT:['press'],BTN_NEXT:['rotate',1],BTN_UP:['up'],BTN_DOWN:['down'],BTN_TOOLS:['right']};
 for(const id of Object.keys(fallback))ui.onClick(id,()=>control(...fallback[id]));
 for(const id of Object.keys(fallback).concat(['BTN_OPEN','BTN_BACK','BTN_STOP']))ctx.hideButton(id);
 ui.onClick('BTN_OPEN',home);ui.onClick('BTN_BACK',back);ui.onClick('BTN_STOP',()=>{home();ui.close('MAIN')});
 function tick(){
    const ok=monitor.tick();
    const want=navigation.wantsDial(display,ok);
    if(want!==holding){holding=want;dial.reset();ctx.controller.grab(want)}
    if(!ok&&overall){reset();draft='';net.list=[];ssid='';toast='';editing=false}
    overall=ok;
    if(ok&&ready&&screen!=='web'&&!keyboard&&!dialog&&!net.busy&&Date.now()-lastRefresh>(net.pending?2500:screen==='wifi'?8000:25000)){
       lastRefresh=Date.now();safe(()=>net.refresh(false))
    }
 }
 ui.onVisible(tick);if(ui.onFocus)ui.onFocus(tick);setInterval(tick,150);tick();
 shutdown.register(()=>{if(holding)ctx.controller.grab(false);library.close();return release().then(()=>browser.stop('Closed'))});
 process.once('exit',()=>browser.destroy());
 let c,bottom;
 function text(label,x,y,size,colour,align){c.text(String(label),x,y,size,colour||'#f4f5fa',{align:align||'left'})}
 function button(x,y,w,h,label,run,key,colour){
    c.roundRect(x,y,w,h,13,colour||'#20242c');
    if(label)text(label,x+w/2,y+h/2+8,22,'#f6f7fa','center');
    if(backdrop)return;
    const currentDialog=dialog,at=targets.length;
    const activate=()=>{if(currentDialog!==dialog||!gate.check().allowed)return;index=at;return run()};
    targets.push({x,y,w,h,key,run:activate});
    c.target(x,y,w,h,()=>safe(activate),key)
 }
 function header(title){text(title,54,65,34);button(1320,22,220,58,'Back',back,'back')}
 function launchpad(){
    text('Entertainment',64,71,36);
    text('Turn to move    ·    Press to select    ·    Tilt up for Wi-Fi',800,64,21,'#b2bdcc','center');
    const w=350,h=182,gap=24,top=106;
    services.forEach((s,i)=>{
       const x=64+(i%4)*(w+gap),y=top+Math.floor(i/4)*(h+gap);
       button(x,y,w,h,'',()=>launch(i),'app'+i,'#090a0d');
       c.image(800+i,x,y,w,h)
    });
    text(net.pending?'Connecting…':net.internet?'Online':net.internet===false?'Offline':'',1333,62,22,net.internet?'#82e2c6':'#acb1bb','right');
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
    text(s.ssid?(s.connected?'Network · ':'Saved · ')+s.ssid.slice(0,32):'Use your iPhone Personal Hotspot or another Wi-Fi network.',62,196,23,'#b2bac6');
    button(60,246,344,72,'Choose network',scan,'scan','#175247');
    button(428,246,344,72,'Reconnect saved',()=>net.run('reconnect'),'reconnect');
    button(796,246,344,72,'Enter network',()=>typeField('ssid',''),'ssid');
    button(1164,246,366,72,'Check internet',()=>net.refresh(true),'probe');
    text('Choose a secured Wi-Fi network or enter its name manually.',62,389,22,'#acb1bb');
    text('For open networks and saved passwords, use MGU Store > Settings > Wi-Fi.',62,426,21,'#acb1bb');
    button(1190,bottom-78,340,58,'Library access',()=>showAccess(null),'access')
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
        const choose=key=>{dialog=Object.assign({},dialog,{kind:key});index=0;targets=[]};
        button(373,y+135,358,68,'Movies and TV Shows',()=>choose('cinema'),'chooseMovies','#175247');
        button(749,y+135,248,68,'Sports',()=>choose('sports'),'chooseSports','#175247');
        button(1015,y+135,210,68,'Cancel',back,'dismiss');
        return
    }
    const code=kind==='code',cinema=kind==='cinema';
    const rows=code?['ABCDEFGH','JKLMNPQR','STUVWXYZ','23456789']:cinema?['01234567','89abcdef']:['1234567890','qwertyuiop','asdfghjkl_','zxcvbnm-'];
    const max=code?18:cinema?32:160;
    const h=cinema?376:478,y=(bottom-h)/2,x=cinema?302:202,w=1600-2*x;
    c.roundRect(x,y,w,h,25,'#171b24');
    c.strokeRoundRect(x,y,w,h,25,1.5,'#333c4b');
    const left=x+32,inner=w-64,right=left+inner;
    text(code?'Personal setup':cinema?'Movies and TV Shows':'Sports',left,y+48,32);
    const hint=code?'Enter your setup code to unlock all three apps.':cinema?'Enter your TMDB v3 API key.':'Enter your Sports API key.';
    text(dialog.error||hint,left,y+86,22,dialog.error?'#ffb499':'#b8c4d4');
    const field=cinema?400:505;
    c.roundRect(right-field,y+24,field,65,13,'#0b0e15');
    text(draft?'*'.repeat(Math.min(draft.length,32)):code?'Setup code':cinema?'TMDB API key':'Sports API key',right-field+18,y+65,22,draft?'#e7eef9':'#8997ab');
    text(String(draft.length)+(code||cinema?' / '+max:''),right-16,y+65,20,'#9bd2ff','right');
    const gap=10,step=(inner+gap)/rows[0].length;
    rows.forEach((line,r)=>line.split('').forEach((l,i)=>{
        const ch=dialog.caps?l.toUpperCase():l;
        const input=()=>{if(draft.length<max){draft+=ch;dialog.error='';if(draft.length===max)index=targets.length-1}};
        button(left+i*step,y+112+r*(cinema?86:66),step-gap,cinema?72:56,ch,input,'access-'+r+'-'+i,'#292f3b')
    }));
    const actions=[['Cancel',back],['Delete',()=>{draft=draft.slice(0,-1);dialog.error=''}]];
    if(!cinema&&!code)actions.splice(1,0,[dialog.caps?'abc':'ABC',()=>{dialog.caps=!dialog.caps}]);
    actions.push([dialog.from==='apps'?'Save and open':'Save',saveAccess]);
    const size=(inner+gap)/actions.length;
    actions.forEach(([label,run],i)=>button(left+i*size,y+h-88,size-gap,60,label,run,'action-'+i,i===actions.length-1?'#146654':'#252c38'))
 }
 function keys(){
    const titles={web:'Enter text',password:'Wi-Fi password',ssid:'Network name'};
    text(keyboard==='password'?'Join '+ssid.slice(0,21):titles[keyboard],60,55,27);
    const secret=keyboard==='web'?masked:keyboard!=='ssid';
    text(secret?'*'.repeat(Math.min(draft.length,34)):draft.slice(-32),515,55,25,'#96ebd2');
    text('Tilt right for Done',1530,55,22,'#b2bdcc','right');
    const lines=symbols?['!@#$%^&*()','-_=+[]{}|~',':;/?<>.,\x27"', '\\`']:['1234567890','qwertyuiop','asdfghjkl','zxcvbnm.-_'];
    lines.forEach((line,r)=>line.split('').forEach((l,i)=>{
        const ch=caps?l.toUpperCase():l;
        button(64+i*148,86+r*78,135,64,ch,()=>{if(draft.length<160)draft+=ch},'k'+r+'-'+i)
    }));
    const row=[['Cancel',back],[caps?'abc':'ABC',()=>{caps=!caps}], [symbols?'Letters':'#+=',()=>{symbols=!symbols;index=0}],['Space',()=>{if(draft.length<160)draft+=' '}],['Delete',()=>{draft=draft.slice(0,-1)}],['Done',submit]];
    row.forEach((b,i)=>button(64+i*247,404,233,68,b[0],b[1],'fn'+i,i===5?'#175247':null))
 }
 function showHelp(){
    text('Crunchyroll',64,75,40);
    text('Website verification',64,152,29,'#93ebd4');
    text('Wait for the check to finish. If a box appears, use Pointer to select it.',64,199,24);
    text('If the check keeps repeating, reload once or try another Wi-Fi network.',64,239,24,'#bcc5cf');
    text('Protected video',64,310,29,'#93ebd4');
    text(crunchyroll.videoAdvice(playback),64,357,24);
    c.image(810,1190,46,296,296);
    text('Open on your phone',1338,384,26,null,'center');
    text('crunchyroll.com',1338,418,21,'#bcc5cf','center');
    button(64,418,206,66,'Back',closeHelp,'help-back');
    button(288,418,206,66,'Pointer',()=>{closeHelp();startPointer()},'help-pointer');
    button(512,418,206,66,'Reload',()=>{
        closeHelp();verifying=false;return browser.reload()
    },'help-reload');
    button(736,418,260,66,'Check video',()=>{playback='';queueProbe(false,true)},'help-probe')
 }
 function player(){
    const full=media.fullscreen&&!failure,top=full||(!direct&&!remote&&!toolbar&&frame)?0:68;
    area={x:0,y:top,w:1600,h:bottom-top};
    if(failure){
        text(failure,800,230,30,null,'center');
        button(636,274,328,68,'Retry',async()=>{const i=which,seq=session+1;await home();if(seq===session&&screen==='apps')return launch(i)},'retry','#175247')
    }else if(frame)c.image(700,0,top,1600,bottom-top);
    else text('Opening '+services[which][0]+'…',800,bottom/2,27,'#c3c9d5','center');
    if(top){
       button(16,7,137,52,'Back',back,'web-back');
       button(170,7,137,52,'Apps',home,'web-home');
       if(direct){
           button(330,7,237,52,'Stream '+direct.page.number+'  ·  Change',()=>leavePlayer('streams'),'streams','#174b45');
           button(592,7,224,52,'Play / Pause',()=>browser.mediaAction('toggle'),'play-toggle');
           button(838,7,167,52,'Reload',()=>{if(direct&&direct.started&&!direct.leaving){startPlayer(direct);return browser.reload()}},'retry-player')
       }else if(needsDRM()){
           button(323,7,158,52,'Pointer',startPointer,'pointer');
           if(animePage()){
               button(499,7,125,52,'Sign in',()=>browser.navigate('https://www.crunchyroll.com/login'),'sign-in');
               const label=verifying?'Verification help':playbackStatus.label(playback)==='Widevine missing'?'Widevine missing · Help':'Video help';
               button(638,7,373,52,label,openHelp,'video-help',verifying?'#175247':null)
           }else button(509,7,502,52,playbackStatus.label(playback),()=>queueProbe(true),'capabilities')
       }else if(remote){
           text(services[which][0],355,44,23);
           button(759,7,240,52,'Pointer',startPointer,'pointer')
       }
       else button(390,7,260,52,'Return to page',()=>{toolbar=false;index=0},'return-page');
       button(1027,7,direct?345:153,52,media.muted?'Unmute':sound.reason?'Retry audio':'Audio',()=>media.muted?browser.mediaAction('unmute'):sound.retry(),'audio',sound.reason?'#175247':null);
       if(remote)button(1193,7,179,52,'Keyboard',()=>{masked=true;typeField('web')},'keyboard');
       else if(!direct)button(1193,7,179,52,'Play / Pause',()=>browser.mediaAction('toggle'),'toggle');
       button(1390,7,186,52,'Full screen',()=>browser.mediaAction('fullscreen'),'full')
    }
    if(cursor&&frame&&!full){
        const x=cursor.x,y=top+cursor.y;
        c.circle(x,y,13,'#090a0d');c.circle(x,y,10,'#93ebd4');c.circle(x,y,5,'#090a0d')
    }
    if(full&&showUntil>Date.now()){
        ['-10s','Play / Pause','+10s','Mute','Exit'].forEach((t,i)=>button(270+i*215,bottom-85,198,62,t,()=>browser.mediaAction(actions[i]),'media'+i,mediaFocus===i?'#175247':null))
    }
    const w=remote||watching||full?pacing.width:1280;
    const h=Math.max(200,Math.min(720,Math.round(area.h*w/area.w)));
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
    pacing.draw();
    c=ctx.canvas(1600,520).clear('#090a0d');bottom=520+(c.extra||0);targets=[];
    if(!gate.check().allowed){
        text('Entertainment',64,70,36);
        text('Available when parked',800,235,38,null,'center');
        text('Waiting for Park and zero speed',800,296,24,'#b3bac5','center')
    }else if(help)showHelp();
    else if(keyboard)keys();
    else if(screen==='apps')launchpad();
    else if(screen==='wifi')wifi();
    else if(screen==='scan')scanList();
    else if(screen==='access')access();
    else player();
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
