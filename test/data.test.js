'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const kit='../apps/mgu_browser/';
const Downloads=require(kit+'downloads'),Connection=require(kit+'connection'),https=require('https');
const zlib=require('zlib'),{PassThrough}=require('stream');

test('duplicate calls share work, expire, bypass cache on refresh and never reuse player tickets',async()=>{
 let now=1000,calls=0;
 const d=new Downloads(()=>now);
 d.fetch=async()=>({value:++calls});
 const get=(key,force=false)=>d.read(key,key?30000:0,force,'sports');
 let [a,b]=await Promise.all([get('matches'),get('matches')]);
 assert.deepEqual(a,b);assert.equal(calls,1);
 assert.equal((await get('matches')).value,1);
 assert.equal((await get('matches',true)).value,2);
 now+=31000;assert.equal((await get('matches')).value,3);
 await Promise.all([get(null),get(null)]);assert.equal(calls,5);
 d.clear();assert.equal(d.cache.size,0);assert.equal(d.bytes,0);
});
test('bounded response cache drops old or oversized objects and errors',()=>{
 const d=new Downloads();
 for(let i=0;i<60;i++)d.remember('a'+i,{i},60000);
 assert.equal(d.cache.size,48);assert(!d.cache.has('a0'));
 for(let i=0;i<15;i++)d.remember('b'+i,{s:'z'.repeat(480000)},60000);
 assert(d.bytes<=4*1024*1024);
 d.remember('limit',{s:'z'.repeat(600000)},60000);
 d.remember('bad',{success:false},60000);
 assert(!d.cache.has('limit'));assert(!d.cache.has('bad'));
});
test('compressed transport works and cancellation stops the response without retries',async()=>{
 const d=new Downloads(),original=https.get;let requests=0,stopped=0;
 try{
  https.get=(opts,cb)=>{
   assert.equal(opts.headers['Accept-Encoding'],'gzip');assert.equal(opts.headers['Save-Data'],'on');
   const req=new (require('events'))();
   req.destroy=()=>{stopped++};
   if(++requests===1)setImmediate(()=>{
    const res=new PassThrough();
    res.statusCode=200;res.headers={'content-encoding':'gzip'};
    cb(res);res.end(zlib.gzipSync(JSON.stringify({results:[1,2]})));
   });
   return req;
  };
  const get=k=>d.read(k,1000,false,'search','example.invalid','/',{},null);
  assert.deepEqual(await get('query1'),{results:[1,2]});
  const pending=get('query2');d.cancel('search');await assert.rejects(pending);
  assert.equal(stopped,1);assert.equal(requests,2);assert(!d.cache.has('query2'));
 }finally{https.get=original}
});
test('one stable hour on the menu needs one app probe, with immediate manual and reconnect checks',async()=>{
 let now=0,calls=0,connected=true;
 const n=new Connection({wifiStatus:async()=>({connected,ssid:'Phone'}),request:async()=>{calls++;return {https:true}}},()=>now);
 for(now=0;now<3600000;now+=25000)await n.refresh(false);
 assert.equal(calls,1);await n.refresh(true);assert.equal(calls,2);
 connected=false;await n.refresh(false);assert.equal(n.internet,false);
 connected=true;await n.refresh(false);assert.equal(calls,3);
});
test('sports refresh is explicit and both catalogue pages request smaller artwork',()=>{
 const pages=require(kit+'pages');
 assert.doesNotMatch(pages.sports,/setTimeout\(.*refresh\(\)|setInterval\(/);
 assert.match(pages.sports,/Refresh',\(\)=>refresh\(true\)/);
 for(const page of [pages.movie,pages.tv]){
   assert.match(page,/rootMargin:'0px'/);assert.match(page,/w154/);
   assert.doesNotMatch(page,/w1280|w780/);
 }
});
