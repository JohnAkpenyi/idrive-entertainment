'use strict';
// Some renderers route the controller independently of the touchscreen.
// The kit already manages its own grab when it owns the full screen.
function wantsDial(display,allowed){
    const gpu=display.gpu;
    return !!(allowed&&gpu&&gpu.ready&&gpu.native&&gpu.info&&gpu.info.controller&&
        !display.own()&&display.active('MAIN')&&!process.env.MGU_NO_GRAB)
}
function row(targets,index,direction){
    const from=targets[index];if(!from)return 0;
    const levels=Array.from(new Set(targets.map(t=>t.y))).sort((a,b)=>a-b);
    const y=levels[(levels.indexOf(from.y)+direction+levels.length)%levels.length];
    let next=index,min=Infinity;
    targets.forEach((t,i)=>{
        if(t.y!==y)return;
        const distance=Math.abs(t.x+t.w/2-from.x-from.w/2);
        if(distance<min){min=distance;next=i}
    });
    return next
}
function move(point,action,delta,area){
    const x=point.x+(action==='rotate'?delta*20:0);
    const y=point.y+(action==='up'?-20:action==='down'?20:0);
    return {x:Math.min(area.w-4,Math.max(4,x)),y:Math.min(area.h-4,Math.max(4,y))}
}
// Anchor below YouTube's fixed dialog header. Keep a little overlap even
// on the short ID7 viewport, and aim the pointer at the same content area.
function scrollPoint(size){
    return {x:Math.round(size.w/2),y:Math.round(size.h*0.6)}
}
function wheel(view,steps,point,area){
    const x=point?Math.round(point.x*view.width/area.w):Math.round(view.width/2);
    const y=point?Math.round(point.y*view.height/area.h):Math.round(view.height*0.6);
    const distance=Math.round(view.height*0.47)*steps;
    return {delta:Math.max(-1000,Math.min(1000,distance)),options:{x,y}}
}
module.exports={wantsDial,row,move,scrollPoint,wheel};
