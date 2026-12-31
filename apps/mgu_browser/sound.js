'use strict';
// Check the actual runtime output before requesting a BMW media route. Release
// on pause, focus loss or a service switch, including mid-request cancellation.
const messages={
 'audio-source-busy':'Pause the other media source, then choose Audio.',
 'audio-bridge-wait':'Audio output is starting. Try Audio again.',
 'audio-output-unavailable':'Audio output unavailable. Check the Browser runtime.',
 'audio-service-unavailable':'BMW audio service is unavailable.',
 'audio-sdk-unavailable':'BMW audio controls are unavailable.',
 'audio-source-unavailable':'This unit does not report a compatible media source.',
 'audio-focus-unavailable':'Audio needs the app in the foreground.',
 'audio-connect-timeout':'Audio connection timed out. Choose Audio to retry.',
 'audio-connect-refused':'BMW declined audio. Pause other media and retry.',
 'audio-route-interrupted':'Audio interrupted. Choose Audio to reconnect.',
 'audio-status-unavailable':'Cannot check browser audio. Choose Audio to retry.'
};
class Sound{
 constructor(options){
    this.route=options.route;this.status=options.status;this.active=options.active;this.note=options.note;
    this.now=options.now||Date.now;this.timer=null;this.hold=null;this.deadline=0;this.generation=0;
    this.wanted=false;this.pending=false;this.attempt=0;this.connected=false;this.nextCheck=0;this.reason='';
 }
 stop(){
    this.generation++;this.wanted=this.connected=this.pending=false;
    this.attempt=this.deadline=this.nextCheck=0;this.reason='';
    clearTimeout(this.timer);clearTimeout(this.hold);this.timer=this.hold=null;
    return this.route.release().catch(()=>{})
 }
 media(s){
    clearTimeout(this.hold);this.hold=null;
    if(!this.active()||s.ended||s.muted===true||(s.paused===true&&s.audible!==true)){
        if(this.wanted)this.stop();return
    }
    if(s.audible===true){
        this.deadline=this.now()+3500;this.wanted=true;
        if(!this.pending&&!this.timer&&(!this.connected?this.attempt===0:this.now()>=this.nextCheck))this.sync();
    }else if(this.wanted){
        const delay=this.deadline-this.now();
        // A notification may duck a playing tab to silence for a moment.
        // Only explicit mute, pause or end should release it immediately.
        if((s.activityUnknown||(this.connected&&s.playing===true))&&delay>0){
            clearTimeout(this.timer);this.timer=null;
            this.hold=setTimeout(()=>this.stop(),delay);
        }else this.stop()
    }
 }
 async retry(){
    if(!this.active())return;
    if(!this.wanted){this.note('Play and unmute the video first.');return}
    if(this.pending){this.note('Connecting audio…');return}
    this.attempt=0;this.reason='';clearTimeout(this.timer);this.timer=null;
    return this.sync(true)
 }
 async sync(manual){
    if(!this.active()||this.pending||!this.wanted||this.hold)return;
    const generation=this.generation,valid=()=>generation===this.generation&&this.active()&&this.wanted;
    this.pending=true;
    try{
        let state;
        try{state=await this.status()}catch(e){throw Error('audio-status-unavailable')}
        if(!valid())return;
        if(!state||state.enabled===false)throw Error('audio-output-unavailable');
        if(state.route==='mgu-smartx'){
            if(!state.bridgeReady)throw Error('audio-bridge-wait');
            if(this.hold&&!this.connected)return;
            await this.route.acquire();
        }else if(!state.routeAvailable)throw Error('audio-output-unavailable');
        if(!valid())return;
        this.connected=true;this.nextCheck=this.now()+12000;this.attempt=0;this.reason='';
        if(manual)this.note('Audio connected')
    }catch(error){
        if(!valid())return;
        this.connected=false;
        const reason=error.message;
        await this.route.release().catch(()=>{});
        if(!valid())return;
        const delays=[900,2400,5000];
        if(this.attempt<delays.length&&!this.hold&&['audio-source-busy','audio-bridge-wait','audio-service-unavailable','audio-route-interrupted','audio-status-unavailable'].includes(reason)){
            this.timer=setTimeout(()=>{this.timer=null;if(valid())this.sync(manual)},delays[this.attempt++])
        }else{
            this.attempt=delays.length;
            if(reason!=='audio-not-visible'&&this.reason!==reason)this.note(messages[reason]||'Could not connect audio. Choose Audio to retry.');
            this.reason=reason
        }
    }finally{if(generation===this.generation)this.pending=false}
 }
}
module.exports=Sound;
