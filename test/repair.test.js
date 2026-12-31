'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const player=require('../apps/mgu_browser/player_page');
const Sound=require('../apps/mgu_browser/sound'),Audio=require('../apps/mgu_browser/browser_vehicle_audio');
const playback=require('../apps/mgu_browser/playback');
const autoplay=require('../apps/mgu_browser/autoplay');
const flush=()=>new Promise(resolve=>setImmediate(resolve));

test('only the selected title and episode can become a direct player',()=>{
 const selection={kind:'tv',id:45,s:1,e:2,time:90};
 for(let feed=0;feed<9;feed++){
    const p=player({...selection,feed});
    if(feed===3||feed===5){assert.equal(p,null);continue}
    assert.equal(p.number,feed+1);
    assert(p.matches(p.url));assert(!p.matches(p.url.replace('/45/1/2','/45/1/3')));
    assert(!p.matches(p.url.replace('https:','http:')));
    assert(!p.matches(p.url.replace('https://','https://other.example/')));
    assert(!p.matches(p.url.replace('https://','https://user@')));
 }
 for(const bad of [{id:'1?q=2'},{kind:'website'},{feed:9},{feed:-1},{s:0},{e:1.2}]){
    assert.equal(player({...selection,feed:0,...bad}),null)
 }
 assert(player({...selection,feed:2}).matches(player({...selection,feed:1}).url));
 assert.match(player({feed:0,kind:'movie',id:4,time:25}).url,/startAt=25/);
});
test('inconclusive video probes never diagnose a missing module',()=>{
 for(const state of ['not-tested','timed-out']){
    assert.doesNotMatch(playback.label(playback({widevine:false,drm:{state}})),/missing|unavailable/);
 }
 assert.equal(playback.label(playback({drm:{configuration:'no-cdm'}})),'Widevine missing');
});
test('startup retries once after a transient failure and stops after play or user cancellation',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let count=0;
 const a=autoplay(async()=>{if(++count===1)throw Error()},()=>true);
 const paused={playerMode:true,paused:true,duration:25};
 a.start();a.media(paused);a.media(paused);t.mock.timers.tick(400);await flush();
 assert.equal(count,1);
 t.mock.timers.tick(2300);await flush();assert.equal(count,2);
 a.media(paused);t.mock.timers.tick(5000);assert.equal(count,2);
 a.start();a.media(paused);a.stop();t.mock.timers.tick(5000);assert.equal(count,2);
 a.start();a.media(paused);a.media({playing:true});t.mock.timers.tick(5000);assert.equal(count,2);
});
test('bridge startup, busy route, manual retry and pause',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let ready=false,tries=0,connected=false;
 const sound=new Sound({active:()=>true,note:()=>{},status:async()=>({route:'mgu-smartx',bridgeReady:ready}),
   route:{async acquire(){if(++tries===1)throw Error('audio-source-busy');connected=true},async release(){connected=false}}});
 sound.media({audible:true});await flush();assert.equal(tries,0);
 ready=true;t.mock.timers.tick(950);await flush();assert.equal(tries,1);assert(!connected);
 await sound.retry();assert(connected);
 sound.media({paused:true,audible:false});await flush();assert(!connected);
 t.mock.timers.tick(10000);assert.equal(tries,2);
});
test('late audio status cannot acquire a released route',async()=>{
 let resolve,acquired=false;
 const sound=new Sound({active:()=>true,note:()=>{},status:()=>new Promise(r=>resolve=r),
    route:{async acquire(){acquired=true},async release(){}}});
 sound.media({audible:true});await sound.stop();
 resolve({route:'mgu-smartx',bridgeReady:true});await flush();assert(!acquired);
});
test('other sources can share the sink and only our own route is released',async()=>{
 const owned=[],connections=[{mainConnectionID:23,sinkID:1024,sourceID:190}];
 const audio=new Audio({visible:()=>true,signals:{proxy:async i=>i,onAvailable:async(p,cb)=>cb(true),call:async(p,m,a)=>{
    if(m==='getListMainSources')return [{sourceID:287,name:'CarLifeMedia',availability:{availability:'A_AVAILABLE',availabilityReason:0}}];
    if(m==='getListMainConnections')return connections.slice();
    if(m==='connect'){connections.push({...a,mainConnectionID:48,connectionState:'CS_CONNECTED'});return {amError:0,mainConnectionID:48}}
    if(m==='disconnect'){owned.push(a.mainConnectionID);connections.pop();return {amError:0}}
    throw Error(m)
 }}});
 await audio.acquire();await audio.release();assert.deepEqual(owned,[48]);
 connections.push({mainConnectionID:54,sinkID:1024,sourceID:287});
 await assert.rejects(audio.acquire(),/audio-source-busy/);await audio.release();
 assert.deepEqual(owned,[48]);assert.deepEqual(connections.map(c=>c.mainConnectionID),[23,54]);
});
test('a short dip in browser audio does not release or request the route again',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let now=0,starts=0,stops=0;
 const s=new Sound({active:()=>true,note:()=>{},now:()=>now,
   status:async()=>({route:'mgu-smartx',bridgeReady:true}),
   route:{async acquire(){starts++},async release(){stops++}}});
 s.media({playing:true,audible:true});await flush();
 s.media({playing:true,audible:false});now+=2000;t.mock.timers.tick(2000);
 s.media({playing:true,audible:true});now+=2000;t.mock.timers.tick(2000);await flush();
 assert.deepEqual([starts,stops],[1,0]);
 s.media({playing:true,audible:false});now+=3600;t.mock.timers.tick(3600);await flush();
 assert.deepEqual([starts,stops],[1,1]);
});
