// A time-addressed approximation. Two rain-history taps and a headwater
// sample per minute, independent of camera speed or frame rate.
import * as T from './vendor/three.module.min.js';
import {R} from './terrain.js';
export function seasonalFlow(time,phase,nowRain,priorRain,melt,light){
 const season=.5+.5*Math.sin(time*2*Math.PI/(365.25*86400)+phase);
 const tide=.5+.5*Math.sin(time*2*Math.PI/44712+phase);
 const fresh=Math.min(1,Math.max(0,nowRain)/26);
 const memory=Math.min(1,Math.max(0,priorRain)/22);
 const pulse=Math.min(1,.13*season+.18*melt*Math.max(.05,light)+.47*fresh+.36*memory);
 return {season,tide,pulse,pools:Math.min(1,fresh*.6+memory*.4),receding:Math.max(0,memory-fresh)};
}
export class BasinWeather {
 constructor(){this.cache=new WeakMap();this.up=new T.Vector3();this.air={};}
 get(world,o,time=world.timeSeconds){
  const tick=Math.floor(time/60);
  const old=this.cache.get(o);
  if(old&&old.tick===tick&&old.enabled===world.weatherEnabled&&old.weather===world.weather)return old.value;
  const u=this.up.set(o.ux,o.uy,o.uz).multiplyScalar(R+300);
  const curr=world.sampleAir(u,tick*60,this.air).liquidMmHr;
  const prior=world.sampleAir(u,tick*60-2700,this.air).liquidMmHr;
  const head=this.up.set(o.ux,o.uy,o.uz).addScaledVector(new T.Vector3(o.fx,o.fy,o.fz),-63/(R*.001)**2).normalize().multiplyScalar(R+2270);
  const t=world.sampleAir(head,tick*60,this.air).temperatureK;
  const melt=o.polar?Math.min(1,Math.max(0,(t-268)/8)):0;
  const value=seasonalFlow(tick*60,o.p,curr,prior,melt,Math.max(0,head.dot(world.solarDirection)/R));
  this.cache.set(o,{tick,enabled:world.weatherEnabled,weather:world.weather,value});return value;
 }
}
