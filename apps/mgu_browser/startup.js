'use strict';
// A nonzero timestamp alone can be a saved seek. Require advancing media.
module.exports=function startup(onTimeout){
    let timer=null,last=null;
    function stop(){clearTimeout(timer);timer=null;last=null}
    function start(item){
        stop();
        timer=setTimeout(()=>{stop();onTimeout(item)},16000)
    }
    function sample(s){
        if(!timer||!Number.isFinite(s.currentTime)||s.currentTime<0)return;
        if(last!==null&&s.currentTime>last+.1&&!s.paused&&s.playing){
            stop();return true
        }
        last=s.currentTime
    }
    return {start,stop,sample}
};
