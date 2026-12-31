'use strict';
// Site data lives in the browser's protected profile. This frontend only
// requests the preference, never cookie contents, passwords or restored tabs.
function status(state){
    if(!state||state.supported!==true||state.siteStorage!==true)return 'Sign-in storage unavailable';
    if(state.error||(state.storage&&state.storage.state==='failed'))return 'Sign-ins may need to be renewed';
    return state.rememberSessions===true?'':'Sign-in storage is off';
}
async function prepare(browser,active){
    try{
        let state=await browser.request('privacyStatus');
        if(state&&state.supported&&state.siteStorage&&!state.error&&state.rememberSessions===false&&active()){
            state=await browser.request('privacyConfigure',{prefs:{rememberSessions:true}});
        }
        return status(state);
    }catch(e){return 'Could not check sign-in storage'}
}
module.exports={prepare,status};
