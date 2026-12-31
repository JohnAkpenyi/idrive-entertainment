'use strict';
const URL=require('url').URL;
// The catalogue requests an indexed player and numeric title identifiers.
// Never accept a URL, hostname or arbitrary query from a page.
const roots=['https://vidlink.pro/','https://vidsrc.sh/embed/','https://vidsrc.me/embed/',
    null,'https://vidsrc.cc/v2/embed/',null,
    'https://vidsrc.icu/embed/','https://autoembed.cc/embed/','https://vidsrc.to/embed/'];
function player(m){
    const positive=n=>Number.isSafeInteger(n)&&n>0&&n<1e10;
    if(!m||!Number.isInteger(m.feed)||!roots[m.feed]||!positive(m.id)||!['movie','tv'].includes(m.kind))return null;
    if(m.kind==='tv'&&(!positive(m.s)||!positive(m.e)))return null;
    const path=m.kind+'/'+m.id+(m.kind==='tv'?'/'+m.s+'/'+m.e:'');
    const base=roots[m.feed]+path;
    const start=Number.isInteger(m.time)&&m.time>=0&&m.time<=100000?m.time:0;
    const query=m.feed===0?'?autoplay=true&startAt='+start+'&primaryColor=93ebd4&title=false&autonext=0&nextbutton=false':
        m.feed<=2?'?autoplay=1&autonext=0':m.feed===4?'?autoPlay=true':'';
    const matches=value=>{
        try{
            const u=new URL(value);
            if(u.username||u.password||u.protocol!=='https:'||u.port)return false;
            const address=u.origin+u.pathname.replace(/\/$/,'');
            return address===base||(m.feed===2&&address===roots[1]+path)
        }catch(e){return false}
    };
    // Rebuild both attempts from the original selection, never from a redirected URL.
    const resume=seconds=>player({feed:m.feed,kind:m.kind,id:m.id,s:m.s,e:m.e,time:Math.floor(seconds)});
    const primary=m.feed===0?null:player({feed:0,kind:m.kind,id:m.id,s:m.s,e:m.e,time:start});
    return {primary,resume,url:base+query+(m.feed===0?'&player=jw':''),fallback:m.feed===0?base+query+'&player=default':null,matches,number:m.feed+1}
}
module.exports=player;
