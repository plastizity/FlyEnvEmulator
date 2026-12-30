// Optional W01 / L05 experiment. One fixed source section per catchment.
// Q is delayed liquid rain (mm/h), not discharge or mass flux.
import {Vector3} from './vendor/three.module.min.js';
import {R,WORLD_SEED,riverBasins,drainageAt,elevation,landMask,sampleSurfaceFeatures} from './terrain.js';

const sat=x=>Math.min(1,Math.max(0,x));
export function rainBias(windMS,heightM,humidity){
 return .65*Math.max(-1,Math.min(1,windMS/15))*sat(heightM/1800)*sat((humidity-.45)/.4);
}
export function delayedRain(recent,older){return .65*recent+.35*older;}
export function sedimentSupply(rain,mud){return sat(mud)*sat(rain/26);}
export const SPECIFIC_EXTINCTION=.12; // additional inverse metres at C=1

// f is down-valley distance in km, s is absolute across-valley distance.
// Both axes stored by terrain are scaled by the planetary radius in km.
function point(o,f,s,out){
 const k=1000/R,h=Math.sqrt(1-(s*s+f*f)*k*k);
 return out.set(h*o.ux+(f*o.fx+s*o.rx)*k*k,
                h*o.uy+(f*o.fy+s*o.ry)*k*k,
                h*o.uz+(f*o.fz+s*o.rz)*k*k);
}
// The normal delta departure is on land. Only this explicit replay uses
// the surveyed water station. Keep the replay independent of the effect
// switch so the exact same route can be inspected with either lighting.
export function estuaryReplay(params){
 const phase=params.get('estuaryDemo');
 if(WORLD_SEED!==893||params.get('terrainSite')!=='delta'||params.has('sea')||
    (phase!=='wet'&&phase!=='dry'))return null;
 const o=riverBasins.find(b=>b.warm);
 if(!o)return null;
 const u=point(o,48,o.basin.axis(48),new Vector3());
 if(landMask(u)>=0)return null;
 return Object.freeze({id:'delta',randomized:false,lat:Math.asin(u.y)*180/Math.PI,
  lon:Math.atan2(-u.z,u.x)*180/Math.PI,heading:342,groundM:0,agl:320,altitudeMSL:320,
  seconds:(phase==='wet'?468:1288)*60});
}
function sourceSection(o){
 const f=-32,s=o.basin.axis(f),unit=point(o,f,s,new Vector3()),base=elevation(unit);
 const axis=new Vector3(o.rx,o.ry,o.rz).projectOnPlane(unit).normalize();
 const p=new Vector3();
 let previous=base,ascending=false,height=0;
 for(let ds=1;ds<=24;ds++){
  point(o,f,s+ds,p);
  if(drainageAt(p)?.id!==o.id)break;
  const z=elevation(p);
  if(ascending&&z<previous&&previous-base>=100){height=previous-base;break;}
  ascending=z>=previous;
  previous=z;
 }
 return {position:unit.multiplyScalar(R+base+300),axis,height};
}
export class Estuary {
 constructor(mud=.9,automatic=false,basin=riverBasins.find(o=>o.warm)??riverBasins[0]){
  this.basin=basin;
  this.others=automatic?new Map():null;
  this.mud=Number.isFinite(mud)?sat(mud):0;
  this.section=null;
  this.historyReads=0;
  this.air={};
  this.tick=NaN;
  this.reading=false;
 }
 forBasin(basin){
  if(!basin)return null;
  if(basin.id===this.basin?.id)return this;
  if(!this.others)return null;
  let source=this.others.get(basin.id);
  if(!source){
   // The terrain generator owns a finite set of basins. Never allocate
   // history by camera position, tile address or elapsed play time.
   const o=riverBasins.find(b=>b.id===basin.id);
   if(!o)return null;
   source=new Estuary(this.mud,false,o);
   this.others.set(o.id,source);
  }
  return source;
 }
 rain(world,time){
  const {position,axis,height}=this.section??=sourceSection(this.basin);
  this.historyReads++;
  const air=world.sampleAir(position,time,this.air);
  const wind=air.wind?.dot?.(axis);
  if(!Number.isFinite(wind)||!Number.isFinite(air.humidityIndex)||!Number.isFinite(air.liquidMmHr))return NaN;
  return Math.max(0,air.liquidMmHr)*(1+rainBias(wind,height,air.humidityIndex));
 }
 minute(world,tick){
  return delayedRain(this.rain(world,(tick-15)*60),this.rain(world,(tick-45)*60));
 }
 flow(world,time){
  if(!world.weatherEnabled||!world.weather||!this.basin||this.reading)return NaN;
  const t=time/60,k=Math.floor(t);
  // Only adjacent minute endpoints survive. Never place the camera, a
  // rounded query position or the last visited catchment in the key.
  const same=this.owner===world&&this.weather===world.weather&&
   this.weatherSeed===world.weatherSeed&&this.terrainSeed===world.terrainSeed;
  if(!same||this.tick!==k){
   this.reading=true;
   try{
    const left=same&&this.tick===k-1?this.right:this.minute(world,k);
    const right=same&&this.tick===k+1?this.left:this.minute(world,k+1);
    if(!Number.isFinite(left)||!Number.isFinite(right))return NaN;
    this.owner=world;this.weather=world.weather;
    this.weatherSeed=world.weatherSeed;this.terrainSeed=world.terrainSeed;
    this.left=left;this.right=right;this.tick=k;
   }finally{this.reading=false;}
  }
  return this.left+(t-k)*(this.right-this.left);
 }
 sample(world,unit,time,out,features){
  if(!world.weatherEnabled)return out;
  const o=drainageAt(unit);
  if(!o||(!this.others&&o.id!==this.basin?.id))return out;
  const c=landMask(unit);
  if(!(c<0))return out;
  const mask=sampleSurfaceFeatures(unit,features,c).sediment;
  if(!(mask>0))return out;
  const source=this.forBasin(o);
  if(!source)return out;
  const q=source.flow(world,time);
  if(!Number.isFinite(q))return out;
  out.basinId=o.id;
  out.laggedMmHr=q;
  out.mask=mask;
  out.turbidity=mask*sedimentSupply(q,source.mud);
  out.extinctionMInv=SPECIFIC_EXTINCTION*out.turbidity;
  return out;
 }
}
