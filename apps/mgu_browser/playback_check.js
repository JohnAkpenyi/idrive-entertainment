'use strict';
// In-memory only. Do not retain provider URLs, searches, IDs, titles or credentials.
class PlaybackCheck {
    constructor(){this.clear()}
    clear(){this.rows=[];this.active=null}
    stop(){this.active=null}
    begin(stream,second){
        const name=stream==='sports'?'Sports':['Netflix','Disney+','Prime Video'].includes(stream)?stream:stream===0?'YouTube':'Stream '+stream+(stream===1?(second?' · B':' · A'):'');
        this.active={name,state:stream==='sports'?'Timing unconfirmed':'No playback detected',width:0,frames:0,elapsed:0,last:null,time:null,moving:false};
        this.rows.unshift(this.active);
        this.rows.length=Math.min(this.rows.length,3)
    }
    sample(s){
        const row=this.active;if(!row)return;
        if(s.playerMode&&(row.state==='No playback detected'||row.state==='Timing unconfirmed'||row.state==='Page opened'))row.state='Player loaded';
        if(s.hasMedia)row.mediaSeen=true;
        if(s.duration>0&&Number.isFinite(s.duration))row.metadata=true;
        if(s.playing&&!s.paused&&s.hasMedia)row.playRequested=true;
        if(['network','decode','stalled','player'].includes(s.issue))row.issue=s.issue;
        const t=s.currentTime;
        if(!Number.isFinite(t)||t<0)return;
        row.moving=!!(s.playing&&!s.paused&&row.time!==null&&t>row.time+.1);
        if(!row.moving)row.last=null;
        if(row.moving)row.state='Playback advanced';
        row.time=t
    }
    frame(now,width){
        const row=this.active;if(!row)return;
        row.width=width;
        if(!row.moving)return;
        if(row.last!==null&&now>row.last){
            row.elapsed+=now-row.last;row.frames++
        }
        row.last=now
    }
    fail(){
        const row=this.active;
        if(row){
            const issues={network:'Media network error',decode:'Video decode error',stalled:'Playback stalled',player:'Player error'};
            if(row.issue)row.state=issues[row.issue];
            else if(row.state==='Playback advanced')row.state='Playback interrupted';
            else if(row.playRequested)row.state=row.metadata?'Duration loaded · Stalled':'Play requested · No duration';
            else if(row.mediaSeen)row.state='Media found · No progress';
            else row.state=row.state==='Player loaded'?'Player loaded · No progress':row.state==='Page opened'?'Page opened · No player':'Could not start'
        }
        this.stop()
    }
    rate(row){
        const ms=row.elapsed;
        return ms>=2000?Math.round(1000*row.frames/ms)+' fps':'—'
    }
}
module.exports=PlaybackCheck;
