'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const dir=path.join(__dirname,'..','apps','mgu_browser');
test('eight local tiles stay in the same order as the dial actions',()=>{
 const menu=fs.readFileSync(path.join(dir,'Menu.html.txt'),'utf8');
 assert.match(menu,/<header>.*<button id="wifi" aria-label="Wi-Fi".*<\/header>/);
 const ids=Array.from(menu.split('<section id="tiles"')[1].matchAll(/<button id="(\w+)" aria-label="([^"]+)"/g));
 const labels=ids.map(m=>m[2]);
 assert.deepEqual(labels,['Movies','TV Shows','Sports','Crunchyroll','YouTube','Netflix','Prime Video','Disney+']);
 const main=fs.readFileSync(path.join(dir,'main.js'),'utf8').split('mgu.run(')[0];
 assert.deepEqual(Array.from(main.matchAll(/^ \['([^']+)',/gm),m=>m[1]),labels);
 assert(!menu.includes('https://'));assert.equal((menu.match(/data:image\//g)||[]).length,5);
 const marks=require(path.join(dir,'marks'));
 assert.equal(marks.length,8);
 for(const item of marks)assert.equal(zlib.inflateSync(Buffer.from(item,'base64')).length,420*218*4);
});
test('Saved titles stay removed, history and resume remain available',async()=>{
 const lib=require(path.join(dir,'library'))('.', {read:()=>[]},()=>true,()=>{});
 await assert.rejects(lib.open('saved'),/Unknown app/);
 for(const page of Object.values(require(path.join(dir,'pages'))).slice(0,2)){
    assert.match(page,/Continue Watching/);assert.match(page,/Watch history/);
    assert.doesNotMatch(page,/My List|Use \+ to save/);
 }
});
const Connection=require(path.join(dir,'connection'));
test('switching from a working hotspot waits for the selected SSID then probes internet',async()=>{
 let current='Phone A',requests=0,joins=0,now=3000;
 const n=new Connection({
    wifiStatus:async()=>({shared:true,connected:true,ssid:current,saved:true}),
    wifiScan:async()=>({networks:[{ssid:'Phone B',secure:true,signal:-70},{ssid:'Phone A',current:true},{ssid:'Phone B',secure:true,signal:-61},{ssid:'Public',secure:false},{ssid:''}]}),
    wifiConnect:async s=>{assert.equal(s,'Phone B');joins++},
    request:async()=>{requests++;return {https:true}}
 },()=>now);
 await n.refresh();assert(n.internet);assert.equal(requests,1);
 await n.run('scan');assert.deepEqual(n.list.map(x=>x.ssid),['Phone A','Phone B','Public']);
 assert.equal(n.list[1].signal,-61);
 await n.run('connect','Phone B','demo-test-only');assert.equal(joins,1);
 await n.refresh();assert.equal(n.pending,'Phone B');assert(!n.internet);assert.equal(requests,1);
 current='Phone B';now+=3000;await n.refresh();assert.equal(n.pending,'');assert(n.internet);assert.equal(requests,2);
 assert(!JSON.stringify(n).includes('demo-test-only'));
});
test('failed handoff times out and manual entry accepts valid UTF-8 network names',async()=>{
 let t=0;const n=new Connection({wifiConnect:async()=>{},wifiStatus:async()=>({connected:true,ssid:'Old'})},()=>t);
 assert(!Connection.validSSID('bad\nnetwork'));assert(!Connection.validSSID('😀'.repeat(9)));
 assert(await n.run('connect','Café','temporary'));t=46000;
 await n.refresh();assert(!n.pending);assert(!n.internet);assert.match(n.message,/failed/i);
});
test('media diagnostics distinguish no CDM, a capability, and failed checks',()=>{
 const status=require(path.join(dir,'playback'));
 assert.match(status({drm:{configuration:'no-cdm'}}),/unavailable/);
 assert.match(status({widevine:false}),/unavailable/);
 assert.match(status({widevine:true}),/depends on the service/);
 assert.match(status(null),/unavailable/);
});
const sessions=require(path.join(dir,'sessions'));
const profile={supported:true,siteStorage:true,rememberSessions:true,rememberCache:false};
test('session checks preserve the active profile and cache preferences',async()=>{
 const calls=[];
 const browser={request:async op=>{calls.push(op);return profile}};
 assert.equal(await sessions.prepare(browser,()=>true),'');
 assert.deepEqual(calls,['privacyStatus']);
 assert.match(sessions.status({...profile,storage:{state:'failed'}}),/renewed/);
 assert.match(sessions.status({...profile,siteStorage:false}),/unavailable/);
});
test('enable a disabled session store once without touching cache or requesting credentials',async()=>{
 let saved=false;const calls=[];
 const browser={request:async(op,options)=>{
    calls.push(op);
    if(op==='privacyConfigure'){
       assert.deepEqual(options,{prefs:{rememberSessions:true}});
       saved=true;
    }
    return {...profile,rememberSessions:saved};
 }};
 assert.equal(await sessions.prepare(browser,()=>true),'');
 assert.equal(await sessions.prepare(browser,()=>true),'');
 assert.deepEqual(calls,['privacyStatus','privacyConfigure','privacyStatus']);
});
test('cancelled launches and unsupported browser versions leave preferences alone',async()=>{
 const calls=[];
 const browser={request:async op=>{calls.push(op);return {...profile,rememberSessions:false}}};
 assert.match(await sessions.prepare(browser,()=>false),/off/);
 assert.deepEqual(calls,['privacyStatus']);
 assert.match(await sessions.prepare({request:async()=>{throw Error()}},()=>true),/Could not check/);
});
test('Crunchyroll login and device browser profiles remain wired on both platforms',()=>{
 const swift=fs.readFileSync(path.join(dir,'../../macOS/main.swift'),'utf8');
 const js=fs.readFileSync(path.join(dir,'main.js'),'utf8');
 for(const source of [js,swift]){
    assert.match(source,/sso\.crunchyroll\.com/);
    assert.match(source,/https:\/\/www\.crunchyroll\.com\//);
 }
 assert.match(swift,/"youtube":2/);
 assert.match(swift,/\["netflix","prime","disney","crunchyroll"\]\.contains\(service.id\)/);
 assert.match(js,/sessions.prepare\(browser,active\)/);
 assert.match(js,/browser.start\(url,\{restore:false\}\)/);
});
