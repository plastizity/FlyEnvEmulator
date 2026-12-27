// V28: a rendering/optical classifier on the EXISTING advected, humid world column.
// There is no new cloud count, weather clock, rain field or camera-space placement.
// WMO genus names describe visible form; these weights are game approximations.
// Relevant definitions: https://cloudatlas.wmo.int/en/clouds-genera.html
import {CLOUD_TYPES} from './cloud-taxonomy.js';
export const DECK_KEYS=Object.freeze({low:['Sc','St','Ns'],mid:['Ac','As','Ns'],high:['Ci','Cc','Cs']});
const sm=(a,b,v)=>{v=Math.max(0,Math.min(1,(v-a)/(b-a)));return v*v*(3-2*v);};
const mix=(a,b,t)=>a+(b-a)*t,ZERO={x:0,y:0,z:0,w:0};
// Dimensionless optical support (not humidity, not cloud opacity) on a transported globe.
// Synoptic phase is used ONLY inside periodic functions; wrapping 2π cannot cause a seam.
export function deckMacroWaves(x,y,z,k,p=ZERO,out={}){
 const a=Math.sin(167*x+79*y-201*z+p.x+2.09*k);
 const b=Math.sin(-247*x+318*y+107*z+p.y+1.73*k+1.34*a);
 const c=Math.sin(360*x-82*y+252*z+p.z+2.61*k+.97*b-.60*a);
 out.x=a;out.y=b;out.z=c;return out;
}
export function deckMacroFactor(w,h){
 if(h>=.87)return 1;if(h<=.32)return 0;
 const threshold=.54-.18*sm(.34,.80,h), envelope=.50+.25*w.x+.16*w.y+.09*w.z;
 const patch=sm(threshold-.12,threshold+.14,envelope);
 return mix(patch,1,sm(.66,.87,h));
}

// Mid-level optical swaths only: use the existing compact smooth 3-D packet field
// at 96/38 km scales instead of repeating nested global waves. Preserve the same
// humidity threshold and hard dry/saturated cases as the low/high native path.
// Periodic, C1 approximation to sine with exact shared polynomial geometry.
// The quarter-wave quintic matches y(0), y'(0), y(1), y'(1), is odd, and
// removes amplified hardware transcendental error from kilometre-scale offsets.
function middleMacroPhase(phi){
 const cycle=phi*.159154943091895+.25,t=1-4*Math.abs((cycle-Math.floor(cycle))-.5),u=t*t;
 return t*(1.57079632679490+u*(-.64159265358979+u*.070796326794898));
}
export function middleMacroEnvelope(x,y,z,p=ZERO){
 const sh=.021;
 x+=sh*middleMacroPhase(p.x+p.w);y+=sh*middleMacroPhase(p.y-p.w);z+=sh*middleMacroPhase(p.z+p.w+Math.PI/2);
 const bx=.8*x+.6*z,by=-.36*x+.8*y+.48*z,bz=-.48*x-.6*y+.64*z;
 const u=.8*bx+.6*by,v=-.48*bx+.64*by+.6*bz,w=.36*bx-.48*by+.8*bz;
 const major=deckPacket(bx,by,bz,96000),minor=deckPacket(u,v,w,38000);
 return Math.max(0,Math.min(1,.5+1.5*(.77*major+.23*minor-.5)));
}
export function middleMacroSupport(x,y,z,h,p=ZERO){
 if(h>=.87)return 1;if(h<=.32)return 0;
 const threshold=.54-.18*sm(.34,.80,h),patch=sm(threshold-.12,threshold+.14,middleMacroEnvelope(x,y,z,p));
 return mix(patch,1,sm(.66,.87,h));
}
export function deckRegimeAt(layer,point,h,q=null,out={},phase=ZERO){
 let {x,y,z}=point;
 if(q){const a=2*(q.y*z-q.z*y),b=2*(q.z*x-q.x*z),c=2*(q.x*y-q.y*x);
  x+=q.w*a+q.y*c-q.z*b;y+=q.w*b+q.z*a-q.x*c;z+=q.w*c+q.x*b-q.y*a;}
 const stable=.50+.24*Math.sin(37*x-29*y+43*z+phase.x)+.16*Math.cos(57*y+27*z+phase.y)+.08*Math.sin(71*x-61*z+phase.w);
 const granular=.50+.29*Math.sin(23*x+51*y-33*z+phase.z)+.16*Math.cos(64*x+28*z+phase.w);
 const keys=DECK_KEYS[layer],rain=sm(.68,.86,h)*sm(.49,.76,stable)*(1-.97*sm(.91,.992,h));let b,c;
 if(layer==='high'){c=sm(.47,.72,stable+.51*(h-.62));b=(1-c)*sm(.45,.70,granular+.23*(h-.60));}
 else{c=rain;b=(1-c)*sm(layer==='low'?.43:.37,layer==='low'?.71:.68,stable+.28*(h-.63));}
 const a=1-b-c,met=sm(.32,.68,h),macro=h<=.32?0:h>=.87?1:(layer==="mid"?middleMacroSupport(x,y,z,h,phase):deckMacroFactor(deckMacroWaves(x,y,z,layer==="low"?0:2,phase,out),h)),pres=met*macro;out.meteorologicalPresence=met;out.opticalSupport=macro;out.x=a;out.y=b;out.z=c;out.presence=pres;out.genus=pres<=0?null:keys[a>=b&&a>=c?0:b>=c?1:2];out.weight=Math.max(a,b,c);return out;
}
export const deckLowHeight=r=>1550.-435.*r.y-310.*r.z;
// Same Sc, St and Ns bounds (metres MSL) for the camera and the vertex shader.
// The CPU samples the original cloud map directly, without mesh interpolation.
const lowDrop=[188,122,168],lowRise=[781,311,439];
const weighted=(v,r)=>v[0]*r.x+v[1]*r.y+v[2]*r.z;
export function lowDeckBounds(r,body,roughness,out={}){
 const centre=deckLowHeight(r),cell=mix(sm(.335,.70,body),sm(.14,.86,roughness),.42);
 out.baseM=centre-67-weighted(lowDrop,r)*cell;
 out.topM=centre+84+weighted(lowRise,r)*cell;
 return out;
}
export const LOW_BOUNDS_GLSL=`
vec2 meridianLowBounds(vec3 r,float body,float roughness,float localGain){
 float centre=meridianDeckLowHeight(r);
 float cell=mix(.45,mix(smoothstep(.335,.70,body),smoothstep(.14,.86,roughness),.42),localGain);
 return vec2(centre-67.-dot(r,vec3(${lowDrop.map(v=>v.toFixed(1))}))*cell,
             centre+84.+dot(r,vec3(${lowRise.map(v=>v.toFixed(1))}))*cell);
}`;
// One transported analytic optical field used by sheet color, world shadows and
// sampling. Eight jittered compact lobes around the containing lattice point;
// contributors outside that stencil are identically zero (jitter <=.23;
// support radius <=.76). Sampling a 3-D field on the globe avoids chart seams.
// Spacings are fictional optical lengths in metres, not WMO measurements.
export const DECK_CELL_M=Object.freeze({Sc:555,Ac:245,Cc:95});
// These optical fields address 95–555 m cells with a 6371 km radius. A
// double-only CPU warp and Float32 GLSL warp disagree most at small cell
// edges. Round the coordinate arithmetic where the shader does; do not
// quantise world positions or downstream flight/meteorology.
const f32=Math.fround;
const mul32=(a,b)=>f32(f32(a)*f32(b));
const dot2=(a,x,b,y)=>f32(mul32(a,x)+mul32(b,y));
const dot3=(a,x,b,y,c,z)=>f32(dot2(a,x,b,y)+mul32(c,z));
const coord=(x,k,offset)=>f32(mul32(x,k)+f32(offset));
const sw=(a,x,b,y)=>Math.sin(dot2(a,x,b,y));
const mod=(v,m)=>v-m*Math.floor(v/m);
const perm=v=>{v=mod(v,289);return mod((34*v+1)*v,289);};
export function deckCellDensity(layer,point,rot=null){
 let {x,y,z}=point;
 if(rot){const ax=2*(rot.y*z-rot.z*y),ay=2*(rot.z*x-rot.x*z),az=2*(rot.x*y-rot.y*x);
 x+=rot.w*ax+rot.y*az-rot.z*ay;y+=rot.w*ay+rot.z*ax-rot.x*az;z+=rot.w*az+rot.x*ay-rot.y*ax;}
 const low=layer==='low',high=layer==='high',sp=low?DECK_CELL_M.Sc:high?DECK_CELL_M.Cc:DECK_CELL_M.Ac;
 let bx=mul32(dot2(.8,x,.6,z),low?.74:1),
 by=mul32(dot3(-.36,x,.8,y,.48,z),low?1.19:1.08),bz=dot3(-.48,x,-.6,y,.64,z);
 if(high){
  const scale=f32(6371000/sp),i=mul32(bx,scale),j=mul32(by,scale),k=mul32(bz,scale);
  // Scatter small ice ripples into meandering packets. A gently warped
  // world lattice has variable local spacing without unseeded randomness.
  bx=f32(bx+f32(dot2(2.3,sw(.19,j,.12,k),1.15,sw(.28,k,-.17,i))/scale));
  by=f32(by+f32(dot2(2.1,sw(.16,k,-.14,i),1.07,sw(.24,i,.18,j))/scale));
  bz=f32(bz+f32(dot2(2.4,sw(.15,i,.16,j),-.97,sw(.21,j,-.22,k))/scale));
 }
 const core=deckLobe(bx,by,bz,sp,0,0,0);
 // A rotated fray basis avoids superposing three cubic lattices in the same
 // direction. Keep the broad envelope in the original weather-transported chart.
 const u=dot2(.8,bx,.6,by),v=dot3(-.48,bx,.64,by,.6,bz),w=dot3(.36,bx,-.48,by,.8,bz);
 const fray=deckLobe(u,v,w,sp*(low?.53:.44),31.2,-88.6,52.);
 const envelope=low?sm(.025,.56,deckLobe(bx,by,bz,sp*3.7,-73.,49.8,16.9)):
    sm(.285,.690,deckPacket(u,v,w,sp*(high?8.4:5.1)));
 if(low){
  // Contiguous low rolls: a broad base, joined shoulders, fine erosion mainly
  // where the roll thins. Clouds remain absent outside the humid envelope.
  const roll=1-(1-.77*core)*(1-.46*fray);
  return Math.min(1,(.05+.93*roll)*(.82+.18*envelope)+.18*envelope);
 }
 const assoc=.25+.75*sm(.018,.55,core);
 const optical=.68*core+.32*fray*assoc;
 return optical*(high?.09+.91*envelope:.22+.78*envelope);

}
// Cc and Ac use a smooth, irregular moisture envelope. Reapplying the same
// spherical lobe stencil at 5–8x spacing stamped a checkerboard of identical
// large clusters, especially from under a Cc field.
function deckPacket(bx,by,bz,sp){
 const k=f32(6371000/f32(sp)),px=coord(bx,k,-73.),py=coord(by,k,49.8),pz=coord(bz,k,16.9);
 const a=Math.floor(px),b=Math.floor(py),c=Math.floor(pz);
 const sx=sm(0,1,px-a),sy=sm(0,1,py-b),sz=sm(0,1,pz-c);let v=0;
 for(let i=0;i<8;i++){
  const ix=i&1,iy=i>>1&1,iz=i>>2&1,h=perm(perm(perm(c+iz)+b+iy)+a+ix);
  v+=(ix?sx:1-sx)*(iy?sy:1-sy)*(iz?sz:1-sz)*mod(83*h+17,289)/288;
 }
 return v;
}
function deckLobe(bx,by,bz,scale,px,py,pz){
 const k=f32(6371000/f32(scale));let a=coord(bx,k,px),b=coord(by,k,py),c=coord(bz,k,pz);
 const X=f32(a+dot2(.28,sw(.61,b,.37,c),.10,sw(1.61,b,-.72,c))),
 Y=f32(b+mul32(.26,sw(.51,c,-.67,a))),Z=f32(c+mul32(.24,sw(.83,a,.42,b)));
 a=Math.floor(X);b=Math.floor(Y);c=Math.floor(Z);const fx=X-a,fy=Y-b,fz=Z-c;
 let acc=0;
 for(let i=0;i<8;i++){
 const ix=i&1,iy=(i>>1)&1,iz=(i>>2)&1,h=perm(perm(perm(c+iz)+b+iy)+a+ix),
 jx=(mod(83*h+17,289)/288-.5)*.46,jy=(mod(127*h+61,289)/288-.5)*.46,jz=(mod(61*h+93,289)/288-.5)*.46;
 const dx=fx-ix-jx,dy=fy-iy-jy,dz=fz-iz-jz,rad=.58+.18*mod(97*h+33,289)/288,t=Math.max(0,1-(dx*dx+dy*dy+dz*dz)/(rad*rad));acc+=t*t;
 }
 return 1-Math.exp(-2.5*acc);
}
export const deckLowMask=(body,r,c=.44)=>r.x*sm(.382,.628,body)*(.12+.88*sm(.075,.74,c))+r.y*(.65+.35*sm(.405,.615,body))+r.z*(.935+.065*sm(.38,.61,body));
export const deckMidMask=(cov,r,c=.44)=>r.x*cov*(.055+.945*sm(.024,.43,c))+r.y*(.42+.58*cov)+r.z*(.93+.07*cov);
export const deckNames=(layer,weights)=>DECK_KEYS[layer].map((k,i)=>[CLOUD_TYPES[k].name,[weights.x,weights.y,weights.z][i]]);
const optical=(keys,reference)=>'vec3('+keys.map((k,i)=>(CLOUD_TYPES[k].opticalDepthScale/reference[i]).toFixed(5)).join(',')+')';
const opacityLow=optical(DECK_KEYS.low,[.9,.86,1.35]),opacityMid=optical(DECK_KEYS.mid,[.68,.72,1.35]),opacityHigh=optical(DECK_KEYS.high,[.24,.43,.22]);
export const DECK_REGIME_GLSL=`
#ifndef MERIDIAN_DECK_REGIMES
#define MERIDIAN_DECK_REGIMES
uniform vec4 uCloudRegimePhase;
const vec3 mDeckLowOptical=${opacityLow},mDeckMidOptical=${opacityMid},mDeckHighOptical=${opacityHigh};
vec3 meridianDeckRegime(vec3 q,float h,int level){
 vec4 p=uCloudRegimePhase;float stable=.5+.24*sin(dot(q,vec3(37.,-29.,43.))+p.x)+.16*cos(dot(q,vec3(0.,57.,27.))+p.y)+.08*sin(dot(q,vec3(71.,0.,-61.))+p.w);
 float granular=.5+.29*sin(dot(q,vec3(23.,51.,-33.))+p.z)+.16*cos(dot(q,vec3(64.,0.,28.))+p.w);
 float b,c;
 if(level==2){c=smoothstep(.47,.72,stable+.51*(h-.62));b=(1.-c)*smoothstep(.45,.70,granular+.23*(h-.60));}
 else{c=smoothstep(.68,.86,h)*smoothstep(.49,.76,stable)*(1.-.97*smoothstep(.91,.992,h));b=(1.-c)*smoothstep(level==0?.43:.37,level==0?.71:.68,stable+.28*(h-.63));}
 return vec3(1.-b-c,b,c);
}
// Existing low/middle/high air-mass backtraces and a continuous seeded world field.
vec3 meridianMacroWaves(vec3 q,float k){
 float a=sin(dot(q,vec3(167.,79.,-201.))+uCloudRegimePhase.x+2.09*k);
 float b=sin(dot(q,vec3(-247.,318.,107.))+uCloudRegimePhase.y+1.73*k+1.34*a);
 float c=sin(dot(q,vec3(360.,-82.,252.))+uCloudRegimePhase.z+2.61*k+.97*b-.60*a);
 return vec3(a,b,c);
}
float meridianMacroFactor(vec3 w,float h){
 if(h>=.87)return 1.;if(h<=.32)return 0.;
 float threshold=.54-.18*smoothstep(.34,.80,h), patchCoverage=smoothstep(threshold-.12,threshold+.14,.50+dot(w,vec3(.25,.16,.09)));
 return mix(patchCoverage,1.,smoothstep(.66,.87,h));
}

float meridianDeckLowHeight(vec3 r){return 1550.-435.*r.y-310.*r.z;}
const float mDeckScM=${DECK_CELL_M.Sc.toFixed(1)},mDeckAcM=${DECK_CELL_M.Ac.toFixed(1)},mDeckCcM=${DECK_CELL_M.Cc.toFixed(1)};
float meridianDeckPerm(float x){x=mod(x,289.);return mod((34.*x+1.)*x,289.);}
vec3 meridianDeckBasis(vec3 q){return vec3(.8*q.x+.6*q.z,-.36*q.x+.8*q.y+.48*q.z,-.48*q.x-.6*q.y+.64*q.z);}
vec2 meridianDeckLobe(vec3 basis,float spacing,vec3 offset,vec3 L){
 vec3 p=basis*(6371000./spacing)+offset;
 p+=vec3(.28*sin(.61*p.y+.37*p.z)+.10*sin(1.61*p.y-.72*p.z),.26*sin(.51*p.z-.67*p.x),.24*sin(.83*p.x+.42*p.y));
 vec3 cell=floor(p),f=fract(p);
 float acc=0.,lightSlope=0.;
 for(int i=0;i<8;i++){
  float k=float(i);vec3 off=vec3(mod(k,2.),mod(floor(k*.5),2.),floor(k*.25));
  vec3 vert=cell+off;float h=meridianDeckPerm(meridianDeckPerm(meridianDeckPerm(vert.z)+vert.y)+vert.x);
  vec3 jitter=(mod(h*vec3(83.,127.,61.)+vec3(17.,61.,93.),289.)/288.-.5)*.46;
  float radius=.58+.18*mod(97.*h+33.,289.)/288.;
  vec3 d=f-off-jitter;float k2=1./(radius*radius),t=max(0.,1.-dot(d,d)*k2);
  acc+=t*t;lightSlope+=4.*t*dot(d,L)*k2;
 }
 float trans=exp(-2.5*acc);return vec2(1.-trans,clamp(1.2*trans*lightSlope,-1.,1.));
}
float meridianDeckPacket(vec3 b,float sp){
 vec3 p=b*(6371000./sp)+vec3(-73.,49.8,16.9),cell=floor(p),f=fract(p);
 f=f*f*(3.-2.*f);float v=0.;
 for(int i=0;i<8;i++){
   float k=float(i);vec3 off=vec3(mod(k,2.),mod(floor(k*.5),2.),floor(k*.25));
   vec3 a=cell+off;float h=meridianDeckPerm(meridianDeckPerm(meridianDeckPerm(a.z)+a.y)+a.x);
   vec3 w=mix(vec3(1.)-f,f,off);v+=w.x*w.y*w.z*(mod(83.*h+17.,289.)/288.);
 }
 return v;
}
float meridianMiddleMacroPhase(float phi){
 float t=1.-4.*abs(fract(phi*.159154943091895+.25)-.5),u=t*t;
 return t*(1.57079632679490+u*(-.64159265358979+u*.070796326794898));
}
float meridianMiddleMacroEnvelope(vec3 q){
 q+=.021*vec3(meridianMiddleMacroPhase(uCloudRegimePhase.x+uCloudRegimePhase.w),meridianMiddleMacroPhase(uCloudRegimePhase.y-uCloudRegimePhase.w),meridianMiddleMacroPhase(uCloudRegimePhase.z+uCloudRegimePhase.w+1.57079632679490));
 vec3 basis=meridianDeckBasis(q),fB=vec3(.8*basis.x+.6*basis.y,-.48*basis.x+.64*basis.y+.6*basis.z,.36*basis.x-.48*basis.y+.8*basis.z);
 float major=meridianDeckPacket(basis,96000.),minor=meridianDeckPacket(fB,38000.);
 return clamp(.5+1.5*(.77*major+.23*minor-.5),0.,1.);
}
float meridianMidSupport(float envelope,float h){
 float threshold=.54-.18*smoothstep(.34,.80,h),patchCoverage=smoothstep(threshold-.12,threshold+.14,envelope);
 return mix(patchCoverage,1.,smoothstep(.66,.87,h));
}
float meridianRegionalOpticalSupport(vec3 q,float h,float level){
 if(h>=.87)return 1.;if(h<=.32)return 0.;
 if(level==1.)return meridianMidSupport(meridianMiddleMacroEnvelope(q),h);
 return meridianMacroFactor(meridianMacroWaves(q,level),h);
}
// Several packets feed one EXISTING sheet. A loose broad humid patch and
// subordinate edge lobes are essential: a uniform population of identical
// round cloudlets is not a natural sky, even when cell centres are jittered.
vec2 meridianDeckCell(vec3 q,float spacing,vec3 sun){
 bool low=spacing==mDeckScM,high=spacing==mDeckCcM;vec3 axes=low?vec3(.74,1.19,1.):vec3(1.,1.08,1.);
 vec3 basis=meridianDeckBasis(q)*axes,L=meridianDeckBasis(sun-dot(sun,q)*q)*axes;
 if(high){
  float k=6371000./spacing;vec3 p=basis*k;
  basis+=vec3(2.3*sin(.19*p.y+.12*p.z)+1.15*sin(.28*p.z-.17*p.x),
    2.1*sin(.16*p.z-.14*p.x)+1.07*sin(.24*p.x+.18*p.y),
    2.4*sin(.15*p.x+.16*p.y)-.97*sin(.21*p.y-.22*p.z))/k;
 }
 vec3 fB=vec3(.8*basis.x+.6*basis.y,-.48*basis.x+.64*basis.y+.6*basis.z,.36*basis.x-.48*basis.y+.8*basis.z);
 vec3 fL=vec3(.8*L.x+.6*L.y,-.48*L.x+.64*L.y+.6*L.z,.36*L.x-.48*L.y+.8*L.z);
 vec2 core=meridianDeckLobe(basis,spacing,vec3(0.),L),fray=meridianDeckLobe(fB,spacing*(low?.53:.44),vec3(31.2,-88.6,52.),fL);
 float envelope=low?smoothstep(.025,.56,meridianDeckLobe(basis,spacing*3.7,vec3(-73.,49.8,16.9),vec3(0.)).x):
    smoothstep(.285,.690,meridianDeckPacket(fB,spacing*(high?8.4:5.1)));
 if(low){
   float roll=1.-(1.-.77*core.x)*(1.-.46*fray.x);
   float mass=min(1.,(.05+.93*roll)*(.82+.18*envelope)+.18*envelope);
   // The small lobes still have shallow relief on the illuminated shoulder
   // of a thick Sc roll. The more slowly varying body sets optical occlusion.
   float slope=(.77*core.y*(1.-.46*fray.x)+(.46-.23*core.x)*fray.y)*(.82+.18*envelope);
   return vec2(mass,slope);
 }
 float assoc=.25+.75*smoothstep(.018,.55,core.x);
 float m=high?.09+.91*envelope:.22+.78*envelope;
 return m*vec2(.68*core.x+.32*fray.x*assoc,.68*core.y+.32*fray.y*assoc);

}
float meridianDeckLowMask(float body,vec3 r,float c){return dot(r,vec3(smoothstep(.382,.628,body)*(.12+.88*smoothstep(.075,.74,c)),.65+.35*smoothstep(.405,.615,body),.935+.065*smoothstep(.38,.61,body)));}
float meridianDeckMidMask(float coverage,vec3 r,float c){return dot(r,vec3(coverage*(.055+.945*smoothstep(.024,.43,c)),.42+.58*coverage,.93+.07*coverage));}
#endif
`;
export const DECK_PATTERNS_GLSL=`
// A pixel covering several cells should receive their mean optical response
// rather than their (nonlinearly mapped) raw mean density. Inverse-response
// means came from 110,000 deterministic equal-solid-angle directions; this
// local world-frequency AA never blurs the rendered sky or aircraft.
vec2 meridianDeckFiltered(vec3 q,float spacing,vec3 sun){
 vec2 cells=meridianDeckCell(q,spacing,sun);float footprint=6371000.*max(length(dFdx(q)),length(dFdy(q)))/spacing;
 return mix(cells,vec2(spacing==mDeckScM?0.4953:(spacing==mDeckAcM?0.2085:0.1970),0.),smoothstep(.28,1.12,footprint));
}
// A pure zero genus contribution needs no cell mass/slope. Preserve the
// original pixel-footprint derivative in this call's unconditional context;
// no triplanar/detailed texture lookup or implicit derivative is inside
// the new weighted gate. This is NOT the saturated-footprint shortcut.
vec2 meridianDeckFilteredWeighted(vec3 q,float spacing,vec3 sun,float weight){
 float footprint=6371000.*max(length(dFdx(q)),length(dFdy(q)))/spacing;
 if(weight==0.)return vec2(0.);
 vec2 cells=meridianDeckCell(q,spacing,sun);
 return mix(cells,vec2(spacing==mDeckScM?0.4953:(spacing==mDeckAcM?0.2085:0.1970),0.),smoothstep(.28,1.12,footprint));
}
vec3 meridianDeckMoon(vec3 n,vec3 ray,vec3 moon,vec3 sun,float msl,float lit,float openness){
 float md=dot(n,moon),phase=.5-.5*dot(moon,sun);
 float visible=meridianSolarVisibility(md,msl)*smoothstep(-.018,.14,md)*smoothstep(.05,.92,phase);
 return (1.-lit)*visible*(.40+.60*max(0.,dot(moon,ray)))*openness*vec3(.042,.062,.087);
}
`;
