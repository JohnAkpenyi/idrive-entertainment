// Installed before page scripts, in the Sports and cinema views and all its embedded frames.
// The native WKUIDelegate and navigation policy also reject window creation.
(() => {
  'use strict';
  // For an exposed hls.js instance, limit only automatic ABR. Leave manual
  // choices, lower existing caps and players with private APIs untouched.
  function limitAuto(event){
    const v=event.target;
    if(!(v instanceof HTMLVideoElement))return;
    try{
      const h=window.hls;
      if(!h||h.media!==v||!h.autoLevelEnabled||!Array.isArray(h.levels))return;
      let cap=-1;
      for(const level of h.levels){
        if(!(level.height>0&&level.height<=480)||level.bitrate>1300000)break;
        ++cap
      }
      if(cap>=0&&cap<h.levels.length-1&&(h.autoLevelCapping===-1||h.autoLevelCapping>cap))h.autoLevelCapping=cap
    }catch{}
  }
  for(const name of ['loadedmetadata','canplay','playing'])document.addEventListener(name,limitAuto,true);
  const noWindow = () => null;
  function lock(target, name, value) {
    try {
      Object.defineProperty(target, name, {
        value, writable: false, configurable: false
      });
    } catch { /* Native delegate remains the final check. */ }
  }
  for (const owner of [Window.prototype, window]) {
    lock(owner, 'open', noWindow);
    lock(owner, 'alert', () => {});
    lock(owner, 'confirm', () => false);
    lock(owner, 'prompt', noWindow);
    lock(owner, 'print', () => {});
  }
  // This viewer uses buttons for playback and source switching. It has no
  // outbound links or web form submissions, including on genuine user clicks.
  function blockLink(event) {
    if (!event.composedPath().some(item =>
      item instanceof Element && item.matches('a[href],area[href],a[target],area[target]')
    )) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  for (const name of ['click','auxclick','contextmenu']) {
    window.addEventListener(name, blockLink, true);
  }
  window.addEventListener('submit', event => {
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  lock(HTMLFormElement.prototype, 'submit', () => {});
  lock(HTMLFormElement.prototype, 'requestSubmit', () => {});
})();
