// View-scoped demand for the existing shared global-cloud optical owner.
// Only direct cap preparation can presently be omitted. The clock continues
// to publish for all accepted frames; the producer's shared weather uniforms
// (and tile) are never invalidated based on a missing direct mesh.
const data=(o,k)=>o&&Object.getOwnPropertyDescriptor(o,k)?.value;
const axes=Object.freeze(['x','y','z']);
function vectorIs(v,a){return !!a&&v?.isVector3===true&&axes.every((k,i)=>Number.isFinite(data(v,k))&&data(v,k)===a[i]);}
// The native renderer visits a scene hierarchy only if all ancestors are
// visible. Unknown/proxy hierarchy is conservative. Do NOT inspect current
// cloud material.visible here: the next WeatherPresentation can restore it.
function hierarchyPotential(node,scene){
 let o=node;
 for(let depth=0;o&&depth<64;depth++){
  const vd=Object.getOwnPropertyDescriptor(o,'visible');
  if(vd&&Object.hasOwn(vd,'value')&&vd.value===false)return false;
  if(o===scene)return true;
  const pd=Object.getOwnPropertyDescriptor(o,'parent');
  if(!pd||!Object.hasOwn(pd,'value'))return true;
  if(pd.value===null)return false;
  o=pd.value;
 }
 return true; // possibly unknown relationship; never silently skip
}
const activeMaterial=(m)=>!m||data(m,'visible')!==false;
export function createCloudDisplayDemand({display,scene,terrain,sky,world}){
 if(!scene?.isScene||!terrain?.group||!sky||!world||typeof display?.prepareView!=='function')throw TypeError('Missing global cloud demand owners');
 const binding=display.bindings,provider=data(world,'weather'),seed=data(world,'weatherSeed'),terrainSeed=data(world,'terrainSeed'),radius=data(world,'radiusM');
 if(!binding?.isCurrent?.()||!Number.isSafeInteger(binding.generation))throw Error('Global cloud display binding is not current');
 let lastFrame=0,last=null;
 const counts={frames:0,directPrepared:0,directOmitted:0,clockPublished:0,sharedDemanded:0,failures:0};
 function prepare(ef,poseEye,cameraWorld,origin){
  const v=ef?.view,request=ef?.renderRequest,w=ef?.world,time=v?.simulationTimeS,frame=v?.frameId;
  // poseEye is the original world point returned by the camera rig; the
  // accepted ECEF eye was reconstructed by (poseEye-origin)+origin. Do not
  // replace the original pose with the reconstructed rounding in a cap update.
  if(!v||!request||request.view!==v||!Object.isFrozen(request)||!Object.isFrozen(v)||
     !Number.isSafeInteger(frame)||frame<=lastFrame||ef.frameId!==frame||request.frameId!==frame||
     !Number.isFinite(time)||time!==ef.simulationTimeS||time!==request.simulationTimeS||
     v.glEpoch!==request.glEpoch||!Number.isSafeInteger(request.target?.targetRevision)||
     request.quality!==ef.quality||request.underwater!==ef.underwater||request.environmentEnabled!==ef.environmentEnabled||
     !vectorIs(cameraWorld,v.eye)||!vectorIs(origin,v.origin)||!poseEye?.isVector3||
     !axes.every((k,i)=>{const x=data(poseEye,k),o=v.origin[i];return Number.isFinite(x)&&(x-o)+o===v.eye[i];})||
     !w||data(world,'weather')!==provider||data(world,'weatherSeed')!==seed||
     data(world,'terrainSeed')!==terrainSeed||data(world,'radiusM')!==radius||
     data(world,'timeSeconds')!==time||w.timeSeconds!==time||w.weatherSeed!==seed||w.terrainSeed!==terrainSeed||w.radiusM!==radius||
     w.weatherEnabled!==data(world,'weatherEnabled')||
     ef.environmentEnabled!==(w.weatherEnabled&&!ef.underwater)||
     !binding.isCurrent()||display.bindings!==binding||display.middle?.material!==binding.root||
     binding.root.uniforms.uT!==binding.clockUniform||binding.root.uniforms.uCloud!==binding.textureUniform||binding.textureUniform.value!==binding.tile)
    throw Error('Stale or invalid global cloud display demand');
  lastFrame=frame;
  const enabled=ef.environmentEnabled===true;
  const direct=enabled&&hierarchyPotential(display.middle,scene);
  const qualityPotential=ef.quality!=='low'&&ef.quality!=='off';
  // Conservative potential demands, not measured pixels. The shadow shader
  // still independently handles its horizon, actual contribution and quality.
  const terrainShadow=enabled&&qualityPotential&&hierarchyPotential(terrain.group,scene)&&activeMaterial(terrain.material);
  const skyOptics=enabled&&qualityPotential&&hierarchyPotential(sky,scene)&&activeMaterial(sky.material);
  // Weather.visualState still samples the optical tile for camera immersion,
  // atmosphere/lighting and HUD. A currently obscured/clear camera is NOT a
  // certificate that these products or remote clouds have no demand.
  const cameraOptics=enabled;
  const sharedOptics=direct||terrainShadow||skyOptics||cameraOptics;
  try{
   const result=display.prepareView(poseEye,origin,time,{direct,sharedOptics},v);
   if(result?.generation!==binding.generation||result.clockS!==time%300000||result.clockPublished!==true||
      result.directPrepared!==direct||result.sharedOpticsDemanded!==sharedOptics)
      throw Error('Global cloud owner returned inconsistent demand completion');
   counts.frames++;counts.clockPublished++;if(sharedOptics)counts.sharedDemanded++;
   if(result.directPrepared)counts.directPrepared++;else counts.directOmitted++;
   return last=Object.freeze({...result,frameId:frame,glEpoch:v.glEpoch,targetRevision:request.target.targetRevision,
     directDemanded:direct,terrainShadowPotential:terrainShadow,skyOpticsPotential:skyOptics,cameraOpticsDemanded:cameraOptics});
  }catch(err){counts.failures++;throw err;}
 }
 // No retained world vectors, passes, framebuffer, cache, or live receipt.
 // Clear can be wired to RenderPipeline's normal completion/abort; monotonic
 // frame admission and the immutable last scalar receipt remain diagnostic.
 return Object.freeze({prepare,clear(){},snapshot:()=>({last,counts:{...counts},producer:display.snapshot()})});
}
