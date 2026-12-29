// Transform the open lower rings across a real patch. Compare the height
// lookup under each tapered vertex to the indexed triangles it overlaps.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {MarineDisplay} from '../marine-environment.js';
import {R} from '../terrain.js';
import {findReefDive} from '../ocean-floor.js';

const {unit}=findReefDive(),pos=unit.clone().multiplyScalar(R-12);
const state={pos,q:new T.Quaternion(),profile:{id:'sub'}};
const display=new MarineDisplay(new T.Scene(),{setVesselDisplay(){},clearVesselDisplay(){}},unit);
const {reef}=display,g=display.bottom.geometry,p=g.attributes.position;
const n=Math.sqrt(p.count),step=display.stats.seabedStep;
const origin=new T.Vector3(),up=origin.clone(),side=up.clone(),fwd=up.clone(),v=up.clone(),q=up.clone();
const tri=new T.Triangle(),surfacePoint=new T.Vector3();
let tested=0,corrected=0,gap=0;
function check(offset){
 const eye=pos.clone().addScaledVector(display._east,offset);
 display._patch(eye,pos,state,false);
 const grid=reef.heights.value,{data,width,height}=grid.image;
 assert(grid.isDataTexture&&grid.format===T.RedFormat&&grid.type===T.FloatType);
 assert.equal(width,n);assert.equal(height,n);
 for(let i=0;i<p.count;i++)assert.equal(data[i],p.getY(i));
 const metric=reef.metric.value;
 for(const [kind,b] of Object.entries(reef.batches)){
  const {mesh,rows}=b,geo=mesh.geometry,{position,apron}=geo.attributes;
  assert.equal(mesh.material.uniforms.uBedHeight.value,grid);
  assert.equal(apron.count,position.count);
  const rim=[];
  for(let i=0;i<apron.count;i++)if(apron.getX(i)){
   assert(position.getY(i)<0,'growing tip marked as a skirt');
   rim.push(i);
  }
  assert(rim.length>0&&rim.length<position.count);
  for(let j=0;j<b.count;j++){
   const k=10*j,angle=rows[k+7],tone=rows[k+8],t=tone-.5;
   origin.fromArray(rows,k);up.set(0,1,0).lerp(q.fromArray(rows,k+3),.65).normalize();
   fwd.set(Math.cos(angle),0,Math.sin(angle));
   side.crossVectors(fwd,up).normalize();fwd.crossVectors(up,side);
   for(const i of rim){
    const y=position.getY(i);
    v.fromBufferAttribute(position,i);
    if(kind==='rock')v.set(v.x*(.73+.37*tone)+y*t*.56,y*(.78+.36*tone),v.z*(1.09-.31*tone));
    else if(kind!=='grass')v.set(v.x*(1+.18*t)+y*t*.28,y*(1-.22*t),v.z*(1-.28*t));
    for(const fade of [.2,.7,1]){
     const size=fade*rows[k+6];
     q.copy(origin).addScaledVector(fwd,size*v.x).addScaledVector(up,size*v.y).addScaledVector(side,size*v.z);
     const x=q.x*metric.x+metric.y,z=q.z*metric.x+metric.y;
     let u=x%1,w=z%1,a=Math.floor(x)+n*Math.floor(z),s=1;
     if(u+w>1){a+=n+1;s=-1;u=1-u;w=1-w;}
     const h=data[a]+(data[a+s]-data[a])*u+(data[a+s*n]-data[a])*w;
     const gx=q.x/step+(n-1)*.5,gz=q.z/step+(n-1)*.5;
     const idx=6*(Math.floor(gx)+(n-1)*Math.floor(gz))+(gx%1+gz%1>1?3:0);
     tri.a.fromBufferAttribute(p,g.index.getX(idx));
     tri.b.fromBufferAttribute(p,g.index.getX(idx+1));
     tri.c.fromBufferAttribute(p,g.index.getX(idx+2));
     if(q.y>h){corrected++;gap=Math.max(gap,q.y-h);}
     const fitted=Math.min(q.y,h-.075*size);
     assert(fitted===q.y||fitted>=origin.y-b.drop[j]-1e-5);
     q.y=h;
     assert(tri.closestPointToPoint(q,surfacePoint).distanceTo(q)<1e-7);
     tested++;
    }
   }
  }
 }
 return grid;
}
const tex=check(0),version=tex.version;
assert.equal(check(15),tex);assert.equal(tex.version,version+1);
assert(tested>1000&&corrected>0&&gap>.02,'no descending edge exercised');
let disposed=0;tex.addEventListener('dispose',()=>disposed++);display.dispose();assert.equal(disposed,1);
console.log('PASS lower reef rings, triangle heights and taper bounds',{tested,corrected,gap});
