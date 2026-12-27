// Local solar occlusion, computed in simulation metres on a tangent chart.
// Two buffers. Never replace visible texels while a chart is incomplete.
// Sun direction is stable across frames. Reuse the heights on clock changes.
import * as T from './vendor/three.module.min.js';
import {R,elevation} from './terrain.js';
const side=112,mid=(side-1)/2,total=side*side;
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
function chart(){
 return {base:new T.Vector3(),col:0,row:0,up:new T.Vector3(),x:new T.Vector3(),y:new T.Vector3(),sun:new T.Vector3(),cell:0,
         h:new Float32Array(total),pixels:new Uint8Array(total*4)};
}
export class TerrainHorizon{
 constructor(height=elevation){
  this.height=height;this.active=chart();this.next=chart();
  this.scratch=new T.Vector3();this.defaultSun=new T.Vector3(0,1,0);
  this.strength=0;this.stage='idle';this.index=0;this.published=0;
  this.texture=new T.DataTexture(this.active.pixels,side,side,T.RGBAFormat);
  this.texture.minFilter=this.texture.magFilter=T.LinearFilter;this.texture.needsUpdate=true;
  this.texture.name='Terrain / elevation, sky access and solar occlusion';
  this.uniforms={uReliefMap:{value:this.texture},uHorizon:{value:new T.Vector4()},
    uChartEast:{value:new T.Vector3()},uChartNorth:{value:new T.Vector3()}};
 }
 begin(up,cell,relight){
  const c=this.next,a=this.active;
  c.cell=cell;this.index=0;this.stage=relight?'shade':'height';
  this.shiftX=this.shiftY=side;
  // Keep the old tangent grid over short moves. Integer offsets give the
  // overlap exactly the same ECEF sample positions, including at a pole.
  const projection=up.dot(a.base);
  if(a.cell===cell&&projection>.9999){
   const col=relight?a.col:Math.round(up.dot(a.x)*R/(cell*projection));
   const row=relight?a.row:Math.round(up.dot(a.y)*R/(cell*projection));
   // Re-anchor periodically, before tangent-plane scale error accumulates.
   if(Math.max(Math.abs(col),Math.abs(row))<=96){
    c.base.copy(a.base);c.x.copy(a.x);c.y.copy(a.y);
    c.col=col;c.row=row;
    c.up.copy(c.base).addScaledVector(c.x,col*cell/R).addScaledVector(c.y,row*cell/R).normalize();
    this.shiftX=col-a.col;this.shiftY=row-a.row;
    if(relight)c.h.set(a.h);
    return;
   }
  }
  c.col=c.row=0;c.base.copy(up);c.up.copy(up);c.x.set(up.z,0,-up.x);
  if(c.x.lengthSq()<1e-8)c.x.set(1,0,0).addScaledVector(up,-up.x);
  c.x.normalize();c.y.crossVectors(c.x,c.up).normalize();
  this.stage='height';
 }
 fill(budgetMs,sun){
  const deadline=performance.now()+budgetMs,c=this.next,p=this.scratch;
  if(this.stage==='height'){
   const dx=this.shiftX,dy=this.shiftY,previous=this.active.h;
   let sampled=0;
   do{
    const i=this.index,x=i%side,y=i/side|0;
    if(y+dy>=0&&y+dy<side&&x+dx>=0&&x+dx<side){
     const end=i+Math.min(side-x,side-x-dx),offset=dy*side+dx;
     for(;this.index<end;this.index++)c.h[this.index]=previous[this.index+offset];
    }else{
     // Only newly exposed strips consume the terrain sampling budget.
     const stop=Math.min(side-x,224-sampled,16,x+dx<0?-dx-x:side);
     for(let k=0;k<stop;k++){
      p.copy(c.base).addScaledVector(c.x,(x+k+c.col-mid)*c.cell/R)
        .addScaledVector(c.y,(y+c.row-mid)*c.cell/R).normalize();
      c.h[this.index++]=Math.max(0,this.height(p));
     }
     sampled+=stop;
    }
   }while(this.index<total&&sampled<224&&performance.now()<deadline);
   if(this.index<total)return;
   this.index=0;this.stage='shade';
  }
  if(!this.index||c.sun.distanceToSquared(sun)>.0001){c.sun.copy(sun);this.index=0;}
  const limit=Math.min(total,this.index+side*18);
  do{
   this.shadeRow(c,this.index);
   this.index+=side;
  }while(this.index<limit&&performance.now()<deadline);
  if(this.index<total)return;
  this.next=this.active;this.active=c;
  this.texture.image.data=c.pixels;this.texture.needsUpdate=true;
  this.stage='idle';this.next.cell=0;this.published++;
  this.uniforms.uChartEast.value.copy(c.x).multiplyScalar(1/c.cell);
  this.uniforms.uChartNorth.value.copy(c.y).multiplyScalar(1/c.cell);
 }
 shadeRow(c,row){
  const h=c.h,d=c.pixels,s=c.sun.dot(c.up),y=row/side;
  const inv=1/Math.sqrt(Math.max(1e-9,1-s*s));
  const dx=(c.sun.dot(c.x)-s*c.up.dot(c.x))*inv,dy=(c.sun.dot(c.y)-s*c.up.dot(c.y))*inv;
  const cast=s>-.014&&s<.93,slope=Math.max(0,s)*inv;
  for(let x=0;x<side;x++){
   const i=row+x,z=h[i],height=Math.min(65535,Math.round(4*z));
   let hollow=0,blocked=0;
   if(x>=3&&x<side-3&&y>=3&&y<side-3){
    const ring=h[i-3]+h[i+3]+h[i-3*side]+h[i+3*side];
    const near=h[i-1]+h[i+1]+h[i-side]+h[i+side];
    hollow=clamp((ring-4*z+.86*(near-4*z))/(c.cell*1.82));
   }
   if(cast)for(let k=0,t=1.05;k<11;k++,t=1.37*t+.31){
    const a=x+dx*t,b=y+dy*t;
    const edge=Math.min(a,b,side-1-a,side-1-b);
    if(edge<=0)break;
    const ix=a|0,iy=b|0,j=ix+iy*side,u=a-ix,v=b-iy;
    const peak=(h[j]*(1-u)+h[j+1]*u)*(1-v)+(h[j+side]*(1-u)+h[j+side+1]*u)*v;
    const dist=c.cell*t,width=11+.021*dist;
    const excess=peak-z-dist*slope-dist*dist/(2*R)-13;
    blocked=Math.max(blocked,smooth(edge/10)*smooth((excess/width+.42)/1.93));
    if(blocked>.999)break;
   }
   d[4*i]=height>>8;d[4*i+1]=height&255;d[4*i+2]=Math.round(255*hollow);
   d[4*i+3]=Math.round(255*blocked*(1-smooth((s-.74)/.19)));
  }
 }
 update(up,alt,budgetMs=.58,sun=this.defaultSun){
  const u=this.uniforms.uHorizon.value;
  if(alt>14500||alt< -80){u.w=this.strength=0;return;}
  const a=this.active,b=this.next;
  const drift=c=>c.cell?c.up.distanceTo(up)*R/c.cell:Infinity;
  const resized=c=>c.cell===113?alt>2000:alt<1350;
  if(this.stage!=='idle'&&(drift(b)>29||resized(b)))this.stage='idle';
  if(this.stage==='idle'){
   if(drift(a)>18||resized(a))this.begin(up,alt<1650?113:244,false);
   else if(a.sun.distanceToSquared(sun)>.000035)this.begin(a.up,a.cell,true);
  }
  if(this.stage!=='idle')this.fill(budgetMs,sun);
  const c=this.active;
  if(!c.cell){u.w=0;return;}
  const stale=c.sun.distanceToSquared(sun)>.0004;
  this.strength=stale?0:Math.min(1,this.strength+.055);
  const fade=clamp((14500-alt)/5800)*clamp((45-drift(c))/16);
  u.set(c.up.x,c.up.y,c.up.z,fade*this.strength);
 }
 dispose(){this.texture.dispose();}
}
// One filtered lookup. The horizon search runs once per chart/solar update.
export const TERRAIN_HORIZON_GLSL=`
 uniform sampler2D uReliefMap;
 uniform vec4 uHorizon;
 uniform vec3 uChartEast,uChartNorth;
 varying vec2 vTerrainLight;
 vec2 terrainLight(vec3 radial){
  if(uHorizon.w<=.001)return vec2(1.);
  vec3 d=(radial-uHorizon.xyz)*6371000.;
  vec2 pos=vec2(dot(d,uChartEast),dot(d,uChartNorth));
  float edge=max(abs(pos.x),abs(pos.y));
  if(edge>54.||dot(radial,uHorizon.xyz)<.999)return vec2(1.);
  float cover=uHorizon.w*(1.-smoothstep(33.,54.,edge));
  vec2 mask=texture2D(uReliefMap,.5+pos/${side}.).ab;
  return vec2(1.)-cover*mask*vec2(.94,.46);
 }`;

