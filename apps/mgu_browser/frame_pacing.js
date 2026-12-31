'use strict';
const URL=require('url').URL;
// Keep only the newest image while renderd is busy. Its next tick consumes
// that image. If it is idle, wake the kit instead of waiting for a poll.
class FramePacing{
    constructor(){this.reset()}
    reset(width){this.optimized=false;this.route='';this.inactive=0;this.width=width||960;this.minimum=width===800?704:800;this.pending=false;this.queued=false;this.clearSample()}
    setServiceURL(service,url){
        if(!url||url==='about:blank')return false;
        // Keep only the page type. Title IDs, query parameters and sign-in
        // details must never enter the diagnostic history.
        let route='';
        try{
            const u=new URL(url),host=u.hostname.replace(/^www\./,''),path=u.pathname;
            if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port){
                if(service==='Netflix'&&host==='netflix.com'&&/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?watch\/\d+(?:\/|$)/i.test(path))route='watch';
                if(service==='Disney+'&&host==='disneyplus.com')
                    route=/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:browse\/)?(?:play|video)\/[^/]+/i.test(path)?'watch':'inline';
                if(service==='Prime Video'&&['primevideo.com','amazon.com','amazon.co.uk'].includes(host))
                    route=/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:gp\/video\/)?(?:watch|player)\/[^/]+/i.test(path)?'watch':'inline';
            }
        }catch(e){}
        this.route=route;
        this.inactive=0;
        return this.setPlayback(route==='watch')
    }
    serviceMedia(s){
        // Prime Video can open a player over the title details without
        // changing the URL. Ignore small or muted catalogue previews.
        if(this.route!=='inline'||s.activityUnknown)return false;
        if(s.fullscreen&&(s.hasMedia||s.playerMode)||
           s.playerMode&&s.playing&&!s.paused&&!s.muted&&s.duration>=300){
            this.inactive=0;
            return this.setPlayback(true)
        }
        // Keep the chosen size during pauses, buffering and short transitions.
        // Beem-Net sends only changed states. A confirmed removal may
        // be the last sample until another title opens.
        if(!s.playerMode&&!s.fullscreen&&s.hasMedia===false)return this.setPlayback(false);
        if(s.playerMode||s.fullscreen)this.inactive=0;
        else if(this.optimized&&++this.inactive>=3)return this.setPlayback(false);
        return false
    }
    setPlayback(watch){
        if(this.optimized===watch)return false;
        this.optimized=watch;
        this.width=watch?800:960;
        this.minimum=watch?720:800;
        this.clearSample();
        return true
    }
    viewport(area,full,compact){
        let w=compact?this.width:1280;
        const h=Math.max(200,Math.min(720,Math.round(area.h*w/area.w)));
        // Leave space for widescreen films. Paint the remaining side bars
        // locally instead of transporting them from the browser.
        if(this.optimized&&full)w=Math.min(w,Math.max(640,2*Math.ceil(h*2.45/2)));
        return {w,h}
    }
    fit(area,frame){
        const scale=Math.min(area.w/frame.width,area.h/frame.height);
        const w=Math.round(frame.width*scale),h=Math.round(frame.height*scale);
        return {x:area.x+Math.round((area.w-w)/2),y:area.y+Math.round((area.h-h)/2),w,h}
    }
    clearSample(){this.first=this.last=null;this.frames=this.skipped=0}
    arrive(now,playing,gpu,lastTick){
        // Only step down for sustained slow delivery or dropped display
        // updates. Exclude pauses, startup, static pages and buffering gaps.
        if(!playing||this.width<=this.minimum)this.clearSample();
        else{
            if(this.last===null||now-this.last>(this.optimized?400:200)||now<this.last){this.clearSample();this.first=now}
            this.last=now;this.frames++;
            if(this.pending)this.skipped++;
            const elapsed=now-this.first;
            if(elapsed>=3500){
                const slow=(this.frames-1)*1000<(this.optimized?22:19)*elapsed;
                const missed=this.skipped*(this.optimized?8:5)>=this.frames;
                if(this.frames>=(this.optimized?10:32)&&(missed||slow))this.width=this.minimum;
                this.clearSample()
            }
        }
        this.pending=true;
        if(!gpu||gpu.waiting||this.queued)return false;
        // A new picture just after a refresh should wait for the kit's
        // 16 ms poll. Racing it can show two frames back-to-back and
        // leave an extra refresh empty on a 60 Hz display.
        if(!this.optimized&&playing&&now>=lastTick&&now-lastTick<14)return false;
        this.queued=true;return true
    }
    draw(){this.pending=this.queued=false}
}
module.exports=FramePacing;
