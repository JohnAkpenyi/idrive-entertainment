'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {handler,pageGesture}=require('../apps/mgu_browser/touch');
const rect={x:0,y:68,w:1600,h:460};
test('taps use the display origin and adapt to the browser resolution',()=>{
 for(const width of [704,800,960,1280]){
    const move=pageGesture(rect,{width,height:230},800,298);
    assert.equal(move(801,301,false),undefined);
    assert.deepEqual(move(807,299,true),{tap:{x:width/2,y:115}})
 }
 const edge=pageGesture(rect,{width:800,height:230},800,70);
 assert.equal(edge(800,67,true),undefined)
});
test('quick swipes with no move event scroll instead of opening a title',()=>{
 const move=pageGesture(rect,{width:800,height:230},900,480);
 assert.deepEqual(move(516,475,true),{deltaY:0,options:{x:450,y:206,deltaX:192}})
});
test('vertical swipes keep one scroll target and include motion on release',()=>{
 const move=pageGesture(rect,{width:800,height:230},900,480);
 const first=move(895,392,false),last=move(890,400,true);
 assert.equal(first.deltaY,44);assert.equal(last.deltaY,-4);
 assert.deepEqual(first.options,{x:450,y:206,deltaX:0});
 assert.deepEqual(last.options,first.options);
 assert.equal(move(900,400,true),undefined)
});
test('a gesture belongs to one view and cannot trigger a second release',()=>{
 const received=[];
 const touch=handler((x,y)=>(px,py,end)=>received.push([x,y,px,py,end]));
 touch(1,5,6);touch(2,8,9);touch.cancel();touch(3,9,10);
 touch(1,56,20);touch(3,56,20);touch(3,56,20);
 assert.deepEqual(received,[[5,6,8,9,false],[56,20,56,20,true]])
});
