'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),https=require('node:https');
const root='../apps/mgu_browser/';
const Connection=require(root+'connection'),storeUplink=require(root+'store_uplink');
const live='/run/mgu-uplink/lease.json',status='/run/mgu-uplink/status.json';
const phone={state:'online',device:{kind:'wifi'},wifi:{link:'online',ip:'192.0.2.2',ssid:'Phone',saved:['Phone']}};
const lease={ip:'192.0.2.2',dns:['192.0.2.1']};
function store(files){return storeUplink('/app',name=>files[name]||null)}
test('Store online wins over disconnected browser without probing, scanning or reconnecting',async()=>{
 let calls=0,t=1;
 const files={[status]:phone};
 const n=new Connection({wifiStatus:async()=>{calls++;return {connected:false}},wifiReconnect:()=>calls++,request:()=>calls++},()=>t,store(files));
 for(;t<3600000;t+=5000)await n.refresh();
 assert.equal(n.label(),'Store online');assert.equal(n.status.ssid,'Phone');assert.equal(calls,0);
 files[status]={state:'online',device:{kind:'iphone'},wifi:{saved:['Old'],link:'idle'}};
 await n.refresh();assert.equal(n.label(),'Store online');assert.equal(n.status.ssid,'');assert.equal(calls,0);
});
test('Store online after a stale startup report or failed manual test leaves launch accessible',async()=>{
 const files={};
 const n=new Connection({wifiStatus:async()=>{files[status]=phone;return {connected:false}},request:async()=>({https:false})},Date.now,store(files));
 await n.refresh();assert.equal(n.label(),'Store online');
 await n.refresh(true);assert.equal(n.internet,false);assert.equal(n.label(),'Store online');assert.match(n.message,/Browser check failed/);
 const main=fs.readFileSync(path.join(__dirname,root,'main.js'),'utf8');
 const launch=main.slice(main.indexOf('async function launch('),main.indexOf("mode('web');failure="));
 assert.match(launch,/if\(!ready\)/);assert.doesNotMatch(launch,/openNetwork\(|net\.internet|net\.status\.connected/);
});
test('browser fallback recovers after a failed probe without repeating stable requests',async()=>{
 let now=1,calls=0;
 const n=new Connection({wifiStatus:async()=>({connected:true}),request:async()=>({https:++calls>1})},()=>now,store({}));
 await n.refresh();assert.equal(n.label(),'Unverified');
 now+=20000;await n.refresh();assert.equal(calls,1);
 now+=41000;await n.refresh();assert.equal(n.label(),'Online');assert.equal(calls,2)
});
test('a different connection cannot satisfy a requested Wi-Fi switch',async()=>{
 const files={[status]:{state:'online',device:{kind:'iphone'},wifi:{link:'connected',ssid:'Phone'}}};
 let checks=0;
 const n=new Connection({wifiConnect:async()=>{},request:async()=>{checks++;return {https:true}}},Date.now,store(files));
 await n.run('connect','Phone','example-only');await n.refresh();
 assert.equal(n.pending,'Phone');assert.equal(checks,0);
 files[status]=phone;await n.refresh();assert.equal(n.pending,'');assert.equal(checks,1);
});
test('current shared lease wins over stale local copy and falls back if the file is absent',()=>{
 const local={ip:'192.0.2.10',dns:['192.0.2.9']};
 const files={[live]:lease,'/app/uplink.json':local};
 const s=store(files);assert.equal(s.lease(),lease);assert.equal(s.status().connected,true);
 delete files[live];assert.equal(s.lease(),local);
 files[status]={state:'connecting',wifi:{ssid:'Phone',link:'connecting'}};
 assert.equal(s.status().connected,false);assert.equal(s.status().joining,true)
});
test('download retry refreshes source address after a hotspot change',async t=>{
 const Downloads=require(root+'downloads'),d=new Downloads();
 const seen=[];const EventEmitter=require('node:events'),{PassThrough}=require('node:stream');
 const orig=https.get;t.after(()=>{https.get=orig});
 https.get=(opts,cb)=>{
   const req=new EventEmitter();req.destroy=()=>{};seen.push(opts.localAddress);
   setImmediate(()=>{
    if(seen.length===1)return req.emit('error',{code:'EADDRNOTAVAIL'});
    const res=new PassThrough();res.statusCode=200;res.headers={};cb(res);res.end('{"ok":true}')
   });
   return req
 };
 const res=await d.read(null,0,false,'catalogue','example.invalid','/',{},()=>({ip:seen.length?'192.0.2.3':'192.0.2.2'}));
 assert(res.ok);assert.deepEqual(seen,['192.0.2.2','192.0.2.3']);
});
