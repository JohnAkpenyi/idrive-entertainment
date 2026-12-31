'use strict';
// App-specific full-width layout. BMW's top status/home strip stays available.
const {Recorder}=require('./kit/record');
module.exports=function install(display){
    if(!display)return;
    const place=display._place.bind(display),chrome=display._drawChrome.bind(display),claim=display._claimTabs.bind(display);
    const nativeControls=()=>display.gpu&&display.gpu.native&&(display.gpu.touch||
        (display.gpu.info&&display.gpu.info.controller&&!process.env.MGU_NO_GRAB));
    const applies=()=>display.place&&display.place.full&&nativeControls();
    const barHeight=display.barH.bind(display);
    display.barH=()=>nativeControls()?0:barHeight();
    display._place=function(){
        place();if(!applies())return;
        const p=this.place;p.scale=p.w/1600;p.ox=0;p.oy=this.browserFullscreen?0:80;p.oyTop=p.oy;p.oyMid=p.oy;p.extra=Math.floor((p.h-p.oy)/p.scale-520);
        this.gpu.place(p);this.recorders.clear();this.lastWords=null;this._layoutChanged();
    };
    display._drawChrome=function(r){
        if(!applies())return chrome(r);
        const p=this.place,c=this.chromeRec||(this.chromeRec=new Recorder(p.w,p.h));c.reset();c.tabRects=[];
        c.clip(0,0,p.w,p.oy).clear(0).noclip();
        const key=this.focusKey,q=(this.pageTargets||[]).find(t=>'tgt:'+t.key===key);
        if(q){
            const tile=/^app[0-7]$/.test(q.key),inset=tile?-5:2;
            c.strokeRoundRect(q.x*p.scale+p.ox+inset,q.y*p.scale+p.oy+inset,q.w*p.scale-2*inset,q.h*p.scale-2*inset,tile?22:8,tile?5:4,'#93ebd4');
        }
        r.xf(1,0,0).append(c).xf();this.headEnd=0;
    };
    display._claimTabs=function(rects,r){
        if(!applies())return claim(rects,r);
        this.tabs=[];const p=this.place;
        this.gpu.claim([{x:0,y:0,w:p.w/p.scale,h:(p.h-p.oy)/p.scale}]);
    };
    display._tabList=()=>({tabs:[],sel:-1,settings:-1,badges:[]});
    display.browserSetFullscreen=value=>{if(display.browserFullscreen!==!!value){display.browserFullscreen=!!value;display._place();}};
    display._place();
};
