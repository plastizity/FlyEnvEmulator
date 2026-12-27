// No imports of a particular Three.js build. Coordinates are local metres, nose -Z.
export const tau=2*Math.PI, lerp=(a,b,t)=>a+(b-a)*t;
export const ring=(n,fn)=>Array.from({length:n},(_,i)=>fn(i*tau/n,i));
export const seq=(n,fn)=>Array.from({length:n+1},(_,i)=>fn(i/n,i));
export const sp=(x,k)=>Math.sign(x)*Math.pow(Math.abs(x),k);
export const between=(a,b,t)=>a.map((x,j)=>lerp(x,b[j],t));

// Monotone cubic Hermite sections. Preserve extrema at authored stations.
export function fair(rows,count=3) {
 const result=[];
 const slope=(i,j)=>(rows[i+1][j]-rows[i][j])/(rows[i+1][0]-rows[i][0]);
 const tangent=(i,j)=>{
  if(!i)return slope(0,j);
  if(i===rows.length-1)return slope(i-1,j);
  const l=slope(i-1,j),r=slope(i,j);
  return l*r>0?2*l*r/(l+r):0;
 };
 rows.slice(1).forEach((b,i)=>{
  const a=rows[i],h=b[0]-a[0];
  for(let n=0;n<count;n++){
   const t=n/count,u=1-t;
   result.push(a.map((v,j)=>j===0?lerp(v,b[j],t):
    lerp(v,b[j],t*t*(3-2*t))+h*u*t*(u*tangent(i,j)-t*tangent(i+1,j))));
  }
 });
 result.push(rows.at(-1));return result;
}
export function sample(rows,x) {
 let j=1;while(j<rows.length-1&&rows[j][0]<x)j++;
 const a=rows[j-1],b=rows[j];
 return between(a,b,Math.min(1,Math.max(0,(x-a[0])/(b[0]-a[0]))));
}

export function workshop(T,id,definitions){
 const root=new T.Group();root.name=id;
 const palette={},tints=new Map(),movements=[],ports=[];
 const color=h=>{if(!tints.has(h))tints.set(h,new T.Color(h));return tints.get(h)};
 for(const [name,[hex,roughness,metalness,params]] of Object.entries(definitions)){
   palette[name]=new T.MeshStandardMaterial({name,color:hex,roughness,metalness,vertexColors:true,...params});
 }
 function group(parent,name,at=[0,0,0]){
   const g=new T.Group();g.name=name;parent.add(g);g.position.fromArray(at);return g;
 }
 const fixed=group(root,'Static'),dynamic=group(root,'Movable'),markers=group(root,'Attachments');
 function socket(name,p,dir=[0,0,-1],parent=markers){
  const s=group(parent,name,p);
  s.quaternion.setFromUnitVectors(new T.Vector3(0,0,-1),new T.Vector3(...dir).normalize());
  s.userData.socket=true;ports.push(name);return s;
 }
 function pivot(name,p,axis,limit=null,parent=dynamic) {
  const g=group(parent,name,p);g.userData.joint={axis,limit};movements.push(g);return g;
 }
 // Each solid is an ordered family of closed section curves. A closed
 // path makes a toroidal sweep. Otherwise, cap both end rings independently.
 function shell(parent,name,mat,rings,paint='#ffffff',loop=false){
  const n=rings[0].length,m=rings.length,pts=rings.flat(),tri=[];
  const face=(a,b,c,t,tag=0)=>tri.push([a,b,c,t,tag]);
  for(let k=0;k<(loop?m:m-1);k++)for(let j=0;j<n;j++){
    const i=k*n+j,h=k*n+(j+1)%n,v=((k+1)%m)*n+j,l=((k+1)%m)*n+(j+1)%n;
    const tint=typeof paint==='function'?paint(k,j):paint;
    face(i,h,v,tint);face(v,h,l,tint);
  }
  if(!loop)for(const k of [0,m-1]){
   const o=k*n,center=pts.length;
   pts.push([0,1,2].map(d=>rings[k].reduce((s,p)=>s+p[d],0)/n));
   for(let j=0;j<n;j++){
    const a=o+j,b=o+(j+1)%n,t=typeof paint==='function'?paint(k?m-2:0,j):paint;
    face(center,k?a:b,k?b:a,t,k?1:2);
   }
  }
  // Derive global orientation, then average normals per smoothing island.
  let volume=0;
  const A=new T.Vector3(),B=new T.Vector3(),C=new T.Vector3();
  for(const [a,b,c] of tri)volume+=A.fromArray(pts[a]).dot(B.fromArray(pts[b]).cross(C.fromArray(pts[c])));
  if(volume<0)for(const t of tri)[t[1],t[2]]=[t[2],t[1]];
  const sums=new Map(),N=new T.Vector3();
  for(const [a,b,c,,s] of tri){
   A.fromArray(pts[a]);B.fromArray(pts[b]).sub(A);C.fromArray(pts[c]).sub(A);
   N.crossVectors(B,C).normalize();
   for(const i of [a,b,c]){
    const key=i*3+s;
    if(!sums.has(key))sums.set(key,N.clone());else sums.get(key).add(N);
   }
  }
  // Split at colour boundaries without inventing a hard lighting seam.
  const p=[],norm=[],rgb=[],index=[],byKey=new Map();
  for(const [a,b,c,t,s] of tri)for(const i of [a,b,c]){
   const key=(3*i+s)+'/'+t;
   if(!byKey.has(key)){
    byKey.set(key,p.length/3);p.push(...pts[i]);
    norm.push(...sums.get(3*i+s).normalize().toArray());rgb.push(...color(t).toArray());
   }
   index.push(byKey.get(key));
  }
  const geo=new T.BufferGeometry();
  for(const [key,arr] of [['position',p],['normal',norm],['color',rgb]])geo.setAttribute(key,new T.BufferAttribute(new Float32Array(arr),3));
  geo.setIndex(index);geo.computeBoundingSphere();geo.computeBoundingBox();geo.name=name;
  if(!palette[mat])throw Error(name+' has no material '+mat);
  const mesh=new T.Mesh(geo,palette[mat]);mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;
  parent.add(mesh);return mesh;
 }
 function axial(parent,name,mat,rows,n=32,tint='#ffffff',axis='z',power=1,loop=false){
  return shell(parent,name,mat,rows.map(([u,w,h=w,x=0,y=0])=>ring(n,a=>{
    const A=x+w*sp(Math.cos(a),power),B=y+h*sp(Math.sin(a),power);
    return axis==='y'?[A,u,B]:axis==='x'?[u,A,B]:[A,B,u];
  })),tint,loop);
 }
 function rod(parent,name,mat,a,b,r,tint='#ffffff',n=8,r2=r){
  const d=new T.Vector3(...b).sub(new T.Vector3(...a)).normalize();
  const i=d.clone().cross(new T.Vector3(...(Math.abs(d.y)<.9?[0,1,0]:[1,0,0]))).normalize(),j=d.clone().cross(i);
  return shell(parent,name,mat,[a,b].map((p,k)=>ring(n,w=>new T.Vector3(...p)
   .addScaledVector(i,Math.cos(w)*(k?r2:r)).addScaledVector(j,Math.sin(w)*(k?r2:r)).toArray())),tint);
 }
 function hoop(parent,name,mat,axis,center,r,t,tint='#ffffff',n=32){
  return axial(parent,name,mat,ring(8,q=>[center+t*Math.sin(q),r+t*Math.cos(q)]),n,tint,axis,1,true);
 }
 function finish(info){
  root.userData={...info,id,units:'m',axes:{forward:'-Z',right:'+X',up:'+Y'},sockets:ports,
    joints:movements.map(g=>({name:g.name,...g.userData.joint}))};
  const joints=new Map(movements.map(g=>[g.name,g]));
  const pose=values=>{for(const [k,x] of Object.entries(values)){
    const g=joints.get(k);if(!g||!Number.isFinite(x))throw new RangeError('Unknown joint or invalid angle: '+k);
    const {axis,limit}=g.userData.joint;
    g.rotation[axis]=limit?Math.max(-limit,Math.min(limit,x)):x;
  }};
  const reset=()=>movements.forEach(g=>g.rotation.set(0,0,0));
  const dispose=()=>{root.traverse(o=>{if(o.isMesh)o.geometry.dispose()});Object.values(palette).forEach(m=>m.dispose())};
  Object.defineProperty(root,'vehicle',{value:{pose,reset,dispose,materials:palette,attachment:n=>ports.includes(n)?root.getObjectByName(n):null}});
  root.updateMatrixWorld(true);return root;
 }
 return {fixed,dynamic,group,pivot,socket,shell,axial,rod,hoop,finish};
}
