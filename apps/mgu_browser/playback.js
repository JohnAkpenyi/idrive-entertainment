'use strict';
// Only an explicit result from the active runtime can indicate DRM support.
// Never infer successful playback from a landing page or a login form.
function playbackStatus(caps){
    if(!caps)return 'Playback check unavailable';
    if(caps.mediaEnabled===false)return 'Video disabled by the browser';
    if(caps.drm&&caps.drm.configuration==='no-cdm')return 'Protected video unavailable · Widevine missing';
    if(caps.secure===false)return 'Check again on a secure page';
    if(caps.widevine===false)return 'Protected video unavailable · Widevine not detected';
    if(caps.widevine===true)return 'Widevine detected · Playback depends on the service';
    return 'Protected playback unverified';
}
module.exports=playbackStatus;
