'use strict';
// Keep only the newest image while renderd is busy. Its next tick consumes
// that image. If it is idle, wake the kit instead of waiting for a poll.
class FramePacing{
    constructor(){this.reset()}
    reset(width){this.width=width||960;this.minimum=width===800?704:800;this.pending=false;this.queued=false;this.clearSample()}
    clearSample(){this.first=this.last=null;this.frames=this.skipped=0}
    arrive(now,playing,gpu,lastTick){
        // Only step down for sustained slow delivery or dropped display
        // updates. Exclude pauses, startup, static pages and buffering gaps.
        if(!playing||this.width<=this.minimum)this.clearSample();
        else{
            if(this.last===null||now-this.last>200||now<this.last){this.clearSample();this.first=now}
            this.last=now;this.frames++;
            if(this.pending)this.skipped++;
            const elapsed=now-this.first;
            if(elapsed>=3500){
                if(this.frames>=32&&(this.skipped*5>=this.frames||(this.frames-1)*1000<19*elapsed))this.width=this.minimum;
                this.clearSample()
            }
        }
        this.pending=true;
        if(!gpu||gpu.waiting||this.queued)return false;
        // A new picture just after a refresh should wait for the kit's
        // 16 ms poll. Racing it can show two frames back-to-back and
        // leave an extra refresh empty on a 60 Hz display.
        if(playing&&now>=lastTick&&now-lastTick<14)return false;
        this.queued=true;return true
    }
    draw(){this.pending=this.queued=false}
}
module.exports=FramePacing;
