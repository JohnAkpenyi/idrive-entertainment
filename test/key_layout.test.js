'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const layout=require('../apps/mgu_browser/key_layout'),nav=require('../apps/mgu_browser/dial_navigation');
test('full keyboard offers all printable ASCII, including zero and ambiguous letters',()=>{
    const keys=new Set(' ');
    for(const caps of [true,false])for(const symbols of [true,false]){
        const rows=layout.rows(caps,symbols);
        assert.equal(rows.length,4);
        for(const line of rows){assert.equal(line.length,10);for(const c of line)keys.add(c)}
    }
    assert.equal(keys.size,95);
    for(let i=32;i<127;i++) assert(keys.has(String.fromCharCode(i)))
});
test('keyboard fits masked dialog and full screen, keeps submit last and sends exact input',()=>{
    for(const box of [{x:140,y:104,w:1320,h:367},{x:64,y:86,w:1472,h:398}]){
        const targets=[],actions=[];const fire=name=>()=>actions.push(name);
        layout.draw((x,y,w,h,label,run,key)=>targets.push({x,y,w,h,label,run,key}),box,
            {caps:false,symbols:false,insert:c=>actions.push(c),cancel:fire('cancel'),erase:fire('delete'),
             clear:fire('clear'),changeCase:fire('case'),changeLayer:fire('symbols'),submitLabel:'Save and open',submit:fire('save')});
        assert.equal(targets.length,47);
        assert.equal(targets.at(-1).label,'Save and open');
        for(const [i,t] of targets.entries()){
            assert(t.x>=box.x&&t.y>=box.y&&t.x+t.w<=box.x+box.w+0.01&&t.y+t.h<=box.y+box.h+0.01);
            assert(t.w>=100&&t.h>=60);
            for(const r of targets.slice(0,i))assert(t.x>=r.x+r.w||t.y>=r.y+r.h);
        }
        assert.equal(nav.row(targets,0,1),10);
        for(const label of ['q','0','@','_','Space','ABC','#+=','Clear','Delete','Save and open','Cancel'])
            targets.find(t=>t.label===label).run();
        assert.deepEqual(actions,['q','0','@','_',' ','case','symbols','clear','delete','save','cancel']);
    }
});
