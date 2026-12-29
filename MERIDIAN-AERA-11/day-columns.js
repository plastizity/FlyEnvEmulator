// For upward daytime rays the column of air depends only on elevation.
// The solar incidence inside that column also depends on sightline · Sun.
// Cache those two continuous coordinates, never a view or a weather field.
import * as T from './vendor/three.module.min.js';
import {LIGHT_PLANET_RADIUS_M as R} from './natural-light.js';

const W=97,N=3,H=1+2*N,step=4*W;
const half=T.DataUtils.toHalfFloat;
const exp=Math.exp;
function edges(i,count){
 const t=i/count;
 return t*(.06+.94*t);
}
export class DayColumns{
 constructor(){
  this.sun=NaN;this.height=NaN;this.count=0;
  this.accum=new Float64Array(6*N);
  const tex=this.texture=new T.DataTexture(new Uint16Array(step*H),W,H,T.RGBAFormat,T.HalfFloatType);
  tex.name='Daylight / view and solar optical paths';
  tex.minFilter=tex.magFilter=T.LinearFilter;tex.generateMipmaps=false;
 }
 update(alt,solar,count){
  // Keep the original tangent-ray integration for twilight, low Sun,
  // and high-altitude views. No dependence on heading, roll or aspect.
  const h=alt*R;
  // Stay below the altitude where the weak daytime star threshold
  // becomes sensitive to half-float interpolation.
  if(!(solar>=.23&&h>=0&&h<14000))return false;
  const elevation=Math.round(h*2)*.5,sun=Math.round(solar*8192)/8192;
  if(sun===this.sun&&elevation===this.height&&count===this.count)return true;
  this.sun=sun;this.height=elevation;this.count=count;
  const data=this.texture.image.data,acc=this.accum;
  const a=elevation/R,r=1+a,c=a*(2+a);
  for(let i=0;i<W;i++){
   const u=i/(W-1),b=r*u*u;
   const length=Math.sqrt(b*b+(1.015-r)*(1.015+r))-b;
   let vr=1,vg=1,vb=1,opt=0,aero=0;
   acc.fill(0);
   // Same atmospheric segments as the per-fragment path. For an
   // ascending ray the nearest point on the segment is the observer.
   for(let j=0;j<count;j++){
    const x=edges(j,count),y=edges(j+1,count),t=.5*(x+y)*length;
    const p=Math.sqrt(1+c+t*(t+2*b)),z=p-1;
    const d=exp(-z/.00129),dd=d*d;
    const ray=length*d*(y-x)/.00129,mie=5*ray*dd*dd;
    opt+=ray;aero+=mie;
    const tr=.065*ray+.027*mie,tg=.147*ray+.029*mie,tb=.306*ray+.032*mie;
    const nr=exp(-tr),ng=exp(-tg),nb=exp(-tb);
    const red=vr*(1-nr)/Math.max(tr,1e-6),green=vg*(1-ng)/Math.max(tg,1e-6),blue=vb*(1-nb)/Math.max(tb,1e-6);
    vr*=nr;vg*=ng;vb*=nb;
    // In this domain t <= sqrt(1.015^2-1) < .174, so the
    // solar ray points above the local horizon at every sample.
    const air=exp(-z*R/8200),fog=air*air*air*air*air;
    for(let k=0;k<N;k++){
     const mu=(r*sun+t*(k*2/(N-1)-1))/p,curve=exp(-25*mu);
     const m=air/(mu+curve/35),f=fog/(mu+curve/78);
     const cr=red*exp(-.065*m-.027*f),cg=green*exp(-.147*m-.029*f),cb=blue*exp(-.306*m-.032*f);
     const q=k*6;
     acc[q]+=cr*ray;acc[q+1]+=cg*ray;acc[q+2]+=cb*ray;
     acc[q+3]+=cr*mie;acc[q+4]+=cg*mie;acc[q+5]+=cb*mie;
    }
   }
   let m=i*4;
   data[m]=half(vr);data[m+1]=half(vg);data[m+2]=half(vb);data[m+3]=half(Math.min(40,opt));
   for(let k=0;k<N;k++){
    m+=step;
    const q=6*k,other=m+N*step;
    data[m]=half(.065*acc[q]);data[m+1]=half(.147*acc[q+1]);data[m+2]=half(.306*acc[q+2]);
    data[m+3]=half(Math.min(40,aero));
    data[other]=half(.027*acc[q+3]);data[other+1]=half(.029*acc[q+4]);data[other+2]=half(.032*acc[q+5]);
   }
  }
  this.texture.needsUpdate=true;
  return true;
 }
 dispose(){this.texture.dispose();}
}
export const columnGLSL=`
uniform sampler2D uDayColumns;
uniform bool uUseColumns;
void readDayColumns(float zenith,float mu,out vec3 viewT,out float opt,out float aeroOpt,
                    out vec3 rayScatter,out vec3 mistScatter){
 float x=(sqrt(clamp(zenith,0.,1.))*${W-1}.+.5)/${W}.;
 float y=(1.5+(mu*.5+.5)*${N-1}.)/${H}.;
 vec4 v=textureLod(uDayColumns,vec2(x,.5/${H}.),0.);
 vec4 r=textureLod(uDayColumns,vec2(x,y),0.);
 viewT=v.rgb;opt=v.a;aeroOpt=r.a;
 rayScatter=r.rgb;mistScatter=textureLod(uDayColumns,vec2(x,y+${N}./${H}.),0.).rgb;
}
`;
