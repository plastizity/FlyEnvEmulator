// Render-side camera optical computation and authority data handoff.
// No resource ownership, no alternate world state or clock.
import {WeatherSystem,hasIsolatedWeatherQueries} from './weather.js';
import {hasNativeWeatherPresentation} from './weather-presentation.js';
import {hasNativeRenderAir,hasNativeRenderSurface,sampleCameraFrameAir} from './world-context.js';
import * as terrain from './terrain.js';
export function updateCameraAtmosphere(display,wx,world,pos,time,dt,enabled,immersion,sky,quality,air,proof=null){
 if(proof)proof.nativeAGL=false;
 const x=pos.x,y=pos.y,z=pos.z,seed=wx.seed;
 // Stock optics writes its private raw packet before the optical filters;
 // the stock terrain evaluator and binder do not sample or mutate wx. All
 // injectable/custom providers, ground callbacks and overridden consumer
 // methods take the original path instead. The rain sampler remains separate.
 const stock=enabled&&world.weatherEnabled&&world.weather===wx&&world.weatherSeed===seed&&
  Object.getPrototypeOf(wx)===WeatherSystem.prototype&&hasIsolatedWeatherQueries(wx)&&
  hasNativeWeatherPresentation(display,wx)&&hasNativeRenderAir(world)&&
  (wx._groundSampler==null||wx._groundSampler===terrain.elevation);
 const look=display.visualState(pos,time,dt,enabled,immersion);
 display.bindSkyOptics(sky,look,quality);
 if(enabled){
  if(stock&&world.weather===wx&&world.weatherEnabled&&world.weatherSeed===seed&&wx.seed===seed&&
     Object.is(x,pos.x)&&Object.is(y,pos.y)&&Object.is(z,pos.z)&&Object.is(time,wx._initializedAt)){
   // Only the already-approved native camera handoff can witness the demand.
   // An ordinary custom read remains correct but is not authorization to omit fields.
   const trusted=proof&&hasNativeRenderAir(world);
   sampleCameraFrameAir(world,wx,pos,time,air,display._opticalSample);
   if(trusted&&(air.aglM>=6000||air.aglM < -2)&&hasNativeRenderSurface(world))proof.nativeAGL=true;
  }
  // This is explicitly a render publication, unlike independent WorldContext
  // reads. A custom ground/binder may have changed the live stamp inside optics.
  else sampleCameraFrameAir(world,wx,pos,time,air);
 }
 return look;
}
