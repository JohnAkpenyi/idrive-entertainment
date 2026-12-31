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
        wait:ms=>{now+=ms;p.tick()},park:x=>{allowed=x;p.tick()},video:x=>{picture=x;p.tick()}}
}
test('missing, silent or incompatible service returns to browser once',()=>{
    for(const mode of ['timeout','error','clock','version']){
        const {wire,wait,calls,send}=setup();
        if(mode==='timeout')wait(2300);
        else if(mode==='error')wire.emit('error',new Error('no socket'));
        else send('hello',{service:mode==='version'?'old':'0.5.16',clock:mode==='clock'?'bad':null});
        wire.emit('close');wait(4000);assert.deepEqual(calls,[['','']])
    }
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
    assert.deepEqual(commands.at(-1),{cmd:'play',id,quality:480,at:30000});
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
    wait(23000);assert.equal(p.view,'error');assert.equal(commands.at(-1).cmd,'stop');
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
