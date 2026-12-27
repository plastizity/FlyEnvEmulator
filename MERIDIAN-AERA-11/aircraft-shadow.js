// A sunlight ray from the actual terrain fragment intersects the aircraft
// plane. No shadow camera or extra render target. Body +X right, -Z forward.
import {Vector3,Vector4} from './vendor/three.module.min.js';
const clamp=x=>Math.max(0,Math.min(1,x));
const fade=t=>{const x=clamp(t);return x*x*(3-2*x);};
export class AircraftShadow {
  constructor(){
    this.up=new Vector3();
    this.uniforms={
      uShadowAircraft:{value:new Vector4()},
      uWingAxis:{value:new Vector3()},uNoseAxis:{value:new Vector3()},
      uWingNormal:{value:new Vector3()},uAirframe:{value:new Vector4()}
    };
    this.uniforms.uShadowAircraft.value.w=0;
  }
  update(flight,eye,sun){
    const u=this.uniforms,offset=u.uShadowAircraft.value;
    offset.w=0;
    if(!flight?.civilAero||flight.crashed||!Number.isFinite(flight.agl))return;
    const {span,length,wingArea,id}=flight.profile;
    if(flight.agl>=span*18)return;
    const up=this.up.set(0,1,0).applyQuaternion(flight.q);
    const incidence=up.dot(sun),sine=flight.pos.dot(sun)/flight.pos.length();
    const gain=fade((sine-.015)/.16)*fade((Math.abs(incidence)-.045)/.14)*
      (1-fade((flight.agl/span-8)/10));
    if(!gain)return;
    offset.set(eye.x-flight.pos.x,eye.y-flight.pos.y,eye.z-flight.pos.z,gain);
    u.uWingNormal.value.copy(up).multiplyScalar(1/incidence);
    u.uWingAxis.value.set(1,0,0).applyQuaternion(flight.q);
    u.uNoseAxis.value.set(0,0,-1).applyQuaternion(flight.q);
    const sweep=id==='concorde'?.42:id==='airliner'?.21:id==='business'?.13:.025;
    u.uAirframe.value.set(span,length,wingArea/span,sweep);
  }
}

export const AIRCRAFT_SHADOW_GLSL=`
 uniform vec4 uShadowAircraft,uAirframe;
 uniform vec3 uWingAxis,uNoseAxis,uWingNormal;
 float aircraftTransmission(vec3 toEye,vec3 sun){
   if(uShadowAircraft.w<=0.)return 1.;
   vec3 delta=uShadowAircraft.xyz-toEye;
   float travel=-dot(delta,uWingNormal);
   float span=uAirframe.x,len=uAirframe.y;
   if(travel<=0.||travel>span*24.)return 1.;
   vec3 hit=delta+travel*sun;
   if(dot(hit,hit)>span*span+len*len)return 1.;
   // Tapered wings with mean chord S/b, fuselage and tailplane in metres.
   float x=abs(dot(hit,uWingAxis)),y=dot(hit,uNoseAxis);
   float t=clamp(2.*x/span,0.,1.);
   float wing=max(x-.5*span,abs(y-len*(.06-t*uAirframe.w))-uAirframe.z*(.78-.56*t));
   float fuselage=length(vec2(x,y-clamp(y,-.46*len,.456*len)))-.043*len;
   float tail=max(x-.19*span,abs(y+.385*len+.22*x)-.04*len);
   // Solar angular radius plus a projected pixel footprint.
   float blur=.00465*travel+max(.07,length(toEye)*.00085);
   float soft=1.-smoothstep(-blur,blur,min(wing,min(fuselage,tail)));
   float strength=uShadowAircraft.w*(1.-smoothstep(span*10.,span*24.,travel));
   return 1.-.87*strength*soft;
 }
`;
