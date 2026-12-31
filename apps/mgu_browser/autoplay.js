'use strict';
// One short start sequence per selection. A user gesture, page change or
// successful playback cancels outstanding retries, including a pending play().
module.exports=function autoplay(play,allowed){
    let timer,awaitMetadata=false,attempt=0,deadline=0,sequence=0,busy=false,state={};
    function stop(){
        clearTimeout(timer);timer=null;deadline=attempt=0;busy=false;sequence++;state={}
    }
    function start(windowMs=15000){
        stop();deadline=Date.now()+windowMs;awaitMetadata=windowMs>15000
    }
    function schedule(){
        if(!deadline||timer||busy||attempt>=3||!state.playerMode||!state.paused)return;
        const id=sequence;
        timer=setTimeout(async()=>{
            timer=null;
            if(sequence!==id||Date.now()>deadline||!allowed()||!state.playerMode||!state.paused)return;
            busy=true;attempt++;
            try{
                await play();
                if(sequence!==id)return;
                // A site can pause again while initialising the player.
                // Retry only during the opening second, never after a gesture.
                if(!Number.isFinite(state.currentTime)||state.currentTime>=1)return stop();
                busy=false;schedule()
            }
            catch(e){if(sequence===id){busy=false;schedule()}}
        },[state.duration>0?350:1200,2200,4500][attempt])
    }
    function media(s){
        if(!deadline)return;
        if(s.ended||(s.playing&&(!Number.isFinite(s.currentTime)||s.currentTime>=1))||Date.now()>deadline)return stop();
        // Slow cinema pages can expose an empty video long before the
        // actual source. Give that source a bounded chance when it arrives.
        if(awaitMetadata&&s.playerMode&&s.duration>0){
            awaitMetadata=false;
            if(attempt>=3&&!busy)attempt=0
        }
        state=s;schedule()
    }
    return {start,stop,media}
};
