/* Read-only sampling facade. ECEF positions in metres; times are simulation
 * seconds, not wall clock. Existing weather, terrain and waves remain owners.
 * No global simulation grid or per-vehicle parameters here. */
import * as T from './vendor/three.module.min.js';
import {BasinWeather} from './basin-weather.js';
import {Estuary} from './estuary.js';
import * as terrain from './terrain.js';
import {WeatherSystem,hasIsolatedWeatherQueries,sampleWeatherQuery} from './weather.js';
import * as cryo from './cryosphere.js';
import {oceanDepth} from './ocean-floor.js';
import {createSeaEnvironment,sampleSeaEnvironment,sampleOceanWaves,oceanWaveGain} from './ocean-waves.js';
import {sampleParticulate,createParticulateSample} from './particulate.js';
function radial(position,out){if(!position||!Number.isFinite(position.x)||!Number.isFinite(position.y)||!Number.isFinite(position.z))throw TypeError('Expected finite world ECEF metres');const r=out.copy(position).length();if(r<1)throw RangeError('World position has no radial direction');out.multiplyScalar(1/r);return r;}
// Calls can nest through a provider hook / caller-owned output setter. Lease scratch
// for the full synchronous read, not shared across active air, surface or sea calls.
function queryWork(){return {unit:new T.Vector3(),features:{},pair:{landMask:0,elevationM:0},phase:{},wave:{}};}
const nativeWorldOwners=new WeakSet();
export class WorldContext {
 constructor({weather=null,solarDirection=new T.Vector3(1,0,0),terrainSeed=terrain.WORLD_SEED,weatherSeed=weather?.seed??null,time=0,estuaryTrial=false}={}){
  this.radiusM=terrain.R;this.terrainSeed=terrainSeed;this.weatherSeed=weatherSeed;this.timeSeconds=time;this.solarDirection=solarDirection.clone().normalize();this.weather=weather;this.weatherEnabled=!!weather;
  if(new.target===WorldContext)nativeWorldOwners.add(this);
  this._freeQueryWork=[];this.basinWeather=new BasinWeather();
  if(estuaryTrial)this.estuary=new Estuary(.9,estuaryTrial==='all');
 }
 setFrame(time,solarDirection,weatherEnabled=this.weatherEnabled){if(!Number.isFinite(time))throw RangeError('Invalid world time');this.timeSeconds=time;if(solarDirection)this.solarDirection.copy(solarDirection).normalize();this.weatherEnabled=!!weatherEnabled;return this;}
 sampleSurface(position,out={}){
  const work=this._freeQueryWork.pop()||queryWork();try{
  const r=radial(position,work.unit),u=work.unit,msl=r-this.radiusM,pair=terrain.sampleLandAndElevation(u,work.pair),c=pair.landMask,h=pair.elevationM;
  const f=terrain.sampleSurfaceFeatures?.(u,work.features,c)||{};
  const inland=Math.max(f.lakeCoverage||0,f.riverCoverage||0)>.5&&c>=0;
  const ocean=c<0;const temp=cryo.temperatureK(u.y,h);
  const ice=ocean?cryo.seaIceCoverage(u.y):inland?(cryo.lakeIceCoverage?.(u.y,h)??0):0;
  out.elevationM=h;out.mslM=msl;out.aglM=msl-h;out.landMask=c;out.unitY=u.y;out.isOcean=ocean;out.isInlandWater=inland;out.isWater=ocean||inland;out.isLand=!out.isWater;
  out.surfaceType=ocean?(ice>=.95?'sea-ice':ice>0?'mixed-ice-water':'ocean'):inland?(ice>=.5?'frozen-inland-water':'inland-water'):'land';
  out.temperatureK=temp;out.snowCoverageBasis='flat-surface climatology; rendered slope retention may differ';out.snowCoverage=out.isLand?cryo.snowCoverage(u.y,h,0,.5):0;out.iceCoverage=ice;out.lakeCoverage=f.lakeCoverage||0;out.riverCoverage=f.riverCoverage||0;out.ashCoverage=f.ashCoverage||0;out.collisionElevationM=h;
  for(const k of ['wetlandCoverage','reefCoverage','lagoon','tidalFlat','mangrove','reeds','waterfall','saltCoverage','sand','wash','riparian','rapids','sediment','glacier','current'])out[k]=f[k]||0;
  return out;
  }finally{this._freeQueryWork.push(work);}
 }
 sampleAir(position,time=this.timeSeconds,out={},cameraTicket=null){
  const work=this._freeQueryWork.pop()||queryWork();try{
  if(!Number.isFinite(time))throw RangeError('Invalid sample time');const r=radial(position,work.unit),u=work.unit,msl=r-this.radiusM;out.wind??=new T.Vector3();
  if(this.weatherEnabled&&this.weather){
   if(cameraHandoffPackets.has(cameraTicket))copyCameraRaw(cameraHandoffPackets.get(cameraTicket),out);
   else if(cameraTicket===CAMERA_FRAME_SAMPLE)this.weather.sample(position,time,out);
   else sampleWeatherQuery(this.weather,position,time,out);
  }
  else {
   out.wind.set(0,0,0);for(const k of ['cloudiness','cloudPresence','precipitation','rainRate','storm','haze','fog','extreme','gust','verticalWind','rainBand'])out[k]=0;
   out.humidity=null;out.visibility=1e8;out.label='天气关闭';
  }
  const t=cryo.temperatureK(u.y,msl),phase=cryo.precipitationPhase(t,work.phase),rate=Number.isFinite(out.rainRate)?out.rainRate:0;
  out.temperatureK=t;out.precipitationMmHr=rate;out.liquidFraction=phase.liquidFraction;out.solidFraction=phase.solidFraction;out.liquidMmHr=rate*phase.liquidFraction;out.solidMmHr=rate*phase.solidFraction;
  out.humidityIndex=Number.isFinite(out.humidity)?out.humidity:null;
  out.mslM=msl;out.surfaceElevationM=terrain.elevation(u);out.aglM=msl-out.surfaceElevationM;out.altitudeMSLM=msl;out.altitudeAGLM=out.aglM;out.weatherEnabled=this.weatherEnabled;out.simulationTimeS=time;return out;
  }finally{this._freeQueryWork.push(work);}
 }
 sampleEstuary(position,time=this.timeSeconds,out={}){
  out.basinId=null;out.laggedMmHr=out.mask=out.turbidity=out.extinctionMInv=0;
  if(!this.estuary)return out;
  if(!Number.isFinite(time))throw RangeError('Invalid sample time');
  const work=this._freeQueryWork.pop()||queryWork();
  try{
   radial(position,work.unit);
   return this.estuary.sample(this,work.unit,time,out,work.features);
  }finally{this._freeQueryWork.push(work);}
 }
 sampleSea(position,time=this.timeSeconds,out={}){
  const work=this._freeQueryWork.pop()||queryWork();try{
  if(!Number.isFinite(time))throw RangeError('Invalid sample time');
  radial(position,work.unit);const u=work.unit;const surface=this.sampleSurface(position,out.surface??={});
  out.simulationTimeS=time;out.waterState=surface.surfaceType;out.iceCoverage=surface.iceCoverage;out.valid=surface.isWater;out.isOcean=surface.isOcean;out.depthM=null;out.localWaterElevationM=null;out.verticalVelocityMS=null;out.waveParameters=null;out.regionalSeaState=null;
  out.currentSpeedMS=0;out.floodCover=0;out.tidePhase=0;
  const basin=terrain.drainageAt?.(u);
  if(basin){
   const w=this.basinWeather.get(this,basin,time);
   out.tidePhase=w.tide;
   out.currentSpeedMS=surface.isInlandWater?surface.current*(3.8+w.pulse*3.1):0;
   const wet=surface.wetlandCoverage;
   const k=Math.min(1,Math.max(0,(wet+.54*w.pulse+.36*wet*surface.tidalFlat*w.tide-.49)/.53));
   out.floodCover=wet*k*k*(3-2*k);
  }
  if(!surface.isWater)return out;
  if(!surface.isOcean){out.localWaterElevationM=surface.elevationM;out.verticalVelocityMS=0;return out;}
  const env=out._waveParameters??=createSeaEnvironment();sampleSeaEnvironment(this.weather,this.weatherEnabled,position,time,env);
  const depth=oceanDepth(u),gain=oceanWaveGain(depth),wave=sampleOceanWaves(u,time,work.wave,env);
  out.depthM=depth;out.waveParameters=env;out.regionalSeaState=env.name;out.localWaterElevationM=wave.height*gain;out.verticalVelocityMS=wave.verticalVelocity*gain;return out;
  }finally{this._freeQueryWork.push(work);}
 }
 sampleParticulates(position,time=this.timeSeconds,out=createParticulateSample(),air=null,surface=null){
  const a=air??this.sampleAir(position,time),s=surface??this.sampleSurface(position);
  if(!this.weatherEnabled){const empty=createParticulateSample();Object.assign(out,empty);return out;}
  return sampleParticulate(position,time,a,s,out,this,hasIsolatedFacadeReads);
 }
}

// W1: only this synchronous, adjacent production pair may elide the second
// sample. There is no cross-frame, last-position or approximate-key cache.
// A private capability keeps ordinary callers (including independent samplers)
// on the original sampleAir path. Do not hand out the mutable weather packet.
const cameraHandoffPackets=new WeakMap();
const CAMERA_FRAME_SAMPLE=Symbol('explicit camera frame sample');
const STOCK=Object.freeze({sample:WeatherSystem.prototype.sample,air:WorldContext.prototype.sampleAir,surface:WorldContext.prototype.sampleSurface,particulates:WorldContext.prototype.sampleParticulates});
function nativeAirReader(world){
 if(!nativeWorldOwners.has(world)||Object.getPrototypeOf(world)!==WorldContext.prototype)return false;
 const d=Object.getOwnPropertyDescriptor(world,'sampleAir')??Object.getOwnPropertyDescriptor(WorldContext.prototype,'sampleAir');
 return d?.value===STOCK.air;
}
// Check the actual native surface/particulate facade. A revision or provider
// with different semantics must reacquire full data. No extra getter call or
// terrain lookup is performed to decide whether to consume the existing AGL.
export function hasNativeRenderSurface(world){
 if(!nativeAirReader(world))return false;
 const data=k=>Object.getOwnPropertyDescriptor(world,k)?.value;
 if(data('terrainSeed')!==terrain.WORLD_SEED||data('radiusM')!==terrain.R)return false;
 const wx=data('weather');
 if(!hasIsolatedWeatherQueries(wx)||Object.getOwnPropertyDescriptor(wx,'seed')?.value!==data('weatherSeed'))return false;
 const surface=Object.getOwnPropertyDescriptor(world,'sampleSurface')??Object.getOwnPropertyDescriptor(WorldContext.prototype,'sampleSurface');
 const particles=Object.getOwnPropertyDescriptor(world,'sampleParticulates')??Object.getOwnPropertyDescriptor(WorldContext.prototype,'sampleParticulates');
 return surface?.value===STOCK.surface&&particles?.value===STOCK.particulates;
}
function hasIsolatedFacadeReads(world,weather){
 // Do not evaluate an accessor twice to classify it. Arbitrarily injected
 // facades/providers keep normal user dispatch and the legacy restore path.
 return nativeAirReader(world)&&Object.getOwnPropertyDescriptor(world,'weather')?.value===weather&&hasIsolatedWeatherQueries(weather);
}
function copyCameraRaw(w,o){
 // Raw fields in original insertion order. Keep the facade wind object and
 // all caller-owned properties; temperature/phase are re-derived by sampleAir.
 o.humidity=w.humidity;o.cloudPresence=w.cloudPresence;o.cloudiness=w.cloudiness;
 o.precipitation=w.precipitation;o.storm=w.storm;o.haze=w.haze;o.visibility=w.visibility;
 o.extreme=w.extreme;o.rainRate=w.rainRate;o.rainBand=w.rainBand;
 o.temperatureK=w.temperatureK;o.liquidFraction=w.liquidFraction;o.solidFraction=w.solidFraction;
 o.precipitationMmHr=w.precipitationMmHr;o.liquidMmHr=w.liquidMmHr;o.solidMmHr=w.solidMmHr;
 o.label=w.label;o.wind.set(w.wind.x,w.wind.y,w.wind.z);o.gust=w.gust;o.verticalWind=w.verticalWind;
}
// Explicit data-owner read contract used by the render bridge. A packet is
// eligible only after the bridge verifies the native camera sample; unrelated
// WorldContext readers cannot accidentally consume a camera-dependent result.
export const hasNativeRenderAir=nativeAirReader;
export function sampleCameraFrameAir(world,weather,pos,time,out,packet=null){
 if(!nativeAirReader(world))return world.sampleAir(pos,time,out);
 if(packet&&world.weather===weather&&world.weatherEnabled&&world.weatherSeed===weather.seed&&
    hasIsolatedWeatherQueries(weather)&&Object.is(weather._initializedAt,time)){
  const token={};cameraHandoffPackets.set(token,packet);
  try{return world.sampleAir(pos,time,out,token);}finally{cameraHandoffPackets.delete(token);}
 }
 return world.sampleAir(pos,time,out,CAMERA_FRAME_SAMPLE);
}
