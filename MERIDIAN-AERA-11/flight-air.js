// Civil flight samples at the vehicle. The synoptic wind still steers the
// cloud decks; the local terrain correction must never advect a whole front.
import {Vector3} from './vendor/three.module.min.js';
import {densityAt,soundSpeedAt} from './profiles.js';

const R=6371000, Rd=287.05;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
function smooth(a,b,x){
  const s=clamp((x-a)/(b-a),0,1);
  return s*s*(3-2*s);
}

// Standard pressure-height relation through the troposphere, followed by
// an isothermal layer. The simulation's moisture index approximates RH.
// Keep the existing high-altitude envelope above the weather model.
export function airProperties(altitude,temperatureK,humidity,out={}){
  const h=clamp(altitude,-500,18000);
  const pressure=h<=11000?101325*(1-.0065*h/288.15)**5.25588:
    22632.1*Math.exp(-(h-11000)*9.80665/(Rd*216.65));
  const t=clamp(temperatureK,180,330),c=t-273.15;
  const vapour=Math.min(.1*pressure,clamp(humidity,0,1)*610.94*Math.exp(17.625*c/(c+243.04)));
  const virtualT=t/(1-.378*vapour/pressure);
  const weight=1-smooth(11000,18000,h);
  out.densityFactor=1+weight*(pressure/(Rd*virtualT*densityAt(h))-1);
  out.soundFactor=1+weight*(Math.sqrt(1.4*Rd*virtualT)/soundSpeedAt(h)-1);
  return out;
}

// A bounded estimate of w = U · grad(z). Probe the terrain along the
// horizontal wind, with a wider footprint and less influence as AGL grows.
// Derive offsets in ECEF to keep the result continuous at the dateline.
export class FlightAir {
  constructor(weather,elevation){
    this.weather=weather;
    this.elevation=elevation;
    this.up=new Vector3();
    this.direction=new Vector3();
    this.probe=new Vector3();
    this.lastPosition=new Vector3();
    this.lastTime=NaN;
    this.lastSample=null;
  }
  sample(position,time,out){
    // The end of a step is the start of the next. Reuse only the same
    // live packet at the exact same time and location. An external weather
    // query at another time must republish the weather clock first.
    if(out&&this.lastSample===out&&time===this.lastTime&&time===this.weather._initializedAt&&
       this.lastPosition.equals(position))return out;
    const air=this.weather.sample(position,time,out);
    this.lastPosition.copy(position);this.lastTime=time;this.lastSample=air;
    const radius=position.length(),altitude=radius-R;
    airProperties(altitude,air.temperatureK,air.humidity,air);
    air.terrainWind=0;
    air.groundM=undefined;
    if(altitude>=12000)return air;
    const up=this.up.copy(position).multiplyScalar(1/radius);
    const ground=this.elevation(up);
    air.groundM=ground;
    const agl=Math.max(0,altitude-ground);
    if(agl>=2000)return air;
    const dir=this.direction.copy(air.wind).addScaledVector(up,-air.wind.dot(up));
    const speed=dir.length();
    if(speed<=.5)return air;
    dir.multiplyScalar(1/speed);
    const length=180+.45*agl,offset=length/R;
    const ahead=this.elevation(this.probe.copy(up).addScaledVector(dir,offset).normalize());
    const behind=this.elevation(this.probe.copy(up).addScaledVector(dir,-offset).normalize());
    const slope=(ahead-behind)/(2*length);
    const vertical=4*Math.tanh(speed*slope/4)*smooth(.5,2,speed)*
      (1-smooth(60,2000,agl))*(1-smooth(10000,12000,altitude));
    air.terrainWind=vertical;
    air.verticalWind+=vertical;
    air.wind.addScaledVector(up,vertical);
    return air;
  }
}

// Image-wing approximation. Only the induced term is reduced, and only in
// attached, upright flight close to the ground. Fade to free air at one span.
export function groundEffect(agl,span,upright,separation){
  if(agl>=span||upright<=0||separation>=1)return 0;
  const ratio=Math.max(0,agl)/span;
  return smooth(0,1,upright)*(1-separation)*(1-smooth(.5,1,ratio))/(1+(16*ratio)**2);
}

// Horizontal wind FROM ahead and FROM the right are positive, in m/s.
export function windComponents(east,north,headingDeg,out){
  const angle=headingDeg*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  out.headwind=-north*c-east*s;
  out.crosswind=north*s-east*c;
  return out;
}
