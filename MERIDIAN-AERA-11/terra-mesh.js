// Terrain sampling shared by synchronous, incremental and background execution.
// Workers stop at typed arrays. Only the display owner constructs geometry.
import * as T from './vendor/three.module.min.js';
import {R,elevation,habitat,sampleSurfaceFeatures,terrainRenderKernel} from './terrain.js';
const {shelf,relief,palette,coastCore,provinceRefinement,shorelineMaskPerKm:CS}=terrainRenderKernel;
const meshFeatureSample={};
const rgb=new Float64Array(3);

// Outward-handed cube faces; adjacent face edges map to identical unit directions.
const faceAxes = [
 [1,0,0, 0,0,-1, 0,1,0],[-1,0,0, 0,0,1, 0,1,0],
 [0,1,0, 1,0,0, 0,0,-1],[0,-1,0, 1,0,0, 0,0,1],
 [0,0,1, 1,0,0, 0,1,0],[0,0,-1, -1,0,0, 0,1,0]];
function dir(face,u,v,ret){
  const a=faceAxes[face];
  const x=a[0]+u*a[3]+v*a[6],y=a[1]+u*a[4]+v*a[7],z=a[2]+u*a[5]+v*a[8],l=1/Math.sqrt(x*x+y*y+z*z);
  return ret.set(x*l,y*l,z*l);
}

const N=16, TILE=(N+1)*(N+1);
const rim=[];
for(let i=0;i<N;i++)rim.push(i);for(let j=0;j<N;j++)rim.push(j*(N+1)+N);
for(let i=N;i>0;i--)rim.push(N*(N+1)+i);for(let j=N;j>0;j--)rim.push(j*(N+1));
const ix=[];for(let j=0;j<N;j++)for(let i=0;i<N;i++){
 const a=j*(N+1)+i,b=a+1,c=a+N+1,d=c+1;if((i+j)%2)ix.push(a,b,c,b,d,c);else ix.push(a,b,d,a,d,c);
}
for(let k=0;k<rim.length;k++){const l=(k+1)%rim.length;ix.push(rim[k],TILE+k,rim[l],rim[l],TILE+k,TILE+l);}
const topology=new Uint16Array(ix);
const dn=new T.Vector3();
// Only reused during one four-sibling subdivision. Coordinates are dyadic:
// every other child sample is exactly a parent vertex. CACHE includes the
// one-sample normal halo. Heights remain Float64; using Float32 parent mesh
// positions here would change near-ground geometry and normals.
const SW=2*N+3;
class SplitSamples {
 constructor(){
  const n=SW*SW;this.ready=new Uint8Array(n);this.h=new Float64Array(n);
  this.biome=new Uint8Array(n*3);this.waters=new Uint8Array(n*4);this.c=new Float64Array(n);this.inland=new Float32Array(n);this.rgb=new Uint8Array(n*3);
 }
 seed(parent){
  this.ready.fill(0);
  const {mask,colors:col,inlandWater,waters,biome,heights:hy}=parent.g?seedFields(parent):parent;
  for(let b=0;b<=N;b++)for(let a=0;a<=N;a++){
    const k=1+2*a+(1+2*b)*SW,t=a+b*(N+1),j=3*k,g=3*t;
    this.ready[k]=2;this.h[k]=hy?hy[t]:0;this.c[k]=mask[t];this.inland[k]=inlandWater[t];
    for(let r=0;r<3;r++)this.biome[3*k+r]=biome[3*t+r];
    for(let r=0;r<4;r++)this.waters[4*k+r]=waters[4*t+r];
    this.rgb[j]=col[g];this.rgb[j+1]=col[g+1];this.rgb[j+2]=col[g+2];
  }
  return this;
 }
}
// One arithmetic implementation. Native requests finish in one .next(); candidates may pause
// only AFTER complete rows, which hold no borrowed module-global scratch across the boundary.
function* buildRows(f,l,i,j,cache,cooperate) {
  const step=2/(2**l), u=-1+step*i,v=-1+step*j;
  const normal=dir(f,u+step*.5,v+step*.5,new T.Vector3());
  const ox=cache?1+(i&1)*N:0,oy=cache?1+(j&1)*N:0,base=ox+SW*oy;
  const height=cache?cache.h[base+(N/2)*(1+SW)]:elevation(normal),center=normal.clone().multiplyScalar(R+height).round();
  // A shared, dyadic world lattice at each LOD keeps independently rebased neighbors
  // bit-identical on a shared edge, including the four tiles meeting at the poles.
  const quant=2**(Math.ceil(Math.log2(step*R))-24);
  const nvert=TILE+rim.length,pos=new Float32Array(nvert*3),rad=new Float32Array(nvert*3),colors=new Uint8Array(nvert*3),mask=new Float32Array(nvert),surfaceMSL=new Float32Array(nvert),inlandWater=new Float32Array(nvert),waters=new Uint8Array(nvert*4),biome=new Uint8Array(nvert*3);
  // This conservative angular bound is independent of face and covers a bulging relief surface.
  const measure=step*R/Math.sqrt(1+(u+.5*step)**2+(v+.5*step)**2);
  const stride=measure/N,skirt=Math.min(7200,Math.max(10,stride*.82))+stride*stride/(1.6*R);
  let heights=null,hasLand=false,minimumShelf=Infinity,maximumShelf=-Infinity;
  for(let b=0;b<=N;b++){for(let a=0;a<=N;a++) {
    const t=b*(N+1)+a,k=t*3,idx=base+b*SW+a,ci=3*idx;
    dir(f,u+step*a/N,v+step*b/N,dn);
    const {x,y,z}=dn;
    const state=cache?cache.ready[idx]:0;
    const c=state?cache.c[idx]:shelf(x,y,z),h=state?cache.h[idx]:relief(x,y,z,c),r=R+h;
    surfaceMSL[t]=h;
    if(h!==0){if(!heights)heights=new Float64Array(TILE);heights[t]=h;}
    if(state===2){
      colors[k]=cache.rgb[ci];colors[k+1]=cache.rgb[ci+1];colors[k+2]=cache.rgb[ci+2];inlandWater[t]=cache.inland[idx];
      for(let k=0;k<3;k++)biome[3*t+k]=cache.biome[ci+k];
      for(let k=0;k<4;k++)waters[4*t+k]=cache.waters[4*idx+k];
    }else{
      palette(x,y,z,c,h,rgb,true);
      const a=sampleSurfaceFeatures(dn,meshFeatureSample,c);
      habitat(dn,c,h,a,biome,k);
      if(c>0)inlandWater[t]=Math.max(a.lakeCoverage,a.riverCoverage);
      const w=4*t;
      waters[w]=Math.round(255*a.current);
      waters[w+1]=Math.round(255*a.wetlandCoverage);
      waters[w+2]=Math.round(255*(c>0?a.tidalFlat:a.sediment));
      waters[w+3]=Math.round(255*(c>0?a.glacier:Math.max(a.reefCoverage,.43*a.lagoon)));
      colors[k]=Math.round(rgb[0]);colors[k+1]=Math.round(rgb[1]);colors[k+2]=Math.round(rgb[2]);
      if(cache){cache.ready[idx]=2;cache.c[idx]=c;cache.h[idx]=h;cache.inland[idx]=inlandWater[t];
        for(let k=0;k<3;k++)cache.biome[ci+k]=biome[3*t+k];
        for(let k=0;k<4;k++)cache.waters[4*idx+k]=waters[4*t+k];
        cache.rgb[ci]=colors[k];cache.rgb[ci+1]=colors[k+1];cache.rgb[ci+2]=colors[k+2];}
    }
    pos[k]=Math.round(x*r/quant)*quant-center.x;pos[k+1]=Math.round(y*r/quant)*quant-center.y;pos[k+2]=Math.round(z*r/quant)*quant-center.z;
    rad[k]=x;rad[k+1]=y;rad[k+2]=z;
    mask[t]=c;if(mask[t]>0)hasLand=true;minimumShelf=Math.min(minimumShelf,c);maximumShelf=Math.max(maximumShelf,c);
  }
  if(cooperate)yield 1;}
  // Centered geometric differences smooth the lighting, without replacing the
  // actual displaced mesh. A one-sample halo at tile edges avoids hard seams.
  const smooth=new Int16Array(nvert*3);
  const ha=step/N,L=new T.Vector3(),Rt=new T.Vector3(),Lo=new T.Vector3(),Hi=new T.Vector3(),nn=new T.Vector3();
  function localVertex(a,b,target){
    if(a>=0&&a<=N&&b>=0&&b<=N)return target.fromArray(pos,3*(b*(N+1)+a));
    dir(f,u+ha*a,v+ha*b,target);
    const idx=base+a+SW*b;let h;
    if(cache){
      if(cache.ready[idx])h=cache.h[idx];
      else{const {x,y,z}=target,c=shelf(x,y,z);h=relief(x,y,z,c);
        cache.c[idx]=c;cache.h[idx]=h;cache.ready[idx]=1;}
    }else h=elevation(target);
    return target.multiplyScalar(R+h).sub(center);
  }
  for(let b=0;b<=N;b++){for(let a=0;a<=N;a++){
    const t=b*(N+1)+a,k=3*t;
    if(mask[t]<=0)nn.fromArray(rad,k);
    else {
      localVertex(a-1,b,L);localVertex(a+1,b,Rt);localVertex(a,b-1,Lo);localVertex(a,b+1,Hi);
      nn.crossVectors(Rt.sub(L),Hi.sub(Lo)).normalize();
      if(nn.x*rad[k]+nn.y*rad[k+1]+nn.z*rad[k+2]<0)nn.multiplyScalar(-1);
    }
    smooth[k]=Math.round(nn.x*32767);smooth[k+1]=Math.round(nn.y*32767);smooth[k+2]=Math.round(nn.z*32767);
  }
  if(cooperate)yield 2;}
  for(let b=0;b<rim.length;b++){
    const a=rim[b],to=TILE+b; mask[to]=mask[a];surfaceMSL[to]=surfaceMSL[a];inlandWater[to]=inlandWater[a];
    for(let k=0;k<3;k++)biome[3*to+k]=biome[3*a+k];
    for(let k=0;k<4;k++)waters[4*to+k]=waters[4*a+k];
    for(let k=0;k<3;k++){
      pos[to*3+k]=pos[a*3+k]-rad[a*3+k]*skirt;
      rad[to*3+k]=rad[a*3+k];colors[to*3+k]=colors[a*3+k];smooth[to*3+k]=smooth[a*3+k];
    }
  }
  // A steep plane needs no extra triangles: measure departure from a coarser
  // 2x restriction of this *same* height patch, not only steepness or site name.
  // This is a local LOD scheduling hint, not an upper bound on sub-grid error.
  let geomError=0;
  // At the coast, the same analytic bays and island tips were being joined
  // by coarse chords, whereas only the inland provinces used measured error.
  // Refine their actual field, not a new displaced/noisy coastline.
  // Only tiles straddling the shoreline or its immediate 400 m fringe get a
  // shore curvature budget, not every inland mountain in the coastal cap.
  const coastalTile=l>=7&&l<=15&&coastCore(normal)&&minimumShelf<.0024&&maximumShelf>-.0024;
  if(heights&&l>=7&&l<=15&&(coastalTile||provinceRefinement(normal))){
   const g=N+1;
   for(let j=0;j<N;j+=2)for(let i=0;i<N;i+=2){
    const t=i+j*g,A=heights[t],B=heights[t+2],C=heights[t+2*g],D=heights[t+2*g+2];
    const mid=((i/2+j/2)&1)?(B+C)*.5:(A+D)*.5;
    if(coastalTile){
      const m0=mask[t],m1=mask[t+2],m2=mask[t+2*g],m3=mask[t+2*g+2];
      // Local mask scale .006 / km near the launch coast. Test true halfway
      // samples against the coarse chord only where the zero contour is close.
      const mm=mask[t+g+1],spread=Math.max(m0,m1,m2,m3,mm)-Math.min(m0,m1,m2,m3,mm);
      if(Math.abs(mm)<Math.max(.0007,spread)){
        const approx=((i/2+j/2)&1)?(m1+m2)*.5:(m0+m3)*.5;
        geomError=Math.max(geomError,Math.min(stride,Math.abs(mm-approx)*1000/CS)*.70);
      }
    }
    geomError=Math.max(geomError,Math.abs(heights[t+1]-(A+B)*.5),Math.abs(heights[t+g]-(A+C)*.5),Math.abs(heights[t+g+1]-mid),Math.abs(heights[t+g+2]-(B+D)*.5),Math.abs(heights[t+2*g+1]-(C+D)*.5));
   }
  }
  return {f,l,i,j,center,normal,coastalTile,size:measure,ang:Math.min(1.2,step*.72),
    heights,geomError,hasLand,openSea:!hasLand&&l>=13&&maximumShelf<-.0024,
    pos,rad,colors,mask,surfaceMSL,inlandWater,smooth,waters,biome};
}

export {dir,N,TILE,SW,topology,SplitSamples};
export const vertexCount=TILE+rim.length;
export function childKey(p,k){return [p.f,p.l+1,2*p.i+(k&1),2*p.j+(k>>1)];}

// The parent and shared indices are still used for rendering. Structured
// clone copies only the seed channels. None of their buffers are transferred.
export function seedFields(q){
  const {aShelf,aColor,aInlandWater,aWaters,aHabitat}=q.g.attributes;
  return {f:q.f,l:q.l,i:q.i,j:q.j,heights:q.heights,mask:aShelf.array,colors:aColor.array,inlandWater:aInlandWater.array,waters:aWaters.array,biome:aHabitat.array};
}
export function buildGroup(parent){
  const scratch=new SplitSamples().seed(parent);
  return Array.from({length:4},(_,k)=>buildRows(...childKey(parent,k),scratch,false).next().value);
}
const formats=[
 ['pos',Float32Array,3],['rad',Float32Array,3],['colors',Uint8Array,3],['mask',Float32Array,1],
 ['surfaceMSL',Float32Array,1],['inlandWater',Float32Array,1],['smooth',Int16Array,3],['waters',Uint8Array,4],['biome',Uint8Array,3]
];
export function transfers(tiles){
  const list=[];
  for(const q of tiles){
    for(const [key] of formats)list.push(q[key].buffer);
    if(q.heights)list.push(q.heights.buffer);
  }
  return list;
}
export function validateGroup(parent,tiles){
  if(!Array.isArray(tiles)||tiles.length!==4)return false;
  const finite=v=>v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
  for(let k=0;k<4;k++){
    const q=tiles[k],[f,l,i,j]=childKey(parent,k);
    if(!q||q.f!==f||q.l!==l||q.i!==i||q.j!==j||!finite(q.normal)||!finite(q.center)||
       !(q.size>0&&Number.isFinite(q.size))||!Number.isFinite(q.ang)||!Number.isFinite(q.geomError)||
       typeof q.hasLand!=='boolean'||typeof q.openSea!=='boolean'||typeof q.coastalTile!=='boolean')return false;
    for(const [key,Kind,n] of formats)if(!(q[key] instanceof Kind)||q[key].length!==vertexCount*n)return false;
    if(q.heights!==null&&(!(q.heights instanceof Float64Array)||q.heights.length!==TILE))return false;
  }
  return true;
}
export function makeTile(raw,ownGeometry){
  const {f,l,i,j,coastalTile,size,ang,heights,geomError,pos,rad,smooth,colors,mask,surfaceMSL,inlandWater,waters,biome,hasLand}=raw;
  const center=new T.Vector3().copy(raw.center),normal=new T.Vector3().copy(raw.normal);
  const g=new T.BufferGeometry();if(ownGeometry)ownGeometry(g);g.setIndex(new T.BufferAttribute(topology,1));
  g.setAttribute('position',new T.BufferAttribute(pos,3));g.setAttribute('aRadial',new T.BufferAttribute(rad,3));
  g.setAttribute('aGroundNormal',new T.BufferAttribute(smooth,3,true));
  g.setAttribute('aColor',new T.BufferAttribute(colors,3,true));g.setAttribute('aShelf',new T.BufferAttribute(mask,1));g.setAttribute('aSurfaceMSL',new T.BufferAttribute(surfaceMSL,1));g.setAttribute('aInlandWater',new T.BufferAttribute(inlandWater,1));
  g.setAttribute('aHabitat',new T.BufferAttribute(biome,3,true));
  g.setAttribute('aWaters',new T.BufferAttribute(waters,4,true));
  g.userData.hasLand=hasLand;
  // Wave relief, glints and foam are shaded at the fragment's world position.
  // A sub-km tile sampled entirely seaward of the littoral buffer needs no
  // more planar triangles, even with an eye a few metres over the surface.
  g.userData.openSea=raw.openSea;
  g.computeBoundingSphere();
  return {f,l,i,j,center,normal,coastalTile,size,ang,g,heights,geomError,mesh:null,children:null,last:0,split:false};
}
export function* patchRows(f,l,i,j,cache,cooperate,ownGeometry){
  return makeTile(yield* buildRows(f,l,i,j,cache,cooperate),ownGeometry);
}
export function patch(f,l,i,j,cache=null,ownGeometry=null){
  return makeTile(buildRows(f,l,i,j,cache,false).next().value,ownGeometry);
}
