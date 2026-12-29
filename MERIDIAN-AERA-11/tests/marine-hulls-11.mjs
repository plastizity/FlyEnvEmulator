// Intersect the authored surfaces directly, including submerged fittings.
// No changes to a vessel's camera, physics or waterline enter the test.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {lun} from '../lun.js';
import {facetedShip} from '../faceted-ships.js';
import {VehicleLOD} from '../vehicle-lod.js';

const vector=()=>new T.Vector3(),ray=new T.Raycaster(),hits=[];
function blades(mesh,x,y,z,r,direction,depth){
 // A ring between the boss and lip must alternate between vanes and
 // open gaps. Stop before the backing disc, shaft or stern rudder.
 ray.ray.direction.set(0,0,direction);
 ray.far=depth;
 const occupied=[];
 for(let i=0;i<180;i++){
  const a=2*Math.PI*i/180;
  ray.ray.origin.set(x+r*Math.cos(a),y+r*Math.sin(a),z);
  hits.length=0;
  ray.intersectObject(mesh,false,hits);
  occupied.push(hits.length>0);
 }
 return occupied.filter((v,i)=>v&&!occupied[(i+occupied.length-1)%occupied.length]).length;
}

function screwClearance(plane,x,y,z,r){
 // A sphere enclosing both faces of every blade also encloses their
 // swept volume, including all angles between the five modeled tips.
 const hub=new T.Vector3(x,y,z),point=vector(),face=new T.Triangle();
 const trim=plane.getObjectByName(plane.name+' trim').geometry.attributes.position;
 let radius=0;
 for(let i=0;i<trim.count;i++){
  point.fromBufferAttribute(trim,i);
  if(Math.abs(point.z-z)<.45*r&&Math.abs(point.x-x)<1.1*r&&point.y<0)
   radius=Math.max(radius,point.distanceTo(hub));
 }
 assert(radius>=r);
 const hull=plane.getObjectByName(plane.name+' plate').geometry,ix=hull.index.array;
 for(let i=0;i<ix.length;i+=3){
  face.setFromAttributeAndIndices(hull.attributes.position,ix[i],ix[i+1],ix[i+2]);
  face.closestPointToPoint(hub,point);
  assert(point.distanceTo(hub)>radius+.05,'screw sweep too close to shell');
 }
}

for(const [id,length,beam,keel,limit] of [
 ['lun',44.986,27.366,-1.3,20000],['seashadow',36,16.2,-1.954,4600],['zumwalt',100,13.2,-2.69,4900]
]){
 const {plane,camera}=id==='lun'?lun():facetedShip(id);
 plane.updateMatrixWorld(true);
 const box=new T.Box3().setFromObject(plane,true),extent=box.getSize(vector());
 assert(Math.abs(extent.z-length)<.001&&Math.abs(extent.x-beam)<.001&&Math.abs(box.min.y-keel)<.001);
 assert(plane.userData.noAircraftAirflow&&plane.userData.vehicleId===id);
 assert(camera.chase[2]>box.max.z);
 assert.equal(plane.children.length,3);
 const a=vector(),b=vector(),c=vector();
 for(const mesh of plane.children){
  const g=mesh.geometry,i=g.index.array,{position:p,normal:n,color}=g.attributes;
  assert.equal(p.count,n.count);assert.equal(p.count,color.count);
  assert.equal(new Set(i).size,p.count,'unused vertices');
  assert(color.array.every(v=>v>=0&&v<=1));
  for(let k=0;k<p.count;k++)assert(Math.abs(a.fromBufferAttribute(n,k).length()-1)<.001);
  for(let k=0;k<i.length;k+=3){
   a.fromBufferAttribute(p,i[k]);b.fromBufferAttribute(p,i[k+1]);c.fromBufferAttribute(p,i[k+2]);
   assert(b.sub(a).cross(c.sub(a)).lengthSq()>1e-16,id+' collapsed triangle');
  }
 }
 for(const side of [-1,1]){
  if(id==='lun'){
   const inlet=plane.getObjectByName('Lun alloy');
   for(let i=0;i<4;i++){
    assert.equal(blades(inlet,side*(2.765+1.382*i),3.608+.162*i,-14.77+.241*i,.32,1,.44),12);
   }
  }else{
   const stern=plane.getObjectByName(plane.name+' trim');
   const [x,y,z,r]=id==='seashadow'?[7.38,-1.012,17.42,.59]:[2.91,-1.89,47,.735];
   assert.equal(blades(stern,x*side,y,z+.24*r,.68*r,-1,.48*r),5);
    if(id==='zumwalt')screwClearance(plane,x*side,y,z,r);
  }
 }
 const lod=new VehicleLOD(plane),cam=new T.PerspectiveCamera(65,16/9,.1,1e5);
 const counts=[lod.stats.triangles],native=plane.children.map(m=>m.geometry);
 lod.prepare('low');
 for(const [distance,level] of [[5,'medium'],[35,'low']]){
  cam.position.z=distance*length;
  assert.equal(lod.update(cam,720),level);
  counts.push(lod.stats.triangles);
 }
 assert(counts[0]<=limit&&counts[1]<=counts[0]&&counts[2]<counts[0]*.8);
 lod.dispose();
 for(const [i,m] of plane.children.entries()){
  assert.equal(m.geometry,native[i]);m.geometry.dispose();m.material.dispose();
 }
 console.log(id,'PASS exterior, vanes, waterline and LOD',counts);
}
