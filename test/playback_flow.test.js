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
        for(let i=0;i<16;i++){
            a.sample({currentTime:time,playing:true,paused:false});
            t.mock.timers.tick(1000)
        }
    }
    assert.deepEqual(calls,[0,124])
});
test('progress, cancel and replacement prevent stale source changes',t=>{
    t.mock.timers.enable({apis:['setTimeout']});
    const calls=[],a=makeStartup(item=>calls.push(item));
    a.start(1);a.start(2);
    a.sample({currentTime:141,playing:true});
    assert(a.sample({currentTime:142,playing:true}));
    t.mock.timers.tick(18000);a.start(3);a.stop();t.mock.timers.tick(18000);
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
