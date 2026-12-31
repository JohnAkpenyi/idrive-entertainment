'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
function setup(){
    class Daemon {}
    const replies=[],calls=[],pages=[];
    const context={Daemon,FEEDS:{home:'home',subs:'subs'},YT:'https://www.youtube.com',feedItems:j=>j.items};
    vm.runInNewContext(fs.readFileSync(require.resolve('../native/search_pages.js'),'utf8'),context);
    const d=new Daemon();
    d.emit=m=>replies.push(m);
    d.account={gen:1,client:()=>({}),token:async force=>force?'new':'old',
        browse:async which=>{calls.push(which);return pages.shift()},
        json:async(method,url,body,headers)=>{calls.push([body.continuation,headers.Authorization]);return pages.shift()}};
    return {d,replies,calls,pages}
}
test('signed feeds drain large responses, follow continuations, refresh once and stop on repeated tokens',async()=>{
    const {d,replies,calls,pages}=setup();
    const next=continuation=>({nextContinuationData:{continuation}});
    pages.push({status:200,j:{items:Array.from({length:123},(_,i)=>i),contents:{sectionListRenderer:{
        continuations:[next('sections')],contents:[{horizontalListRenderer:{continuations:[next('row')]}},
            {tileRenderer:{continuations:[next('ignore')]}}]}}}},
        {status:401},{status:200,j:{items:[123],onResponseReceivedActions:[{appendContinuationItemsAction:{
            continuationItems:[{continuationItemRenderer:{continuationEndpoint:{continuationCommand:{token:'last'}}}}]}}]}},
        {status:503},{status:200,j:{items:[124],continuationContents:{horizontalListContinuation:{continuations:[next('row')]}}}},
        {status:200,j:{items:[125]}});
    const more=()=>d.feedPage('subs',3,true);
    await d.feedPage('subs',3,false);
    await more();await more();await more();
    assert.deepEqual(calls,['subs']);assert.equal(replies.at(-1).more,true);
    await d.feedPage('home',3,true);await d.feedPage('subs',2,true);
    await Promise.all([more(),more()]);assert.equal(replies.length,5);
    await more();assert(replies.at(-1).error);
    await more();await more();
    assert.deepEqual(calls,['subs',['sections','Bearer old'],['sections','Bearer new'],['row','Bearer old'],['row','Bearer old'],['last','Bearer old']]);
    assert.equal(replies.at(-1).more,false);
    assert.deepEqual(replies.flatMap(m=>m.items||[]),Array.from({length:126},(_,i)=>i));
    assert(replies.every(m=>!m.token&&!m.continuation))
});
test('in-flight signed feed cannot overwrite another feed or cross an account change',async()=>{
    const {d,replies,pages}=setup();
    pages.push({status:200,j:{items:[1]}});
    await Promise.all([d.feedPage('home',1,false),d.feedPage('subs',2,false)]);
    assert.equal(replies.length,1);assert.equal(replies[0].which,'subs');
    const load=d.feedPage('home',3,false);d.account.gen++;await load;
    assert.equal(replies.length,1)
});
