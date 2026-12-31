'use strict';
// A two-second test pattern with a silent stereo track. No provider or account.
// Use fragmented MP4 through MediaSource, the streaming path, not a capability string.
const labels={
    ok:'Video test passed · H.264 + AAC via MediaSource',
    mse:'MediaSource unavailable',
    video:'H.264 streaming unsupported',
    audio:'AAC streaming unsupported',
    decode:'Browser could not decode the test clip',
    blocked:'Browser blocked automatic playback',
    timeout:'No decoded frames within 8 seconds'
};
// Report a category only. WebGL identifies the graphics renderer, not the
// decoder used for a particular video. Never transmit the device identifier.
const renderers={software:'Software',intel:'Intel',other:'Other',unknown:'Unknown',none:'Unavailable'};
async function run(avc,hevc){
    function graphics(){
        try{
            const canvas=document.createElement('canvas');
            canvas.width=canvas.height=1;
            const gl=canvas.getContext('webgl2')||canvas.getContext('webgl');
            if(!gl)return 'none';
            const ext=gl.getExtension('WEBGL_debug_renderer_info');
            if(!ext)return 'unknown';
            const name=gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
            if(!name)return 'unknown';
            if(/swiftshader|llvmpipe|softpipe|software rasterizer|swrast/i.test(name))return 'software';
            return /intel/i.test(name)?'intel':'other'
        }catch(e){return 'unknown'}
    }
    // Decode sequentially so a single available decoder can serve both tests.
    function probe(data,codec){
        return new Promise(resolve=>{
            const video=document.createElement('video');
            video.muted=true;
            video.playsInline=true;
            document.body.appendChild(video);
            let done=false,url;
            const timer=setTimeout(()=>report('timeout'),6500);
            function report(code){
                if(done)return;
                done=true;
                clearTimeout(timer);
                video.onerror=video.ontimeupdate=null;
                video.pause();
                video.removeAttribute('src');
                video.load();
                video.remove();
                if(url)URL.revokeObjectURL(url);
                resolve(code)
            }
            function failed(){
                report(video.error&&video.error.code===4?'unsupported':'decode')
            }
            try{
                const videoType='video/mp4; codecs="'+codec+'"';
                if(!window.MediaSource||!MediaSource.isTypeSupported)return report('mse');
                if(!MediaSource.isTypeSupported(videoType))return report('video');
                if(!MediaSource.isTypeSupported('audio/mp4; codecs="mp4a.40.2"'))return report('audio');
                video.onerror=failed;
                const source=new MediaSource();
                source.onsourceopen=()=>{
                    if(done)return;
                    try{
                        const buffer=source.addSourceBuffer('video/mp4; codecs="'+codec+',mp4a.40.2"');
                        buffer.onerror=failed;
                        buffer.onupdateend=()=>{
                            if(done)return;
                            try{
                                source.endOfStream();
                                video.play().catch(e=>e.name==='NotAllowedError'?report('blocked'):failed())
                            }catch(e){failed()}
                        };
                        buffer.appendBuffer(Uint8Array.from(atob(data),c=>c.charCodeAt(0)))
                    }catch(e){failed()}
                };
                video.ontimeupdate=()=>{
                    const quality=video.getVideoPlaybackQuality&&video.getVideoPlaybackQuality();
                    const count=quality?quality.totalVideoFrames-quality.droppedVideoFrames:video.webkitDecodedFrameCount;
                    if(video.videoWidth>0&&video.currentTime>.65&&count>=3)report('ok')
                };
                url=URL.createObjectURL(source);
                video.src=url
            }catch(e){failed()}
        })
    }
    const code=await probe(avc,'avc1.42C01E');
    const second=await probe(hevc,'hev1.1.6.L90.90');
    fetch('api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,second,renderer:graphics()})}).catch(()=>{})
}
function page(){
    const clips=[require('./video_sample'),require('./hevc_sample')];
    return '<!doctype html><html lang="en"><title>Offline video test</title><body><script>('+run.toString()+')(...'+JSON.stringify(clips)+')</script></body></html>'
}
const brief={ok:'Pass',mse:'No MSE',video:'Unsupported',unsupported:'Error 4',audio:'No AAC',decode:'Decode failed',blocked:'Blocked',timeout:'Timed out'};
function result(code,renderer,second){
    const valid=(table,key)=>typeof key==='string'&&Object.prototype.hasOwnProperty.call(table,key);
    if(second!==undefined){
        if(!valid(brief,code)||!valid(brief,second)||!valid(renderers,renderer))return null;
        return 'H.264 '+brief[code]+' · H.265 '+brief[second]+' · WebGL '+renderers[renderer]
    }
    if(!valid(labels,code))return null;
    if(renderer===undefined)return labels[code];
    if(!valid(renderers,renderer))return null;
    return labels[code]+' · WebGL '+renderers[renderer]
}
module.exports={page,result};
