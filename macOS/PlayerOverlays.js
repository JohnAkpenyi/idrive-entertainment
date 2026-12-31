// Isolated WebKit world, embedded players only. Never click ad or "close" buttons.
(() => {
  'use strict';
  if (top === window || location.protocol !== 'https:') return;
  const known = [
    '[data-ad-slot]', '[data-ad-zone]', '[data-ad-client]', '[data-ad-unit]',
    '[id^="ad-banner"]', '[id^="ad_iframe"]', '.adsbygoogle', '.ad-container',
    '.ad-overlay', '.popup-ad', '.ad-banner', '.popunder', '.pop-under',
    '.ad-popup', '.ad-modal', '.ad-interstitial', '.click-under', '.adblock-overlay-ad',
    '[class*="popunder-"]', '[id^="popunder-"]', '[data-popunder]', '[data-popup-ad]'
  ].join(',');
  const controls = 'video,audio,canvas,track,[role="slider"],input[type="range"],#gate,#chBar,#bar,.jw-controls,.vjs-control-bar,.plyr__controls';
  const actions = 'button,input,select,[role="button"],[role="menu"],[role="listbox"],svg';
  const adCopy = /\b(advertisement|sponsored (link|offer)|claim (your |a )?(prize|reward|bonus)|bet now|play casino|install (the |our )?(vpn|extension)|download (the |our )?(vpn|player|extension)|allow notifications to (watch|continue)|you('ve| have) won)\b/i;
  const safeCopy = /\b(cookie preferences|manage cookies|consent preferences|privacy choices|verify you are human|sign in|age verification)\b/i;
  function removeAd(el) {
    if (el.matches('dialog[open]')) el.close();
    if (el.isConnected) el.remove();
  }
  function inspect(el) {
    if (!(el instanceof HTMLElement) || !el.isConnected || el.matches('body,html,script,style,link,meta')) return;
    if (el.matches(controls) || el.querySelector(controls)) return;
    if (el.matches(known)) { removeAd(el); return; }
    if (!el.matches('div,aside,section,dialog,iframe,a,span,[popover],[role="dialog"]')) return;
    const css=getComputedStyle(el);
    if (css.display==='none' || css.visibility==='hidden' || css.pointerEvents==='none') return;
    const fixed=css.position==='fixed';
    if (!fixed && css.position!=='absolute' && !el.matches('dialog,[popover],[role="dialog"]')) return;
    const r=el.getBoundingClientRect();
    if (r.width<30 || r.height<18) return;
    const text=(el.textContent||'').trim().slice(0,600);
    if (safeCopy.test(text)) return;
    if (el.querySelector('iframe')) return;
    const link=el.matches('a[href],a[target]') || el.querySelector('a[href],a[target]');
    if (adCopy.test(text) && (fixed || link || el.matches('dialog,[popover],[role="dialog"]') || +css.zIndex>=10)) {
      removeAd(el); return;
    }
    const covers=r.width>=innerWidth*.72 && r.height>=innerHeight*.6;
    if (link && (covers || (fixed && el.matches('a[target="_blank"]')))) { removeAd(el); return; }
    // Full-window transparent click catchers with no visible player affordance.
    if (!covers || text || el.matches(actions) || el.querySelector(actions+',img') || el.closest('.jw-wrapper,.plyr,.video-js,#gate')) return;
    const clear=+css.opacity<.03 || (css.backgroundColor==='rgba(0, 0, 0, 0)' && css.backgroundImage==='none');
    if (clear && +css.zIndex>=999 && (fixed || +css.zIndex>=10000) && (!el.childElementCount || el.tagName==='IFRAME')) removeAd(el);
  }
  const pending=new Set();
  let scheduled=false;
  function flush() {
    scheduled=false;
    for (const el of pending) {
      if (!el.isConnected) continue;
      inspect(el);
      if (!el.isConnected) continue;
      for (const child of el.querySelectorAll(known+',dialog,[popover],a[target="_blank"],[style*="fixed"],[style*="z-index"]')) inspect(child);
    }
    pending.clear();
  }
  const observer=new MutationObserver(records=>{
    for (const rec of records) {
      if (rec.type==='attributes') pending.add(rec.target);
      else {
        for (const n of rec.addedNodes) if (n.nodeType===1) pending.add(n);
        if (rec.target instanceof HTMLElement && rec.target.matches('dialog,aside,[popover],[role="dialog"]')) pending.add(rec.target);
      }
    }
    if (pending.size && !scheduled) {scheduled=true;requestAnimationFrame(flush)}
  });
  observer.observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:['class','style','open','data-ad-slot','data-ad-zone','data-popunder','src']});
  window.addEventListener('load',()=>{for(const el of document.querySelectorAll('body > *,dialog,[popover],a[target="_blank"],[style*="fixed"],[style*="z-index"]'))inspect(el)},{once:true});
})();
