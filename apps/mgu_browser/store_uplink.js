'use strict';
// Read the Store's own status. Never change its route, saved networks or DNS.
const path=require('path'),net=require('net');
const shared='/run/mgu-uplink/';
const states=['online','connecting','searching','trust-needed','down','error','failed','offline'];
function validLease(value){
    return value&&net.isIPv4(value.ip)&&Array.isArray(value.dns)&&value.dns.some(net.isIPv4);
}
module.exports=function storeUplink(dir,read){
    function lease(){
        // A previously copied per-app lease can lag a Store handoff.
        const live=read(shared+'lease.json',null);
        if(validLease(live))return live;
        const local=read(path.join(dir,'uplink.json'),null);
        return validLease(local)?local:null;
    }
    function status(){
        const state=read(shared+'status.json',null);
        if(!state||!states.includes(state.state)){
            const current=lease();
            return current?{store:true,shared:true,connected:true,route:current.ip}:null
        }
        const wifi=state.wifi||{},connected=state.state==='online';
        const device=(state.device||{}).kind;
        const wireless=wifi.link==='online'||(!device&&!!wifi.ssid&&connected);
        const saved=Array.isArray(wifi.saved)?wifi.saved.filter(x=>typeof x==='string'):[];
        const name=typeof wifi.ssid==='string'?wifi.ssid:'';
        return {
            store:true,shared:true,connected,wireless,
            route:connected?(wireless?wifi.ip||name:device||'store'):'',
            ssid:connected&&!wireless?'':name||(!connected&&saved[0])||'',
            saved:saved.length>0,joining:!connected&&(state.state==='connecting'||
                ['connecting','connected','scanning'].includes(wifi.link)),
            error:!connected&&!!wifi.error&&!['connecting','scanning'].includes(wifi.link),
            trust:state.state==='trust-needed'
        }
    }
    return {lease,status}
};
