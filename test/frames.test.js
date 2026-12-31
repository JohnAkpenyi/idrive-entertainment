'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),EventEmitter=require('events');
const dir='../apps/mgu_browser/';
const Browser=require(dir+'browser_client'),Pacing=require(dir+'frame_pacing');
const pixels=require(dir+'pixel_band'),bridge=require(dir+'native_image_bridge');

test('render wake-ups coalesce, respect renderer ticks and avoid growing a queue',()=>{
 const p=new Pacing(),idle={waiting:false};
 assert.equal(p.arrive(0,true,idle),true);
 assert.equal(p.arrive(5,true,idle),false);
 p.draw();assert.equal(p.arrive(35,true,{waiting:true}),false);
 p.draw();assert.equal(p.arrive(68,true,idle),true);
 p.draw();assert.equal(p.arrive(100,true,null),false);
 p.draw();assert.equal(p.arrive(136,true,idle,129),false);
 p.draw();assert.equal(p.arrive(169,true,idle,150),true);
});

test('lower resolution only on sustained slow playback or missed draws, once per player',()=>{
 const p=new Pacing();
 function run(delay,playing,skip){
    for(let i=1;i<=150;i++){
        p.arrive(i*delay,playing,null);
        if(!skip||i%2)p.draw()
    }
 }
 run(33,true,false);assert.equal(p.width,960);
 run(66,false,false);assert.equal(p.width,960);
 run(300,true,false);assert.equal(p.width,960);
 run(66,true,false);assert.equal(p.width,800);
 run(33,true,false);assert.equal(p.width,800);
 p.reset();assert.equal(p.width,960);
 run(33,true,true);assert.equal(p.width,800);
});

test('native pixel updates reconstruct the full image including changed margins and queued writes',()=>{
 const w=960,h=320,bytes=w*h*4,target=Buffer.alloc(bytes);
 const b=new EventEmitter();let allowed=true,pending=false,captured;
 Object.assign(b,{gate:{check:()=>({allowed})},generation:1,uploadPending:()=>pending});
 b.on('frame',f=>{captured=f});
 function packet(y,rows,colour,edge){
    const data=Buffer.alloc(20+rows*w*4);
    [1,w,h,y,rows].forEach((v,i)=>data.writeUInt32LE(v,i*4));
    for(let r=0;r<rows;r++)data.fill(colour,20+(r*w+200)*4,20+(r*w+760)*4);
    if(edge)data[data.length-1]=255;
    return data
 }
 function update(data){
    captured=null;Browser.prototype.frame.call(b,data);
    const f=captured,r=f.dirty,packed=pixels.pack({w,data:f.rgba},r),size=(r.width||w)*4;
    for(let i=0;i<r.rows;i++)packed.copy(target,((r.y+i)*w+(r.x||0))*4,i*size,(i+1)*size);
    assert(target.equals(f.rgba));return packed
 }
 const original=update(packet(0,h,1));assert.equal(original.length,bytes);
 pending=true;
 assert(update(packet(20,100,2)).length<w*100*4);
 assert.equal(original[(w*20+240)*4],1);
 assert.equal(update(packet(0,h,3,true)).length,bytes);
 assert.equal(update(packet(0,h,4)).length,bytes);
 assert(update(packet(0,h,5)).length<bytes);
 allowed=false;captured=null;Browser.prototype.frame.call(b,packet(0,h,6));assert(!captured);
});

test('dirty history merges cropped and full-width updates or requests a fresh upload',()=>{
 const item={w:960,h:320,ver:4,dirtyLog:[
    {ver:3,x:176,right:784,y:10,end:300,w:960,h:320},
    {ver:4,x:0,right:960,y:0,end:22,w:960,h:320}
 ]};
 assert.deepEqual(bridge.dirtySince(item,2),{y:0,rows:300});
 assert.equal(bridge.dirtySince(item,1),null);
 item.dirtyLog[1].x=192;item.dirtyLog[1].right=768;
 assert.deepEqual(bridge.dirtySince(item,2),{x:176,width:608,y:0,rows:300});
 item.w=800;assert.equal(bridge.dirtySince(item,2),null);
});

test('Netflix watch changes preserve queued work and restore catalogue size on exit',()=>{
 const p=new Pacing();
 for(const url of ['https://www.netflix.com/browse?next=/watch/1','https://www.netflix.com.attacker.invalid/watch/1','https://netflix.com/watch/12x'])
    assert.equal(p.setServiceURL('Netflix',url),false);
 assert.equal(p.width,960);
 for(const prefix of ['www.netflix.com/','netflix.com/gb/','www.netflix.com/gb-en/']){
    p.arrive(10,false,{waiting:false});
    assert.equal(p.setServiceURL('Netflix','https://'+prefix+'watch/123?x=2'),true);
    assert.equal(p.width,800);
    assert(p.pending&&p.queued);
    p.draw();
    assert.equal(p.setServiceURL('Netflix','https://'+prefix+'watch/123#play'),false);
    assert.equal(p.setServiceURL('Netflix','about:blank'),false);
    assert.equal(p.setServiceURL('Netflix','https://www.netflix.com/browse'),true);
    assert.equal(p.width,960);
 }
 p.setServiceURL('Netflix','https://www.netflix.com/watch/1');
 p.reset();assert.equal(p.optimized,false);
});

test('Netflix adapts to sustained low rates and missed draws without reacting to pauses or stalls',()=>{
 const p=new Pacing();
 function sample(delay,moving=true,miss=false){
    p.reset();p.setServiceURL('Netflix','https://www.netflix.com/watch/1');
    for(let i=0;i*delay<=4500;i++){
        p.arrive(i*delay,moving,null);
        if(!miss||i%6)p.draw()
    }
    return p.width
 }
 assert.equal(sample(1000/24),800);
 assert.equal(sample(50),720);
 assert.equal(sample(166),720);
 assert.equal(sample(60,false),800);
 assert.equal(sample(500),800);
 assert.equal(sample(40,true,true),720);
 p.draw();assert(p.arrive(5000,true,{waiting:false},4997));
 assert(!p.arrive(5001,true,{waiting:false},4997));
 p.draw();assert(!p.arrive(5020,true,{waiting:true},4997));
});

test('Netflix fullscreen saves work and centres both display shapes without cropping',()=>{
 const p=new Pacing(),a={x:0,y:0,w:1600,h:520};
 assert.deepEqual(p.viewport(a,true,true),{w:960,h:312});
 p.setServiceURL('Netflix','https://www.netflix.com/watch/1');
 assert.deepEqual(p.viewport(a,true,true),{w:640,h:260});
 assert.deepEqual(p.viewport({...a,h:452},false,true),{w:800,h:226});
 assert.deepEqual(p.fit(a,{width:640,height:260}),{x:160,y:0,w:1280,h:520});
 assert.deepEqual(p.fit({...a,h:720},{width:640,height:260}),{x:0,y:35,w:1600,h:650});
 for(let i=0;i<=35;i++){p.arrive(i*100,true,null);p.draw()}
 assert.deepEqual(p.viewport(a,true,true),{w:640,h:234});
 assert.deepEqual(p.viewport({...a,h:720},true,true),{w:720,h:324});
});

test('Disney+ and Prime Video share the Netflix size, pressure response and catalogue reset',()=>{
 for(const [name,host,path] of [['Disney+','www.disneyplus.com','en-gb/play/123'],['Disney+','disneyplus.com','video/123'],['Prime Video','www.primevideo.com','watch/123'],['Prime Video','www.amazon.co.uk','gp/video/player/123']]){
    const p=new Pacing(),a={w:1600,h:520};
    assert(p.setServiceURL(name,'https://'+host+'/'+path+'?id=private'));
    assert.deepEqual(p.viewport(a,true,true),{w:640,h:260});
    for(let i=0;i<=35;i++){p.arrive(i*100,true,null);p.draw()}
    assert.deepEqual(p.viewport(a,true,true),{w:640,h:234});
    assert(!JSON.stringify(p).includes('private'));
    assert(p.setServiceURL(name,'https://'+host+'/browse'));
    assert.equal(p.width,960);
 }
});
test('inline service players handle pauses, buffering and exit without optimising muted previews or sign-in',()=>{
 for(const [name,url] of [['Disney+','https://www.disneyplus.com/browse'],['Prime Video','https://www.primevideo.com/detail/123'],['Prime Video','https://www.amazon.com/gp/video/detail/123']]){
    const p=new Pacing(),video={playing:true,hasMedia:true,playerMode:true,duration:3600};
    assert(!p.setServiceURL(name,url));
    assert(!p.serviceMedia({...video,muted:true}));
    assert(!p.serviceMedia({...video,duration:60}));
    assert(!p.serviceMedia({...video,playerMode:false}));
    assert(p.serviceMedia(video));
    assert(!p.serviceMedia({...video,paused:true,playing:false}));
    assert(!p.serviceMedia({}));assert(!p.serviceMedia({}));
    assert(!p.serviceMedia(video));assert.equal(p.width,800);
    assert(!p.serviceMedia({}));assert(!p.serviceMedia({}));
    assert(p.serviceMedia({}));assert.equal(p.width,960);
    assert(p.serviceMedia({...video,duration:0,fullscreen:true,muted:true}));
    assert(p.setServiceURL(name,'https://login.disney.com/'));
    assert(!p.serviceMedia({...video,fullscreen:true}));
    assert.equal(p.width,960)
 }
});
test('protected profiles ignore unrelated hosts and lookalike paths',()=>{
 const p=new Pacing();
 for(const url of ['https://www.primevideo.com.evil.invalid/watch/1','https://amazon.com@evil.invalid/watch/1','http://www.primevideo.com/watch/1','https://disneyplus.com/play/1']){
    assert(!p.setServiceURL('Prime Video',url));
    assert(!p.serviceMedia({fullscreen:true,hasMedia:true}))
 }
 assert(!p.setServiceURL('Disney+','https://www.disneyplus.com/browse?next=/play/1'));
 assert.equal(p.width,960);
});

test('a single confirmed player removal restores Prime catalogue after an uncertain sample',()=>{
 const p=new Pacing();
 p.setServiceURL('Prime Video','https://www.primevideo.com/detail/123');
 assert(p.serviceMedia({hasMedia:true,fullscreen:true}));
 assert(!p.serviceMedia({hasMedia:false,activityUnknown:true}));
 assert(p.serviceMedia({hasMedia:false,playerMode:false,fullscreen:false}));
 assert.equal(p.width,960)
});
