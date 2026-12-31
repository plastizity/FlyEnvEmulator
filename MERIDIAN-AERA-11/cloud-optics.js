// One seamless 1 MiB tile per cloud display. Red is projected liquid path,
// GB store the signed, outward-facing slope of that path. Alpha is an
// independent ensemble of wind-sheared ice filaments with falling heads.
// Blender, network assets and per-frame CPU rasterisation are unnecessary.
import * as T from './vendor/three.module.min.js';

import {bakeDetail,bakeBillows,DETAIL_SIZE,BILLOW_SIZE} from './cloud-fields.js';

export function createCloudDetailTexture(data=bakeDetail()){
  const N=DETAIL_SIZE;
  const map=new T.DataTexture(data,N,N,T.RGBAFormat,T.UnsignedByteType);
  map.name='AERA liquid slope / ice filaments';
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.needsUpdate=true;
  return map;
}

export const CLOUD_OPTICS_GLSL=`
uniform sampler2D uCloudShape;
// All vectors are in the advected frame. Blend projections by incidence
// to keep liquid cloudlets round over every part of the sphere.
// Two steerable coarse projections shape weather bands between kilometre
// masses and individual puffs. A tilted second chart fills the pole.
vec3 meridianVapour(sampler2D fieldMap,vec3 q,float freq){
 vec3 w=meridianDeckBasis(q);
 vec3 a=texture2D(fieldMap,vec2(w.x+.47*w.z,w.y-.37*w.z)*freq).rgb;
 vec3 b=texture2D(fieldMap,vec2(w.z-.55*w.y,w.x+.32*w.y)*freq*.764+vec2(.26,.51)).rgb;
 float s=abs(dot(w,normalize(vec3(-.47,.37,1.))));
 return mix(b,a,.21+.59*s);
}
vec2 meridianLobes(vec3 q,vec3 sun,float spacing,vec3 warp){
 vec3 n=meridianDeckBasis(q),p=n*(6371000./(14.*spacing))+.069*(warp-.5);
 vec3 l=meridianDeckBasis(sun-q*dot(q,sun));
 vec3 w=n*n;w=w*w*w;w/=max(.001,dot(w,vec3(1.)));
 vec3 a=texture2D(uCloudShape,p.yz+vec2(.19,.37)).rgb;
 vec3 b=texture2D(uCloudShape,p.zx+vec2(.64,.31)).rgb;
 vec3 c=texture2D(uCloudShape,p.xy+vec2(.83,.76)).rgb;
 float mass=dot(w,vec3(a.r,b.r,c.r));
 float side=dot(w,vec3(dot(a.gb-.5,l.yz),dot(b.gb-.5,l.zx),dot(c.gb-.5,l.xy)));
 return vec2(mass,side*2.3);
}
// A second, displaced path simulates foreshortening through a finite layer.
// It varies with viewing angle, not time or camera translation on its own.
vec3 meridianCloudRelief(vec3 q,vec3 sun,vec3 dir,float spacing,vec3 coarse,float tier,float cellular){
 vec2 front=meridianLobes(q,sun,spacing,coarse);
 float mu=dot(q,dir);
 vec3 p=normalize(q+(dir-mu*q)*(.26*spacing/6371000.)*inversesqrt(.22+mu*mu));
 vec2 back=front;
 if(cellular>.01||tier<1.5)back=meridianLobes(p,sun,spacing,coarse);
 float erosion=.0;
 if(tier<1.5){
   vec2 fine=meridianLobes(q,sun,spacing*.34,coarse);
   erosion=.15*(fine.x-.5);
   front.y+=.19*fine.y;
 }
 return vec3(.72*front.x+.28*back.x+erosion,.72*front.y+.28*back.y,back.x-front.x);
}
`;

// Close-range optical segment. The two faces of a bank identify entry
// from outside or exit when immersed. Work in the rotating air mass so
// rolling or flying past it reveals different sides of the same lobes.
// Return opacity and a relative lighting factor. Keep this out of the
// terrain shadow shader, which only needs the 2D coverage functions.
// The shallow inversion lies between the eye and both local and distant
// clouds. Cap the path at the layer top so zenith retains some detail.
// Haze from a downpour alone should not hide its parent storm.
export const CLOUD_INVERSION_GLSL=`
uniform vec4 uDeckFog;
float meridianInversion(float distanceM,float elevation){
 if(uDeckFog.w<.001)return 0.;
 float segment=min(distanceM,285./max(.04,elevation));
 return uDeckFog.w*(1.-exp(-segment/max(110.,uDeckFog.y)));
}`;
export const DECK_VOLUME_GLSL=`
uniform highp sampler3D uDeckBillows;
${CLOUD_INVERSION_GLSL}
vec3 meridianDeckVeil(vec3 rgb,float dist,float sun,float h,float phase,float day,float elevation){
 float thickness=max(.37*uDeckFog.x,1.28*uDeckFog.z);
 float fog=max(meridianInversion(dist,elevation),clamp(thickness*(1.-exp(-dist/max(110.,uDeckFog.y))),0.,.97));
 return mix(rgb,meridianWeatherAir(sun,h,phase,day),fog);
}
// Taper unresolved shallow paths into airlight before the planet's limb.
// Orbital views keep the distant weather field.
float meridianDeckDistance(float dist,float eye,float mu){
 float unresolved=(1.-smoothstep(.004,.078,mu))*smoothstep(1400.,10800.,dist);
 float distant=smoothstep(36000.,115000.,dist)*(1.-smoothstep(.018,.096,mu));
 return 1.-max(.76*unresolved,distant)*(1.-smoothstep(9500.,24500.,eye));
}
vec2 meridianDeckVolume(vec3 q,vec3 dir,vec3 sun,float h,float depth,
                        float dist,float tier,float alpha,float cellular,float scaleM){
 float reach=tier>1.5?15500.:32000.;
 float weight=1.-smoothstep(reach*.42,reach,dist);
 if(weight<.002||alpha<.009)return vec2(alpha,1.);
 float mu=dot(q,dir);
 // Bound the path at grazing incidence to one local group of lobes.
 float travel=min(1.35*scaleM,depth*inversesqrt(.047+mu*mu));
 if(!gl_FrontFacing)travel=min(dist,travel);
 vec3 stride=meridianDeckBasis(dir)*(travel/scaleM);
 vec3 start=meridianDeckBasis(q)*((6371000.+h)/scaleM);
 if(!gl_FrontFacing)start-=stride;
 vec3 light=meridianDeckBasis(sun);
 int count=tier>1.5?2:(tier>.5?3:5);
 float stepSize=1./float(count);
 // Larger tufts bend the local extinction profile, and cast soft shadows
 // on the lobe underneath. The shader samples inside the volume as well as
 // its leading edge. Fixed object-space offsets avoid screen-space noise.
 vec3 centre=start+.38*stride;
 vec4 cluster=textureLod(uDeckBillows,.51*centre+vec3(.14,.51,.39),0.);
 float canopy=smoothstep(.21,.77,cluster.r);
 float gain=.52+.48*cellular;
 float tau=(1.3+.52*min(1.,travel/scaleM))*stepSize;
 float trans=1.,radiance=0.;
 for(int i=0;i<5;i++){
   if(i>=count)break;
   float f=(float(i)+.5)*stepSize;
   vec4 puff=textureLod(uDeckBillows,start+stride*f,0.);
   float mass=smoothstep(.23,.78,puff.r+.11*alpha+.31*(canopy-.5));
   float density=mix(.62,.07+1.15*mass,gain);
   float absorb=1.-exp(-tau*density);
   // Packed negative density gradients expose sunward edges. Internal
   // absorption makes the deep parts cooler and progressively darker.
   float response=clamp(dot(puff.gba-.5,light),-.53,.53);
   radiance+=trans*absorb*(.98+1.02*response+.27*(.5-mass));
   trans*=1.-absorb;
 }
 float opacity=1.-trans;
 float incident=clamp(dot(cluster.gba-.5,light),-.43,.43);
 float crest=canopy-.5,unlit=1.-2.*smoothstep(-.07,.07,dot(dir,q));
 float selfShadow=0.;
 if(tier<1.5){
   float occluder=textureLod(uDeckBillows,.51*centre+vec3(.14,.51,.39)+light*.073,0.).r;
   selfShadow=smoothstep(.38,.76,occluder);
 }
 float shade=clamp(radiance/max(.001,opacity)+.78*incident+.37*unlit*crest-.23*selfShadow,.36,1.5);
 float filled=clamp(alpha+alpha*(1.-.66*alpha)*(1.73*(opacity-.585)+.49*crest),0.,.997);
 return mix(vec2(alpha,1.),vec2(filled,1.+gain*(shade-1.)),weight);
}
`;

// Periodic local microstructure. Bake once and sample only at accepted
// optical segments. This adds no density outside the CPU passage envelope.
export function createCloudBillows(data=bakeBillows()){
 const N=BILLOW_SIZE;
 const tex=new T.Data3DTexture(data,N,N,N);
 tex.name='Convective clouds / local turrets and slope';
 tex.format=T.RGBAFormat;tex.wrapS=tex.wrapT=tex.wrapR=T.RepeatWrapping;
 tex.minFilter=tex.magFilter=T.LinearFilter;tex.generateMipmaps=false;tex.needsUpdate=true;
 return tex;
}
