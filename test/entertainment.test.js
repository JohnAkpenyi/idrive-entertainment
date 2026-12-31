'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const root='../apps/mgu_browser/';
const Gate=require(root+'park_gate'),Drive=require(root+'drive'),Connection=require(root+'connection'),Dial=require(root+'browser_controller');
test('foreground while reversing is reserved for the vehicle camera',async()=>{
 let now=0,visible=true;const h={},provider={available:true};
 const m=Drive.monitor({ui:{isVisible:()=>visible},signals:{watch:async(iface,id,c)=>{Object.assign(h,c);return provider}}},()=>now);
 await Promise.resolve();
 h.statusCarSpeed2({speedVehicleCentreOfGravity:640});
 const gear=v=>h.statusGearboxDrive({statusActualStageDrive:v});
 gear(2);assert(!m.tick());assert(m.gate.reverseConfirmed);
 gear(4);assert(m.tick());assert(!m.gate.reverseConfirmed);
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
test('only a user-requested reconnect may switch the Store hotspot',async()=>{
 let now=0,joins=0,connected=false;
 const n=new Connection({wifiStatus:async()=>({shared:true,saved:true,ssid:'Phone',connected}),wifiReconnect:async()=>++joins,request:async()=>({https:true})},()=>now);
 await n.refresh();await n.refresh();assert.equal(joins,0);
 now=121000;connected=true;await n.refresh();assert.equal(joins,0);assert(n.internet);
 connected=false;await n.refresh();assert.equal(joins,0);
 assert(await n.run('reconnect'));assert.equal(joins,1);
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

test('overlapping Reverse and Park selectors retain only audio eligibility until both report Park',async()=>{
 const signals={};let now=0;
 const monitor=Drive.monitor({ui:{isVisible:()=>true},signals:{watch:async(i,v,handlers)=>{Object.assign(signals,handlers);return {available:true}}}},()=>now);
 await Promise.resolve();
 const gear=g=>signals.statusGearboxDrive({statusActualStageDrive:g});
 const selection=g=>signals.DataPowerTrain2({statusGearSelectionDrive:g});
 gear(2);selection('R');assert(!monitor.tick());assert(monitor.gate.reverseConfirmed);
 gear(1);assert(!monitor.tick());assert(monitor.gate.parkingShift);assert(!monitor.gate.canResume());
 now+=300;selection(3);assert(monitor.tick());assert(!monitor.gate.parkingShift);assert(!monitor.gate.canResume());
 signals.statusCarSpeed2({speedVehicleCentreOfGravity:0});assert(monitor.gate.canResume());
 selection('R');gear(4);assert(!monitor.gate.parkingShift);assert(!monitor.gate.reverseConfirmed);
});

test('forward selection supports both BMW sources and yields to reverse or provider loss',async()=>{
 for(const [source,field,gears] of [
    ['statusGearboxDrive','statusActualStageDrive',['D',4]],
    ['DataPowerTrain2','statusGearSelectionDrive',['_1',5,13,'_9']]
 ]){
    const signals={},provider={available:true};
    const monitor=Drive.monitor({ui:{isVisible:()=>true},signals:{watch:async(i,v,h)=>{Object.assign(signals,h);return provider}}});
    await Promise.resolve();
    for(const gear of gears){
        signals[source]({[field]:gear});assert(monitor.tick());assert(monitor.gate.forward);
        assert(!monitor.gate.canResume());signals[source]({[field]:2});assert(!monitor.tick());assert(!monitor.gate.forward)
    }
    signals[source]({[field]:gears[0]});provider.available=false;monitor.tick();assert(!monitor.gate.forward)
 }
});
test('optional phone state interrupts on actual calls only and tolerates missing providers',async()=>{
    const h={},phone={available:true};
    const ui={isVisible:()=>true},m=Drive.monitor({ui,signals:{watch:async(i,n,c)=>{
        Object.assign(h,c);return c.aggregatedCallState?phone:{available:true}
    }}});
    await Promise.resolve();
    const call=h.aggregatedCallState;
    let changes=0;m.gate.onCallChange=()=>{changes++;m.tick()};
    call('DISCONNECTED');call('CONNECTED');call(null);assert(m.tick());assert.equal(changes,0);
    for(const state of [1,'active',{value:'DIALING'},'held',2,3,4,'unknown',-1,0.5]){call(state);assert(!m.tick())}
    assert.equal(changes,1);call({value:0});assert(m.tick());assert.equal(changes,2);
    call('incoming');assert(!m.tick());phone.available=false;assert(m.tick());
    const missing=Drive.monitor({ui,signals:{watch:(i,n,c)=>{
        if(c.aggregatedCallState)throw Error('not supported');
        return Promise.resolve({available:true})
    }}});
    assert(missing.tick())
});
