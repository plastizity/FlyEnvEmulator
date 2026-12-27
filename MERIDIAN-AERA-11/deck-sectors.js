// The vertex shaders displace both skins along each radial. Enclose both
// endpoints of every possible displacement, including the angular seam.
// Low and high decks share an index buffer and therefore a joint envelope.
import {Box3,DynamicDrawUsage,Vector3} from './vendor/three.module.min.js';
const R=6371000;
export class DeckSectors {
  constructor(geometry,minM,maxM){
    const {ringEnd,sides}=geometry.userData;
    const position=geometry.attributes.position;
    this.geometry=geometry;
    this.source=geometry.index.array.slice();
    geometry.index.setUsage(DynamicDrawUsage);
    this.sectors=[];
    this.starts=[];
    this.first=-1;
    const direction=new Vector3(),point=new Vector3();
    // Index pairs are already sorted from the outermost ring inward.
    for(let j=ringEnd.length-1;j>=0;j--){
      this.starts[j]=this.sectors.length;
      const stride=(j===0?6:12)*4;
      for(let k=0;k<sides;k+=4){
        const start=this.source.length-ringEnd[j]+k/4*stride,end=start+stride;
        const box=new Box3();
        for(let i=start;i<end;i++){
          direction.fromBufferAttribute(position,this.source[i]).normalize();
          box.expandByPoint(point.copy(direction).multiplyScalar(R+minM));
          box.expandByPoint(point.copy(direction).multiplyScalar(R+maxM));
        }
        this.sectors.push({start,end,box,visible:false});
      }
    }
  }
  select(ring,radius,frustum){
    const g=this.geometry,idx=g.index;
    if(!frustum){
      if(this.first!==-1){
        idx.array.set(this.source);idx.clearUpdateRanges();idx.needsUpdate=true;
        this.first=-1;
      }
      const count=g.userData.ringEnd[ring];
      g.setDrawRange(idx.count-count,count);
      return;
    }
    const first=this.starts[ring];
    let dirty=first!==this.first;
    this.first=first;
    for(let i=first;i<this.sectors.length;i++){
      const s=this.sectors[i];
      // In the rotated cap frame the eye is on +Y. Pad for GPU roundoff
      // from the shader's normalized ECEF vectors and quaternion rotation.
      const visible=frustum.intersects(s.box,0,-radius,0,32);
      if(visible!==s.visible){s.visible=visible;dirty=true;}
    }
    if(!dirty)return;
    // Compact complete top/base pairs in their original transparent order.
    // No additional draw calls, no buffer growth, no uploads for a still cut.
    let n=0;
    for(let i=first;i<this.sectors.length;i++){
      const s=this.sectors[i];
      if(s.visible)for(let j=s.start;j<s.end;j++)idx.array[n++]=this.source[j];
    }
    g.setDrawRange(0,n);
    idx.clearUpdateRanges();
    if(n){idx.addUpdateRange(0,n);idx.needsUpdate=true;}
  }
}
