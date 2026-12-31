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
    constructor(browser,now,store) {
        this.store=store;this.checked=-Infinity;
        this.browser=browser;this.now=now||Date.now;this.status={};this.internet=null;
        this.busy=false;this.message='';this.lastAttempt=-Infinity;this.list=[];this.pending='';
    }
    label(){
        if(this.pending||this.status.joining&&!this.status.connected)return 'Connecting…';
        if(this.status.store&&this.status.connected)return 'Store online';
        if(this.internet)return 'Online';
        if(this.status.connected===false&&this.status.store)return 'Offline';
        return this.internet===false?'Unverified':'';
    }
    async refresh(force) {
        if(this.busy)return;
        this.busy=true;
        try{
            const previous=this.status;
            let state=this.store&&this.store.status();
            if(!state){
                let report;
                try{report=await this.browser.wifiStatus()}catch(e){
                    if(!force)throw e;
                    report={connected:null}
                }
                // The Store can finish joining while the broker is answering.
                state=(this.store&&this.store.status())||report;
            }
            this.status=state;
            const changed=previous.connected!==state.connected||previous.ssid!==state.ssid||previous.route!==state.route;
            if(changed){this.checked=-Infinity;this.internet=null;this.message=''}
            if(this.pending){
                if(state.connected&&state.ssid===this.pending){
                    this.pending='';force=true;
                }else if(this.now()-this.lastAttempt>=45000||state.error){
                    this.pending='';this.internet=null;
                    this.message='Switch failed. Check the password or choose another network.';
                    return;
                }else{
                    this.internet=null;this.message='Connecting to '+this.pending+'…';return;
                }
            }
            // Store status describes the active route. Only an explicit check
            // needs to contact an external site when that route is known.
            if(state.store&&!force){
                if(state.connected){
                    if(this.now()-this.checked>60000){this.internet=null;this.checked=-Infinity}
                    this.message=this.checked===-Infinity?'Using the MGU Store connection':this.internet?
                        'Store online · Browser verified':'Store online · Browser check failed. Try opening an app.';
                    return
                }
                this.internet=false;
                this.message=state.trust?'Unlock your iPhone and check the Trust prompt.':
                    state.joining?'Store is connecting…':'Waiting for the MGU Store connection';
                return
            }
            if(state.connected===false&&!force){
                this.internet=false;
                this.message=state.joining?'Connecting…':'Store connection not confirmed';
                return
            }
            if(force||changed||this.internet===null||(!this.internet&&this.now()-this.checked>=60000)){
                this.checked=this.now();
                this.internet=!!(await this.browser.request('network')).https;
            }
            this.message=this.internet?'Internet available':state.store&&state.connected?
                'Store online · Browser check failed. Try opening an app.':'Browser internet check failed. Try opening an app.';
        }catch(e){
            if(this.pending&&this.now()-this.lastAttempt>=45000)this.pending='';
            if(!this.status.store)this.status={};
            this.internet=null;
            this.message=this.status.store&&this.status.connected?'Store online · Browser check unavailable':'Check the Internet uplink in MGU Store';
        }finally{this.busy=false;}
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
            this.pending=ssid;this.internet=null;this.checked=-Infinity;this.lastAttempt=this.now();
            this.message='Connecting to '+ssid+'…';return true;
        }catch(e){this.message='Try Store settings > Wi-Fi';return false;}
        finally{password=null;this.busy=false;}
    }
}
Connection.validSSID=validSSID;
module.exports=Connection;
