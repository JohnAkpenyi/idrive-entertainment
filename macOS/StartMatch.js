// One attempt per explicitly selected match or source. Runs in WebKit's
// isolated client world. Never retries a pause or guesses a screen position.
(() => {
  if (window.top === window || location.origin !== 'https://football77.org' ||
      location.pathname !== '/embed-v3/stream.php') return;
  // The channel selector appends a technical source tag to its count.
  // Leave the actual channel names and broadcast picture untouched.
  function tidyHeading() {
    for (const item of document.querySelectorAll('#chBar *, [id^="ch"] > *')) {
      if (item.childElementCount || item.tagName === 'BUTTON') continue;
      const label = item.textContent.trim();
      const count = label.match(/^(\d+\s+channels?)\s*[·•|]\s*[^\n]{1,24}$/i);
      if (count) item.textContent = count[1];
    }
  }
  tidyHeading();
  new MutationObserver(tidyHeading).observe(document.body,{subtree:true,childList:true});
  const expires = Date.now() + 14000;
  function startSelection() {
    if (Date.now() >= expires) return;
    const video = document.querySelector('video#v');
    const start = document.querySelector('#wrap > #gate');
    const caption = start?.querySelector('#gateSub');
    if (!video || !start || !caption || !document.querySelector('#bar button#play')) {
      setTimeout(startSelection, 240);
      return;
    }
    if (!video.paused || video.currentTime > 0 || video.currentSrc || video.error) return;
    if (caption.textContent.trim().toLowerCase() !== 'click to watch' ||
        start.closest('a,form') || start.querySelector('a,iframe,input,form') ||
        !start.getClientRects().length) return;
    start.click();
  }
  if(document.readyState==='complete') startSelection();
  else window.addEventListener('load',startSelection,{once:true});
})();
