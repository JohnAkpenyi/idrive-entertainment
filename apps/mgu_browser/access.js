'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
function read(file,fallback){try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch(e){return fallback}}
function save(file,value){
    const tmp=file+'.'+crypto.randomBytes(8).toString('hex');
    fs.writeFileSync(tmp,JSON.stringify(value),{flag:'wx',mode:384});fs.renameSync(tmp,file);
}
function access(dir){
    const local=path.join(dir,'library-settings.json'), saved=read(local,{});
    const sealed=require('./personal');
    function unlock(code){
        if(!sealed)return false;
        try{
            const key=crypto.pbkdf2Sync(code.trim().toUpperCase(),Buffer.from(sealed.salt,'hex'),200000,32,'sha256');
            const d=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(sealed.iv,'hex'));
            d.setAuthTag(Buffer.from(sealed.tag,'hex'));
            const pair=JSON.parse(Buffer.concat([d.update(Buffer.from(sealed.box,'hex')),d.final()]).toString());
            saved.cinema=pair.cinema;saved.sports=pair.sports;save(local,saved);return true;
        }catch(e){return false}
    }
    return {read,save,unlock,personal:!!sealed,configured:k=>!!saved[k],get:k=>saved[k],
        set:(k,v)=>{if(!['cinema','sports'].includes(k)||!/^[a-zA-Z0-9_-]{16,160}$/.test(v))return false;saved[k]=v;save(local,saved);return true}};
}
module.exports=access;
