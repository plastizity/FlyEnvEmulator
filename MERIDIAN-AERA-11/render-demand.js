// AERA RenderPipeline's data-product demand. No physical updates, new renderer,
// alternate world clock, cross-frame cache, or inherited "eye clear => sky clear".
// The only proved omission here is a full surface packet for a consumer whose
// existing shader-input evaluator needs ONLY the authoritative AGL scalar.
import {hasNativeRenderSurface} from './world-context.js';
import {createCloudDisplayDemand} from './cloud-display-demand.js';

export function createRenderDemand(world,{globalCloud=null}={}){
 const cloud=globalCloud?createCloudDisplayDemand({...globalCloud,world}):null;
 const data=(o,k)=>o&&Object.getOwnPropertyDescriptor(o,k)?.value;
 const receipt={live:false},scalar={aglM:0},counts={full:0,aglOnly:0,disabled:0};
 let lastFrame=0,lastMode='none',lastReason='no-product';
 function clear(){receipt.live=false;receipt.ef=receipt.air=receipt.provider=null;}
 function eyeMatches(ef,eye){
  const v=ef?.view,e=v?.eye;
  return !!e&&(!ef.renderRequest||ef.renderRequest.view===v)&&ef.frameId===v.frameId&&ef.simulationTimeS===v.simulationTimeS&&e[0]===data(eye,'x')&&e[1]===data(eye,'y')&&e[2]===data(eye,'z');
 }
 function stampMatches(ef,eye,air){
  const s=ef?.world,t=ef?.view?.simulationTimeS;
  return !!s&&ef.environmentEnabled===true&&!ef.underwater&&s.weatherEnabled===true&&
   eyeMatches(ef,eye)&&data(world,'timeSeconds')===t&&s.timeSeconds===t&&
   s.terrainSeed===data(world,'terrainSeed')&&s.weatherSeed===data(world,'weatherSeed')&&s.radiusM===data(world,'radiusM')&&
   data(world,'weatherEnabled')===true&&data(air,'weatherEnabled')===true&&data(air,'simulationTimeS')===t;
 }
 function noteCameraAir(ef,eye,air,verifiedNative){
  clear();if(!verifiedNative||!stampMatches(ef,eye,air))return;
  const agl=data(air,'aglM'),msl=data(air,'mslM'),h=data(air,'surfaceElevationM');
  if(!Number.isFinite(agl)||!Number.isFinite(msl)||!Number.isFinite(h)||agl!==data(air,'altitudeAGLM')||agl!==msl-h)return;
  receipt.live=true;receipt.ef=ef;receipt.air=air;receipt.provider=data(world,'weather');
  receipt.agl=agl;receipt.msl=msl;receipt.h=h;receipt.epoch=ef.view.glEpoch;
 }
 function surfaceForParticulate(ef,eye,air,full){
  lastFrame=ef?.frameId??null;
  const valid=receipt.live&&receipt.ef===ef&&receipt.air===air&&receipt.epoch===ef.view.glEpoch&&
    hasNativeRenderSurface(world)&&receipt.provider===data(world,'weather')&&stampMatches(ef,eye,air)&&
    receipt.agl===data(air,'aglM')&&receipt.agl===data(air,'altitudeAGLM')&&receipt.msl===data(air,'mslM')&&receipt.h===data(air,'surfaceElevationM');
  // These are the existing exact branches in sampleParticulate. For AGL>=6km
  // the finite ash region is STILL evaluated, including its off-camera source.
  // No ground classification (land/water/snow/ice etc.) is read on either branch.
  const ag=receipt.agl,omit=valid&&(ag>=6000||ag < -2);
  clear();if(omit){counts.aglOnly++;lastMode='agl-only';lastReason=ag>=6000?'above-local-particulate-layer':'below-authoritative-surface';scalar.aglM=ag;return scalar;}
  counts.full++;lastMode='full';lastReason=valid?'surface-classification-needed':'unverified-or-stale-air-product';
  world.sampleSurface(eye,full);return full;
 }
 function disabled(ef){clear();counts.disabled++;lastFrame=ef?.frameId??null;lastMode='disabled';lastReason=ef?.underwater?'underwater':'weather-disabled';}
 return Object.freeze({noteCameraAir,surfaceForParticulate,disabled,cloud,clear(){clear();cloud?.clear();},snapshot:()=>({frameId:lastFrame,mode:lastMode,reason:lastReason,counts:{...counts},cloud:cloud?.snapshot()??null})});
}
