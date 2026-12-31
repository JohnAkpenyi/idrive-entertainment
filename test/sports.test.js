'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const build=require('../apps/mgu_browser/library');
const Downloads=require('../apps/mgu_browser/downloads');
const Check=require('../apps/mgu_browser/playback_check');

test('Sports separates loading, live progress and stopping without recording event details',()=>{
    const c=new Check();
    c.begin('sports');
    const s={playerMode:true,playing:true,paused:false,currentTime:72,duration:Infinity,url:'private',title:'private'};
    c.sample(s);c.sample(s);
    assert.equal(c.active.name,'Sports');
    assert.equal(c.active.state,'Player loaded');
    c.sample({...s,currentTime:73});
    assert.equal(c.active.state,'Playback advanced');
    c.stop();c.begin('sports');
    c.sample({...s,paused:true});
    assert.equal(c.active.state,'Player loaded');
    assert(!JSON.stringify(c.rows).includes('private'));
    c.stop();assert.equal(c.active,null);
});

test('Sports opens only authorised matches, refreshes sources and distinguishes unavailable streams from network errors',async t=>{
    const calls=[],frames=[];
    let detail={sources:[{source:'x',embedUrl:'https://example.org/embed-v3/'}]};
    const key='dummy-sports-key';
    t.mock.method(Downloads.prototype,'read',async(name,ttl,force,group,host,path,headers)=>{
        assert.equal(headers['X-API-KEY'],key);
        const type=new URL(path,'https://example.org').searchParams.get('type');
        calls.push(type);
        if(type==='detail')assert.equal(ttl,0);
        return {success:true,data:{
            account:{plan:'free'},sports:[{id:'football'},{id:'other',premium:true}],
            matches:[{league:{name:'League'},matches:[{id:1,status:'inprogress',title:'A vs B'},{id:2,status:'inprogress',locked:true}]}],
            detail
        }[type]}
    });
    const library=build(__dirname,{read:(k,d)=>d,get:()=>key},()=>true,()=>{},active=>frames.push(active));
    t.after(()=>library.close());
    const url=await library.open('sports');
    const rpc=async body=>(await fetch(url+'api',{method:'POST',headers:{Origin:new URL(url).origin,'Content-Type':'application/json'},body:JSON.stringify(body)})).json();
    const page=await (await fetch(url)).text();
    assert.match(page,/frame.sandbox='allow-scripts allow-same-origin allow-presentation'/);
    assert.match(page,/btn\('Reload',reload\)/);
    assert(!page.includes(key));
    await rpc({op:'catalogue'});
    assert((await rpc({op:'list',sport:'other'})).error);
    assert.equal((await rpc({op:'list',sport:'football'})).matches.length,1);
    assert((await rpc({op:'detail',id:2})).error);
    assert.deepEqual(calls,['account','sports','matches']);
    const watch=()=>rpc({op:'detail',id:1,source:'2'});
    assert.match((await watch()).error,/compatible stream/);
    detail={locked:true};
    assert.match((await watch()).error,/plan/);
    detail={sources:['a','b'].map(source=>({source,embedUrl:'https://football77.org/embed-v3/?test='+source}))};
    assert.equal((await watch()).active,1);
    await rpc({op:'player',active:true});await rpc({op:'player',active:false});
    assert.deepEqual(frames,[true,false]);
});

test('offline video check accepts only a fixed diagnostic result and has no catalogue or control access',async t=>{
    const results=[];
    const app=build(__dirname,{read:(k,d)=>d,get:()=>assert.fail('credentials requested')},()=>true,()=>assert.fail('unexpected exit'));
    t.after(()=>app.close());
    const url=await app.open('diagnostic',label=>results.push(label));
    const page=await fetch(url);
    assert.match(page.headers.get('content-security-policy'),/media-src blob:/);
    const html=await page.text();
    assert.match(html,/MediaSource/);
    assert.match(html,/totalVideoFrames/);
    assert(!html.includes('https://'));
    assert.equal((await fetch(url+'control')).status,403);
    const send=async data=>(await fetch(url+'api',{method:'POST',headers:{Origin:new URL(url).origin,'Content-Type':'application/json'},body:JSON.stringify(data)})).status;
    for(const msg of [{op:'home'},{op:'catalogue'},{code:'constructor'},{code:'random data'}])assert.equal(await send(msg),403);
    assert.deepEqual(results,[]);
    assert.equal(await send({code:'ok'}),200);
    assert.match(results[0],/Video test passed/);
});

test('missing Sports timing stays inconclusive and stalled on-demand players retain their stage',()=>{
    const c=new Check();
    c.begin('sports');
    c.sample({playing:true,paused:true,currentTime:0});
    assert.equal(c.active.state,'Timing unconfirmed');
    c.begin(1);c.sample({playerMode:true,currentTime:0,paused:true});c.fail();
    assert.equal(c.rows[0].state,'Player loaded · No progress')
});

test('diagnostic shows a fixed WebGL category and rejects raw identifiers',()=>{
    const testVideo=require('../apps/mgu_browser/video_test');
    assert.match(testVideo.result('ok','software'),/WebGL Software/);
    assert.match(testVideo.result('decode','none'),/WebGL Unavailable/);
    for(const unknown of ['constructor','__proto__','GPU model 1234',null,{}])
        assert.equal(testVideo.result('ok',unknown),null)
});

test('direct playback failures preserve the furthest known stage without page details',()=>{
    const c=new Check();
    for(const [sample,label] of [
        [{issue:'network'},'Media network error'],[{issue:'decode'},'Video decode error'],
        [{hasMedia:true,playing:true,paused:false,currentTime:0},'Play requested · No duration'],
        [{hasMedia:true,playing:true,paused:false,duration:90},'Duration loaded · Stalled'],
        [{hasMedia:true,paused:true},'Media found · No progress'],
        [{issue:'private text'},'Page opened · No player']
    ]){
        c.begin(1);c.active.state='Page opened';c.sample(sample);c.fail();
        assert.equal(c.rows[0].state,label);
        assert(!JSON.stringify(c.rows).includes('private text'))
    }
});

test('two local codec probes report each result independently and reject arbitrary text',()=>{
    const video=require('../apps/mgu_browser/video_test');
    const html=video.page();
    assert.match(html,/hev1\.1\.6\.L90\.90/);
    assert.match(html,/avc1\.42C01E/);
    assert.match(video.result('ok','software','unsupported'),/^H.264 Pass · H.265 Error 4 · WebGL Software$/);
    assert.match(video.result('video','intel','ok'),/^H.264 Unsupported · H.265 Pass/);
    assert.equal(video.result('ok','software','constructor'),null);
    assert.equal(video.result('ok','software',{}),null);
    assert.equal(video.result('ok','software','secret'),null);
    assert.equal(video.result('ok','raw device','ok'),null);
    for(const name of ['video_sample','hevc_sample']){
        const sample=require('../apps/mgu_browser/'+name);
        assert(html.includes(sample));
        const file=Buffer.from(sample,'base64');
        for(const tag of [name==='hevc_sample'?'hev1':'avc1','moof','mdat','mp4a'])assert(file.includes(tag))
    }
});
