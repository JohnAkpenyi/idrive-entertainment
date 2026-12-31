'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
function read(file,fallback){try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch(e){return fallback}}
function save(file,value){
    const tmp=file+'.'+crypto.randomBytes(8).toString('hex');
    fs.writeFileSync(tmp,JSON.stringify(value),{flag:'wx',mode:384});fs.renameSync(tmp,file);
}
function access(dir){
    const local=path.join(dir,'library-settings.json'), saved=read(local,{});
    // The local USB packager can provide defaults. Keep them out of
    // library-settings.json and allow individual overrides via Library access.
    const profile=require('./personal');
    const defaults=profile&&profile.defaults;
    const sealed=defaults?null:profile;
    function get(k){
        if(k!=='sports'&&k!=='cinema')return;
        return saved[k]||(defaults?defaults[k]:undefined)
    }
    function commit(values){
        const next=Object.assign({},saved,values);
        save(local,next);
        Object.assign(saved,next);
        return true;
    }
    function unlock(code){
        if(!sealed)return false;
        try{
            const key=crypto.pbkdf2Sync(code.trim().toUpperCase(),Buffer.from(sealed.salt,'hex'),200000,32,'sha256');
            const d=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(sealed.iv,'hex'));
            d.setAuthTag(Buffer.from(sealed.tag,'hex'));
            const pair=JSON.parse(Buffer.concat([d.update(Buffer.from(sealed.box,'hex')),d.final()]).toString());
            return commit({cinema:pair.cinema,sports:pair.sports});
        }catch(e){return false}
    }
    return {read,save,unlock,personal:!!sealed,configured:k=>!!get(k),get,
        set:(k,v)=>{
            if(typeof v!=='string')return false;
            if(k==='cinema'&&/^[a-f0-9]{32}$/i.test(v))return commit({cinema:v.toLowerCase()});
            if(k==='sports'&&/^[a-zA-Z0-9_-]{16,160}$/.test(v))return commit({sports:v});
            return false;
        }};
}
module.exports=access;
