'use strict';
// Entertainment client for the local GPL RideTube service fork. No OAuth
// credentials, persistent search terms or provider URLs in the frontend.
const net=require('net');
const SOCKET='/run/entertainment-yt/ctl.sock';
const valid=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{11}$/.test(id);
const list=a=>Array.isArray(a)?a.filter(x=>x&&valid(x.id)).slice(0,60):[];
class NativeYouTube {
    constructor(ui,connect,clock){
        this.ui=ui;this.connect=connect||(()=>net.connect(SOCKET));this.now=clock||Date.now;
        this.quality=480;this.clear()
    }
    clear(){
        this.view='connecting';this.signed=false;this.code='';this.verification='';this.items=[];this.history=[];
        this.label='History';this.q='';this.page=0;this.focus=0;this.thumbs={};
        this.title='';this.id='';this.elapsed=this.total=0;this.state='';this.error='';
        this.seekDue=0;this.wait='';this.deadline=0;this.picture=false;this.shown=0;this.buffer='';
    }
    open(){
        this.close();
        if(!this.ui.allowed())return;
        this.waitFor('hello',2200);
        let socket;
        try{socket=this.socket=this.connect()}catch(_){return this.fallback()}
        const active=()=>this.socket===socket;
        socket.setEncoding('utf8');
        socket.on('connect',()=>{if(active())this.send('hello',{app:'2.1.1',lang:'en',region:'GB'})});
        socket.on('data',part=>{
            if(!active())return;
            if(!this.ui.allowed())return this.close();
            this.buffer+=part;
            while(active()){
                const i=this.buffer.indexOf('\n');
                if(i<0){if(this.buffer.length>1048576)this.failed();return}
                const line=this.buffer.slice(0,i);this.buffer=this.buffer.slice(i+1);
                if(!line.trim())continue;
                try{this.receive(JSON.parse(line))}catch(_){this.failed();return}
            }
        });
        const end=()=>{if(active())this.failed()};
        socket.on('error',end);socket.on('close',end)
    }
    send(cmd,params){
        if(!this.socket||!this.ui.allowed())return;
        try{this.socket.write(JSON.stringify(Object.assign({cmd},params))+'\n')}catch(_){this.failed()}
    }
    close(){
        const s=this.socket;this.socket=null;
        if(s){try{if(this.view==='login'&&!this.signed)s.write('{"cmd":"sign_out"}\n');s.end('{"cmd":"stop"}\n')}catch(_){s.destroy()}}
        this.ui.drop();this.clear()
    }
    fallback(){
        const id=this.id,q=this.q;
        this.close();if(this.ui.allowed())this.ui.browser(id,q)
    }
    failed(){
        if(this.view==='connecting')return this.fallback();
        const id=this.id,q=this.q;
        this.close();this.id=id;this.q=q;
        this.change('lost',0);this.error='Native player disconnected.'
    }
    waitFor(kind,ms){this.wait=kind;this.deadline=kind?this.now()+ms:0}
    change(view,i){this.seekDue=0;this.view=view;this.error='';this.waitFor('');this.ui.focus(i||0)}
    tick(){
        if(!this.socket)return;
        if(!this.ui.allowed())return this.close();
        if(this.view==='player'&&['playing','paused'].includes(this.state)){
            if(this.seekDue&&this.now()>=this.seekDue)this.commitSeek();
            this.picture=this.ui.sync();
            if(this.picture&&this.wait==='play'&&this.advanced)this.waitFor('');
            if(this.state==='playing'&&this.advanced&&!this.wait&&this.now()-this.moved>20000)
                return this.problem('Playback stalled. Try the browser or another video.');
            if(!this.picture&&!this.wait)this.waitFor('play',10000)
        }
        if(this.deadline&&this.now()>=this.deadline){
            if(this.wait==='hello')return this.fallback();
            if(this.view==='player'&&this.state==='paused'&&this.picture){this.waitFor('');return}
            if(this.view==='player')return this.problem('Video did not start. Try the browser or another video.');
            this.code='';this.waitFor('');this.error='No response. Check Wi-Fi or try the browser.'
        }
    }
    problem(msg){
        this.change('error',0);this.error=msg;this.ui.fail();
        this.ui.drop();this.send('stop')
    }
    receive(m){
        if(this.view==='connecting'){
            if(m.ev!=='hello')return;
            if(m.service!=='0.5.16'||m.clock)return this.fallback();
            this.change('list');this.send('positions');this.send('auth_status');return
        }
        if(m.ev==='clock'&&m.clock)return this.fallback();
        if(m.ev==='positions'){
            this.history=list(m.items);
            if(this.label==='History'&&!this.q&&this.view==='list'&&(!this.wait||this.wait==='positions'))this.show(this.history);
        }else if(m.ev==='auth'){
            this.signed=m.state==='signed_in';
            if(this.view==='login'){
                if(m.state==='code'&&/^[A-Z0-9 -]{4,32}$/i.test(m.code||'')){
                    this.verification=/^https:\/\/(?:www\.)?(?:google\.com\/device|youtube\.com\/activate)\/?$/.test(m.url||'')?m.url:'https://www.google.com/device';
                    this.code=m.code;this.waitFor('code',Math.max(1,Math.min(900,Number(m.expires)||180))*1000)
                }else if(this.signed){this.code='';this.browse('home')}
                else {this.code='';this.change('list');this.ui.note('Sign-in cancelled or expired.')}
            }else if(this.view==='logout'){
                this.change('list');this.browse('history')
            }
        }else if(m.ev==='results'&&this.wait==='search'&&m.q===this.q){
            this.show(list(m.items))
        }else if(m.ev==='feed'&&this.wait==='feed:'+m.which){
            this.show(list(m.items));
            if(m.error)this.error='Could not load this feed. Check sign-in and Wi-Fi.'
        }else if(m.ev==='thumb'&&valid(m.id)&&this.thumbs[m.id]===false){
            const slot=this.visible().findIndex(x=>x.id===m.id);
            if(slot<0||!((m.w===320&&m.h===180)||(m.w===160&&m.h===90)))return;
            const data=Buffer.from(m.rgba,'base64');
            if(data.length!==m.w*m.h*4)return;
            this.ui.image(slot,m.w,m.h,data);this.thumbs[m.id]=true
        }else if(m.ev==='state'&&this.view==='player'&&(!m.id||m.id===this.id)){
            if(m.state==='error')return this.problem('Playback failed. Try another video or open the browser.');
            if(m.state==='ended')return this.back();
            if(m.state==='idle')return;
            if(m.state==='playing'&&this.state!=='playing')this.moved=this.now();
            this.state=m.state;this.buffering=!!m.buffering;
        }else if(m.ev==='time'&&this.view==='player'&&Number.isFinite(m.elapsed)){
            if(this.state==='playing'&&m.elapsed>this.elapsed){this.advanced=true;this.moved=this.now()}
            if(!this.seekDue)this.elapsed=Math.max(0,m.elapsed);this.total=Math.max(0,Number(m.total)||0);
            this.ui.progress(this)
        }else if(m.ev==='error'){
            if(m.cmd==='thumb')return;
            if(this.view==='player')return this.problem(/audio|sound|media.?player/i.test(m.msg)?
                'Audio unavailable. Pause other media and retry.':'This video is unavailable. Try another or open the browser.');
            if(this.wait){this.waitFor('');this.error='Request failed. Check Wi-Fi or open the browser.'}
        }
    }
    visible(){return this.items.slice(this.page*4,this.page*4+4)}
    show(items){
        this.items=items;this.page=0;this.change('list',items.length?this.ui.first():0);this.load()
    }
    load(){
        this.thumbs=Object.create(null);
        this.visible().forEach(x=>{this.thumbs[x.id]=false;this.send('thumb',{id:x.id})})
    }
    browse(which,query){
        this.change('list');this.q='';this.page=0;this.items=[];this.thumbs={};
        if(which==='history'){this.label='History';this.waitFor('positions',6000);this.send('positions');return}
        if(which==='search'){
            this.q=String(query||'').trim().slice(0,160);if(!this.q)return this.browse('history');
            this.label=this.q;this.waitFor('search',15000);this.send('search',{q:this.q});return
        }
        this.label=which==='subs'?'Subscriptions':'Home';
        this.waitFor('feed:'+which,15000);this.send('feed',{which})
    }
    login(){
        this.code='';this.change(this.signed?'confirm':'login');
        if(!this.signed){this.waitFor('auth',15000);this.send('auth')}
    }
    signOut(){this.change('logout');this.waitFor('logout',10000);this.send('sign_out')}
    play(item){
        if(!valid(item.id))return;
        this.id=item.id;this.title=item.title||'YouTube';this.change('player',0);
        const last=this.history.find(x=>x.id===item.id);
        this.elapsed=last&&!last.done&&Number.isFinite(last.ms)?Math.max(0,last.ms):0;
        this.total=0;this.state='preparing';this.advanced=false;this.buffering=false;this.picture=false;
        this.shown=this.now()+3600;this.waitFor('play',22000);this.ui.begin();
        this.send('play',{id:this.id,quality:this.quality,at:this.elapsed})
    }
    back(){
        if(this.view==='login'&&!this.signed)this.send('sign_out');
        if(this.view==='lost'||this.view==='list'||this.view==='connecting')return this.ui.home();
        this.code='';this.id='';this.ui.drop();this.change('list',this.focus);
        this.send('stop');this.send('positions')
    }
    timelineVisible(){
        return this.state!=='playing'||!this.picture||this.now()<=this.shown||this.buffering
    }
    seek(delta){this.seekTo(this.elapsed+delta*10000)}
    seekTo(ms){
        if(!Number.isFinite(ms))return;
        this.shown=this.now()+3200;
        if(this.total>0&&['playing','paused'].includes(this.state)){
            this.elapsed=Math.max(0,Math.min(this.total-1000,ms));
            this.seekDue=this.now()+240
        }
    }
    commitSeek(){
        if(!this.seekDue)return;
        this.seekDue=0;this.moved=this.now();this.send('seek',{ms:this.elapsed})
    }
    toggle(){
        this.commitSeek();
        this.shown=this.now()+3200;
        if(this.state==='playing'||this.state==='paused')this.send(this.state==='playing'?'pause':'resume')
    }
}
module.exports=NativeYouTube;
