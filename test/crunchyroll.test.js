'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {phoneCode,verification,videoAdvice}=require('../apps/mgu_browser/crunchyroll');
const playback=require('../apps/mgu_browser/playback');

test('verification titles only hint at the website check',()=>{
    for(const title of ['Just a moment...', 'Performing security verification','Security Check | Crunchyroll']){
        assert.equal(verification(title),true)
    }
    for(const title of [null,'','Crunchyroll','Sign in','Watch Just a Moment']){
        assert.equal(verification(title),false)
    }
});
test('video guidance distinguishes missing, recognized and inconclusive probes',()=>{
    assert.match(videoAdvice(playback({drm:{configuration:'no-cdm'}})),/cannot play/);
    assert.match(videoAdvice(playback({widevine:true})),/Crunchyroll decides/);
    for(const caps of [null,{secure:false},{widevine:false,drm:{state:'timed-out'}}]){
        assert.doesNotMatch(videoAdvice(playback(caps)),/missing|cannot play/)
    }
});
test('phone link always uses the fixed homepage QR verified from the rendered screen',()=>{
    const {size,rgba}=phoneCode('https://example.org/?private=1');
    assert.equal(rgba.length,size*size*4);
    assert.equal(require('node:crypto').createHash('sha256').update(rgba).digest('hex'),
        '607627acd05c3391e9b36f277e6cd0480b0d10a8a63be4ae839c87055d24a25a');
});
