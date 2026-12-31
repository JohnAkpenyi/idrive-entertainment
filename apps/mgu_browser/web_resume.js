'use strict';
const URL=require('url').URL;
const video=require('./youtube').video;
// Keep only recognised watch paths in memory. Never save sign-in URLs,
// query parameters, cookies, player redirects or embedded source URLs.
function watchURL(service,url){
    try{
        const u=new URL(url);
        if(u.protocol!=='https:'||u.username||u.password||u.port||!service[3].includes(u.hostname))return '';
        const path=u.pathname;
        if(service[0]==='YouTube'){
            const id=video(url);
            return id?'https://m.youtube.com/watch?v='+id+'&hl=en-GB':''
        }
        const routes={
            Netflix:/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?watch\/\d+\/?$/i,
            'Disney+':/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:browse\/)?(?:play|video)\/[a-z0-9_-]+\/?$/i,
            'Prime Video':/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:gp\/video\/)?(?:watch|player|detail|dp)\/(?:[a-z0-9_-]+\/)?[a-z0-9_-]+\/?$/i
        };
        if(routes[service[0]]&&routes[service[0]].test(path))return u.origin+path
    }catch(_){}
    return ''
}
function capture(service,url,selection,media,now){
    if(media.ended||(!url&&!selection))return null;
    const at=Number.isFinite(media.currentTime)&&media.currentTime>0&&media.currentTime<=100000?
        Math.floor(media.currentTime):0;
    if(service[0]==='YouTube'&&at)url+='&t='+at+'s';
    if(selection&&selection.kind&&at)selection=Object.assign({},selection,{time:at});
    return {url,selection,automatic:!!media.playing&&!media.paused,until:now+180000,since:null}
}
function due(saved,ready,now){
    if(now>=saved.until)saved.automatic=false;
    if(!ready||!saved.automatic){saved.since=null;return false}
    if(saved.since===null)saved.since=now;
    return now-saved.since>=1200
}
module.exports={watchURL,capture,due};
