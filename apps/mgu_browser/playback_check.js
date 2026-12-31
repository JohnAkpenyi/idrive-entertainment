'use strict';
// In-memory only. Do not retain provider URLs, searches, IDs, titles or credentials.
class PlaybackCheck {
    constructor(){this.clear()}
    clear(){this.rows=[];this.active=null}
    stop(){this.active=null}
    begin(stream,second){
        const name=stream===0?'YouTube':'Stream '+stream+(stream===1?(second?' · B':' · A'):'');
        this.active={name,state:'No playback detected',width:0,frames:0,first:0,last:0,time:null,moving:false};
        this.rows.unshift(this.active);
        this.rows.length=Math.min(this.rows.length,3)
    }
    sample(s){
        const row=this.active;if(!row)return;
        if(s.playerMode&&row.state==='No playback detected')row.state='Player loaded';
        const t=s.currentTime;
        if(!Number.isFinite(t)||t<0)return;
        row.moving=!!(s.playing&&!s.paused&&row.time!==null&&t>row.time+.1);
        if(row.moving)row.state='Playback advanced';
        row.time=t
    }
    frame(now,width){
        const row=this.active;if(!row)return;
        row.width=width;
        if(!row.moving)return;
        if(!row.frames)row.first=now;
        row.frames++;row.last=now
    }
    fail(){
        if(this.active)this.active.state='Could not start';
        this.stop()
    }
    rate(row){
        const ms=row.last-row.first;
        return ms>=2000?Math.round(1000*(row.frames-1)/ms)+' fps':'—'
    }
}
module.exports=PlaybackCheck;
