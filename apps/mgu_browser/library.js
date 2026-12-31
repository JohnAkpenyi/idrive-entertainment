'use strict';
const http=require('http'),crypto=require('crypto'),path=require('path');
const URL=require('url').URL,qs=require('querystring');
const pages=require('./pages'),playerPage=require('./player_page');
const catalogue=/^(trending\/(movie|tv)\/week|(movie|tv)\/(popular|top_rated|now_playing|on_the_air|[0-9]+)|tv\/[0-9]+\/season\/[0-9]+|search\/multi|discover\/(movie|tv))$/;
const Downloads=require('./downloads');
function build(dir,access,allowed,home,player,openPlayer){
    const pool=new Downloads();
    const file=path.join(dir,'recent.json');
    let server=null,origin='',route='',channel=null,serial=0;
    let sports=new Set(),events=new Set(),selection=null,restore=null,category=null;
    const lease=require('./store_uplink')(dir,access.read).lease;
    async function request(kind,m,ticket){
        const valid=()=>ticket===serial&&allowed();
        if(m.op==='cancelCatalogue'){pool.cancel();return {}}
        if(m.op==='cancelSearch'){pool.cancel('search');return {}}
        if(m.op==='refreshLibrary'){pool.clear();return {}}
        if(m.op==='player'){if(player)player(m.active===true);return {}}
        if(m.op==='home'){setImmediate(home);return {}}
        if(kind!=='sports'){
            if(m.op==='openPlayer'||m.op==='embedded'){
                const page=playerPage(m);
                if(!page||!valid())throw Error();
                selection={kind:m.kind,id:m.id,s:m.kind==='tv'?m.s:1,e:m.kind==='tv'?m.e:1,feed:m.feed,
                    time:Number.isInteger(m.time)&&m.time>=0&&m.time<=100000?m.time:0,direct:m.op==='openPlayer'};
                if(m.op==='embedded')return {};
                if(!openPlayer)throw Error();
                return {opened:!!(await openPlayer(page))}
            }
            if(m.op==='history'&&Array.isArray(m.items)&&m.items.length<=100&&JSON.stringify(m.items).length<=650000){
                access.save(file,m.items);return {}
            }
            if(m.op==='init'){
                const items=access.read(file,[]);
                if(!restore)return items;
                const resume=restore;restore=null;return {items,resume}
            }
            if(m.op!=='fetch'||typeof m.path!=='string'||!catalogue.test(m.path))throw Error();
            const args={language:'en-GB',include_adult:false};
            if(typeof m.query==='string')args.query=m.query.slice(0,120);
            if(Number.isInteger(m.page))args.page=Math.max(1,Math.min(500,m.page));
            if(Number.isInteger(m.genre))args.with_genres=m.genre;
            const name=m.path+'?'+qs.stringify(args),search=m.path==='search/multi';
            args.api_key=access.get('cinema');
            return pool.read(name,search?60000:900000,false,search?'search':'catalogue',
                'api.themoviedb.org','/3/'+m.path+'?'+qs.stringify(args),{},lease)
        }
        const key=access.get('sports');
        const query=async args=>{
            if(!valid())throw Error();
            const ttl={sports:900000,account:180000,matches:30000}[args.type]||0;
            const raw=await pool.read(ttl?'sports:'+qs.stringify(args):null,ttl,m.force===true,'sports','api.sportsrc.org','/v3/?'+qs.stringify(args),{'X-API-KEY':key,Accept:'application/json'},lease);
            if(!valid()||!raw.data||raw.success===false)throw Error();
            return raw.data;
        };
        if(m.op==='catalogue'){
            const account=await query({type:'account'});
            const paid=/^(starter|pro|business|enterprise|premium)$/i.test(account.plan);
            const rows=await query({type:'sports'}).catch(()=>[{name:'Football',id:'football'}]);
            if(!valid())throw Error();
            const choices=rows.map(r=>({name:r.name,id:r.id,allowed:paid||r.id==='football'||r.premium===false}));
            sports=new Set(choices.filter(r=>r.allowed).map(r=>r.id));
            const resume=restore;restore=null;
            return resume?{sports:choices,resume}:{sports:choices}
        }
        if(m.op==='list'&&sports.has(m.sport)){
            const rows=await query({type:'matches',sport:m.sport,locked:'0',status:'inprogress'});
            const matches=[];
            rows.forEach(g=>{
                if(g.locked||!g.league||g.league.locked)return;
                (g.matches||[]).forEach(t=>{
                    if(t.locked||t.has_stream===false||t.status!=='inprogress')return;
                    const teams=['home','away'].map((k,i)=>{
                        const a=(t.teams||{})[k]||{},name=a.name||String(t.title||'').split(' vs ')[i];
                        return {name,code:a.code||String(name).slice(0,3),color:'#'+String(a.color||'').replace(/^#/,''),score:((t.score||{}).current||{})[k]}
                    });
                    matches.push({id:t.id,title:t.title,league:g.league.name,phase:t.status_detail||'Live',teams:teams.every(x=>x.name)?teams:[]});
                })
            });
            category=m.sport;events=new Set(matches.map(t=>t.id));return {matches}
        }
        if(m.op==='detail'&&events.has(m.id)){
            const info=await query({type:'detail',id:m.id});
            if(info.locked)return {error:'This match is no longer included in your plan.'};
            const seen=new Set(),sources=[];
            (info.sources||[]).slice().sort((a,b)=>String(a.source).localeCompare(String(b.source))).forEach(x=>{
                try{
                    const url=new URL(x.embedUrl);
                    if(url.origin!=='https://football77.org'||url.username||url.password||!/^\/embed-v3(\/|\/stream\.php)?$/.test(url.pathname)||x.embedUrl.includes(key)||seen.has(x.source))return;
                    seen.add(x.source);sources.push({url:url.href,id:String(sources.length+1)})
                }catch(e){}
            });
            if(sources.length){
                const active=Math.max(0,sources.findIndex(x=>x.id===m.source));
                selection={sport:category,id:m.id,source:sources[active].id};
                return {sources,active}
            }
            return {error:'No compatible stream is available for this match.'}
        }
        throw Error();
    }
    function close(){
        ++serial;pool.cancel();selection=restore=category=null;
        if(channel)channel.end();channel=null;
        if(server)server.close();server=null;origin='';route='';sports.clear();events.clear()
    }
    function open(kind,onTest,bookmark){
        close();restore=bookmark;const ticket=serial;
        if(!['tv','movie','sports','recent','support','diagnostic'].includes(kind))return Promise.reject(Error('Unknown app'));
        route='/'+crypto.randomBytes(24).toString('hex')+'/';
        return new Promise((resolve,reject)=>{
            server=http.createServer((req,res)=>{
                function answer(code,data,type){
                    if(res.finished)return;
                    res.writeHead(code,{'Content-Type':type||'application/json','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Connection':'close'});
                    res.end(type?data:JSON.stringify(data))
                }
                const deny=()=>answer(403,{});
                if(serial!==ticket||!allowed()||'http://'+req.headers.host!==origin||req.url.indexOf(route)!==0)return deny();
                if(kind==='diagnostic'){
                    if(req.method==='GET'&&req.url===route){
                        res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; media-src blob:; connect-src 'self'; base-uri 'none'; form-action 'none'");
                        return answer(200,require('./video_test').page(),'text/html; charset=utf-8')
                    }
                    if(req.method!=='POST'||req.url!==route+'api')return deny()
                }
                if(kind==='support'){
                    // A trustworthy loopback origin for a local codec probe. No storage, API or external requests.
                    if(req.method!=='GET'||req.url!==route)return deny();
                    res.setHeader('Content-Security-Policy',"default-src 'none'");
                    return answer(200,'<!doctype html><html lang="en"><title>Checking playback</title></html>','text/html; charset=utf-8')
                }
                if(req.method==='GET'&&req.url===route)return answer(200,pages[kind],'text/html; charset=utf-8');
                if(req.method==='GET'&&req.url===route+'control'){
                    if(channel)channel.end();channel=res;
                    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'});res.write(': connected\n\n');
                    res.on('close',()=>{if(channel===res)channel=null});return
                }
                if(req.method!=='POST'||req.url!==route+'api'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return deny();
                let s='';req.setEncoding('utf8');
                req.on('data',chunk=>{if(s.length<=700000)s+=chunk});
                req.on('end',async()=>{
                    if(s.length>700000||ticket!==serial||!allowed())return deny();
                    if(kind==='diagnostic'){
                        let label;
                        try{const data=JSON.parse(s);label=require('./video_test').result(data.code,data.renderer,data.second)}catch(e){}
                        if(!label||!onTest)return deny();
                        answer(200,{});onTest(label);return
                    }
                    try{const result=await request(kind,JSON.parse(s),ticket);if(ticket!==serial||!allowed())return deny();answer(200,result)}
                    catch(e){answer(200,{error:'Unavailable. Check Wi-Fi and try again.'})}
                })
            });
            server.on('error',reject);server.listen(0,'127.0.0.1',()=>{if(serial!==ticket)return reject(Error());origin='http://127.0.0.1:'+server.address().port;resolve(origin+route)})
        })
    }
    return {open,close,selection:()=>selection,clear:()=>pool.clear(),send:action=>{if(!channel||!allowed())return false;channel.write('data: '+JSON.stringify(action)+'\n\n');return true}};
}
module.exports=build;
