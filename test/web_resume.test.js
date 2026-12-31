'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const root='../apps/mgu_browser/',resume=require(root+'web_resume');
test('only recognised watch routes survive an interruption, with no login or tracking information',()=>{
 for(const [name,host,path] of [['Netflix','www.netflix.com','/watch/123'],['Disney+','www.disneyplus.com','/en-gb/browse/play/abc-123'],['Prime Video','www.amazon.co.uk','/gp/video/detail/B00123456'],['YouTube','m.youtube.com','/watch?v=example-123']]){
    const service=[name,'','',[host]],base='https://'+host;
    const url=resume.watchURL(service,base+path+(name==='YouTube'?'&':'?')+'private=example#data');
    assert.equal(url,base+path+(name==='YouTube'?'&hl=en-GB':''));
    assert.equal(resume.watchURL(service,base+'/login?next='+path),'');
    assert.equal(resume.watchURL(service,base+'.example.org'+path),'');
    assert.equal(resume.watchURL(service,'https://user@'+host+path),'');
    const target=resume.capture(service,url,null,{currentTime:79.5,playing:true},100);
    if(name==='YouTube')assert.match(target.url,/&t=79s$/);
    assert(!resume.due(target,false,2000));assert(!resume.due(target,true,2100));assert(resume.due(target,true,3300));
    assert(!resume.due(target,false,3600));assert(!resume.due(target,true,181000))
 }
});
test('browser return honours pause, end and loss of focus during the settle interval',()=>{
 assert.equal(resume.capture(['Movies'],'',null,{},0),null);
 assert.equal(resume.capture(['Sports'],'',{sport:'x'},{ended:true},0),null);
 const saved=resume.capture(['Movies'],'',{kind:'movie',id:9},{paused:true,playing:true,currentTime:47.6},0);
 assert.equal(saved.selection.time,47);assert(!saved.automatic);assert(!resume.due(saved,true,9000))
});
test('local catalogue reopens one validated episode and consumes its bookmark only once',async t=>{
 const lib=require(root+'library')(__dirname,{read:(k,d)=>d},()=>true,()=>{},()=>{},()=>true);
 t.after(()=>lib.close());
 let url=await lib.open('tv');
 const rpc=async body=>(await fetch(url+'api',{method:'POST',headers:{Origin:new URL(url).origin,'Content-Type':'application/json'},body:JSON.stringify(body)})).json();
 const choice={id:123,kind:'tv',s:3,e:5,feed:0,time:0};
 assert((await rpc({...choice,op:'openPlayer',url:'https://unexpected.test'})).opened);
 const saved=resume.capture(['TV Shows'],'',lib.selection(),{currentTime:56.3,playing:true},0);
 assert.deepEqual(saved.selection,{...choice,time:56,direct:true});
 url=await lib.open('tv',null,saved.selection);
 assert.deepEqual((await rpc({op:'init'})).resume,saved.selection);
 assert.deepEqual(await rpc({op:'init'}),[]);
 assert((await rpc({...choice,op:'embedded',id:-3})).error);
 assert.equal(lib.selection(),null)
});
