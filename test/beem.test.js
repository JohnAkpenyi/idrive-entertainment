'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),EventEmitter=require('node:events');
const Client=require('../apps/mgu_browser/browser_client');
const status=require('../apps/mgu_browser/playback');
function client(){
    const instance=Object.create(Client.prototype);
    const messages=[];
    EventEmitter.call(instance);
    return Object.assign(instance,{generation:7,gate:{check:()=>({allowed:true})},lastAllowed:true,
        channel:{json:item=>messages.push(item)},messages,uploadPending:()=>false});
}
function frame(x,y,w,h,n){
    const header=Buffer.alloc(28+w*h*4,n);
    [7,64,32,y+0x80000000,h,x,w].forEach((a,i)=>header.writeUInt32LE(a,i*4));
    return header;
}
test('Beem-Net negotiates rectangles and native desktop identity for the English launcher',async()=>{
    const b=client();b.state();
    assert.deepEqual(b.messages,[{op:'state',frames:2,frameRects:true,allowed:true,generation:7}]);
    b.request=async(op,args)=>({op,args});
    assert.deepEqual(await b.setLocale('en-GB'),{op:'locale',args:{locale:'en-GB',tablet:false}});
});
test('rectangle updates preserve adjacent pixels and in-flight renderer buffers',()=>{
    const b=client(),emitted=[];b.on('frame',f=>emitted.push(f));
    b.frame(frame(0,0,64,32,1));
    b.uploadPending=()=>true;
    b.frame(frame(7,4,11,20,2));
    const [before,after]=emitted;
    assert.deepEqual(after.dirty,{x:7,y:4,width:11,rows:20});
    assert(before.rgba.every(x=>x===1));
    for(let y=0;y<32;y++)for(let x=0;x<64;x++){
        const expected=x>=7&&x<18&&y>=4&&y<24?2:1;
        assert.equal(after.rgba.readUInt32LE((y*64+x)*4),expected*0x01010101);
    }
});
test('reject partial, truncated, oversized, stale or background updates',()=>{
    const b=client();let count=0;b.on('frame',()=>count++);
    b.frame(frame(3,4,11,20,1));
    assert.deepEqual(b.messages,[{op:'keyframe'}]);
    b.frame(frame(0,0,64,32,1));
    b.frame(frame(61,0,8,3,2));b.frame(frame(0,31,8,3,2));
    b.frame(frame(2,3,4,5,2).subarray(0,26));
    b.frame(frame(1,2,3,4,2).subarray(0,-1));
    b.generation++;b.frame(frame(1,2,3,4,2));b.generation--;
    b.gate.check=()=>({allowed:false});b.frame(frame(2,3,4,5,2));
    assert.equal(count,1);assert(b.surface.rgba.every(x=>x===1));
});
test('Widevine reports detection independently of playback and rejects untrusted status fields',()=>{
    const caps={secure:true,widevine:true,drm:{recognized:true,version:'4.10.3112.0'}};
    assert.match(status.summary(caps),/4\.10\.3112\.0 detected/);
    caps.drm.version='private account text';assert(!status.summary(caps).includes('private'));
    const missing={secure:true,widevine:false,drm:{state:'unavailable',error:'NotSupportedError'}};
    assert.match(status.summary(missing),/authorised module/);
    missing.drm.configured=true;assert.match(status.summary(missing),/could not load/);
    missing.drm.configuration='configuration-rejected';assert.match(status.summary(missing),/rejected/);
    assert(!status.unavailable({secure:false,widevine:false,drm:missing.drm}));
});
