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
    if(drm.configuration==='no-cdm')return 'Protected video unavailable · Widevine missing';
    if(drm.configuration==='configuration-rejected')return 'Widevine configuration rejected';
    if(caps.secure===false)return 'Check again on a secure page';
    if(drm.state==='not-tested')return 'Protected playback unverified';
    if(drm.state==='timed-out'||drm.error==='TimeoutError')return 'Video check timed out. Select to retry.';
    if(caps.widevine===false)return 'Protected video unavailable · Widevine not detected';
    return 'Protected playback unverified';
}
playbackStatus.label=status=>labels[status]||'Checking video…';
module.exports=playbackStatus;
