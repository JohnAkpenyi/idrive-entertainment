'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const root='../apps/mgu_browser/';
const nav=require(root+'dial_navigation');
test('dial routing is independent of touch and releases if parked focus is lost',()=>{
 const display={gpu:{ready:true,native:true,touch:false,info:{controller:true}},own:()=>false,active:()=>true};
 assert.equal(nav.wantsDial(display,true),!process.env.MGU_NO_GRAB);
 assert.equal(nav.wantsDial(display,false),false);
 assert.equal(nav.wantsDial({...display,active:()=>false},true),false);
 assert.equal(nav.wantsDial({...display,own:()=>true},true),false);
 display.gpu.info.controller=false;
 assert.equal(nav.wantsDial(display,true),false);
 assert.equal(nav.wantsDial({...display,gpu:null},true),false)
});
test('keyboard tilts wrap and choose the nearest column on a shorter row',()=>{
 const keys=[{x:0,y:0,w:60},{x:64,y:0,w:60},{x:128,y:0,w:60},{x:0,y:70,w:120},{x:128,y:70,w:60}];
 assert.equal(nav.row(keys,0,1),3);assert.equal(nav.row(keys,2,1),4);
 assert.equal(nav.row(keys,4,-1),2);assert.equal(nav.row(keys,2,-1),4);
 assert.equal(nav.row([],0,-1),0)
});
test('dial pointer stays within the page and away from the app toolbar',()=>{
 const area={w:1600,h:450};
 let p=nav.move({x:800,y:225},'rotate',3,area);
 assert.deepEqual(p,{x:860,y:225});
 p=nav.move(p,'up',0,area);assert.equal(p.y,205);
 p=nav.move(p,'rotate',-99,area);assert.equal(p.x,4);
 for(let i=0;i<30;i++)p=nav.move(p,'down',0,area);
 assert.deepEqual(p,{x:4,y:446})
});
test('native fallback buttons and shortcuts ship with the Store build',()=>{
 const ids=require(root+'app.json').screens[0].buttons.map(b=>b[0]);
 for(const name of ['PREVIOUS','NEXT','SELECT','UP','DOWN','BACK','TOOLS'])assert(ids.includes('BTN_'+name));
 const pages=require(root+'pages');
 for(const page of [pages.tv,pages.movie]){
    assert.match(page,/action==='shortcut'/);assert.match(page,/window.dialSubmit/);
    assert.match(page,/focusTitle\(\)/)
 }
});
test('a turn and push together select the new item only once',()=>{
 let index=0;const chosen=[];
 const Dial=require(root+'browser_controller'),d=new Dial({focus:n=>index+=n,press:()=>chosen.push(index)});
 const feed=(turn,push)=>d.feed({frontRotaryEncoderOperation:turn,frontRotaryEncoderPushButton:push,frontRotaryEncoderDeflection:0});
 feed(31,0);feed(32,1);feed(32,2);feed(32,0);assert.deepEqual(chosen,[1])
});
test('YouTube wheel keeps the scroll anchor inside the dialog at both playback widths',()=>{
 for(const width of [704,800,1280]){
  const area={w:1600,h:452},view={width,height:Math.round(width*area.h/area.w)};
  const pointer=nav.scrollPoint(area);
  const down=nav.wheel(view,1),up=nav.wheel(view,-1,pointer,area);
  assert.equal(down.options.x,width/2);
  assert.ok(down.options.y>view.height/2&&down.options.y<view.height);
  assert.ok(Math.abs(up.options.y-down.options.y)<=1);
  assert.ok(down.delta>0&&down.delta<view.height/2);
  assert.equal(up.delta,-down.delta);
  assert.equal(nav.wheel(view,16).delta,1000);assert.equal(nav.wheel(view,-16).delta,-1000);
  assert.equal(nav.wheel(view,1,{x:400,y:300},area).options.x,width/4)
 }
});
