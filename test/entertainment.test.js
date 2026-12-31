'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const root='../apps/mgu_browser/';
const Gate=require(root+'park_gate'),Drive=require(root+'drive'),Connection=require(root+'connection'),Dial=require(root+'browser_controller');
test('foreground is enough: movement, stale and missing vehicle signals do not block',async()=>{
 let now=0,visible=true;const h={},provider={available:true};
 const m=Drive.monitor({ui:{isVisible:()=>visible},signals:{watch:async(iface,id,c)=>{Object.assign(h,c);return provider}}},()=>now);
 await Promise.resolve();
 h.statusCarSpeed2({speedVehicleCentreOfGravity:640});
 const gear=v=>h.statusGearboxDrive({statusActualStageDrive:v});
 gear(2);assert(m.tick());
 now+=6000;assert(m.tick());
 h.statusCarSpeed2({speedVehicleCentreOfGravity:9999});gear(1);assert(m.tick());
 provider.available=false;assert(m.tick());
 visible=false;assert(!m.tick());
});
test('background blocks once and recovers in the foreground',()=>{
 let t=0,stops=0;const g=new Gate(()=>t);
 g.onBlock=()=>++stops;
 g.setVisible(true);assert(g.check().allowed);
 g.updateSpeed(640);assert(g.check().allowed);
 g.updateGear(2);t+=2500;assert(g.check().allowed);
 g.setVisible(false);const blocked=g.check();
 assert(!blocked.allowed);assert.equal(blocked.reason,'Browser is in the background');
 assert.equal(stops,1);
 g.setVisible(true);g.updateSpeed(0);g.updateGear(1);assert(g.check().allowed);
 g.unavailable();assert(g.check().allowed);assert.equal(stops,1);
});
test('rotary wrap, press edges, four tilt directions and spatial focus',()=>{
 const out=[];const d=new Dial({focus:x=>out.push(x),press:()=>out.push('press'),toolbar:()=>out.push('left'),keyboard:()=>out.push('right'),scroll:x=>out.push(x)});
 const input=(k,pb=0,df=0)=>d.feed({frontRotaryEncoderOperation:k,frontRotaryEncoderPushButton:pb,frontRotaryEncoderDeflection:df});
 input(65535);input(0);input(65535);input(65535,1);input(65535,2);for(const dir of [1,4,7,10])input(65535,0,dir);
 assert.deepEqual(out,[1,-1,'press',-220,'right',220,'left']);
 const grid=[[0,0],[60,0],[0,50]].map(([x,y])=>({x,y,w:40,h:30}));
 assert.equal(Drive.move(grid,0,'down'),2);assert.equal(Drive.move(grid,0,'right'),1);
});
test('saved hotspot retry is rate limited and never replaces an active fallback',async()=>{
 let now=0,joins=0,connected=false;
 const n=new Connection({wifiStatus:async()=>({shared:true,saved:true,ssid:'Phone',connected}),wifiReconnect:async()=>++joins,request:async()=>({https:true})},()=>now);
 await n.refresh();await n.refresh();assert.equal(joins,1);
 now=121000;connected=true;await n.refresh();assert.equal(joins,1);assert(n.internet);
 connected=false;await n.refresh();assert.equal(joins,2);
});
test('Wi-Fi scan and explicit join validate input without retaining password',async()=>{
 let sent=0;
 const n=new Connection({wifiScan:async()=>({networks:[{ssid:''},{ssid:'Phone'}]}),wifiConnect:async()=>++sent});
 await n.run('scan');assert.equal(n.list.length,1);
 assert.equal(await n.run('connect','Phone','short'),false);
 assert(await n.run('connect','Phone','test-only-passphrase'));assert.equal(sent,1);
 assert(!JSON.stringify(n).includes('test-only-passphrase'));
});
test('local portal denies foreign origins and closes access on lost parking signal',async()=>{
 let ok=true;
 const lib=require(root+'library')('.', {read:()=>[]},()=>ok,()=>{});
 try{
  const url=await lib.open('movie'),origin=new URL(url).origin;
  const post=o=>fetch(url+'api',{method:'POST',headers:{Origin:o,'Content-Type':'application/json'},body:JSON.stringify({op:'init'})});
  assert.equal((await post('https://invalid.example')).status,403);
  assert.deepEqual(await (await post(origin)).json(),[]);
  ok=false;assert.equal((await post(origin)).status,403);
 }finally{lib.close()}
});
test('templates use isolated frames with no popup, top navigation or form permission',()=>{
 const pages=require(root+'pages');
 for(const page of Object.values(pages)){
  assert.match(page,/frame.sandbox='allow-scripts allow-same-origin allow-presentation'/);
  assert.doesNotMatch(page,/allow-popups|allow-top-navigation/);
  assert.match(page,/connect-src 'self'/);
  new (require('node:vm').Script)(page.split('<script>')[1].split('</script>')[0]);
 }
 assert.equal(require(root+'personal'),null);
});
test('temporary transport failure retries once, access refusal never retries',async()=>{
 const https=require('https'),Emitter=require('events'),original=https.get;
 const codes=[503,200,403],lib=require(root+'library')('.', {get:()=>'',read:()=>null},()=>true,()=>{});
 https.get=(_,cb)=>{
   const req=new Emitter();req.destroy=()=>{};
   setImmediate(()=>{
     const res=new Emitter();res.statusCode=codes.shift();res.resume=res.setEncoding=()=>{};
     cb(res);res.emit('data','{"results":[]}');res.emit('end')
   });
   return req
 };
 try {
   const url=await lib.open('movie');
   const load=async()=> (await fetch(url+'api',{method:'POST',headers:{Origin:new URL(url).origin,'Content-Type':'application/json'},body:JSON.stringify({op:'fetch',path:'movie/popular'})})).json();
   assert.deepEqual(await load(),{results:[]});assert.equal(codes.length,1);
   assert.deepEqual(await load(),{results:[]});assert.equal(codes.length,1);
   lib.clear();assert((await load()).error);assert.equal(codes.length,0);
 }finally{https.get=original;lib.close()}
});
