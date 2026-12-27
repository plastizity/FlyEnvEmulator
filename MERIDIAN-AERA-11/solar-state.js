// Solar authority alone advances the existing world clock orientation; not a display owner.
import {MathUtils} from './vendor/three.module.min.js';
import {LIGHT_PLANET_RADIUS_M,planetHorizonCos,solarDiskVisibility} from './natural-light.js';

// Non-astronomical game lighting: the subsolar longitude moves west once per
// simulated day. The chosen scenic declination stays fixed; no date, location
// service, dynamic shadow map or extra render pass is needed.
export const SOLAR_DAY=86400;
export function sunAtTime(out,start,seconds){
  const a=-2*Math.PI*((seconds%SOLAR_DAY)/SOLAR_DAY),c=Math.cos(a),s=Math.sin(a);
  return out.set(start.x*c+start.z*s,start.y,-start.x*s+start.z*c).normalize();
}

// Minted identity cannot be impersonated by a lookalike frozen record.
const owners=new WeakMap(),packets=new WeakMap();
export function isCurrentSolarPacket(packet,direction,origin=null){
 return packets.get(packet)===owners.get(direction)&&packets.has(packet)&&packet.direction===direction&&packet.isCurrent()&&
  (origin===null||origin?.isVector3&&origin.x===packet.origin[0]&&origin.y===packet.origin[1]&&origin.z===packet.origin[2]);
}
export class SolarCycle{
 #direction;#radius;#start;#startLon;#lastSunTime=-1;#subsolarLon;#packet=null;
 constructor(direction,radius=LIGHT_PLANET_RADIUS_M){
  if(!direction?.isVector3||![direction.x,direction.y,direction.z].every(Number.isFinite)||!(direction.lengthSq()>0)||radius!==LIGHT_PLANET_RADIUS_M)
   throw new TypeError('SolarCycle requires a finite planetary direction and radius');
  if(owners.has(direction))throw Error('Solar direction already has an authority');
  this.#direction=direction;this.#radius=radius;this.#start=direction.clone();owners.set(direction,this);
  this.#startLon=Math.atan2(-this.#start.z,this.#start.x)*180/Math.PI;this.#subsolarLon=this.#startLon;
 }
 // Stable synchronous borrowed direction, written only by this authority.
 get direction(){return this.#direction;}
 invalidate(){this.#lastSunTime=-1;this.#packet=null;}
 // Adjust the solar clock at the observer without jumping simulation,
 // weather or water time. All light receivers see the next common packet.
 setLocalHour(hour,origin,seconds){
  if(!Number.isFinite(hour)||hour<0||hour>=24||!origin?.isVector3||!Number.isFinite(seconds))return false;
  const lon=Math.atan2(-origin.z,origin.x)*180/Math.PI;
  const base=lon-15*(hour-12)+360*(seconds%SOLAR_DAY)/SOLAR_DAY;
  if(!Number.isFinite(base))return false;
  const a=base*Math.PI/180,d=Math.hypot(this.#start.x,this.#start.z);
  this.#start.set(d*Math.cos(a),this.#start.y,-d*Math.sin(a));
  this.#startLon=Math.atan2(-this.#start.z,this.#start.x)*180/Math.PI;
  this.invalidate();return true;
 }
 advance(worldSeconds,origin){
  if(!Number.isFinite(worldSeconds)||!origin?.isVector3||![origin.x,origin.y,origin.z].every(Number.isFinite))
   throw TypeError('Invalid solar clock or origin');
  const radial=origin.length();if(!(radial>0)||!Number.isFinite(radial))throw RangeError('Invalid planetary origin radius');
  const changed=worldSeconds!==this.#lastSunTime;
  if(changed){sunAtTime(this.#direction,this.#start,worldSeconds);this.#lastSunTime=worldSeconds;
   this.#subsolarLon=this.#startLon-360*(worldSeconds%SOLAR_DAY)/SOLAR_DAY;}
  const sunDot=origin.dot(this.#direction)/radial,horizon=planetHorizonCos(radial-this.#radius,this.#radius);
  const direct=solarDiskVisibility(sunDot,radial-this.#radius,this.#radius);
  const localWeatherFade=1-MathUtils.smoothstep(radial-this.#radius,7000,16000),
    id=Object.freeze(this.#direction.toArray()),p=Object.freeze(origin.toArray());
  const packet=Object.freeze({simulationTimeS:worldSeconds,direction:this.#direction,origin:p,changed,sunDot,horizon,radial,direct,localWeatherFade,subsolarLon:this.#subsolarLon,
   isCurrent:()=>this.#packet===packet&&this.#direction.x===id[0]&&this.#direction.y===id[1]&&this.#direction.z===id[2]});
  packets.set(packet,this);this.#packet=packet;return packet;
 }
}
