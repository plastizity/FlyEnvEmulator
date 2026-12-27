// Verify the real embedded module graph and graceful unsupported-WebGL path.
// This does NOT verify visual rendering, GPU performance or browser import-map support.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../Planet-Flight-Offline.html',import.meta.url),'utf8');
const imports=JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
const main=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
const unsupported={style:{}},reason={textContent:''},canvas={getContext(k){assert.equal(k,'webgl2');return null;}};
const context=vm.createContext({console,performance,document:{querySelector(s){return ({'#flight-view':canvas,'#unsupported':unsupported,'#unsupported-reason':reason})[s];}}});
const loaded=new Map();
for(const [name,uri] of Object.entries(imports)){
  assert(uri.startsWith('data:text/javascript;base64,'));
  const src=Buffer.from(uri.slice(uri.indexOf(',')+1),'base64').toString('utf8');
  loaded.set(name,new vm.SourceTextModule(src,{context,identifier:name}));
}
const entry=new vm.SourceTextModule(main,{context,identifier:'@planet/entry'});
await entry.link(spec=>{assert(loaded.has(spec),'All module dependencies must be embedded: '+spec);return loaded.get(spec);});
await entry.evaluate();
assert.equal(unsupported.style.display,'grid');
assert(reason.textContent.includes('WebGL 2'));
console.log('PASS: offline entry parsed, entire embedded module graph linked/evaluated and WebGL-unavailable message shown.');
