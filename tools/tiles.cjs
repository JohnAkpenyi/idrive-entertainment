const {chromium}=require('playwright-core'),fs=require('fs'),z=require('zlib'),path=require('path'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true});
 try{
 const p=await b.newPage({viewport:{width:1160,height:650}});
 const errors=[];p.on('pageerror',e=>errors.push(String(e)));p.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,100))});
 const requests=[];p.on('request',r=>{if(r.url().startsWith('http'))requests.push(r.url())});
 await p.setContent(fs.readFileSync(path.resolve(__dirname,'../apps/mgu_browser/Menu.html.txt'),'utf8'));
 await p.evaluate(()=>Promise.all([...document.images].map(img=>img.decode())));
 for(const [width,height] of [[1160,650],[720,415],[800,840],[1920,640],[1366,768]]){
  await p.setViewportSize({width,height});
  const rect=await p.locator('#tiles button').evaluateAll(ls=>ls.map(l=>l.getBoundingClientRect().toJSON()));
  assert.equal(rect.length,8);
  for(const r of rect){assert(Math.abs(r.width-rect[0].width)<.2&&Math.abs(r.height-rect[0].height)<.2);assert(r.left>4&&r.right<width-4&&r.top>4&&r.bottom<height-4)}

 }
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
 await p.evaluate(()=>{window.chosen=[];window.webkit={messageHandlers:{openApp:{postMessage:id=>chosen.push(id)}}};choose(0)});
 for(let i=0;i<8;i++){await p.keyboard.press('Enter');await p.keyboard.press('ArrowRight')}
 await p.keyboard.press('ArrowRight');await p.keyboard.press('ArrowDown');await p.keyboard.press('Enter');
 const names=await p.evaluate(()=>chosen);
 assert.deepEqual(names,['movie','tv','youtube','sports','recent','netflix','prime','disney','recent']);
 console.log('5 sizes, 8 selections, vertical navigation, 0 network requests');
 await p.setViewportSize({width:1800,height:660});
 await p.evaluate(()=>{const css=document.createElement('style');css.textContent='main{width:1752px;display:block;padding:0}header{display:none}#tiles{grid-template-columns:repeat(4,420px);grid-auto-rows:218px;gap:24px}button{font-family:"Helvetica Neue",Arial,sans-serif;font-weight:550;font-size:36px;gap:14px;border-radius:18px}button.current:after{display:none}';document.head.append(css)});

 const marks=[];
 for(const button of await p.locator('#tiles button').all()){
   const data=await button.screenshot();
   const raw=await p.evaluate(async s=>{
     let img=new Image();img.src='data:image/png;base64,'+s;await img.decode();
     const c=document.createElement('canvas');c.width=420;c.height=218;
     const ctx=c.getContext('2d');ctx.drawImage(img,0,0,420,218);
     const raw=ctx.getImageData(0,0,420,218).data;let out='';
     for(let i=0;i<raw.length;i+=8192)out+=String.fromCharCode(...raw.subarray(i,i+8192));
     return btoa(out)
   },data.toString('base64'));
   marks.push(z.deflateSync(Buffer.from(raw,'base64'),{level:9}).toString('base64'))
 }
 fs.writeFileSync(path.resolve(__dirname,'../apps/mgu_browser/marks.js'),"'use strict';\nmodule.exports="+JSON.stringify(marks)+';\n');
 }finally{await b.close()}
})().catch(e=>{console.error(String(e).slice(0,200));process.exitCode=1})
