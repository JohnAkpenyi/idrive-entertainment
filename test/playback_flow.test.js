'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const makeStartup=require('../apps/mgu_browser/startup');
const youtube=require('../apps/mgu_browser/youtube');
const Check=require('../apps/mgu_browser/playback_check');
const player=require('../apps/mgu_browser/player_page');
const Pacing=require('../apps/mgu_browser/frame_pacing');

test('zero time or an unchanged resume position cannot leave a spinner running',t=>{
    t.mock.timers.enable({apis:['setTimeout']});
    const calls=[],a=makeStartup(item=>calls.push(item));
    for(const time of [0,124]){
        a.start(time);
        for(let i=0;i<119;i++){
            a.sample({currentTime:time,playing:true,paused:false});
            t.mock.timers.tick(1000)
        }
        t.mock.timers.tick(999);
        assert(!calls.includes(time));
        t.mock.timers.tick(1)
    }
    assert.deepEqual(calls,[0,124])
});
test('progress, cancel and replacement prevent stale source changes',t=>{
    t.mock.timers.enable({apis:['setTimeout']});
    const calls=[],a=makeStartup(item=>calls.push(item));
    a.start(1);a.start(2);
    a.sample({currentTime:141,playing:true});
    assert(a.sample({currentTime:142,playing:true}));
    t.mock.timers.tick(121000);a.start(3);a.stop();t.mock.timers.tick(121000);
    assert.deepEqual(calls,[])
});
test('alternate player stays on the same authorised title and resume point',()=>{
    for(const kind of ['tv','movie']){
        const p=player({feed:0,id:43,kind,s:2,e:7,time:89});
        const a=new URL(p.url),b=new URL(p.fallback);
        assert(p.matches(b.href));assert.equal(a.pathname,b.pathname);
        assert.equal(a.searchParams.get('player'),'jw');
        assert.equal(b.searchParams.get('player'),'default');
        assert.equal(b.searchParams.get('startAt'),'89');
        assert(!p.matches('https://example.org'+a.pathname))
    }
});
test('YouTube search encodes terms and play triggers apply only to video pages',()=>{
    const query='rock & pop #2?';
    const u=new URL(youtube.search(' '+query+' '));
    assert.equal(u.origin,'https://m.youtube.com');
    assert.equal(u.searchParams.get('search_query'),query);
    assert.equal(youtube.search('  '),'');assert.equal(youtube.video(u.href),'');
    assert.equal(youtube.video('https://youtube.com.example.org/watch?v=01234567890'),'');
    for(const p of ['watch?v=','shorts/','live/'])assert.equal(youtube.video('https://www.youtube.com/'+p+'01234567890'),'01234567890')
});
test('YouTube scales down only during sustained slow playback and resets on exit',()=>{
    const p=new Pacing();p.reset(800);
    for(let i=0;i<90;i++){p.arrive(i*66,false,null);p.draw()}
    assert.equal(p.width,800);
    for(let i=0;i<90;i++){p.arrive(i*66,true,null);p.draw()}
    assert.equal(p.width,704);p.reset();assert.equal(p.width,960)
});
test('local check keeps only three attempts and counts browser updates during playback',()=>{
    const c=new Check();
    c.begin(3);c.stop();c.begin(1,false);c.fail();c.begin(1,true);c.fail();c.begin(0);
    c.sample({currentTime:2,playing:true,title:'private'});c.sample({currentTime:3,playing:true,url:'private'});
    for(let i=0;i<=60;i++)c.frame(i*50,800);
    assert.equal(c.rows.length,3);assert(!JSON.stringify(c.rows).includes('private'));
    assert.equal(c.rate(c.rows[0]),'20 fps');assert.equal(c.rows[1].state,'Could not start');
    c.clear();assert.deepEqual(c.rows,[])
});

test('a resolved play call with no motion gets bounded retries until progress or a gesture',async t=>{
    t.mock.timers.enable({apis:['setTimeout']});
    let count=0;
    const a=require('../apps/mgu_browser/autoplay')(async()=>{count++},()=>true);
    const paused={playerMode:true,paused:true,currentTime:0,duration:19};
    const tick=async ms=>{t.mock.timers.tick(ms);await new Promise(r=>setImmediate(r))};
    a.start();a.media(paused);await tick(400);
    a.media({...paused,currentTime:.3});await tick(2300);assert.equal(count,2);
    a.media({...paused,paused:false,playing:true,currentTime:1.2});
    a.media(paused);await tick(5000);assert.equal(count,2);
    a.start();a.media(paused);await tick(400);a.stop();await tick(5000);assert.equal(count,3);
    a.start();a.media(paused);await tick(400);await tick(2300);await tick(4600);await tick(5000);
    assert.equal(count,6)
});
test('an incomplete secure probe does not misreport missing Widevine',()=>{
    const status=require('../apps/mgu_browser/playback');
    const probe=state=>status({secure:true,widevine:false,drm:{configuration:'no-cdm',state}});
    for(const state of ['timed-out','not-tested'])assert.equal(status.warning(probe(state)),'');
    assert.match(status.warning(probe('unavailable')),/Protected titles cannot play/);
    assert.equal(status.label(status({widevine:true,drm:{configuration:'no-cdm'}})),'Widevine detected');
    assert.equal(status.warning(status({secure:false,drm:{configuration:'no-cdm'}})),'')
});
test('Netflix samples exclude long pauses and keep no title or account data',()=>{
    const c=new Check();
    c.begin('Netflix');
    assert.equal(c.active.name,'Netflix');
    c.sample({playerMode:true,currentTime:0,playing:true,title:'private'});
    assert.equal(c.active.state,'Player loaded');
    c.sample({playing:true,currentTime:1});
    for(let i=0;i<=30;i++)c.frame(i*50,960);
    c.sample({playing:false,paused:true,currentTime:2});c.frame(5000,960);
    c.sample({playing:true,currentTime:3});
    for(let i=0;i<=30;i++)c.frame(55000+i*50,960);
    assert.equal(c.rate(c.active),'20 fps');assert(!JSON.stringify(c.rows).includes('private'))
});
test('reloading the active film or episode keeps both players on the selected title and time',()=>{
    for(const kind of ['movie','tv']){
        const initial=player({feed:0,id:47,kind,s:4,e:10,time:54});
        const next=initial.resume(357.8);
        for(const url of [next.url,next.fallback]){
            assert(initial.matches(url));
            assert.equal(new URL(url).searchParams.get('startAt'),'357');
        }
        assert.equal(new URL(initial.url).searchParams.get('startAt'),'54')
    }
});
test('only a confirmed unsupported key system triggers the phone screen',()=>{
    const unavailable=require('../apps/mgu_browser/playback').unavailable;
    const r={secure:true,widevine:false,drm:{state:'unavailable',error:'NotSupportedError'}};
    assert(unavailable(r));
    for(const result of [null,{}, {...r,secure:false},{...r,widevine:true},{...r,drm:{...r.drm,recognized:true}},
        {...r,drm:{...r.drm,error:'SecurityError'}},{...r,drm:{...r.drm,state:'timed-out'}}])assert(!unavailable(result))
});
test('local probe has no catalogue, browser controls or access to personal data',async()=>{
    let allowed=true;
    const lib=require('../apps/mgu_browser/library')('.',{},()=>allowed,()=>assert.fail());
    try{
        const url=await lib.open('support'),res=await fetch(url);
        assert.equal(res.status,200);
        assert.equal(res.headers.get('content-security-policy'),"default-src 'none'");
        assert.doesNotMatch(await res.text(),/script|iframe|https?:/i);
        for(const path of ['control','api'])assert.equal((await fetch(url+path)).status,403);
        allowed=false;assert.equal((await fetch(url)).status,403)
    }finally{lib.close()}
});
test('only failed alternate starts fall back once, with the same episode',()=>{
    const html=require('../apps/mgu_browser/pages').tv;
    const snippet=html.slice(html.indexOf('function needsPrimary('),html.indexOf('function watch('));
    const first={id:85,type:'tv'},args=[],ctx={active:{m:first,s:4,e:9,feed:4,direct:true,last:0},watch:(...v)=>args.push(v)};
    require('node:vm').runInNewContext(snippet,ctx);
    ctx.showStreams(true);assert.deepEqual(args[0],[first,4,9,0,true]);
    assert(!ctx.needsPrimary(ctx.active,false));
    for(const override of [{feed:0},{direct:false},{last:123},{advanced:true}])
        assert(!ctx.needsPrimary({...ctx.active,...override},true))
});
test('all alternate sources retry the same title and timestamp once on the primary player',()=>{
    for(const kind of ['movie','tv']){
        const selection={kind,id:85077,s:2,e:5,time:83};
        const first=player({...selection,feed:0});
        assert.equal(first.primary,null);
        for(const feed of [1,2,4,6,7,8]){
            const other=player({...selection,feed});
            assert.equal(other.primary.url,first.url);
            assert.equal(other.primary.fallback,first.fallback);
            assert.equal(other.primary.primary,null);
            assert(!other.primary.matches(other.url));
            assert(!other.primary.matches('https://example.org'));
        }
    }
});

test('slow cinema navigation keeps waiting until playback or the two minute deadline',async t=>{
    t.mock.timers.enable({apis:['setTimeout','Date']});
    let fallback=0,played=0;
    const startup=makeStartup(()=>fallback++);
    const autoplay=require('../apps/mgu_browser/autoplay')(async()=>{played++},()=>true);
    for(const kind of ['movie','tv']){
        startup.start(kind);autoplay.start(startup.waitMs);
        t.mock.timers.tick(10000);
        assert(startup.pendingNavigation(Error('Page.navigate: Zeitlimit')));
        assert(startup.pendingNavigation(Error('The page took too long to open')));
        assert(startup.pendingNavigation(Error('Browser request timed out')));
        assert(!startup.pendingNavigation(Error('net::ERR_NAME_NOT_RESOLVED')));
        t.mock.timers.tick(99000);
        const sample={playerMode:true,paused:true,currentTime:0,duration:3600};
        startup.sample(sample);autoplay.media(sample);
        t.mock.timers.tick(400);await new Promise(r=>setImmediate(r));
        assert.equal(played,kind==='movie'?1:2);
        const moving={...sample,paused:false,currentTime:1.5,playing:true};
        autoplay.media(moving);assert(startup.sample(moving));
        assert(!startup.pendingNavigation(Error('Page.navigate: Zeitlimit')));
        t.mock.timers.tick(121000);
        assert.equal(fallback,0);
    }
});
test('embedded cinema waits two minutes before suggesting a different player',()=>{
    const pages=require('../apps/mgu_browser/pages');
    for(const kind of ['movie','tv','recent']){
        assert.match(pages[kind],/tip\.remove\(\),12500\)\s*\},120000\)/);
    }
});
test('protected service diagnostics use service names without URLs',()=>{
    const c=new Check();
    for(const service of ['Disney+','Prime Video','Netflix']){
        c.begin(service);c.sample({playing:true,currentTime:1,url:'private'});
        assert.equal(c.active.name,service);
    }
    assert(!JSON.stringify(c.rows).includes('private'))
});

test('cinema autoplay can retry when a placeholder finally receives metadata, respecting a manual stop',async t=>{
    t.mock.timers.enable({apis:['setTimeout','Date']});
    let count=0;
    const a=require('../apps/mgu_browser/autoplay')(async()=>{count++},()=>true);
    const tick=async ms=>{t.mock.timers.tick(ms);await new Promise(r=>setImmediate(r))};
    const paused={playerMode:true,paused:true,currentTime:0,duration:0};
    a.start(120000);a.media(paused);
    await tick(1300);await tick(2300);await tick(4600);await tick(85000);
    assert.equal(count,3);
    a.media({...paused,duration:3000});await tick(400);
    assert.equal(count,4);
    a.stop();a.media({...paused,duration:3000});await tick(10000);
    assert.equal(count,4)
});
