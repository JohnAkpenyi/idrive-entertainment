'use strict';
// The renderer reports logical coordinates after removing the BMW status bar.
// Keep the original scroll target even if the finger leaves the row or page.
function pageGesture(area,size,x,y){
    const sx=size.width/area.w,sy=size.height/area.h;
    const anchor={x:(x-area.x)*sx,y:(y-area.y)*sy};
    let lastX=x,lastY=y,axis='';
    return (px,py,end)=>{
        const dx=lastX-px,dy=lastY-py;
        // Some renderers deliver only down and up for a quick swipe.
        if(!axis&&Math.hypot(dx,dy)>12)axis=Math.abs(dx)>Math.abs(dy)?'x':'y';
        if(!axis){
            if(end&&inside(area,px,py))return {tap:anchor};
            return
        }
        lastX=px;lastY=py;
        const deltaX=axis==='x'?dx*sx:0,deltaY=axis==='y'?dy*sy:0;
        if(deltaX||deltaY)return {deltaY,options:{x:anchor.x,y:anchor.y,deltaX}}
    }
}
function inside(r,x,y){return x>=r.x&&x<r.x+r.w&&y>=r.y&&y<r.y+r.h}
function handler(dispatch){
    let active;
    function touch(phase,x,y){
        if(phase===1)active=dispatch(x,y);
        else if(active){
            const action=active;
            if(phase!==2)active=null;
            if(phase===2||phase===3)action(x,y,phase===3)
        }
    }
    touch.cancel=()=>{active=null};
    return touch
}
module.exports={inside,pageGesture,handler};
