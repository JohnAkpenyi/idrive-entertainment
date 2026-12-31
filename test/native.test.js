'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const EventEmitter=require('node:events');
const dir='../apps/mgu_browser/';
const Native=require(dir+'native_youtube');
const Surface=require(dir+'native_surface');
const id='example-123';
function setup(){
    const wire=new EventEmitter(),commands=[],calls=[],images=[];
    let allowed=true,now=0,picture=true;
    wire.setEncoding=()=>{};
    wire.write=s=>commands.push(JSON.parse(s));
    wire.end=s=>{wire.write(s);wire.emit('close')};
    const ui={allowed:()=>allowed,browser:(...a)=>calls.push(a),drop:()=>{},begin:()=>{},fail:()=>{},
        progress:()=>{},focus:()=>{},note:()=>{},first:()=>6,home:()=>{},sync:()=>picture,
        image:(...a)=>images.push(a)};
    const p=new Native(ui,()=>wire,()=>now);
    p.open();wire.emit('connect');
    function send(ev,m){wire.emit('data',JSON.stringify({ev,...m})+'\n')}
    return {p,wire,commands,calls,images,send,ready:()=>send('hello',{service:'0.5.16'}),
        background:ms=>{now+=ms;p.backgroundTick()},wait:ms=>{now+=ms;p.tick()},park:x=>{allowed=x;p.tick()},video:x=>{picture=x;p.tick()}}
}
test('startup faults stay in the native view until the user requests the browser',()=>{
    for(const [mode,message] of [['timeout',/timed out/],['error',/disconnected/],['clock',/date and time/],['version',/Incompatible/]]){
        const {p,wire,wait,calls,send}=setup();
        if(mode==='timeout')wait(7100);
        else if(mode==='error')wire.emit('error',new Error('no socket'));
        else send('hello',{service:mode==='version'?'old':'0.5.16',clock:mode==='clock'?'bad':null});
        wire.emit('close');wait(4000);assert.equal(p.view,'lost');assert.match(p.error,message);assert.deepEqual(calls,[]);
        const actions={};
        require(dir+'native_youtube_ui')(p,{},520,(x,y,w,h,label,action)=>{actions[label]=action},()=>{});
        assert.equal(typeof actions['Retry native'],'function');
        actions['Open browser']();assert.deepEqual(calls,[['','']])
    }
});
test('late service readiness, display recovery and manual retry stay native',()=>{
    const {p,wait,ready,calls,commands}=setup();
    wait(4300);ready();assert.equal(p.view,'list');
    assert.equal(commands[0].app,require(dir+'app.json').version);
    p.ui.displayReady=()=>false;p.open();wait(4100);assert.equal(p.view,'lost');assert.match(p.error,/display/);
    const actions={};
    require(dir+'native_youtube_ui')(p,{},520,(x,y,w,h,label,action)=>{actions[label]=action},()=>{});
    actions['Retry native']();wait(1000);assert.equal(p.wait,'display');
    p.ui.displayReady=()=>true;wait(1000);ready();assert.equal(p.view,'list');
    assert.deepEqual(calls,[])
});
test('socket startup errors retry twice, name the cause and stop on exit',()=>{
    for(const [code,why] of [['EACCES',/Access denied/],['ENOENT',/missing/],['ECONNREFUSED',/stopped/]]){
        const {p,wait,calls,park}=setup();let tries=0;
        p.connect=()=>{tries++;throw Object.assign(new Error('private path'),{code})};
        p.open();wait(750);wait(1500);wait(8000);assert.equal(tries,3);assert.match(p.error,why);
        assert.equal(p.view,'lost');assert.deepEqual(calls,[]);
        p.open();park(false);wait(5000);assert.equal(tries,4);
    }
});
test('transient socket failure recovers without a browser request',()=>{
    const {p,wire,wait,ready,calls}=setup();
    wire.emit('error',{code:'ECONNREFUSED'});assert.equal(p.wait,'retry');
    wait(751);ready();assert.equal(p.view,'list');assert.deepEqual(calls,[]);
});
test('search ignores late messages and only fetches visible thumbnails',()=>{
    const {p,wire,commands,images,ready,send}=setup();ready();
    assert.equal(commands[0].lang,'en');
    p.browse('search','old');p.browse('search','new');
    send('results',{q:'old',items:[{id}]});assert.equal(p.items.length,0);
    const items=Array.from({length:7},(_,i)=>({id:'abcdefghij'+i}));
    const line=JSON.stringify({ev:'results',q:'new',items:[{id:'oops'},...items]})+'\n';
    wire.emit('data',line.slice(0,10));wire.emit('data',line.slice(10));
    assert.equal(p.items.length,7);assert.equal(commands.filter(x=>x.cmd==='thumb').length,4);
    const thumb={id:items[0].id,w:160,h:90,rgba:Buffer.alloc(160*90*4).toString('base64')};
    send('thumb',{...thumb,w:300});assert.equal(images.length,0);
    send('thumb',thumb);assert.equal(images.length,1);p.page=1;p.load();
    send('thumb',thumb);assert.equal(images.length,1)
});
test('device sign-in, account feed, confirmation before signing out',()=>{
    const {p,ready,send,commands}=setup();ready();p.login();
    send('auth',{state:'code',code:'AAAA BBBB',url:'https://lookalike.invalid/device',expires:80});
    assert.equal(p.verification,'https://www.google.com/device');
    send('auth',{state:'signed_in'});assert.equal(p.code,'');
    assert.deepEqual(commands.at(-1),{cmd:'feed',which:'home'});
    send('feed',{which:'home',items:[{id}]});assert.equal(p.items[0].id,id);
    p.login();assert.equal(p.view,'confirm');p.signOut();send('auth',{state:'signed_out'});
    assert.equal(p.signed,false);assert.equal(p.view,'list')
});
test('resume in milliseconds, pause, dial seek, resume and close on loss of parking',()=>{
    const {p,ready,send,commands,park,calls,wait}=setup();ready();
    send('positions',{items:[{id,ms:30000,total:120000}]});p.play({id});
    assert.deepEqual(commands.at(-1),{cmd:'play',id,quality:720,at:30000});
    send('state',{state:'playing',id});send('time',{elapsed:30200,total:120000});
    wait(100);p.toggle();assert.equal(commands.at(-1).cmd,'pause');
    send('state',{id,state:'paused'});wait(50000);assert.equal(p.view,'player');
    p.seek(1);p.seek(1);assert.equal(p.elapsed,50200);wait(300);assert.equal(commands.at(-1).ms,50200);p.toggle();assert.equal(commands.at(-1).cmd,'resume');
    park(false);assert.equal(commands.at(-1).cmd,'stop');assert.equal(p.socket,null);
    send('state',{state:'playing',id});wait(50000);assert.equal(calls.length,0)
});
test('audio clock without video cannot count as a successful start',()=>{
    const {p,ready,send,video,wait,calls,commands}=setup();ready();video(false);
    p.play({id});send('state',{state:'playing',id});send('time',{elapsed:1050,total:20000});
    wait(23000);assert.equal(p.view,'recover');assert.equal(commands.at(-1).cmd,'stop');
    p.fallback();assert.deepEqual(calls,[[id,'']])
});
test('connection loss retains the selected video for browser handoff',()=>{
    const {p,wire,ready,calls}=setup();ready();p.play({id});wire.emit('close');
    assert.equal(p.view,'lost');p.fallback();assert.equal(calls[0][0],id)
});
test('native video surface attaches once per inode, draws and drops on exit',()=>{
    let ino=1;const frames=[];
    const gpu={native:true,ready:true,sock:{},_write:b=>frames.push(b)};
    const s=Surface({gpu,active:()=>true},()=>({ino,isFile:()=>true}));
    s.sync();s.sync();assert.equal(frames.length,1);assert.equal(frames[0].readUInt32LE(),13);
    const u=new Uint32Array(7),c={n:0,u,f:new Float32Array(u.buffer),_grow:()=>{}};
    s.draw(c,520);assert.equal(c.n,7);assert.equal(c.f[4],520);
    assert.equal(require(dir+'native_image_bridge').convert(u)[0],19);
    ino++;s.sync();s.drop();s.drop();
    assert.deepEqual(frames.map(b=>b.readUInt32LE()),[13,14,13,14])
});
test('phone sign-in actually renders a QR matrix and readable device code',()=>{
    const labels=[];let cells=0;
    const render=require(dir+'native_youtube_ui');
    render({view:'login',verification:'https://www.google.com/device',code:'TEST DEMO'},
        {roundRect(){cells++}},520,()=>{},s=>labels.push(s));
    assert.ok(cells>150);assert.ok(labels.includes('TEST DEMO'));
    assert.ok(labels.some(text=>text.includes('google.com/device')))
});
test('native touch seeking clamps to the timeline and shares dial playback state',()=>{
 const {p,ready,send,commands,wait}=setup();ready();p.play({id});
 send('state',{id,state:'playing'});send('time',{elapsed:1000,total:120000});
 wait(3800);assert.equal(p.timelineVisible(),false);
 p.seekTo(65000);assert.equal(p.timelineVisible(),true);
 p.seekTo(400000);p.commitSeek();assert.deepEqual(commands.at(-1),{cmd:'seek',ms:119000});
 p.seek(-1);wait(300);assert.deepEqual(commands.at(-1),{cmd:'seek',ms:109000});
 p.seekTo(-300);p.commitSeek();assert.deepEqual(commands.at(-1),{cmd:'seek',ms:0});
 assert.equal(commands.filter(c=>c.cmd==='seek').length,3)
});
test('a progressing startup crosses the old cutoff and waits for a real decoded picture',()=>{
    const {p,send,commands,wait}=setup();
    send('hello',{service:'0.5.16',pictureAck:true});p.play({id});
    assert.equal(commands.at(-1).quality,720);
    wait(17000);send('state',{id,state:'preparing',pct:48});assert.match(p.loading(),/48%/);
    wait(7000);assert.equal(p.view,'player');
    send('audioStart',{id});assert.match(p.loading(),/Connecting audio/);
    send('state',{id,state:'playing'});send('time',{elapsed:1200,total:30000});
    send('picture',{id:'different01'});wait(300);assert.equal(p.picture,false);
    send('picture',{id});wait(300);assert(p.picture);assert.equal(p.wait,'');
    assert.equal(commands.filter(v=>v.cmd==='play').length,1)
});
test('a repeated status, stalled audio and slow progress all have bounded waits',()=>{
    for(const mode of ['stale','audio','progress']){
        const {p,ready,send,wait,calls}=setup();ready();p.play({id});
        if(mode==='audio')send('audioStart',{id});
        for(let i=0;i<40&&p.view==='player';i++){
            send('state',{id,state:'preparing',pct:mode==='progress'?i:1});wait(1000)
        }
        assert.equal(p.view,'recover');assert.match(p.error,mode==='audio'?/Audio connection/:/preparation/);
        assert.equal(p.now(),mode==='progress'?38000:22000);
        assert.equal(calls.length,0)
    }
});
test('a transient downgrade is per video, and retry at a lower quality preserves the resume point',()=>{
    const {p,ready,commands,send,wait}=setup();ready();
    send('positions',{items:[{id,ms:28000,total:60000}]});p.play({id});
    send('retry',{id,n:1,quality:480});
    assert.match(p.loading(),/480p/);assert.equal(p.quality,720);
    send('playError',{id,issue:'network'});send('state',{id,state:'error'});
    assert.match(p.error,/Connection interrupted/);
    for(const delay of [2000,4000,8000]){
        assert.equal(p.view,'recover');
        wait(delay);send('playError',{id,issue:'audio'})
    }
    assert.equal(p.view,'error');
    const actions={};
    require(dir+'native_youtube_ui')(p,{},520,(x,y,w,h,label,action)=>{actions[label]=action},()=>{});
    actions['Try 360p']();
    assert.deepEqual(commands.at(-1),{cmd:'play',id,at:28000,quality:360});
    p.back();p.play({id});assert.equal(commands.at(-1).quality,720)
});
test('the renderer receives the full available video region at each layout height',()=>{
    const gpu={native:true,ready:true,sock:{},_write:()=>{}};
    const s=Surface({gpu,active:()=>true},()=>({ino:1,isFile:()=>true}));s.sync();
    for(const h of [400,480,520,600,720]){
        const u=new Uint32Array(7),c={n:0,u,f:new Float32Array(u.buffer),_grow:()=>{}};
        s.draw(c,h);assert.deepEqual(Array.from(c.f.slice(1,5)),[0,0,1600,h]);
        assert.equal(c.u[0],19)
    }
});

const other='another-123',third='example-456';
function nextPlayer(){
    const set=setup();
    set.send('hello',{service:'0.5.16',watchNext:true,searchPages:true});
    set.p.play({id},480);
    set.send('state',{state:'playing',id});
    set.send('time',{elapsed:50100,total:60000});
    return set
}
test('watch next picks the first eligible suggestion, preserves quality and skips loops',()=>{
    const {send,p,commands,wait}=nextPlayer();
    send('time',{elapsed:59000,total:60000});
    assert.equal(commands.filter(c=>c.cmd==='related').length,1);
    send('related',{id:other,items:[{id:third}]});
    send('related',{id,items:[{id:'invalid'},{id},{id:third,live:true},{id:third,members:true},{id:other}]});
    send('state',{id,state:'ended'});send('state',{id,state:'ended'});
    assert.equal(p.view,'next');assert.equal(p.nextItem.id,other);
    wait(4999);assert.equal(commands.filter(c=>c.cmd==='play').length,1);
    wait(1);assert.deepEqual(commands.at(-1),{cmd:'play',id:other,quality:480,at:0});
    send('state',{id,state:'ended'});assert.equal(p.view,'player');
    send('state',{id:other,state:'playing'});send('state',{id:other,state:'ended'});
    send('related',{id:other,items:[{id},{id:other},{id:third}]});assert.equal(p.nextItem.id,third);
    p.playNext();wait(5000);assert.equal(p.id,third);assert.equal(commands.filter(c=>c.cmd==='play').length,3)
});
test('watch next cancels on Back, parking loss, pause, error or no recommendations',()=>{
    for(const reason of ['back','pause','lost','timeout','offline','none','error','cancel']){
        const {send,p,commands,wait,park}=nextPlayer();
        if(reason==='pause')send('state',{id,state:'paused'});
        if(reason==='error')send('playError',{id,issue:'unavailable'});
        if(reason==='back'){p.back();p.back()}
        if(reason!=='pause')send('state',{id,state:'ended'});
        if(reason!=='timeout')send('related',{id,items:reason==='none'?[]:reason==='offline'?undefined:[{id:other}]});
        if(reason==='lost')park(false);
        if(reason==='cancel'){
            const actions={};
            require(dir+'native_youtube_ui')(p,{},520,(x,y,w,h,label,action)=>{actions[label]=action},()=>{},null,null,()=>p.back());
            assert.equal(typeof actions['Play now'],'function');actions.Cancel();
        }
        wait(9000);
        send('related',{id,items:[{id:third}]});wait(6000);
        assert.equal(commands.filter(c=>c.cmd==='play').length,1,reason)
    }
});
test('older service never receives optional commands',()=>{
    const {send,p,commands,ready}=setup();ready();p.play({id});
    send('state',{state:'playing',id});send('time',{elapsed:5,total:20});
    send('state',{state:'ended',id});assert.equal(p.view,'list');
    assert(!commands.some(c=>c.cmd==='related'))
});
function searchPlayer(){
    const set=setup();set.send('hello',{service:'0.5.16',watchNext:true,searchPages:true});
    set.p.browse('search','cars');return set
}
const batch=(start,count)=>Array.from({length:count},(_,i)=>({id:String(i+start).padStart(11,'0')}));
test('search scrolls across batches once, deduplicates and keeps focus when waiting for more',()=>{
    const {send,p,commands}=searchPlayer();const row={q:'cars',request:p.request,more:true};
    let focus;p.ui.focus=i=>{focus=i};
    send('results',{...row,items:batch(0,8)});
    p.moveResults(9,'rotate',1);assert.equal(p.page,1);assert.equal(focus,6);
    p.moveResults(9,'rotate',1);p.moveResults(9,'rotate',1);
    assert.equal(commands.filter(c=>c.more).length,1);
    send('results',{...row,append:true,items:batch(7,10),more:false});
    assert.equal(p.page,2);assert.equal(p.items.length,17);
    assert.equal(p.visible()[0].id,batch(8,1)[0].id);
    p.moveResults(6,'rotate',-1);assert.equal(p.page,1);assert.equal(focus,9);
    p.moveResults(7,'down');assert.equal(p.page,2);assert.equal(focus,7);
    p.scroll(1);p.scroll(1);p.scroll(1);assert.equal(p.page,4);
    assert.equal(commands.filter(c=>c.more).length,1)
});
test('search retries on scroll, ignores replaced queries and keeps thumbnails bounded',()=>{
    const {send,p,commands,wait}=searchPlayer();const row={q:'cars',request:p.request,more:true};
    send('results',{...row,items:batch(0,4)});wait(15100);assert(p.retryMore);
    p.scroll(1);assert.equal(commands.filter(c=>c.more).length,2);
    p.browse('search','cars');
    send('results',{...row,append:true,items:batch(500,20)});assert.equal(p.items.length,0);
    row.request=p.request;
    send('results',{...row,items:batch(0,20)});
    let start=20;
    for(let i=0;i<100;i++){
        p.scroll(1);
        if(p.fetching){
            send('results',{...row,append:true,items:batch(start,20)});start+=20
        }
        assert.equal(p.visible()[0].id,batch(4*(i+1),1)[0].id);
        assert(Object.keys(p.thumbs).length<=4);assert(p.items.length<=200)
    }
    assert(p.base>0);assert.equal(p.items.length,200)
});

test('one automatic retry per failure with backoff, resume, lower quality and a firm limit',()=>{
    const {p,commands,send,wait,ready}=setup();ready();p.play({id});
    send('state',{id,state:'playing'});send('time',{elapsed:32500,total:120000});wait(1);
    const plays=()=>commands.filter(c=>c.cmd==='play');
    for(const [n,delay] of [2000,4000,8000].entries()){
        send('playError',{id,issue:'network'});send('state',{id,state:'error'});send('error',{msg:'network'});
        assert.equal(p.view,'recover');assert.match(p.recoveryLabel(),new RegExp((n+1)+' of 3'));
        wait(delay-1);assert.equal(plays().length,n+1);wait(1);
        assert.deepEqual(plays().at(-1),{cmd:'play',quality:[720,480,360][n],id,at:32500});
        send('state',{id,state:'playing'});send('time',{elapsed:0,total:120000})
    }
    send('playError',{id,issue:'startup'});wait(90000);assert.equal(p.view,'error');assert.equal(plays().length,4);
    p.back();p.play({id:other});assert.equal(plays().at(-1).quality,720);
    send('state',{id:other,state:'error'});assert.equal(p.replays,1)
});
test('a retry can recover from a missing picture or clock stall without losing the last visible position',()=>{
    const {p,commands,send,wait,video,ready}=setup();ready();
    send('positions',{items:[{id,ms:23000,total:120000}]});p.play({id});
    video(false);send('state',{id,state:'playing'});send('time',{elapsed:34000,total:120000});wait(23000);
    wait(2000);assert.equal(commands.at(-1).at,23000);video(true);
    send('state',{id,state:'playing'});send('time',{elapsed:42000,total:120000});wait(20);
    wait(20100);assert.equal(p.view,'recover');wait(4000);assert.equal(commands.at(-1).at,42000);
    send('state',{id,state:'playing'});send('time',{elapsed:45000,total:120000});wait(10);
    assert.equal(p.view,'player');assert.equal(p.wait,'')
});
test('automatic recovery respects cancel, pause, new selection, lost focus and permanent failures',()=>{
 for(const action of ['cancel','back','pause','paused','park','unavailable','other','close','disconnect']){
    const {p,wire,commands,send,wait,park,ready}=setup();ready();p.play({id});
    send('state',{state:'playing',id});
    if(action==='pause')p.toggle();
    if(action==='paused')send('state',{state:'paused',id});
    send('playError',{id,issue:action==='unavailable'?'unavailable':'audio'});
    if(action==='cancel'){
        const labels={};
        require(dir+'native_youtube_ui')(p,{},520,(x,y,w,h,label,fn)=>{labels[label]=fn},()=>{},null,null,()=>p.back());
        assert(!labels['Try again']);labels.Cancel()
    }
    if(action==='back')p.back();
    if(action==='park')park(false);
    if(action==='other')p.play({id:other});
    if(action==='close')p.close();
    if(action==='disconnect')wire.emit('close');
    wait(8500);assert.equal(commands.filter(m=>m.cmd==='play'&&m.id===id).length,1,action)
 }
});
test('suggestions share Up next data, render three thumbnails and keep the current video running',()=>{
 const {p,commands,send,wait,images}=nextPlayer();
 assert(p.sideOpen);
 send('related',{id:other,items:[{id:third}]});assert(!p.suggestions.length);
 const items=batch(1,7);send('related',{id,items:[{id},...items,items[1]]});wait(20);
 assert.equal(p.suggestions.length,7);assert.equal(p.nextItem.id,items[0].id);
 const count=cmd=>commands.filter(m=>m.cmd===cmd).length;
 assert.equal(count('play'),1);assert.equal(count('stop'),0);assert.equal(count('related'),1);assert.equal(count('thumb'),3);
 send('thumb',{id:items[0].id,w:160,h:90,rgba:Buffer.alloc(160*90*4).toString('base64')});
 assert.equal(images[0][0],4);
 const drawn=[],actions={},surface={draw:(c,h,w)=>drawn.push(w)};
 const draw=()=>require(dir+'native_youtube_ui')(p,{roundRect(){},target(){},image:i=>drawn.push(i)},520,
    (x,y,w,h,t,f,k)=>{assert(x+w<=1600&&y+h<=520);actions[k]=f},()=>{},surface);
 draw();assert.deepEqual(drawn,[1040,905]);p.back();assert(!p.sideOpen);assert.equal(p.view,'player');
 draw();assert.equal(drawn.at(-1),1600);
 p.openSide();assert.equal(count('thumb'),3);
 p.moveSide(3);assert.equal(count('thumb'),6);assert.equal(p.sidePage,1);draw();
 actions['yt-side-'+items[0].id]();assert.equal(count('play'),1);
 actions['yt-side-'+items[3].id]();assert.equal(p.id,items[3].id);assert(p.sideOpen);assert.equal(count('play'),2);
 assert(p.chain.has(id));assert.equal(p.suggestions.length,0)
});
test('suggestions open by default, stay visible without interaction and follow autoplay',()=>{
 const {p,send,wait,commands}=nextPlayer();assert(p.sideOpen);send('related',{id,items:[{id:other}]});
 for(let i=1;i<=90;i++){
    send('time',{elapsed:50100+i*1000,total:150000});wait(1000);assert(p.sideOpen)
 }
 send('state',{id,state:'paused'});wait(60000);assert(p.sideOpen);
 send('state',{id,state:'playing'});assert.equal(p.view,'player');
 send('state',{id,state:'ended'});assert.equal(p.view,'next');wait(5000);
 assert(p.sideOpen);assert.equal(commands.at(-1).id,other);assert.equal(commands.at(-1).quality,480);
 assert.equal(commands.filter(m=>m.cmd==='related').length,1)
});
test('native surface uses a separate display region beside suggestions',()=>{
 const gpu={native:true,ready:true,sock:{},_write:()=>{}};
 const s=Surface({gpu,active:()=>true},()=>({ino:1,isFile:()=>true}));s.sync();
 const u=new Uint32Array(7),c={n:0,u,f:new Float32Array(u.buffer),_grow:()=>{}};
 s.draw(c,520,1040);assert.deepEqual(Array.from(c.f.slice(1,5)),[0,0,1040,520])
});

test('default sidebar waits for playback, survives retries and respects manual hide across the session',()=>{
 const {p,send,wait,commands}=setup();
 const hello=()=>send('hello',{service:'0.5.16',watchNext:true,searchPages:true});
 hello();p.play({id});assert(p.sideOpen);assert.equal(commands.at(-1).cmd,'play');
 send('state',{id,state:'preparing',pct:30});assert(!commands.some(c=>c.cmd==='related'));
 send('state',{id,state:'playing'});assert.equal(commands.at(-1).cmd,'related');
 send('playError',{id,issue:'network'});wait(2000);assert(p.sideOpen);
 send('state',{id,state:'playing'});p.hideSide();assert(!p.sideOpen);
 send('related',{id,items:[{id:other}]});assert(!p.sideOpen);assert(!commands.some(c=>c.cmd==='thumb'));
 send('playError',{id,issue:'network'});wait(4000);assert(!p.sideOpen);
 send('state',{id,state:'playing'});send('time',{elapsed:55000,total:60000});
 send('related',{id,items:[{id:other}]});send('state',{id,state:'ended'});wait(5000);
 assert.equal(p.id,other);assert(!p.sideOpen);p.openSide();assert(p.sideOpen);
 p.back();assert(!p.sideOpen);p.back();p.play({id:third});assert(!p.sideOpen);
 p.close();p.open();hello();p.play({id:third});assert(p.sideOpen)
});
test('an empty response or slow suggestion request never dismisses the sidebar',()=>{
 for(const empty of [false,true]){
    const {p,send,wait}=nextPlayer();
    if(empty)send('related',{id,items:[]});
    wait(13000);assert(p.sideOpen);assert.equal(p.relatedPending,false);
    p.hideSide();assert(!p.sideOpen);p.openSide();assert(p.sideOpen&&p.relatedPending)
 }
});

for(const which of ['home','subs','search','history']){
    test(which+' has no paging buttons and supports dial, tilt, tap and swipe beyond item 60',()=>{
        const {p,send,commands}=setup();
        let focus,taps=0;
        p.ui.focus=i=>{focus=i};p.ui.first=()=>8;
        send('hello',{service:'0.5.16',searchPages:true,feedPages:true});
        send('auth',{state:'signed_in'});p.browse(which,'cars');
        const request=p.request;
        const ev=which==='search'?'results':which==='history'?'positions':'feed';
        const payload={which,q:'cars',request,items:batch(0,ev==='positions'?300:80),more:ev!=='positions'};
        send(ev,payload);
        const render=()=>{
            const buttons=[],labels=[];
            require(dir+'native_youtube_ui')(p,{roundRect(){},image(){}},520,
                (x,y,w,h,label,action,key)=>buttons.push({label,key}),s=>labels.push(s));
            assert.equal(buttons.length,8+p.visible().length);
            assert.equal(buttons[8].key,'tile-'+p.visible()[0].id);
            assert(!buttons.some(b=>/^(Next|Previous)$/.test(b.label)));
            return labels
        };
        render();p.moveResults(0,'down');assert.equal(focus,8);
        p.moveResults(11,'rotate',1);assert.equal(p.page,1);assert.equal(focus,8);
        const swipe=()=>p.listGesture(300,350,()=>taps++);
        swipe()(300,240,true);assert.equal(p.page,2);
        swipe()(420,350,true);assert.equal(p.page,1);
        swipe()(301,352,true);assert.equal(taps,1);
        for(let n=1;n<18;n++)p.moveResults(10,'down');
        assert.equal(focus,10);assert.equal(p.visible()[0].id,batch(72,1)[0].id);render();
        if(ev==='positions'){
            for(let i=18;i<75;i++)p.moveResults(11,'rotate',1);
            assert.equal(p.page,74);assert.equal(p.visible()[3].id,batch(299,1)[0].id);
            assert.equal(commands.filter(c=>c.more).length,0);
            send('positions',payload);assert.equal(p.page,74)
        }else{
            p.scroll(1);p.scroll(1);
            assert.equal(commands.filter(c=>c.more).length,1);
            if(ev==='feed')assert.deepEqual(commands.find(c=>c.more),{cmd:'feed',which,request,more:true});
            send(ev,{...payload,append:true,items:batch(79,38),more:false});
            assert.equal(p.page,20);assert.equal(p.items.length,117);
            for(let i=20;i<=29;i++)swipe()(220,350,true);
            assert.equal(p.visible()[0].id,batch(116,1)[0].id);
        }
        assert(render().some(s=>/End of results/.test(s)));
        const old=swipe();p.browse('home');old(300,350,true);
        send(ev,{...payload,append:true});assert.equal(p.items.length,0)
    })
}

function interruptedPlayer(){
    const set=setup(),{p,send,wait,commands}=set;
    let display=true,parked=true;
    p.ui.canResume=()=>parked;p.ui.displayReady=()=>display;
    p.ui.home=()=>p.close();
    const hello=()=>send('hello',{service:'0.5.16',watchNext:true});
    const reconnect=()=>{set.wire.emit('connect');hello()};
    hello();p.play({id,title:'Test'},480);p.hideSide();
    send('state',{state:'playing',id});send('time',{elapsed:32010,total:120000});wait(100);
    return {...set,display:x=>{display=x},parked:x=>{parked=x},reconnect,plays:()=>commands.filter(m=>m.cmd==='play')}
}
test('camera handoff releases the player and the bookmark resumes once the display is ready',()=>{
    const {p,display,commands,wait,send,reconnect,plays}=interruptedPlayer();
    p.seek(1);assert(p.interrupt());assert.equal(p.socket,null);assert.equal(commands.at(-1).cmd,'stop');
    send('time',{id,elapsed:90000,total:120000});
    display(false);wait(5000);assert.equal(p.view,'interrupted');
    display(true);wait(100);wait(1199);assert.equal(p.view,'interrupted');
    wait(1);assert.equal(p.view,'connecting');assert.equal(plays().length,1);
    reconnect();assert.deepEqual(plays()[1],{cmd:'play',id,at:32010,quality:480});
    assert.equal(p.title,'Test');assert(!p.sideOpen);
    send('positions',{items:[{id,ms:1000}]});send('state',{id,state:'playing'});
    send('time',{id,elapsed:32500,total:120000});wait(100);wait(3000);
    assert.equal(plays().length,2);assert.equal(p.interrupted,null);
    p.interrupt();assert.equal(p.interrupted.at,32500)
});
test('manual pause, late return and a second interruption never force a restart',()=>{
    for(const reason of ['pause','paused','timeout']){
        const {p,send,wait,plays,reconnect}=interruptedPlayer();
        if(reason==='pause')p.toggle();
        if(reason==='paused')send('state',{id,state:'paused'});
        assert(p.interrupt());wait(reason==='timeout'?180001:100);wait(5000);
        assert.equal(plays().length,1);assert.equal(p.view,'interrupted');
        const buttons={};
        require(dir+'native_youtube_ui')(p,{},520,(x,y,w,h,name,action)=>{buttons[name]=action},()=>{},null,null,()=>p.back());
        buttons.Resume();assert(p.interrupt());wait(2000);wait(2000);assert.equal(p.view,'interrupted');
        p.resumeInterrupted();reconnect();assert.equal(plays().length,2)
    }
});
test('a hidden display during reconnect, Back, deliberate exit and completed playback do not restart a video',()=>{
    const {p,wait,display,plays,reconnect}=interruptedPlayer();
    p.interrupt();wait(10);wait(1500);display(false);reconnect();assert.equal(p.view,'interrupted');
    assert.equal(plays().length,1);p.back();display(true);wait(5000);assert.equal(p.interrupted,null);
    assert.equal(plays().length,1);
    const left=interruptedPlayer();left.p.back();assert.equal(left.p.interrupt(),false);
    const ended=interruptedPlayer();ended.send('state',{id,state:'ended'});assert.equal(ended.p.interrupt(),false)
});
test('automatic return needs current stationary speed, Park, foreground and available vehicle signals',()=>{
    let t=0;const gate=new (require(dir+'park_gate'))(()=>t);
    gate.updateSpeed(0);gate.updateGear('P');assert(!gate.canResume());
    t=10;gate.setVisible(true);assert(!gate.canResume());gate.updateSpeed(0);assert(gate.canResume());
    gate.updateGear('R');assert(!gate.canResume());gate.updateSpeed(10);gate.updateGear('P');assert(!gate.canResume());
    gate.updateSpeed(0);t+=2501;assert(!gate.canResume());gate.updateSpeed(0);assert(gate.canResume());
    gate.unavailable();assert(!gate.canResume())
});

test('confirmed reverse hides native video and returns to the uninterrupted audio clock without another play request',()=>{
    const {p,commands,plays,send,wait}=interruptedPlayer();
    let reverse=true,allowed=false;
    p.ui.reversing=()=>reverse;p.ui.keepAudio=()=>!reverse;p.ui.allowed=()=>allowed;
    assert(p.interrupt(true));assert(p.audioOnly);assert.deepEqual(commands.at(-1),{cmd:'video',on:false});
    const count=commands.length;
    send('time',{id,elapsed:40000,total:120000});p.backgroundTick();
    assert.equal(p.interrupted.at,40000);assert.equal(commands.length,count);
    reverse=false;allowed=true;wait(100);wait(1200);
    assert.equal(p.view,'player');assert.equal(p.elapsed,40000);assert.equal(plays().length,1);
    assert.deepEqual(commands.at(-1),{cmd:'video',on:true});assert(!p.sideOpen);
    assert(!commands.some(c=>c.cmd==='stop'))
});
test('reverse interruption never starts another track; a release stops once',()=>{
    for(const action of ['end','error','pause','loss','timeout','userPause']){
        const {p,send,plays,commands,wait}=interruptedPlayer();
        if(action==='userPause')p.toggle();
        p.ui.reversing=()=>action!=='loss';
        p.interrupt(true);
        if(action==='end')send('state',{id,state:'ended'});
        if(action==='pause')send('state',{id,state:'paused'});
        if(action==='error')send('playError',{id,issue:'audio'});
        if(action==='loss'||action==='timeout')wait(action==='timeout'?180001:2501);
        p.backgroundTick();
        assert.equal(plays().length,1);
        assert(!commands.some(m=>m.cmd==='play'&&m!==plays()[0]));
        if(action==='pause'||action==='userPause')assert(!p.interrupted.automatic)
    }
});

test('Park keeps the existing audio clock beyond five seconds until the camera closes',()=>{
    const {p,send,commands,wait,display,parked,plays}=interruptedPlayer();
    p.ui.keepAudio=()=>true;
    assert(p.interrupt(true));display(false);parked(false);
    for(let i=1;i<=18;i++){
        wait(1000);send('time',{id,elapsed:32010+1000*i,total:120000});p.backgroundTick();
        if(i===4)parked(true);
        if(i===9)p.interrupt(false); // another loss of focus inside the camera
        assert(p.audioOnly);assert.equal(p.view,'interrupted')
    }
    display(true);wait(1);
    assert.equal(p.view,'player');assert.equal(p.elapsed,50010);
    assert.equal(plays().length,1);
    assert(!commands.some(m=>m.cmd==='resume'||m.cmd==='stop'))
});
test('a vehicle STOP before, during or immediately after Park resumes once with no tap',()=>{
    for(const point of ['before','during','after']){
        const {p,send,commands,wait,display,parked,plays}=interruptedPlayer();
        let reverse=true;p.ui.reversing=()=>reverse;p.ui.keepAudio=()=>!reverse;
        const resumes=()=>commands.filter(m=>m.cmd==='resume').length;
        const report=()=>send('state',{id,state:'paused',vehicleStop:true});
        p.interrupt(true);display(false);parked(false);
        if(point==='before')report();
        reverse=false;p.backgroundTick();parked(true);
        if(point==='during')report();
        if(point!=='after'){wait(10000);p.backgroundTick()}
        assert.equal(resumes(),0);display(true);wait(1);
        if(point==='after')report();
        report();assert.equal(resumes(),1);assert.equal(p.view,'player');
        send('state',{id,state:'playing'});send('time',{id,elapsed:34000,total:120000});
        wait(8100);assert.equal(plays().length,1);assert.equal(p.elapsed,34000)
    }
});
test('no automatic PLAY on ordinary pause, an explicit pause request, or an unrelated later stop',()=>{
    for(const reason of ['manual','ordinary','late']){
        const {p,send,commands,wait}=interruptedPlayer();
        p.interrupt(true);wait(1);
        if(reason==='manual')p.toggle();
        if(reason==='late')wait(5100);
        send('state',{id,state:'paused',vehicleStop:reason!=='ordinary'});wait(8100);
        assert.equal(p.state,'paused');assert(!commands.some(m=>m.cmd==='resume'))
    }
});
test('a lost Park resume acknowledgement falls back once to the saved time',()=>{
    const {p,send,plays,wait}=interruptedPlayer();
    p.interrupt(true);send('time',{id,elapsed:46500,total:120000});
    send('state',{id,state:'paused',vehicleStop:true});wait(1);wait(8001);
    assert.deepEqual(plays()[1],{cmd:'play',id,at:46500,quality:480});
    wait(2000);assert.equal(plays().length,2)
});

test('camera focus arriving before Reverse keeps the track through a neutral gear gap and a missing clock update',()=>{
    const {p,commands,wait,send,plays,display,parked}=interruptedPlayer();
    let reverse=false,park=false,report='';
    p.ui.reversing=()=>reverse;p.ui.keepAudio=()=>park;
    p.ui.reportReturn=s=>{report=s};
    display(false);parked(false);p.picture=false;
    p.cover(false);assert(p.audioOnly);assert(!p.picture);
    wait(1250);p.backgroundTick();reverse=true;p.backgroundTick();
    send('time',{id,elapsed:34000});
    wait(12000);p.backgroundTick();assert(p.audioOnly);
    reverse=false;wait(900);p.backgroundTick();
    park=true;p.backgroundTick();p.cover(false);
    send('state',{id,state:'preparing'});send('state',{id,state:'playing'});
    send('time',{id,elapsed:48750});wait(100);assert(!p.picture);
    display(true);parked(true);wait(1);
    assert.equal(p.view,'player');assert(p.picture);assert.equal(p.elapsed,48750);
    assert.equal(report,'Same session');assert.equal(plays().length,1);
    assert(!commands.some(m=>['stop','pause','resume'].includes(m.cmd)))
});
test('unrelated focus loss has a bounded gear wait and gives up the socket even in Park',()=>{
    const {p,commands,wait,display}=interruptedPlayer();
    let report='';
    p.ui.reportReturn=s=>{report=s};
    p.ui.reversing=()=>false;p.ui.keepAudio=()=>true;
    display(false);p.cover(false);wait(2499);p.backgroundTick();assert(p.audioOnly);
    wait(1);p.backgroundTick();assert(!p.audioOnly);assert.equal(p.socket,null);
    assert.equal(report,'Reverse not detected');assert.equal(commands.at(-1).cmd,'stop')
});
test('camera return attaches the existing picture on the very first frame only if it is available',()=>{
    for(const present of [true,false]){
        const {p,video,wait}=interruptedPlayer();
        p.cover(true);p.ui.sync=()=>present;wait(0);
        assert.equal(p.picture,present);assert.equal(p.view,'player')
    }
});

function driveAfterReverse(){
    const set=interruptedPlayer(),{p,parked,display,wait}=set;
    let drive=false,reverse=true;
    p.ui.driving=()=>drive;p.ui.reversing=()=>reverse;p.ui.keepAudio=()=>!drive&&!reverse;
    parked(false);display(false);p.cover(true);p.backgroundTick();
    drive=true;reverse=false;wait(3100);p.backgroundTick();
    display(true);p.backgroundTick();wait(5);
    return {...set,parkCar:()=>{drive=false;parked(true);p.backgroundTick();wait(1)}}
}
function audioControls(p){
    const buttons={},labels=[];
    require(dir+'native_youtube_ui')(p,{},520,(x,y,w,h,name,action)=>{buttons[name]=action},
        text=>labels.push(text),null,null,()=>p.back());
    return {buttons,labels}
}
test('Reverse to Drive restores the picture on the same session and keeps it through the trip',()=>{
    const {p,commands,plays,parkCar,display,wait,send,parked}=driveAfterReverse();
    display(true);p.backgroundTick();wait(5);
    assert.equal(p.view,'player');assert(p.picture);
    assert.deepEqual(commands.filter(m=>m.cmd==='video').map(m=>m.on),[true,false,true]);
    assert(!commands.some(m=>['stop','resume','pause'].includes(m.cmd)));
    assert.equal(plays().length,1);
    // Supply a running clock, not sixty seconds of silence after each sample.
    for(let i=1;i<=600;i++){
        send('time',{id,elapsed:32010+1000*i,total:900000});wait(1000);
        assert.equal(p.view,'player');assert(p.picture);assert(!p.audioOnly)
    }
    assert.equal(p.elapsed,632010);assert.equal(plays().length,1);
    assert(!commands.some(m=>m.cmd==='stop'))
});
test('while driving the player stays a video player: pause, resume and Apps stop',()=>{
    const {p,commands,wait,send,display}=driveAfterReverse();
    display(true);p.backgroundTick();wait(5);
    assert.equal(p.view,'player');assert(p.picture);
    p.toggle();assert.equal(commands.filter(c=>c.cmd==='pause').length,1);
    send('state',{id,state:'paused'});p.toggle();
    assert.equal(commands.filter(c=>c.cmd==='resume').length,1);
    p.ui.home();assert.equal(commands.at(-1).cmd,'stop');assert.equal(p.socket,null)
});
test('a BMW stop during the camera handoff resumes once and keeps the picture',()=>{
    const {p,send,commands,wait,display}=driveAfterReverse();
    display(true);p.backgroundTick();wait(5);assert.equal(p.view,'player');assert(p.picture);
    send('state',{id,state:'paused',vehicleStop:true});wait(10);wait(120);
    assert.equal(commands.filter(c=>c.cmd==='resume').length,1);
    assert.equal(commands.filter(c=>c.cmd==='video').at(-1).on,true);
    assert(p.picture);assert(!p.audioOnly)
});
test('phone call holds once, ignores late events and waits for manual resume on the same session',()=>{
    const {p,commands,send,park,wait,plays,display}=interruptedPlayer();
    p.canSuspend=true;p.seek(1);p.holdPlayback();park(false);p.cover(false);p.holdPlayback();
    assert.equal(p.view,'held');assert(!p.picture);assert(!p.seekDue);
    assert.equal(commands.filter(c=>c.cmd==='suspend').length,1);
    send('suspended',{id,ok:true,elapsed:32999});
    send('time',{elapsed:56000});send('state',{id,state:'playing'});send('state',{id,state:'paused',vehicleStop:true});
    wait(600000);p.backgroundTick();p.resumeHeld();assert.equal(p.held.at,32999);
    display(false);park(true);assert(!p.canResumeHeld());display(true);wait(10000);
    assert.deepEqual(Object.keys(audioControls(p).buttons),['Resume','Apps']);
    assert.equal(commands.at(-1).cmd,'suspend');
    audioControls(p).buttons.Resume();p.resumeHeld();
    assert.equal(p.view,'player');assert.equal(p.resumeAt,32999);assert.equal(plays().length,1);
    assert.deepEqual(commands.slice(-2),[{cmd:'video',on:true},{cmd:'resume'}])
});
test('failed call suspension, old services and lost connections restore a bookmark only on demand',()=>{
    for(const reason of ['legacy','failed','lost','timeout','retry']){
        const {p,commands,send,wire,wait,reconnect,plays}=interruptedPlayer();
        p.canSuspend=reason!=='legacy';
        if(reason==='retry'){send('playError',{id,issue:'network'});assert.equal(p.view,'recover')}
        p.holdPlayback();
        if(reason==='lost'){send('suspended',{id,ok:true,elapsed:33500});wire.emit('close')}
        if(reason==='failed')send('suspended',{ok:false});
        wait(30000);p.backgroundTick();assert.equal(p.socket,null);assert.equal(p.view,'held');
        assert.equal(plays().length,1);assert(!commands.some(c=>c.cmd==='resume'));
        p.resumeHeld();reconnect();assert.equal(plays().length,2);
        assert.deepEqual(plays()[1],{cmd:'play',id,quality:480,at:reason==='lost'?33500:32010});
    }
});
test('a call during a drive holds once and Resume brings the full picture back',()=>{
    const {p,commands,send,wait,display}=driveAfterReverse();
    p.canSuspend=true;send('time',{id,elapsed:35100});p.holdPlayback();
    send('suspended',{id,ok:true,elapsed:35100});p.backgroundTick();wait(5000);
    assert.equal(commands.at(-1).cmd,'suspend');
    display(true);p.backgroundTick();wait(5);
    assert.deepEqual(commands.filter(c=>c.cmd==='video').map(c=>c.on),[true,false,true]);
    const before=commands.length;
    audioControls(p).buttons.Resume();p.resumeHeld();
    assert.equal(p.view,'player');assert(p.picture);assert(!p.audioOnly);
    assert.deepEqual(commands.slice(before).filter(c=>c.cmd==='video'),[{cmd:'video',on:true}]);
    assert.equal(commands.filter(c=>c.cmd==='resume').length,1)
});

test('audio notices alone do not stop, restart, pause or reconnect an advancing video',()=>{
    const {p,commands,send,wait,wire}=interruptedPlayer();
    p.canSuspend=true;p.ui.calling=()=>false;
    const before=commands.length;
    for(let i=1;i<=12;i++){
        send('playError',{id,issue:'audio'});send('error',{msg:'audio'});
        send('time',{id,elapsed:32010+i*2500,total:120000});wait(2500);
    }
    assert.equal(p.view,'player');assert.equal(p.socket,wire);assert(p.picture);
    assert.equal(p.resumeAt,62010);assert.equal(p.replays,0);assert.deepEqual(commands.slice(before),[])
});
test('a real call takes precedence over an audio notice',()=>{
    const {p,commands,send}=interruptedPlayer();
    p.canSuspend=true;p.ui.calling=()=>true;
    send('playError',{id,issue:'audio'});p.holdPlayback();
    assert.equal(p.view,'held');assert.equal(commands.filter(c=>c.cmd==='suspend').length,1)
});
test('a confirmed route failure preserves the bookmark without automatic replay',()=>{
    const {p,send,wait,plays,reconnect}=interruptedPlayer();
    p.canSuspend=true;
    send('playError',{id,issue:'audio'});send('state',{state:'error',id});send('error',{msg:'audio'});
    wait(30000);p.backgroundTick();assert.equal(p.socket,null);assert.equal(p.view,'held');
    assert.equal(plays().length,1);p.resumeHeld();reconnect();assert.equal(plays().length,2);
    assert.equal(plays()[1].at,32010)
});
test('visible phone overlays leave playback alone and respect a real call',()=>{
    for(const call of [false,true]){
        const {p,send,commands,wait,display,background}=interruptedPlayer();
        let overlay=true;
        p.canSuspend=true;p.ui.overlay=()=>overlay;p.ui.allowed=()=>!overlay;
        const before=commands.length;
        display(false);p.cover(false);
        for(let i=1;i<=6;i++){
            send('time',{id,elapsed:32010+i*1000});background(1000);
        }
        assert.deepEqual(commands.slice(before),[]);
        if(call){
            p.holdPlayback();assert.equal(p.view,'held');
            assert.deepEqual(commands.slice(before),[{cmd:'suspend'}]);continue
        }
        display(true);overlay=false;p.backgroundTick();wait(1);
        assert.equal(p.view,'player');assert.equal(p.resumeAt,38010);
        assert.deepEqual(commands.slice(before),[])
    }
});
test('call during startup cancels the pending file and Apps abandons the bookmark',()=>{
    const {p,commands,ready,wait}=setup();ready();p.canSuspend=true;p.ui.home=()=>p.close();p.play({id});
    p.holdPlayback();wait(60000);assert.equal(commands.at(-1).cmd,'stop');assert.equal(p.view,'held');
    audioControls(p).buttons.Apps();assert(!p.held);assert.equal(commands.filter(c=>c.cmd==='play').length,1)
});
