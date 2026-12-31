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
