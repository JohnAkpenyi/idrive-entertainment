'use strict';
// One pool per launcher. Credentials and signed player URLs never enter the cache.
const https=require('https'),dns=require('dns'),net=require('net'),zlib=require('zlib');
const MAX=4*1024*1024;
function attempt(hostname,route,headers,lease,limit,job){
    return new Promise((resolve,reject)=>{
        let req,done=false;
        const finish=(failure,value)=>{
            if(done)return;
            done=true;clearTimeout(timer);job.cancel=null;
            if(failure){
                if(req)req.destroy();
                const error=new Error('Unavailable');error.transient=failure==='retry';reject(error);
            }else resolve(value);
        };
        const timer=setTimeout(()=>finish('retry'),limit);
        job.cancel=()=>finish(true);
        function load(address){
            if(done)return;
            const options={hostname,servername:hostname,path:route,agent:false,
                headers:Object.assign({'Accept-Language':'en-GB,en;q=0.9','Accept-Encoding':'gzip','Save-Data':'on'},headers)};
            if(address)options.lookup=(name,opts,callback)=>opts&&opts.all?callback(null,[{address,family:4}]):callback(null,address,4);
            if(lease&&net.isIPv4(lease.ip))options.localAddress=lease.ip;
            req=https.get(options,res=>{
                if(done){res.resume();return;}
                if(res.statusCode!==200){res.resume();finish([502,503,504].includes(res.statusCode)?'retry':true);return;}
                const encoding=String((res.headers||{})['content-encoding']||'identity').toLowerCase();
                if(!['identity','gzip'].includes(encoding)){finish(true);return;}
                const decoded=encoding==='gzip'?zlib.createGunzip():res;
                let size=0,s='';
                res.on('aborted',()=>finish('retry'));res.on('error',()=>finish('retry'));
                decoded.on('error',()=>finish(true));
                decoded.setEncoding('utf8');
                decoded.on('data',chunk=>{
                    if(done)return;
                    size+=Buffer.byteLength(chunk);
                    if(size>MAX){finish(true);if(decoded!==res)decoded.destroy();return;}
                    s+=chunk;
                });
                decoded.on('end',()=>{
                    if(done)return;
                    try{finish(false,JSON.parse(s))}catch(e){finish(true)}
                });
                if(decoded!==res)res.pipe(decoded);
            });
            req.on('error',e=>finish(['ETIMEDOUT','EAI_AGAIN','ECONNRESET','EPIPE','ENETUNREACH','EHOSTUNREACH','EADDRNOTAVAIL','ENETDOWN'].includes(e.code)?'retry':true));
        }
        const servers=lease&&Array.isArray(lease.dns)&&lease.dns.filter(net.isIPv4);
        if(servers&&servers.length){
            const resolver=new dns.Resolver();resolver.setServers(servers);
            if(lease.dnsSource&&resolver.setLocalAddress)resolver.setLocalAddress(lease.dnsSource);
            resolver.resolve4(hostname,(err,ip)=>err||!ip.length?finish('retry'):load(ip[0]));
        }else load();
    });
}
class Downloads {
    constructor(now){
        this.now=now||Date.now;this.active=new Set();this.cache=new Map();this.bytes=0;
    }
    cancel(group){
        for(const job of this.active)if(!group||job.group===group){
            job.stopped=true;if(job.cancel)job.cancel();
        }
    }
    clear(){this.cancel();this.cache.clear();this.bytes=0;}
    remember(key,data,ttl){
        if(!key||!ttl||!data||data.error||data.success===false)return;
        const raw=JSON.stringify(data),size=Buffer.byteLength(raw);
        if(size>512*1024)return;
        const remove=k=>{const item=this.cache.get(k);if(item){this.bytes-=item.size;this.cache.delete(k)}};
        remove(key);
        while(this.bytes+size>MAX||this.cache.size>=48)remove(this.cache.keys().next().value);
        this.cache.set(key,{raw,size,until:this.now()+ttl});this.bytes+=size;
    }
    read(key,ttl,force,group,host,path,headers,lease){
        const item=key&&this.cache.get(key);
        if(!force&&item&&item.until>this.now()){
            this.cache.delete(key);this.cache.set(key,item);
            return Promise.resolve(JSON.parse(item.raw));
        }
        for(const job of this.active)if(key&&job.key===key&&!job.stopped)return job.promise;
        if(group==='search')this.cancel(group);
        const job={key,group,stopped:false};
        this.active.add(job);
        job.promise=this.fetch(job,host,path,headers,lease).then(data=>{
            this.active.delete(job);
            if(job.stopped)throw Error('Cancelled');
            this.remember(key,data,ttl);return data;
        },error=>{this.active.delete(job);throw error});
        return job.promise;
    }
    async fetch(job,host,path,headers,lease){
        const current=()=>typeof lease==='function'?lease():lease;
        try{return await attempt(host,path,headers,current(),9500,job)}
        catch(e){
            if(!e.transient||job.stopped)throw e;
            await new Promise(resolve=>setTimeout(resolve,350));
            if(job.stopped)throw e;
            return attempt(host,path,headers,current(),13000,job);
        }
    }
}
module.exports=Downloads;
