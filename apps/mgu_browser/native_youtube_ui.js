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
    if(p.view==='player'){
        if(p.picture)surface.draw(c,h);
        else text('Starting video…',800,h/2,32,muted,'center');
        if(p.state==='playing'&&p.picture&&p.now()>p.shown&&!p.buffering){
            c.target(0,0,1600,h,()=>{p.shown=p.now()+3500},'native-show');return
        }
        c.roundRect(26,8,1548,80,16,'#10141d');
        key(40,130,p.state==='playing'?'Pause':'Play',()=>p.toggle(),'toggle',selected);
        key(182,119,'−10 s',()=>p.seek(-1),'rewind');key(313,119,'+10 s',()=>p.seek(1),'forward');
        text(short(p.title,43),462,57,24);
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
            if(p.view==='error')button(537,287,230,65,'Try again',()=>p.play({id:p.id,title:p.title}),'retry',selected);
            if(p.error)button(p.view==='error'?800:675,287,250,65,'Open browser',()=>p.fallback(),'browser')
        }
        key(1380,173,'Back',back,'back');return
    }
    key(43,168,'Search',search,'search',selected);
    key(224,162,'History',()=>p.browse('history'),'history');
    if(p.signed){
        key(399,133,'Home',()=>p.browse('home'),'home');
        key(545,205,'Subscriptions',()=>p.browse('subs'),'subs')
    }else text('YouTube',422,59,31);
    key(773,150,p.quality+'p',()=>{p.quality=({480:720,720:360,360:480})[p.quality]},'quality');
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
    function skip(n){p.page+=n;p.load();p.ui.focus(p.ui.first())}
    if(p.page)button(1132,94,196,55,'Previous',()=>skip(-1),'previous');
    if((p.page+1)*4<p.items.length)button(1342,94,215,55,'Next',()=>skip(1),'next')
};
