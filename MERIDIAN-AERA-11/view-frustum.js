// Four side planes through the eye. Stay in metres relative to the eye to
// avoid subtracting large Float32 clip coordinates near a planetary surface.
import {Quaternion,Vector3} from './vendor/three.module.min.js';

export class ViewFrustum {
  constructor(){
    this.planes=Array.from({length:4},()=>new Vector3());
    this.forward=new Vector3();
    this.inverse=new Quaternion();
  }
  set(view,rotation){
    const p=view?.projection;
    if(!view?.forward||!view.right||!view.up||!p||p[11]!==-1||p[15]!==0||
       p[1]||p[4]||p[8]||p[9]||p[12]||p[13]||!(p[0]>0&&p[5]>0))return false;
    const f=this.forward.fromArray(view.forward);
    if(rotation)this.inverse.copy(rotation).invert();
    for(let i=0;i<4;i++){
      const n=this.planes[i].fromArray(i<2?view.right:view.up);
      n.multiplyScalar((i%2?-1:1)*p[i<2?0:5]).add(f).normalize();
      if(rotation)n.applyQuaternion(this.inverse);
    }
    return true;
  }
  // For each plane only the corner furthest inside can prove exclusion.
  intersects(box,x,y,z,guard){
    const a=box.min,b=box.max;
    for(let i=0;i<4;i++){
      const n=this.planes[i];
      if(n.x*(x+(n.x>0?b.x:a.x))+n.y*(y+(n.y>0?b.y:a.y))+
         n.z*(z+(n.z>0?b.z:a.z)) < -guard)return false;
    }
    return true;
  }
}
