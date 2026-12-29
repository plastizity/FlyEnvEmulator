// One seamless 1 MiB tile per cloud display. Red is projected liquid path,
// GB store the signed, outward-facing slope of that path. Alpha is an
// independent ensemble of wind-sheared ice filaments with falling heads.
// Blender, network assets and per-frame CPU rasterisation are unnecessary.
import * as T from './vendor/three.module.min.js';

export function createCloudDetailTexture(){
  const N=512,mask=N-1,len=N*N;
  let seed=0x9473ed2;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const path=new Float32Array(len),turbulence=new Float32Array(len),ice=new Float32Array(len);
  const index=(x,y)=>(y&mask)*N+(x&mask);
  // Periodic noise displaces the liquid boundary. No special border pixels.
  for(const [freq,gain] of [[4,.22],[8,.21],[16,.22],[32,.17],[64,.119],[128,.074],[256,.043]]){
    const f=Float32Array.from({length:freq*freq},()=>rand()*2-1),m=freq-1;
    for(let y=0;y<N;y++){
      const v=y*freq/N,j=v|0,j1=(j+1)&m,b=(v-j)**2*(3-2*(v-j));
      for(let x=0;x<N;x++){
        const u=x*freq/N,i=u|0,i1=(i+1)&m,a=(u-i)**2*(3-2*(u-i));
        turbulence[y*N+x]+=gain*((1-b)*((1-a)*f[j*freq+i]+a*f[j*freq+i1])+b*((1-a)*f[j1*freq+i]+a*f[j1*freq+i1]));
      }
    }
  }
  function lobe(x,y,rx,ry,h){
    for(let j=Math.floor(y-ry);j<=y+ry;j++)for(let i=Math.floor(x-rx);i<=x+rx;i++){
      const d=1-((i-x)/rx)**2-((j-y)/ry)**2;
      if(d<=0)continue;
      const k=index(i,j),q=h*Math.sqrt(d)*(.52+.48*d);
      path[k]=Math.max(path[k],q)+.22*Math.min(path[k],q);
    }
  }
  for(let t=0;t<218;t++){
    const x=N*rand(),y=N*rand(),r=10+16*rand(),h=.39+.50*rand();
    lobe(x,y,1.18*r,.93*r,h);
    for(let k=0;k<11;k++){
      const a=rand()*6.2832,dx=Math.cos(a)*r,dy=Math.sin(a)*r,rad=r*(.16+.5*rand());
      lobe(x+dx,y+.78*dy,rad,.94*rad,h*(.38+.47*rand()));
    }
  }
  // Let neighbouring streamers share a head and a wind bend. Attenuate
  // along the tail to avoid uniform slashes, even at grazing incidence.
  for(let group=0;group<36;group++){
    const x=rand()*N,y=rand()*N,bend=rand()*39-17,slant=rand()*.21-.085;
    const width=5+rand()*15,run=44+rand()*132,gain=.38+rand()*.55;
    for(let j=0;j<20;j++){
      const l=run*(.53+.61*rand()),dy=(rand()-.5)*width*1.56,dx=16*rand(),
            thick=.9+rand()**3*6,h=gain*(.23+rand()*.56);
      for(let t=0;t<l;t++){
        const u=t/l,a=Math.sin(Math.PI*u**.63),r=thick*(.39+.68*a);
        const z=y+dy*(.65+u*1.34)+t*slant+bend*(1-Math.exp(-14*u))+.032*t*Math.sin(.047*t+dy*.135);
        for(let i=Math.floor(z-r);i<z+r;i++){
          const k=index(Math.floor(x+t+dx),i);
          ice[k]+=h*a*(1-.69*u)*Math.max(0,1-((i-z)/r)**2);
        }
      }
    }
  }
  const data=new Uint8Array(len*4),byte=v=>Math.round(255*Math.min(1,Math.max(0,v)));
  const liquid=new Float32Array(len);
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const i=y*N+x,q=turbulence[i],p=turbulence[index(x+173,y+235)];
    const u=x+q*9,v=y+p*10,a=Math.floor(u),b=Math.floor(v),s=u-a,t=v-b;
    const l=(1-t)*((1-s)*path[index(a,b)]+s*path[index(a+1,b)])+t*((1-s)*path[index(a,b+1)]+s*path[index(a+1,b+1)]);
    liquid[i]=.11+.81*l+.37*q+.12*p;
    data[4*i]=byte(liquid[i]);
    data[4*i+3]=byte(1-Math.exp(-ice[i]*(.95+.55*p)));
  }
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const i=4*(y*N+x);
    data[i+1]=byte(.5+.96*(liquid[index(x-2,y)]-liquid[index(x+2,y)]));
    data[i+2]=byte(.5+.96*(liquid[index(x,y-2)]-liquid[index(x,y+2)]));
  }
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
export function createCloudBillows(){
 const N=64,mask=N-1,vox=N**3,data=new Uint8Array(4*vox),height=new Float32Array(vox);
 let seed=0xe6c019f;
 const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 const index=(x,y,z)=>(x&mask)+N*((y&mask)+N*(z&mask));
 for(const [count,minR,maxR,gain] of [[480,4,9,.73],[1800,2,5,.42],[5200,1,3,.23]]){
   const band=new Float32Array(vox);
   for(let i=0;i<count;i++){
     const x=random()*N,y=random()*N,z=random()*N,r=minR+random()*(maxR-minR),a=gain*(.46+.54*random());
     for(let k=Math.floor(z-r);k<=z+r;k++)for(let j=Math.floor(y-r);j<=y+r;j++){
       const q=1-(((k-z)**2+(j-y)**2)/(r*r));if(q<=0)continue;
       for(let t=Math.floor(x-r);t<=x+r;t++){
         const v=q-((t-x)/r)**2;
         if(v<=0)continue;
         const id=index(t,j,k);band[id]=Math.max(band[id],a*Math.sqrt(v)*(.53+.47*v));
       }
     }
   }
   for(let j=0;j<vox;j++)height[j]+=band[j];
 }
 const byte=x=>Math.max(0,Math.min(255,Math.round(255*x)));
 for(let z=0;z<N;z++)for(let y=0;y<N;y++)for(let x=0;x<N;x++){
   const i=4*index(x,y,z);
   data[i]=byte(height[i/4]);
   data[i+1]=byte(.5+1.22*(height[index(x-1,y,z)]-height[index(x+1,y,z)]));
   data[i+2]=byte(.5+1.22*(height[index(x,y-1,z)]-height[index(x,y+1,z)]));
   data[i+3]=byte(.5+1.22*(height[index(x,y,z-1)]-height[index(x,y,z+1)]));
 }
 const tex=new T.Data3DTexture(data,N,N,N);
 tex.name='Convective clouds / local turrets and slope';
 tex.format=T.RGBAFormat;tex.wrapS=tex.wrapT=tex.wrapR=T.RepeatWrapping;
 tex.minFilter=tex.magFilter=T.LinearFilter;tex.generateMipmaps=false;tex.needsUpdate=true;
 return tex;
}
