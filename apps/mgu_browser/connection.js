'use strict';
// The system uplink owns credentials and route preference. Use the supported
// Browser client and verify the selected network before reporting success.
function validSSID(name){
    return typeof name==='string'&&name.length>0&&Buffer.byteLength(name)<=32&&!/[\x00-\x1f\x7f]/.test(name);
}
function networks(rows){
    const unique=new Map();
    for(const n of rows||[]){
        if(!n||!validSSID(n.ssid))continue;
        const old=unique.get(n.ssid);
        if(!old||n.current||(!old.current&&((n.secure&&!old.secure)||(n.secure===old.secure&&n.signal>old.signal))))unique.set(n.ssid,n);
    }
    return Array.from(unique.values()).sort((a,b)=>Number(!!b.current)-Number(!!a.current)||Number(!!b.saved)-Number(!!a.saved)||(b.signal||-128)-(a.signal||-128));
}
class Connection {
    constructor(browser,now) {
        this.browser=browser;this.now=now||Date.now;this.status={};this.internet=null;
        this.busy=false;this.message='';this.lastAttempt=-Infinity;this.list=[];this.pending='';
    }
    async refresh(force) {
        if(this.busy)return;
        this.busy=true;
        try{
            const previous=this.status;
            const state=this.status=await this.browser.wifiStatus();
            if(this.pending){
                if(this.now()-this.lastAttempt>=45000||state.error){
                    this.pending='';this.internet=null;
                    this.message='Switch failed. Check the password or choose another network.';
                    return;
                }
                if(!state.connected||state.ssid!==this.pending){
                    this.internet=null;this.message='Connecting to '+this.pending+'…';return;
                }
                this.pending='';force=true;
            }
            if(!state.connected)this.internet=false;
            else if(force||!previous.connected||previous.ssid!==state.ssid||this.internet===null){
                this.internet=!!(await this.browser.request('network')).https;
            }
            if(this.internet){this.message='';return;}
            if(state.joining&&!state.connected){this.message='Connecting…';return;}
            this.message=state.connected?'Connected without verified internet':'Offline';
            if(!state.connected&&state.shared&&state.saved&&state.ssid&&
               this.now()-this.lastAttempt>=120000&&!state.error){
                this.lastAttempt=this.now();this.message='Reconnecting to saved Wi-Fi…';
                await this.browser.wifiReconnect();
            }
        }catch(e){this.internet=null;this.message='Check Store settings and Internet uplink';}
        finally{this.busy=false;}
    }
    async run(action,ssid,password) {
        if(this.busy){this.message='Wait for the current check';return false;}
        this.busy=true;
        try{
            if(action==='scan'){
                this.message='Looking for Wi-Fi…';
                this.list=networks((await this.browser.wifiScan()).networks);
                this.message=this.list.length?'Choose a network':'No networks found';
                return true;
            }
            if(action==='connect'){
                if(!validSSID(ssid)||!/^[ -~]{8,63}$/.test(password||'')){
                    this.message='Check the network name and password';return false;
                }
                await this.browser.wifiConnect(ssid,password);
            }else if(action==='reconnect'){
                if(!this.status.saved||!this.status.ssid){this.message='Choose a network first';return false;}
                ssid=this.status.ssid;await this.browser.wifiReconnect();
            }else return false;
            this.pending=ssid;this.internet=null;this.lastAttempt=this.now();
            this.message='Connecting to '+ssid+'…';return true;
        }catch(e){this.message='Try Store settings > Wi-Fi';return false;}
        finally{password=null;this.busy=false;}
    }
}
Connection.validSSID=validSSID;
module.exports=Connection;
