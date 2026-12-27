// Diffuse return from the current terrain cut. Integrate in ECEF doubles
// over a small footprint around the airframe, independent of camera yaw.
import * as T from './vendor/three.module.min.js';
import {snowCoverage,seaIceCoverage,lakeIceCoverage} from './cryosphere.js';
import {N} from './terra-mesh.js';

// Column-major first moment. Projecting onto the tangent plane leaves the
// hemisphere light responsible for the zenith-to-nadir gradient.
function accumulate(m,x,y,z,r,g,b){
 m[0]+=x*r;m[1]+=x*g;m[2]+=x*b;
 m[3]+=y*r;m[4]+=y*g;m[5]+=y*b;
 m[6]+=z*r;m[7]+=z*g;m[8]+=z*b;
}
function centre(m,a,w,x,y,z,n){
 accumulate(m,x,y,z,-a.x,-a.y,-a.z);
 for(let j=0;j<3;j++){
  const k=n.x*m[j]+n.y*m[j+3]+n.z*m[j+6];
  m[j]=(m[j]-k*n.x)/w;m[j+3]=(m[j+3]-k*n.y)/w;m[j+6]=(m[j+6]-k*n.z)/w;
 }
}
const smooth=T.MathUtils.smoothstep;
const linear=Float32Array.from({length:256},(_,i)=>i<11?i/3294.6:((i/255+.055)/1.055)**2.4);
export class GroundLight {
 constructor(){
  this.point=new T.Vector3();this.sun=new T.Vector3();
  this.sky=new T.Vector3();this.direct=new T.Vector3();
  this.fill=new T.Vector3();this.key=new T.Vector3();
  this.radial=new T.Vector3();
  this.diffuseMoment=new Float64Array(9);this.solarMoment=new Float64Array(9);
  this.history=new Float64Array(9);this.occlusion=0;
  this.valid=false;this.wait=0;this.samples=0;
 }
 // Integrate reflected skylight and sun separately. Weather, solar colour
 // and immersion can change every frame without touching the mesh again.
 gather(tiles,point,sun,horizon){
  const occlusion=horizon?.uniforms.uHorizon.value.w||0,chart=occlusion?horizon.active:null;
  const motion=this.point.distanceToSquared(point);
  if(this.valid&&motion<1200**2&&this.sun.dot(sun)>.9998){
   if(this.wait-- >0)return;
   if(motion<38**2&&this.cutSize===tiles.size&&chart===this.chart&&
      Math.abs(occlusion-this.occlusion)<.13)return;
  }
  const reset=!this.valid||motion>1200**2||this.sun.dot(sun)<.98;
  this.point.copy(point);this.sun.copy(sun);this.cutSize=tiles.size;this.wait=5;
  this.chart=chart;this.occlusion=occlusion;
  const dm=this.diffuseMoment.fill(0),sm=this.solarMoment.fill(0);
  let weight=0,count=0,mx=0,my=0,mz=0;
  const sky=this.sky.setScalar(0),beam=this.direct.setScalar(0);
  // A tile's area scales with its level. Midpoint quadrature excludes all
  // skirt and boundary duplicates. Soften the kernel by the local spacing
  // to keep the reflection stable on approach and at quadtree transitions.
  for(const q of tiles){
   if(q.l<8||q.center.distanceToSquared(point)>(q.size*.85+18000)**2)continue;
   const a=q.g.attributes,p=a.position.array,n=a.aGroundNormal.array,c=a.aColor.array;
   const h=a.aSurfaceMSL.array,sea=a.aShelf.array,water=a.aInlandWater.array;
   const dx=q.center.x-point.x,dy=q.center.y-point.y,dz=q.center.z-point.z;
   const step=q.size>1200?4:8,area=(q.size*step/N)**2,soft=225**2+.32*area;
   for(let j=step/2;j<N;j+=step)for(let i=step/2;i<N;i+=step){
    const t=i+j*(N+1),k=3*t,x=dx+p[k],y=dy+p[k+1],z=dz+p[k+2];
    const d=x*x+y*y+z*z;
    if(d>18000**2)continue;
    const nx=n[k]/32767,ny=n[k+1]/32767,nz=n[k+2]/32767;
    const facing=-(x*nx+y*ny+z*nz);
    if(facing<=0)continue;
    const face=q.normal,up=Math.max(0,nx*face.x+ny*face.y+nz*face.z);
    const inv=1/Math.sqrt(d+soft),w=area*facing*inv/(d+soft)*(1-smooth(d,12500**2,18000**2));
    let key=1,skyView=1;
    if(chart){
     const wx=point.x+x,wy=point.y+y,wz=point.z+z;
     const u=(chart.x.x*wx+chart.x.y*wy+chart.x.z*wz)/chart.cell-chart.col;
     const v=(chart.y.x*wx+chart.y.y*wy+chart.y.z*wz)/chart.cell-chart.row;
     const i=Math.floor(u+56),j=Math.floor(v+56);
     if(i>=0&&i<112&&j>=0&&j<112){
      const mask=4*(i+j*112),fade=occlusion*(1-smooth(Math.max(Math.abs(u),Math.abs(v)),33,54))/255;
      key-=.94*fade*chart.pixels[mask+3];skyView-=.46*fade*chart.pixels[mask+2];
     }
    }
    const light=w*key*Math.max(0,nx*sun.x+ny*sun.y+nz*sun.z);
    const wet=sea[t]<=0?1:water[t],land=1-wet;
    const ice=sea[t]<=0?seaIceCoverage(face.y):lakeIceCoverage(face.y,h[t]);
    const cover=snowCoverage(face.y,h[t],1-up),snow=land*cover+wet*ice;
    const rock=land*(1-cover),blue=wet*(1-ice);
    const r=rock*linear[c[k]]+.74*snow+.012*blue;
    const g=rock*linear[c[k+1]]+.80*snow+.053*blue;
    const b=rock*linear[c[k+2]]+.86*snow+.102*blue;
    const diffuse=w*(.45+.55*up)*skyView;
    const ex=x*inv,ey=y*inv,ez=z*inv;
    mx+=w*ex;my+=w*ey;mz+=w*ez;
    accumulate(dm,ex,ey,ez,r*diffuse,g*diffuse,b*diffuse);
    accumulate(sm,ex,ey,ez,r*light,g*light,b*light);
    sky.x+=r*diffuse;sky.y+=g*diffuse;sky.z+=b*diffuse;
    beam.x+=r*light;beam.y+=g*light;beam.z+=b*light;
    weight+=w;count++;
   }
  }
  this.samples=count;
  if(weight<.0001){this.valid=false;return;}
  sky.multiplyScalar(1/weight);beam.multiplyScalar(1/weight);
  // Subtract the sampling centroid: changing the visible tile set cannot
  // impart a false directional colour to a uniformly lit, single material.
  const radial=this.radial.copy(point).normalize();
  centre(dm,sky,weight,mx,my,mz,radial);centre(sm,beam,weight,mx,my,mz,radial);
  this.reset=reset;
  if(reset){this.fill.copy(sky);this.key.copy(beam);}
  this.valid=true;
 }
 apply(tiles,point,sun,alt,day,ambient,light,out,lobe=null,horizon=null){
  const strength=day*(1-smooth(alt,8400,16500));
  const g=ambient.groundColor;
  if(lobe)lobe.elements.fill(0);
  if(strength>0&&alt>=0){
   this.gather(tiles,point,sun,horizon);
   if(this.valid){
    const a=this.fill.lerp(this.sky,.38),b=this.key.lerp(this.direct,.38);
    const s=ambient.color,c=light.color,f=.41*light.intensity;
    // Keep a cool horizon contribution even over open ocean. The ground
    // reflection is bounded in linear light, before the display transform.
    g.r+=strength*(Math.min(.57,.032+.75*s.r*a.x+f*c.r*b.x)-g.r);
    g.g+=strength*(Math.min(.65,.046+.75*s.g*a.y+f*c.g*b.y)-g.g);
    g.b+=strength*(Math.min(.78,.072+.75*s.b*a.z+f*c.b*b.z)-g.b);
    if(lobe){
     const e=lobe.elements,history=this.history;
     for(let i=0;i<3;i++){
      const ch=i===0?'r':i===1?'g':'b';
      for(let j=i;j<9;j+=3){
       const v=3.1*(.75*s[ch]*this.diffuseMoment[j]+f*c[ch]*this.solarMoment[j]);
       history[j]+=(this.reset?1:.32)*(v-history[j]);
      }
      // Bound each row by the corresponding hemispheric energy.
      const len=Math.hypot(history[i],history[i+3],history[i+6]);
      const gain=strength*Math.min(1,.68*g[ch]/Math.max(.00001,len));
      for(let j=i;j<9;j+=3)e[j]=gain*history[j];
     }
     this.reset=false;
    }
   }
  }else this.valid=false;
  out.set(g.r,g.g,g.b);
 }
}
