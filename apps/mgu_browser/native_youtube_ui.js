'use strict';
const short=(s,n)=>String(s||'').length>n?String(s).slice(0,n-1)+'…':String(s||'');
const clock=ms=>Math.floor(ms/60000)+':'+('0'+(Math.floor(ms/1000)%60)).slice(-2);
let qr;
function loginCode(c,url){
    if(!qr||qr.url!==url){qr=require('./native_qr').encode(Buffer.from(url),{ecl:'M'});qr.url=url}
    const size=8*(qr.size+8);
    c.roundRect(290,118,size,size,12,'#ffffff');
    for(let y=0;y<qr.size;y++)for(let x=0;x<qr.size;x++)
        if(qr.get(x,y))c.roundRect(322+8*x,150+8*y,8,8,0,'#000000')
}
module.exports=function drawNative(p,c,h,button,text,surface,search,back){
    const muted='#acb8ca',accent='#93ebd4',selected='#164d44';
    function key(x,w,title,action,id,colour){button(x,18,w,60,title,action,'yt-'+id,colour)}
    if(p.view==='held'){
        const saved=p.held,ready=p.canResumeHeld();
        const status=saved.pendingUntil?'Pausing…':ready?'Paused':'Paused · Waiting to resume';
        text(short(saved.title,60),800,171,34,null,'center');
        text(clock(saved.at)+'   ·   '+status,800,243,25,muted,'center');
        if(ready)button(530,310,255,68,'Resume',()=>p.resumeHeld(),'yt-call-resume',selected);
        button(ready?815:670,310,255,68,'Apps',back,'yt-call-cancel');
        return
    }
    if(p.view==='interrupted'){
        const saved=p.interrupted,ready=p.returnReady();
        text(short(saved.title,60),800,171,34,null,'center');
        if(p.driving()){
            const paused=saved.audioPaused||saved.vehicleStop;
            const status=!p.audioOnly?'Playback paused':paused?'Audio paused':'Audio only';
            text(clock(saved.at)+'   ·   '+status,800,243,25,muted,'center');
            if(p.audioOnly)button(530,310,255,68,paused?'Play':'Pause',()=>p.toggleAudio(),'yt-audio-toggle',selected);
            button(p.audioOnly?815:670,310,255,68,'Apps',back,'yt-interrupt-cancel');
            return
        }
        const status=!ready?'Waiting to resume':saved.automatic?'Resuming…':'Paused';
        text(clock(saved.at)+'   ·   '+status,800,243,25,muted,'center');
        const manual=ready&&!saved.automatic;
        if(manual)button(530,310,255,68,'Resume',()=>p.resumeInterrupted(),'yt-resume',selected);
        button(manual?815:670,310,255,68,'Apps',back,'yt-interrupt-cancel');
        return
    }
    if(p.view==='recover'){
        text(short(p.title,58),800,h/2-76,30,null,'center');
        text(p.recoveryLabel(),800,h/2-15,26,accent,'center');
        button(670,h/2+40,260,68,'Cancel',back,'yt-retry-cancel');
        return
    }
    if(p.view==='next'){
        const item=p.nextItem;
        const seconds=Math.max(1,Math.ceil((p.deadline-p.now())/1000));
        text(item?'Up next in '+seconds+' s':'Finding the next video…',800,135,28,accent,'center');
        if(item){
            text(short(item.title||'YouTube',65),800,208,34,null,'center');
            text(short(item.channel,54),800,257,24,muted,'center');
            button(530,320,260,68,'Play now',()=>p.playNext(),'yt-next-play',selected)
        }
        button(item?810:670,320,260,68,'Cancel',back,'yt-next-cancel');
        return
    }
    if(p.view==='player'){
        c.roundRect(0,0,1600,h,0,'#000000');
        const width=p.sideOpen?1040:1600;
        if(p.picture)surface.draw(c,h,width);
        else text(p.loading(),width/2,h/2,32,muted,'center');
        if(p.sideOpen){
            const items=p.sideItems(),row=Math.floor((h-84)/3);
            c.roundRect(width,0,560,h,0,'#0d111a');
            text('Suggested',1062,49,29);
            if(!items.length)text(!p.asked||p.relatedPending?'Loading…':'No suggestions',1320,h/2,25,muted,'center');
            items.forEach((item,i)=>{
                const y=76+i*row,mid=y+(row-10)/2;
                button(1056,y,528,row-10,'',()=>p.chooseSide(item),'yt-side-'+item.id,i===p.sideIndex%3?selected:'#191e27');
                const w=Math.min(174,Math.floor((row-24)*16/9)),height=Math.round(w*9/16);
                if(p.sideThumbs[item.id])c.image(905+i,1068,Math.round(mid-height/2),w,height);
                else c.roundRect(1068,Math.round(mid-height/2),w,height,7,'#090c11');
                const title=String(item.title||'YouTube'),x=1086+w;
                let cut=title.length>23?title.lastIndexOf(' ',23):title.length;
                if(cut<9)cut=23;
                text(title.slice(0,cut),x,mid-18,21);
                text(short(title.slice(cut).trim(),23),x,mid+7,21);
                text(short(item.channel,26),x,mid+33,18,muted)
            });
            if(p.suggestions.length>3){
                text((p.sidePage+1)+' / '+Math.ceil(p.suggestions.length/3),1302,47,20,muted,'center');
            }
            button(1436,11,147,52,'Hide',()=>p.hideSide(),'yt-side-hide');
            return
        }
        if(!p.timelineVisible()){
            c.target(0,0,1600,h,()=>{p.shown=p.now()+3500},'native-show');return
        }
        c.roundRect(26,8,1548,80,16,'#10141d');
        key(40,130,p.state==='playing'?'Pause':'Play',()=>p.toggle(),'toggle',selected);
        key(182,119,'-10 s',()=>p.seek(-1),'rewind');key(313,119,'+10 s',()=>p.seek(1),'forward');
        text(short(p.title,p.watchNext?31:43),462,57,24);
        if(p.watchNext)key(1018,200,'Suggested',()=>p.openSide(),'suggested');
        key(1230,175,'Browser',()=>p.fallback(),'browser');key(1418,141,'Back',back,'back');
        c.roundRect(32,h-67,1536,55,14,'#10141d');
        text(clock(p.elapsed),60,h-32,23);
        c.roundRect(190,h-44,1200,8,4,'#414651');
        if(p.total>0)c.roundRect(190,h-44,Math.max(2,1200*Math.min(1,p.elapsed/p.total)),8,4,accent);
        text(clock(p.total),1540,h-32,23,muted,'right');
        if(p.buffering&&p.picture)text('Buffering…',800,h/2,28,null,'center');
        return
    }
    if(p.view!=='list'){
        text('YouTube',52,61,32);
        if(p.view==='login'&&p.code&&!p.error){
            loginCode(c,p.verification);text('Scan with your phone',690,190,34);
            text('or open '+p.verification.replace('https://','')+' and enter',690,248,24,muted);
            text(p.code,690,345,56,accent)
        }else if(p.view==='confirm'){
            text('Sign out of native YouTube on this car?',800,224,31,null,'center');
            button(830,286,235,64,'Cancel',back,'cancel');
            button(535,286,235,64,'Sign out',()=>p.signOut(),'signout')
        }else{
            text(p.error||({connecting:'Opening YouTube…',login:'Getting a code…',logout:'Signing out…'})[p.view]||'Unavailable',800,230,30,null,'center');
            if(p.view==='error'){
                const retry=quality=>p.retryPlayback(quality);
                button(537,287,230,65,'Try again',()=>retry(p.quality),'retry',selected);
                if(p.playQuality>360){
                    const lower=p.playQuality===720?480:360;
                    button(537,369,513,65,'Try '+lower+'p',()=>retry(lower),'lower-quality')
                }
            }
            if(p.view==='lost')button(507,287,260,65,'Retry native',()=>p.open(),'retry-native',selected);
            if(p.error)button(p.view==='lost'||p.view==='error'?800:675,287,250,65,'Open browser',()=>p.fallback(),'browser')
        }
        key(1380,173,'Back',back,'back');return
    }
    key(43,168,'Search',search,'search',selected);
    key(224,162,'History',()=>p.browse('history'),'history');
    if(p.signed){
        key(399,133,'Home',()=>p.browse('home'),'home');
        key(545,205,'Subscriptions',()=>p.browse('subs'),'subs')
    }else text('YouTube',422,59,31);
    key(773,150,p.quality+'p',()=>{p.quality=({720:480,480:360,360:720})[p.quality]},'quality');
    key(936,191,p.signed?'Sign out':'Sign in',()=>p.login(),'account');
    key(1140,197,'Browser',()=>p.fallback(),'browser');
    key(1350,207,'Apps',p.ui.home,'apps');
    text(short(p.label,65),48,139,30);
    if(!p.items.length){
        text(p.error||(p.wait?'Loading…':'Search YouTube or sign in to see your videos.'),800,294,30,muted,'center');
        return
    }
    p.visible().forEach((item,i)=>{
        const x=44+383*i,position=p.history.find(it=>it.id===item.id);
        button(x,166,362,309,'',()=>{p.focus=p.ui.first()+i;p.play(item)},'tile-'+item.id,'#191e27');
        if(p.thumbs[item.id])c.image(901+i,x+5,171,352,198);
        else text('YouTube',x+181,280,23,muted,'center');
        if(position&&position.total>0&&!position.done)c.roundRect(x+5,365,Math.max(2,352*Math.min(1,position.ms/position.total)),4,2,accent);
        text(short(item.title,25),x+16,411,22);
        text(short(item.channel,20),x+16,448,19,muted);
        if(item.duration_s>0)text(clock(item.duration_s*1000),x+346,448,18,muted,'right')
    });
    const first=p.base+p.page*4+1,last=first+p.visible().length-1;
    const hint=p.fetching?'Loading more…':p.retryMore?'Scroll to retry':!p.more&&last===p.base+p.items.length?'End of results':'';
    text((hint?hint+'   ·   ':'')+first+'–'+last,1556,139,22,muted,'right')
};
