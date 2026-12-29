// Compare the packed angular texture to independent segment integration
// in three Cartesian dimensions. No browser or GL emulation required.
import assert from 'node:assert/strict';
import {RadiationDisplay} from '../radiation-display.js';
import {DataUtils,Vector3,Color,Scene,Texture} from '../vendor/three.module.min.js';
import {LIGHT_PLANET_RADIUS_M as R,writeSolarTransmission,solarDiskVisibility} from '../natural-light.js';
import {DayColumns} from '../day-columns.js';
const columns=new DayColumns(),tex=columns.texture;
const {width:w,height:h,data}=tex.image;
const rows=(h-1)/2;
assert(tex.isDataTexture&&!tex.generateMipmaps&&data instanceof Uint16Array);
const sample=(up,mu,row,channel)=>{
 const x=Math.sqrt(up)*(w-1),y=row===0?0:row+(1+mu)*.5*(rows-1);
 const x0=Math.floor(x),x1=Math.min(x0+1,w-1);
 const y0=Math.floor(y),y1=Math.min(y0+1,h-1);
 const at=(i,j)=>DataUtils.fromHalfFloat(data[(i+j*w)*4+channel]);
 const line=j=>at(x0,j)+(at(x1,j)-at(x0,j))*(x-x0);
 return line(y0)+(line(y1)-line(y0))*(y-y0);
};
function integral(height,sun,dir,count){
 const origin=new Vector3(0,1+height/R,0),b=origin.dot(dir);
 const length=Math.sqrt(b*b+1.015**2-origin.lengthSq())-b;
 const view=[1,1,1],ray=[0,0,0],mist=[0,0,0],p=new Vector3(),color=new Color();
 const edge=i=>length*(.06*i/count+.94*(i/count)**2);
 for(let k=0;k<count;k++){
  const start=edge(k),end=edge(k+1);
  p.copy(origin).addScaledVector(dir,(start+end)/2);
  const z=(p.length()-1)*R,mu=sun.dot(p.normalize());
  assert.equal(solarDiskVisibility(mu,z),1);
  const source=writeSolarTransmission(color,mu,z).toArray();
  for(let c=0;c<3;c++){
   const path=H=>Math.exp(-z/(R*H))*(end-start)/H;
   const a=path(.00129)*[.065,.147,.306][c],d=path(.000258)*[.027,.029,.032][c];
   const trans=Math.exp(-a-d),energy=view[c]*(1-trans)*source[c]/Math.max(1e-6,a+d);
   ray[c]+=energy*a;mist[c]+=energy*d;view[c]*=trans;
  }
 }
 return [view,ray,mist];
}
let worstT=0,worstR=0,worstM=0,n=0;
for(const height of [0,2.37,79.9,1340.2,5916.6,13999.81]){
 for(const solar of [.23,.2655,.49994,.865,1]){
  const sun=new Vector3(Math.sqrt(1-solar*solar),solar,0);
  for(const count of [4,6,8]){
   assert(columns.update(height/R,solar,count));
   const v=tex.version;
   assert(columns.update(height/R,solar,count));
   assert.equal(v,tex.version,'stationary view did not reuse columns');
   for(let i=0;i<=57;i++){
    const up=(i/57)**2,f=Math.sqrt(1-up*up);
    for(const az of [0,1.145,2.39,Math.PI]){
     const dir=new Vector3(f*Math.cos(az),up,f*Math.sin(az)),mu=sun.dot(dir);
     const [T,ray,mist]=integral(height,sun,dir,count);
     for(let c=0;c<3;c++){
      worstT=Math.max(worstT,Math.abs(T[c]-sample(up,mu,0,c)));
      worstR=Math.max(worstR,Math.abs(ray[c]-sample(up,mu,1,c)));
      worstM=Math.max(worstM,Math.abs(mist[c]-sample(up,mu,rows+1,c)));
     }
     n++;
    }
   }
  }
 }
}
const prev=tex.version;
for(const [alt,solar] of [[-1,.9],[14000,1],[15000,1],[76000,.25],[0,.2299],[12,-.41]]){
 assert.equal(columns.update(alt/R,solar,8),false);
}
assert.equal(tex.version,prev);
let disposed=false;tex.addEventListener('dispose',()=>{disposed=true});columns.dispose();assert(disposed);
console.log({n,worstT,worstR,worstM,bytes:data.byteLength});
assert(worstT<.002&&worstR<.002&&worstM<.002);

// Transferred only after successful scene attachment. Never dispose the
// borrowed cloud tile, even if a scene observer throws halfway through add.
for(const reject of [true,false]){
 const scene=new Scene(),cloud=new Texture(),owner=new RadiationDisplay(scene,new Vector3(1,0,0));
 let retired=0,borrowed=0;
 cloud.addEventListener('dispose',()=>borrowed++);
 scene.addEventListener('childadded',({child})=>{
  const tex=child.material.uniforms.uDayColumns.value;
  tex.addEventListener('dispose',()=>retired++);
  if(reject)throw Error('attachment interrupted');
 });
 if(reject)assert.throws(()=>owner.attachSky(cloud),/attachment interrupted/);
 else{
  const u=owner.attachSky(cloud).material.uniforms;
  const sky=u.uDayColumns.value;
  u.uDayColumns.value=cloud;
  assert.throws(()=>owner.setVisible(false),/binding changed/);
  u.uDayColumns.value=sky;
 }
 owner.dispose();owner.dispose();
 assert.equal(scene.children.length,0);
 assert.equal(retired,1);assert.equal(borrowed,0);
 cloud.dispose();
}
