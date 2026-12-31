'use strict';
// The browser's capability probe cannot assert that a provider will license a title.
const labels={
 'Playback check unavailable':'Retry video check',
 'Video disabled by the browser':'Browser video disabled',
 'Protected video unavailable · Widevine missing':'Widevine missing',
 'Widevine configuration rejected':'Check Widevine setup',
 'Check again on a secure page':'Waiting for secure page',
 'Video check timed out. Select to retry.':'Retry video check',
 'Protected video unavailable · Widevine not detected':'Widevine unavailable',
 'Widevine detected · Playback depends on the service':'Widevine detected',
 'Protected playback unverified':'Check video support'
};
function playbackStatus(caps){
    if(!caps)return 'Playback check unavailable';
    const drm=caps.drm||{};
    if(caps.mediaEnabled===false)return 'Video disabled by the browser';
    if(caps.widevine===true||drm.recognized===true)return 'Widevine detected · Playback depends on the service';
    if(drm.configuration==='configuration-rejected')return 'Widevine configuration rejected';
    if(caps.secure===false)return 'Check again on a secure page';
    if(drm.state==='not-tested')return 'Protected playback unverified';
    if(drm.state==='timed-out'||drm.error==='TimeoutError')return 'Video check timed out. Select to retry.';
    if(drm.configuration==='no-cdm')return 'Protected video unavailable · Widevine missing';
    if(caps.widevine===false)return 'Protected video unavailable · Widevine not detected';
    return 'Protected playback unverified';
}
playbackStatus.label=status=>labels[status]||'Checking video…';
playbackStatus.warning=status=>{
    if(status==='Protected video unavailable · Widevine missing')return 'Widevine missing. Protected titles cannot play on this browser.';
    if(status==='Widevine configuration rejected')return 'Widevine setup rejected. Check the installed module.';
    return ''
};
// No decision from a timeout, denied permission or an insecure page.
playbackStatus.unavailable=caps=>!!(caps&&caps.secure===true&&caps.widevine===false&&
    caps.drm&&caps.drm.recognized!==true&&caps.drm.state==='unavailable'&&
    caps.drm.error==='NotSupportedError');
// Only retain a fixed label and a validated component version, never a
// provider response, profile path, title, customer identifier or licence.
playbackStatus.summary=caps=>{
    const drm=caps&&caps.drm||{};
    if(caps&&(caps.widevine===true||drm.recognized===true)){
        const version=typeof drm.version==='string'&&/^\d{1,6}(?:\.\d{1,6}){3}$/.test(drm.version)?' '+drm.version:'';
        return 'Widevine'+version+' detected · Title playback depends on the service';
    }
    if(drm.configuration==='configuration-rejected')return 'Widevine setup rejected · Check the installed module';
    if(playbackStatus.unavailable(caps)&&drm.configured)return 'Widevine installed · Browser could not load it';
    if(playbackStatus.unavailable(caps))return 'Widevine unavailable · An authorised module is required';
    return 'Widevine · '+playbackStatus.label(playbackStatus(caps));
};
module.exports=playbackStatus;
