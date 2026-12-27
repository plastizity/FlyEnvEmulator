// At most one transferable quartet is outstanding per display. The worker
// never sees a mutable scene object. Results wait for the next view check.
import {WORLD_SEED} from './terrain.js';
import {seedFields,validateGroup} from './terra-mesh.js';

// A file:// document has an opaque origin. Its worker cannot fetch a
// sibling module via blob: or inherit the document import map. Resolve
// static imports inside the worker, using the original embedded modules.
// No network, importScripts, eval or extra copy of Three in the HTML.
function openOfflineModules(map,entry){
  const prefix='data:text/javascript;base64,',ids=new Map(),decoder=new TextDecoder();
  function link(id){
    if(ids.has(id))return ids.get(id);
    const uri=map[id];
    if(!uri?.startsWith(prefix))throw Error('Missing worker module '+id);
    if(!['@planet/terrain-atlas','@planet/terra-worker','@planet/terra-mesh','@planet/terrain','@planet/departure','@planet/watershed'].includes(id))return uri;
    const bytes=Uint8Array.from(atob(uri.slice(prefix.length)),c=>c.charCodeAt(0));
    const source=decoder.decode(bytes).replace(/(\bfrom\s*)['"](@planet\/[\w-]+)['"]/g,
      (_,keyword,name)=>keyword+JSON.stringify(link(name)));
    const url='data:text/javascript;charset=utf-8,'+encodeURIComponent(source);
    ids.set(id,url);
    return url;
  }
  import(link(entry)).catch(()=>self.postMessage({failed:true}));
}
export function workerEntry(urls,atlas=false){
  const entry=atlas?'terrain-atlas':'terra-worker';
  if(!import.meta.url.startsWith('data:'))return new URL('./'+entry+'.js',import.meta.url);
  const map=JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const subset={};
  for(const name of ['three','cryosphere','departure','watershed','landform-elements','geo-forms','terrain',...(atlas?[]:['terra-mesh']),entry])
    subset['@planet/'+name]=map['@planet/'+name];
  const src=['(',openOfflineModules.toString(),')(',JSON.stringify(subset),',',JSON.stringify('@planet/'+entry),');'];
  const url=URL.createObjectURL(new Blob(src,{type:'text/javascript'}));
  urls.push(url);
  return url;
}

export class TerrainChannel {
  constructor(create=(url,options)=>new Worker(url,options),now=()=>performance.now()){
    this.now=now;this.started=now();this.urls=[];this.owned=null;this.port=null;
    this.state='starting';this.reason=null;
    this.stats={requests:0,received:0,used:0,discarded:0,workMs:0};
    try{
      const port=this.port=create(workerEntry(this.urls),{type:this.urls.length?'classic':'module',name:'meridian-terra-'+WORLD_SEED});
      port.onmessage=({data})=>{if(this.port===port)this.receive(data)};
      port.onerror=e=>{e.preventDefault?.();if(this.port===port)this.stop('worker-error')};
      port.onmessageerror=()=>{if(this.port===port)this.stop('message-error')};
    }catch{this.stop('startup-error');}
  }
  freeURLs(){for(const url of this.urls)URL.revokeObjectURL(url);this.urls.length=0;}
  stop(reason){
    const port=this.port;this.port=null;
    if(port){port.onmessage=port.onerror=port.onmessageerror=null;port.terminate();}
    this.freeURLs();this.owned=null;this.state=reason?'fallback':'closed';this.reason=reason||null;
  }
  receive(data){
    if(data?.failed)return this.stop('module-load-error');
    if(!data||data.seed!==WORLD_SEED)return this.stop('seed-mismatch');
    if(this.state==='starting'&&data.ready===true){
      this.freeURLs();this.state='ready';return;
    }
    const item=this.owned;
    if(!item||data.owner!==item.owner||data.id!==item.id||data.generation!==item.generation||item.payload)
      return this.stop('invalid-reply');
    this.stats.received++;
    if(Number.isFinite(data.ms))this.stats.workMs+=data.ms;
    if(!item.parent){this.owned=null;return;}
    if(!validateGroup(item.parent,data.tiles))return this.stop('invalid-geometry');
    item.payload=data.tiles;
  }
  poll(){
    const now=this.now();
    if(this.state==='starting'&&now-this.started>12000)this.stop('startup-timeout');
    // A cold GPU compile can block delivery of an already-finished reply.
    // Give the event loop a chance to dispatch messages before retiring it.
    const item=this.owned;
    if(item&&!item.payload&&++item.polls>12&&now-item.start>(this.stats.received?3000:12000))this.stop('build-timeout');
  }
  request(job){
    this.poll();
    if(this.state!=='ready'||this.owned)return false;
    const {owner,id,parentGen:generation,p:parent}=job;
    this.owned={owner,id,generation,parent,start:this.now(),polls:0,payload:null};
    try{
      this.port.postMessage({owner,id,generation,seed:WORLD_SEED,parent:seedFields(parent)});
      this.stats.requests++;return true;
    }catch{this.stop('send-error');return false;}
  }
  // null = wait. false = retry locally using the same parent and reservation.
  take(job){
    this.poll();
    const item=this.owned;
    if(!item||item.id!==job.id||item.parent!==job.p||item.owner!==job.owner||item.generation!==job.parentGen)return false;
    if(!item.payload)return null;
    this.owned=null;this.stats.used++;
    return item.payload;
  }
  cancel(job){
    const item=this.owned;
    if(!item||item.owner!==job.owner||item.id!==job.id||!item.parent)return;
    this.stats.discarded++;item.parent=null;
    // Let already-running work drain. No borrowed or transferable memory
    // is shared with its retired parent, and no more messages can queue.
    if(item.payload)this.owned=null;
  }
  snapshot(){
    return {state:this.state,reason:this.reason,inFlight:!!this.owned,...this.stats};
  }
}
