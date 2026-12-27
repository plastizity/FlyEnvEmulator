// Worker entry point. Keep the live scene, material, renderer and index
// buffers entirely on the main thread.
import {WORLD_SEED} from './terrain.js';
import {buildGroup,transfers} from './terra-mesh.js';

export function install(scope){
  scope.onmessage=({data})=>{
    const {owner,id,generation,seed,parent}=data;
    if(seed!==WORLD_SEED)throw Error('Wrong terrain seed');
    const start=performance.now(),tiles=buildGroup(parent);
    scope.postMessage({owner,id,generation,seed,tiles,ms:performance.now()-start},transfers(tiles));
  };
  scope.postMessage({ready:true,seed:WORLD_SEED});
}
if(typeof DedicatedWorkerGlobalScope!=='undefined'&&globalThis instanceof DedicatedWorkerGlobalScope)install(globalThis);
