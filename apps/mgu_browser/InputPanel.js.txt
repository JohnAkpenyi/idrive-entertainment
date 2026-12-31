// App-owned controls run in WebKit's isolated content world. No field values
// or keystrokes are sent to the native bridge, stored, or logged.
(() => {
  'use strict';
  if (top !== window) return;
  const local = location.hostname === '127.0.0.1';
  const host = document.createElement('div');
  const root = host.attachShadow({mode:'closed'});
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    :host{all:initial;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important;display:block!important}
    *{box-sizing:border-box;color-scheme:dark}
    .panel{pointer-events:auto;background:#111318fa;color:#fff;font:clamp(15px,1.5vw,23px) -apple-system,Helvetica,sans-serif;box-shadow:0 0 35px #0008;position:absolute}
    .keys{width:100%;bottom:0;padding:clamp(5px,1vh,14px) max(2vw,(100vw - 1100px)/2);border-top:1px solid #ffffff22}
    .row{display:flex;justify-content:center;gap:.42em;padding:.17em 0}
    button{appearance:none;font:inherit;font-weight:540;color:inherit;background:#2a2d34;border:0;cursor:pointer;text-align:center;border-radius:.52em;min-width:0;outline:0;touch-action:manipulation}
    .row button{flex:1;height:clamp(33px,6.5vh,65px);max-width:12%}
    button:hover,button.sel{background:#454a56}
    button.sel{outline:2px solid #93ebd4;outline-offset:1px}
    button:active{transform:scale(.96)}
    button.fn{background:#383e49;flex:1.55;max-width:18%}
    button.space{flex:4;max-width:46%}
    button.done,button[aria-selected=true]{color:#0b1212;background:#93ebd4}
    .shade{inset:0;position:absolute;background:#0004;pointer-events:auto}
    .list{max-height:78vh;overflow:auto;border:1px solid #ffffff20;border-radius:1em;min-width:11em;max-width:80vw;padding:.4em;overscroll-behavior:contain}
    .list button{display:block;width:100%;padding:.65em .85em;text-align:left;margin:.12em 0}
  `);
  root.adoptedStyleSheets=[sheet];
  let field=null, picker=null, panel=null, rows=[], x=-1, y=0, shift=false, symbols=false, lastWheel=0, originalScroll=0, scroller=null, extraSpace=null;
  function node(tag,cls='',txt=''){
    const el=document.createElement(tag);el.className=cls;el.textContent=txt;return el
  }
  function show(){
    if(!host.isConnected) document.documentElement.append(host);
  }
  function close(){
    if(!field&&!picker)return false;
    field=picker=panel=null;rows=[];x=-1;y=0;
    root.replaceChildren();host.remove();
    if(extraSpace){extraSpace.remove();extraSpace=null}
    if(scroller){scroller.scrollTop=originalScroll;scroller=null}
    return true
  }
  window.dismissInput=close;
  function editable(el){
    return el instanceof HTMLElement && !el.readOnly && !el.disabled &&
      (el.matches('textarea,input:not([type]),input[type=""],input[type="text"],input[type="email"],input[type="password"],input[type="url"],input[type="tel"],input[type="number"],input[type="search"]') || el.isContentEditable)
  }
  function key(label,action,cls=''){
    const b=node('button',cls,label);b.type='button';b.tabIndex=-1;
    b.onmousedown=e=>e.preventDefault();
    b.onclick=e=>{e.preventDefault();e.stopPropagation();action()};
    return b
  }
  function highlight(){
    for(const row of rows)for(const b of row)b.classList.remove('sel');
    const active=rows[y]?.[x];if(!active)return;
    active.classList.add('sel');
    if(picker)active.scrollIntoView({block:'nearest'})
  }
  function change(dx,dy){
    if(x<0){x=y=0;highlight();return}
    if(dy){y=(y+dy+rows.length)%rows.length;x=Math.min(x,rows[y].length-1)}
    else if(picker)y=(y+dx+rows.length)%rows.length;
    else {
      x+=dx;
      if(x<0){y=(y+rows.length-1)%rows.length;x=rows[y].length-1}
      if(x>=rows[y].length){y=(y+1)%rows.length;x=0}
    }
    highlight()
  }
  function insert(text){
    const f=field;if(!f||!f.isConnected||document.activeElement!==f)return;
    const erase=text===null;
    // Use the browser's text editor so selection, password masks, undo and
    // page input events work the same as a physical keyboard.
    if(!document.execCommand(erase?'delete':'insertText',false,text||'') && !f.isContentEditable){
      if(f.selectionStart==null)return;
      let a=f.selectionStart,b=f.selectionEnd;
      if(erase&&a===b)a=Math.max(0,a-1);
      if(!erase&&f.maxLength>=0&&f.value.length-(b-a)>=f.maxLength)return;
      f.setRangeText(text||'',a,b,'end');
      f.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:erase?'deleteContentBackward':'insertText',data:text}))
    }
    if(shift&&!symbols&&!erase){shift=false;draw()}
  }
  function next(){
    const f=field;if(!f)return;
    const list=Array.from((f.form||document).querySelectorAll('input,textarea,[contenteditable="true"]')).filter(el=>editable(el)&&el.getClientRects().length);
    const target=list[list.indexOf(f)+1];
    close();if(target)target.focus();else f.blur()
  }
  function draw(){
    panel.replaceChildren();rows=[];
    const letters=shift?['QWERTYUIOP','ASDFGHJKL','ZXCVBNM']:['qwertyuiop','asdfghjkl','zxcvbnm'];
    const marks=shift?['~`|•£€¥^°','{}[]<>\\','+=_%;:']:['!@#$%&*()','-_=+/?:"\'','.,;:~#'];
    const labels=['1234567890',...(symbols?marks:letters)];
    for(const [i,line] of labels.entries()){
      const row=node('div','row'),keys=Array.from(line,char=>key(char,()=>insert(char)));
      if(i===3){
        keys.unshift(key(symbols?(shift?'1/2':'2/2'):'⇧',()=>{shift=!shift;draw()},'fn'+(shift?' done':'')));
        keys.push(key('⌫',()=>insert(null),'fn'))
      }
      row.append(...keys);panel.append(row);rows.push(keys)
    }
    const search=field.matches('input[type=search],input[name=search_query],[role=searchbox]')||!!field.closest('[role=search]');
    const bottom=node('div','row'),keys=[
      key(symbols?'ABC':'#+=',()=>{shift=false;symbols=!symbols;draw()},'fn'),
      key('@',()=>insert('@')),key('Space',()=>insert(' '),'space'),key('.',()=>insert('.')),
      key('Next',next,'fn'),key(search?'Search':'Done',()=>{
        const f=field;close();if(!f)return;
        if(search&&local)f.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
        else if(search&&f.form)f.form.requestSubmit();
        f.blur()
      },'fn done')];
    bottom.append(...keys);panel.append(bottom);rows.push(keys);
    if(x>=0){x=Math.min(x,rows[y].length-1);highlight()}
  }
  function openKeys(f){
    if(field===f&&host.isConnected)return;
    close();field=f;shift=symbols=false;
    show();panel=node('div','panel keys');panel.setAttribute('role','group');panel.setAttribute('aria-label','On-screen keyboard');root.append(panel);draw();
    requestAnimationFrame(()=>{
      if(field!==f)return;
      const over=f.getBoundingClientRect().bottom-panel.getBoundingClientRect().top+12;
      if(over>0){
        let parent=f.parentElement;
        while(parent&&parent!==document.body&&!(parent.scrollHeight>parent.clientHeight&&/auto|scroll/.test(getComputedStyle(parent).overflowY)))parent=parent.parentElement;
        scroller=parent&&parent!==document.body?parent:document.scrollingElement;
        originalScroll=scroller.scrollTop;
        if(scroller===document.scrollingElement){
          extraSpace=node('div');extraSpace.style.height=panel.offsetHeight+'px';document.body.append(extraSpace)
        }
        scroller.scrollTop+=over;
        if(f.getBoundingClientRect().bottom>panel.getBoundingClientRect().top&&f.getBoundingClientRect().top>panel.offsetHeight+10){
          panel.style.top='0';panel.style.bottom='auto'
        }
      }
    })
  }
  function choose(select){
    if(picker===select){close();return}
    close();picker=select;show();select.focus({preventScroll:true});
    const shade=node('div','shade');shade.onmousedown=e=>{e.preventDefault();close()};
    panel=node('div','panel list');panel.setAttribute('role','listbox');
    panel.setAttribute('aria-label',select.getAttribute('aria-label')||'Options');
    for(const option of select.options){
      if(option.disabled)continue;
      const b=key(option.text,()=>{
        const changed=select.value!==option.value;close();
        if(changed){select.value=option.value;select.dispatchEvent(new Event('change',{bubbles:true}))}
        select.blur()
      });
      if(option.selected)y=rows.length;
      b.setAttribute('role','option');b.setAttribute('aria-selected',String(option.selected));rows.push([b]);panel.append(b)
    }
    root.append(shade,panel);
    const r=select.getBoundingClientRect();
    panel.style.right=Math.max(10,innerWidth-r.right)+'px';
    panel.style.top=Math.max(10,Math.min(r.bottom+6,innerHeight-panel.offsetHeight-10))+'px';
    x=0;highlight()
  }
  addEventListener('focusin',e=>{if(editable(e.target))openKeys(e.target);else if(e.target!==host&&e.target!==picker)close()},true);
  addEventListener('focusout',()=>setTimeout(()=>{if(field&&document.activeElement!==field)close()},0),true);
  addEventListener('click',e=>{if(editable(e.target))openKeys(e.target)},true);
  addEventListener('mousedown',e=>{
    if(e.target===host)return;
    if(local&&e.target instanceof HTMLSelectElement){e.preventDefault();e.stopImmediatePropagation();choose(e.target)}
    else if(e.target!==field)close()
  },true);
  addEventListener('keydown',e=>{
    if(local&&e.target instanceof HTMLSelectElement&&!picker&&['Enter',' ','ArrowDown','ArrowUp'].includes(e.key)){
      e.preventDefault();e.stopImmediatePropagation();choose(e.target);return
    }
    if(!field&&!picker)return;
    if(e.key==='Escape'){close();e.preventDefault();e.stopImmediatePropagation();return}
    const dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(dir&&!e.metaKey&&!e.altKey&&!e.shiftKey){change(...dir)}
    else if(e.key==='Enter'&&x>=0){rows[y]?.[x]?.click()}
    else {if(e.key==='Enter')close();else if(e.key.length===1){x=-1;highlight()}return}
    e.preventDefault();e.stopImmediatePropagation()
  },true);
  addEventListener('wheel',e=>{
    if(!field&&!picker)return;
    const d=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;
    e.preventDefault();e.stopImmediatePropagation();
    if(Math.abs(d)>1&&Date.now()-lastWheel>120){change(Math.sign(d),0);lastWheel=Date.now()}
  },{capture:true,passive:false});
  new MutationObserver(()=>{
    if((picker&&!picker.isConnected)||(field&&!field.isConnected))close()
  }).observe(document,{childList:true,subtree:true});
  addEventListener('resize',()=>{if(picker)close()});
  if(editable(document.activeElement))openKeys(document.activeElement);
})();
