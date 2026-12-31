'use strict';
// A nonzero timestamp alone can be a saved seek. Require advancing media.
module.exports=function startup(onTimeout){
    const waitMs=120000;
    let timer=null,last=null;
    function stop(){clearTimeout(timer);timer=null;last=null}
    function start(item){
        stop();
        timer=setTimeout(()=>{stop();onTimeout(item)},waitMs)
    }
    function sample(s){
        if(!timer||!Number.isFinite(s.currentTime)||s.currentTime<0)return;
        if(last!==null&&s.currentTime>last+.1&&!s.paused&&s.playing){
            stop();return true
        }
        last=s.currentTime
    }
    // Beem-Net can stop waiting for the navigation reply after ten
    // seconds while Chromium continues loading the selected page.
    function pendingNavigation(error){
        return timer!==null&&!!error&&/^(?:Page\.navigate: Zeitlimit|The page took too long to open|Browser request timed out)$/i.test(error.message)
    }
    return {start,stop,sample,waitMs,pendingNavigation}
};
