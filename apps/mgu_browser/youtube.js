'use strict';
const URL=require('url').URL;
function video(url){
    try{
        const u=new URL(url);
        if(u.protocol!=='https:'||!['youtube.com','m.youtube.com','www.youtube.com'].includes(u.hostname))return '';
        const id=u.pathname==='/watch'?u.searchParams.get('v'):(u.pathname.match(/^\/(?:shorts|live)\/([\w-]+)\/?$/)||[])[1];
        return /^[a-zA-Z0-9_-]{11}$/.test(id||'')?id:''
    }catch(e){return ''}
}
function search(input){
    const q=String(input||'').trim().slice(0,160);
    if(!q)return '';
    const u=new URL('https://m.youtube.com/results');
    u.searchParams.set('search_query',q);u.searchParams.set('hl','en-GB');
    return u.href
}
module.exports={video,search};
