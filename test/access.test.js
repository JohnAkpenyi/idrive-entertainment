'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const access=require('../apps/mgu_browser/access');
function directory(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'launcher-access-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return dir;
}
test('first-use keys persist separately, and replacing one preserves the other',t=>{
 const dir=directory(t),first=access(dir);
 assert(!first.personal&&!first.configured('sports')&&!first.configured('cinema'));
 assert(first.set('cinema','AB'.repeat(16)));
 assert(!first.configured('sports'));
 assert(first.set('sports','Sample-Sports_API-key'));
 const next=access(dir);
 assert.equal(next.get('cinema'),'ab'.repeat(16));
 assert.equal(next.get('sports'),'Sample-Sports_API-key');
 assert(next.set('sports','Sample-Sports_API-key-2'));
 assert.equal(access(dir).get('cinema'),'ab'.repeat(16));
 assert.equal(fs.statSync(path.join(dir,'library-settings.json')).mode&0o777,0o600);
});
test('malformed credentials cannot overwrite an existing key',t=>{
 const dir=directory(t),store=access(dir);
 store.set('cinema','a'.repeat(32));
 for(const key of ['','short','Z'.repeat(32),'a'.repeat(33),'a'.repeat(160),null])assert(!store.set('cinema',key));
 for(const key of ['','short','a'.repeat(161),'https://example.com/','a b'.repeat(8)])assert(!store.set('sports',key));
 assert(!store.set('other','a'.repeat(32)));
 assert.equal(access(dir).get('cinema'),'a'.repeat(32));
 assert(!access(dir).configured('sports'));
});
test('a failed write keeps the service unconfigured',t=>{
 const dir=directory(t),store=access(path.join(dir,'missing'));
 assert.throws(()=>store.set('cinema','a'.repeat(32)));
 assert(!store.configured('cinema'));
});
test('USB defaults are available without setup and only explicit overrides persist',t=>{
 const dir=directory(t),profile=require.resolve('../apps/mgu_browser/personal');
 const previous=require.cache[profile];
 t.after(()=>{if(previous)require.cache[profile]=previous;else delete require.cache[profile]});
 const defaults={sports:'example-sports-value',cinema:'a'.repeat(32)};
 require.cache[profile]={exports:{defaults},loaded:true};
 const first=access(dir);
 assert(!first.personal&&first.configured('sports')&&first.configured('cinema'));
 assert.equal(first.get('cinema'),defaults.cinema);
 assert.equal(first.get('sports'),defaults.sports);
 assert.equal(first.get('constructor'),undefined);
 assert.equal(first.unlock('invalid'),false);
 assert.equal(fs.readdirSync(dir).length,0);
 assert(first.set('sports','example-new-value'));
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'library-settings.json'))),{sports:'example-new-value'});
 assert.equal(access(dir).get('cinema'),defaults.cinema);
 assert.equal(access(dir).get('sports'),'example-new-value')
});
