// Clip either row-major grid from below the waves. The normals, reef and
// fish still use every seabed sample, independent of the current camera.
import {Box3,DynamicDrawUsage,Vector3} from './vendor/three.module.min.js';
import {ViewFrustum} from './view-frustum.js';

const tileSize=3,travel=1.5,turn=.045;
export class BedVisibility{
 constructor(geometry){
  this.geometry=geometry;
  geometry.index.setUsage(DynamicDrawUsage);
  geometry.setDrawRange(0,geometry.index.count);
  this.drawn=geometry.index.count/3;
  this.frame=new ViewFrustum();
  this.planes=this.frame.planes.map(p=>p.clone());
  this.eye=new Vector3();
  this.tiles=[];
 }
 rebuild(){
  const g=this.geometry,p=g.attributes.position,n=Math.sqrt(p.count),cells=n-1;
  // Defer the backup and tile bounds until the first dive.
  if(!this.full){
   this.full=g.index.array.slice();
   for(let z=0;z<cells;z+=tileSize)for(let x=0;x<cells;x+=tileSize){
    this.tiles.push({x,z,endX:Math.min(x+tileSize,cells),endZ:Math.min(z+tileSize,cells),
     box:new Box3(),centre:new Vector3(),visible:true});
   }
  }
  for(const t of this.tiles){
   // Both grids increase monotonically in X and Z. Only the heights
   // can have extrema inside a tile.
   const a=t.z*n+t.x,b=t.endZ*n+t.endX;
   let lo=p.getY(a),hi=lo;
   for(let z=t.z;z<=t.endZ;z++)for(let x=t.x;x<=t.endX;x++){
    const y=p.getY(z*n+x);lo=Math.min(lo,y);hi=Math.max(hi,y);
   }
   t.box.min.set(p.getX(a),lo,p.getZ(a));t.box.max.set(p.getX(b),hi,p.getZ(b));
   t.box.getCenter(t.centre);
   t.radius=t.centre.distanceTo(t.box.max);
  }
  this.fresh=false;
 }
 // computeVertexNormals() reads the entire index, ignoring drawRange.
 restore(){
  this.fresh=false;
  const g=this.geometry,index=g.index;
  if(this.drawn*3!==index.count){
   index.array.set(this.full);
   index.clearUpdateRanges();index.needsUpdate=true;
   g.setDrawRange(0,index.count);
   for(const tile of this.tiles)tile.visible=true;
   this.drawn=index.count/3;
  }
  return this.drawn;
 }
 show(view,orientation,eye,displacement=0){
  if(!this.full||!eye||!this.frame.set(view,orientation))return this.restore();
  const planes=this.frame.planes;
  if(this.fresh&&displacement<=this.bound&&this.eye.distanceToSquared(eye)<travel**2&&
    planes.every((p,i)=>p.distanceToSquared(this.planes[i])<turn**2))return this.drawn;
  // The wave ceiling moves along local Y. Quantize the sum of its
  // amplitudes upwards so small changes need no new index upload.
  this.bound=Math.ceil(displacement*2)/2;
  this.fresh=true;this.eye.copy(eye);
  for(let i=0;i<4;i++)this.planes[i].copy(planes[i]);
  let changed=false;
  for(const t of this.tiles){
   // A unit plane normal can move by 'turn' before the next test. Bound
   // its dot-product error at every point, including the farthest corner.
   const guard=travel+turn*(eye.distanceTo(t.centre)+t.radius)+this.bound+.01;
   const visible=this.frame.intersects(t.box,-eye.x,-eye.y,-eye.z,guard);
   if(t.visible!==visible){t.visible=visible;changed=true;}
  }
  if(!changed)return this.drawn;

  // Copy by grid row, never by tile, to retain primitive order and winding.
  const g=this.geometry,index=g.index,cells=Math.sqrt(g.attributes.position.count)-1;
  const columns=Math.ceil(cells/tileSize);
  let count=0;
  for(let z=0;z<cells;z++){
   const row=Math.floor(z/tileSize)*columns;
   for(let j=row;j<row+columns;j++){
    const t=this.tiles[j];
    if(!t.visible)continue;
    const end=(z*cells+t.endX)*6;
    for(let i=(z*cells+t.x)*6;i<end;i++)index.array[count++]=this.full[i];
   }
  }
  g.setDrawRange(0,count);
  if(count){
   index.clearUpdateRanges();index.addUpdateRange(0,count);index.needsUpdate=true;
  }
  return this.drawn=count/3;
 }
}
