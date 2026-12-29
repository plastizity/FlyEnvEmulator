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
  const smooth=new Int16Array(nvert*3),curvature=new Int8Array(nvert);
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
      // Signed convergence over the four neighbours. Reuse the exact
      // normal halo, including the far side of a tile boundary. Remove
      // most planetary curvature before measuring local shelter.
      if(l>=8&&inlandWater[t]<.01){
        const bend=(4*pos[k]-L.x-Rt.x-Lo.x-Hi.x)*rad[k]+
          (4*pos[k+1]-L.y-Rt.y-Lo.y-Hi.y)*rad[k+1]+
          (4*pos[k+2]-L.z-Rt.z-Lo.z-Hi.z)*rad[k+2];
        const slope=(bend-2*stride*stride/R)/stride;
        curvature[t]=Math.round(127*slope/(.36+Math.abs(slope)));
      }
      nn.crossVectors(Rt.sub(L),Hi.sub(Lo)).normalize();
      if(nn.x*rad[k]+nn.y*rad[k+1]+nn.z*rad[k+2]<0)nn.multiplyScalar(-1);
    }
    smooth[k]=Math.round(nn.x*32767);smooth[k+1]=Math.round(nn.y*32767);smooth[k+2]=Math.round(nn.z*32767);
  }
  if(cooperate)yield 2;}
  for(let b=0;b<rim.length;b++){
    const a=rim[b],to=TILE+b; mask[to]=mask[a];curvature[to]=curvature[a];surfaceMSL[to]=surfaceMSL[a];inlandWater[to]=inlandWater[a];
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
  let geomError=0,reliefError=0,shoreError=0;
  // At the coast, the same analytic bays and island tips were being joined
  // by coarse chords, whereas only the inland provinces used measured error.
  // Refine their actual field, not a new displaced/noisy coastline.
  // Only tiles straddling the shoreline or its immediate 400 m fringe get a
  // shore curvature budget, not every inland mountain in the coastal cap.
  const coastalTile=l>=7&&l<=15&&coastCore(normal)&&minimumShelf<.0024&&maximumShelf>-.0024;
  // Keep horizontal contour error separate from vertical relief. A low,
  // narrow headland can have a large plan-view error even at modest height.
  const shoreline=l<=11&&minimumShelf<=0&&maximumShelf>0;
  if(heights&&l>=7&&l<=15){
   const g=N+1,regional=coastalTile||provinceRefinement(normal);
   let sum=0,peak=0;
   for(let j=0;j<N;j+=2)for(let i=0;i<N;i+=2){
    const t=i+j*g,A=heights[t],B=heights[t+2],C=heights[t+2*g],D=heights[t+2*g+2];
    const mid=((i/2+j/2)&1)?(B+C)*.5:(A+D)*.5;
    if(coastalTile||shoreline){
      const m0=mask[t],m1=mask[t+2],m2=mask[t+2*g],m3=mask[t+2*g+2];
      // Nominal local mask scale .006 / km. Test true halfway
      // samples against the coarse chord only where the zero contour is close.
      const mm=mask[t+g+1],spread=Math.max(m0,m1,m2,m3,mm)-Math.min(m0,m1,m2,m3,mm);
      if(Math.abs(mm)<Math.max(.0007,spread)){
        const approx=((i/2+j/2)&1)?(m1+m2)*.5:(m0+m3)*.5;
        const offset=Math.min(stride,Math.abs(mm-approx)*1000/CS);
        if(coastalTile)geomError=Math.max(geomError,.70*offset);
        if(shoreline)shoreError=Math.max(shoreError,offset);
      }
    }
    const e0=heights[t+1]-(A+B)*.5,e1=heights[t+g]-(A+C)*.5,
          e2=heights[t+g+1]-mid,e3=heights[t+g+2]-(B+D)*.5,e4=heights[t+2*g+1]-(C+D)*.5;
    peak=Math.max(peak,Math.abs(e0),Math.abs(e1),Math.abs(e2),Math.abs(e3),Math.abs(e4));
    sum+=e0*e0+e1*e1+e2*e2+e3*e3+e4*e4;
   }
   // Keep the authored province budget. The global estimate combines
   // a coherent error over the tile with a smaller isolated-peak term.
   if(regional)geomError=Math.max(geomError,peak);
   reliefError=.78*Math.sqrt(sum/(N*N*1.25))+.22*peak;
  }
  return {f,l,i,j,center,normal,coastalTile,size:measure,ang:Math.min(1.2,step*.72),
    heights,geomError,reliefError,shoreError,hasLand,openSea:!hasLand&&l>=13&&maximumShelf<-.0024,
    pos,rad,colors,mask,surfaceMSL,inlandWater,smooth,curvature,waters,biome};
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
 ['surfaceMSL',Float32Array,1],['inlandWater',Float32Array,1],['smooth',Int16Array,3],['curvature',Int8Array,1],['waters',Uint8Array,4],['biome',Uint8Array,3]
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
       !(q.size>0&&Number.isFinite(q.size))||!Number.isFinite(q.ang)||!Number.isFinite(q.geomError)||!Number.isFinite(q.reliefError)||q.reliefError<0||
       !Number.isFinite(q.shoreError)||q.shoreError<0||
       typeof q.hasLand!=='boolean'||typeof q.openSea!=='boolean'||typeof q.coastalTile!=='boolean')return false;
    for(const [key,Kind,n] of formats)if(!(q[key] instanceof Kind)||q[key].length!==vertexCount*n)return false;
    if(q.heights!==null&&(!(q.heights instanceof Float64Array)||q.heights.length!==TILE))return false;
  }
  return true;
}
// Approximate the centre height from the curvature on either side of
// a cell. A convex crest needs the higher diagonal, a hollow the lower.
// Reuse existing samples, including the normal halo. Hold the original
// diagonal on flats, shores and inland water, and never move a vertex.
function terrainDiagonals(q,pool){
 const h=q.heights,s=N+1;
 if(!h||q.l<7)return null;
 const water=q.g.attributes.aInlandWater.array,bend=q.g.attributes.aCurvature.array;
 let result=null;
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){
  const a=j*s+i,b=a+1,c=a+s,d=c+1;
  if(Math.min(h[a],h[b],h[c],h[d])<=0)continue;
  const difference=(h[a]+h[d])-(h[b]+h[c]);
  if(Math.abs(difference)<.08)continue;
  if(Math.max(water[a],water[b],water[c],water[d])>.01)continue;
  let cross;
  if(i===0||j===0||i===N-1||j===N-1){
   // At the rim the outer heights have gone away, but their signed
   // convergence is still in the vertex lighting channel (crest positive).
   // Require a mean signal above quantization noise. Neither diagonal
   // changes any edge segment shared with the adjoining tile or skirt.
   const curvature=bend[a]+bend[b]+bend[c]+bend[d];
   if(Math.abs(curvature)<12)continue;
   cross=difference*curvature<0;
  }else{
   const x=h[a-1]+h[b+1]+h[c-1]+h[d+1];
   const y=h[a-s]+h[b-s]+h[c+s]+h[d+s];
   const curvature=x+y-2*(h[a]+h[b]+h[c]+h[d]);
   // When the mixed difference dominates (a saddle), neither direction
   // reliably predicts a peak. Keep the unbiased checkerboard there.
   if(Math.abs(curvature)<Math.max(.1,.5*Math.abs(difference)))continue;
   cross=difference*curvature>0;
  }
  if(cross===!!((i+j)&1))continue;
  if(!result){
   result=pool?.spares.pop()??new Uint16Array(topology.length);
   result.set(topology);pool?.ridges.add(q);
  }
  const k=(j*N+i)*6;
  result[k+2]=cross?c:d;result[k+3]=cross?b:a;
 }
 return result;
}
export function makeTile(raw,ownGeometry){
  const {f,l,i,j,coastalTile,size,ang,heights,geomError,pos,rad,smooth,colors,mask,surfaceMSL,inlandWater,waters,biome,hasLand}=raw;
  const center=new T.Vector3().copy(raw.center),normal=new T.Vector3().copy(raw.normal);
  const g=new T.BufferGeometry();if(ownGeometry)ownGeometry(g);g.setIndex(new T.BufferAttribute(topology,1));
  g.setAttribute('position',new T.BufferAttribute(pos,3));g.setAttribute('aRadial',new T.BufferAttribute(rad,3));
  g.setAttribute('aCurvature',new T.BufferAttribute(raw.curvature,1,true));
  g.setAttribute('aGroundNormal',new T.BufferAttribute(smooth,3,true));
  g.setAttribute('aColor',new T.BufferAttribute(colors,3,true));g.setAttribute('aShelf',new T.BufferAttribute(mask,1));g.setAttribute('aSurfaceMSL',new T.BufferAttribute(surfaceMSL,1));g.setAttribute('aInlandWater',new T.BufferAttribute(inlandWater,1));
  g.setAttribute('aHabitat',new T.BufferAttribute(biome,3,true));
  g.setAttribute('aWaters',new T.BufferAttribute(waters,4,true));
  g.userData.hasLand=hasLand;
  let highest=0;
  if(hasLand)for(let k=0;k<TILE;k++)highest=Math.max(highest,surfaceMSL[k]);
  g.userData.highest=highest;
  // Wave relief, glints and foam are shaded at the fragment's world position.
  // A sub-km tile sampled entirely seaward of the littoral buffer needs no
  // more planar triangles, even with an eye a few metres over the surface.
  g.userData.openSea=raw.openSea;
  // Zero displacement, away from coastal transition and reef gradients.
  // At level 9 the largest interior chord spans 6.3 km (sag < 0.8 m).
  // At level 11 and finer the interior chords are below 1.6 km.
  // Use the same complete rim offshore, retaining full density over
  // sandbars, reefs, estuary deposits and the coastal transition.
  g.userData.deepWater=!hasLand&&!heights&&l>=9&&(
    mask.every(v=>v<-.014)||(l>=11&&mask.every(v=>v<-.0018)&&
      !waters.some((v,i)=>(i%4>=2)&&v>0)));
  g.computeBoundingSphere();
  return {f,l,i,j,center,normal,coastalTile,size,ang,g,heights,geomError,reliefError:raw.reliefError,shoreError:raw.shoreError,mesh:null,children:null,last:0,split:false};
}
export function* patchRows(f,l,i,j,cache,cooperate,ownGeometry){
  return makeTile(yield* buildRows(f,l,i,j,cache,cooperate),ownGeometry);
}
export function patch(f,l,i,j,cache=null,ownGeometry=null){
  return makeTile(buildRows(f,l,i,j,cache,false).next().value,ownGeometry);
}

// A displayed cut always owns complete tiles. Equal-LOD neighbours use
// bit-identical edge samples, so only boundaries with another level, face
// or the edge of the cut need skirts. Keep one draw and attribute per tile.
const indexPatterns=new Map();
const surfaceCount=N*N*6,edgeCount=N*6;
function seaSurface(s){
 // A coarse spherical interior with all 64 original rim vertices, including
 // the corners. The full normal, depth and wave shader still runs per pixel.
 const dst=[],stride=N+1;
 for(let y=0;y<N;y+=s)for(let x=0;x<N;x+=s){
  const a=y*stride+x,b=a+s,c=b+s*stride,d=c-s,m=(a+c)/2;
  const fan=(start,step,outer)=>{
   if(outer)for(let i=0;i<s;i++)dst.push(m,start+i*step,start+(i+1)*step);
   else dst.push(m,start,start+step*s);
  };
  fan(a,1,y===0);fan(b,stride,x+s===N);
  fan(c,-1,y+s===N);fan(d,-stride,x===0);
 }
 return dst;
}
// Halving the tile span lets us double the fan width without increasing
// the longest chord. At L12+ eight cells span at most 1.56 km (sag < 5 cm).
const offshoreIndices=seaSurface(4),smallTileIndices=seaSurface(8);
export function terrainPattern(mask,sea,small=false){
 const seaIndices=small?smallTileIndices:offshoreIndices;
 const key=mask+(sea?(small?32:16):0);
 if(indexPatterns.has(key))return indexPatterns.get(key);
 // Equal allocation length keeps Three's index buffer and owner hooks
 // valid across a change in neighbours. Only draw the live prefix.
 const array=mask===15&&!sea?topology:new Uint16Array(topology.length);
 let count=sea?seaIndices.length:surfaceCount;
 if(array!==topology)array.set(sea?seaIndices:topology.subarray(0,surfaceCount));
 for(let side=0;side<4;side++)if(mask&(1<<side)){
  const i=surfaceCount+side*edgeCount;
  if(array!==topology)array.set(topology.subarray(i,i+edgeCount),count);
  count+=edgeCount;
 }
 const pattern={array,count};
 indexPatterns.set(key,pattern);
 return pattern;
}
// 17 levels per coordinate plus a guard bit for out-of-face neighbours.
const pitch=2**18;
const tileId=q=>((q.f*32+q.l)*pitch+q.j)*pitch+q.i;
export function selectTerrainEdges(tiles,addresses,pool=null){
 // Only the live cut needs expanded indices. Cached parents keep their
 // original shared index, without taking any space from the split budget.
 if(pool)for(const q of pool.ridges)if(!tiles.has(q))pool.dropRidge(q);
 addresses.clear();
 for(const q of tiles)addresses.add(tileId(q));
 let indices=0;
 for(const q of tiles){
  const id=tileId(q),g=q.g;
  if(q.ridgeIndex===undefined)q.ridgeIndex=terrainDiagonals(q,pool);
  const mask=(addresses.has(id-pitch)?0:1)|(addresses.has(id+1)?0:2)|
             (addresses.has(id+pitch)?0:4)|(addresses.has(id-1)?0:8);
  const pattern=terrainPattern(mask,g.userData.deepWater,q.l>=12);
  if((q.surface?.pattern??q.surface)!==pattern){
   if(q.ridgeIndex){
    // The cell prefix is immutable. Copy only the skirt section on an
    // edge transition, retaining the geometry and its upload hooks.
    q.ridgeIndex.set(pattern.array.subarray(surfaceCount),surfaceCount);
    q.surface={array:q.ridgeIndex,count:pattern.count,pattern};
   }else q.surface=pattern;
   if(q.submission)q.submission.source=null;
   if(q.ridgeIndex||g.index.array!==pattern.array){
    g.index.array=q.surface.array;g.index.needsUpdate=true;
   }
   g.setDrawRange(0,pattern.count);
  }
  indices+=pattern.count;
 }
 return indices/3;
}

// Keep full topology and heights for sampling, vegetation and the CPU
// skyline. A separate index prefix contains only triangles that can reach
// the visible front faces. Do not mutate a pattern shared by other tiles.
const clipBits=new Uint8Array(vertexCount),turn=.047;
// A bounded display scratch pool, separate from the terrain backing.
 // Reclaim inactive tiles before evaluating this camera. The fallback at
 // capacity is always the original, full draw.
export class TerrainSubmissions{
 constructor(capacity=384){
  this.capacity=capacity;this.owners=new Set();this.free=[];
  this.ridges=new Set();this.spares=[];
 }
 get bytes(){return (this.owners.size+this.free.length+this.ridges.size+this.spares.length)*topology.byteLength;}
 dropRidge(q){
  if(!this.ridges.delete(q))return;
  this.release(q);
  if(this.spares.length<64)this.spares.push(q.ridgeIndex);
  q.ridgeIndex=undefined;q.surface=null;
  q.g.index.array=topology;q.g.index.needsUpdate=true;
  q.g.setDrawRange(0,topology.length);
  if(q.submission)q.submission.source=null;
 }
 borrow(q){
  if(this.owners.size>=this.capacity)return null;
  this.owners.add(q);return this.free.pop()??new Uint16Array(topology.length);
 }
 release(q){
  if(!this.owners.delete(q))return;
  const d=q.submission;
  this.free.push(d.indices);d.indices=null;d.source=null;
  if(q.g.index.array!==q.surface.array){
   q.g.index.array=q.surface.array;q.g.index.needsUpdate=true;
   q.g.setDrawRange(0,q.surface.count);
  }
 }
 update(tiles,eye,planes){
  for(const q of this.owners)if(!planes||!tiles.has(q)||!q.mesh.visible)this.release(q);
  let trimmed=0;
  if(planes)for(const q of tiles)if(q.mesh.visible)trimmed+=trimTerrain(q,eye,planes,this);
  return trimmed;
 }
 dispose(){
  for(const q of this.owners)this.release(q);
  for(const q of this.ridges)this.dropRidge(q);
  this.free.length=this.spares.length=0;
 }
}
function trimTerrain(q,eye,planes,pool){
 const base=q.surface,g=q.g;
 if(!base)return 0;
 let draw=q.submission;
 if(!planes||q.l<7){
  if(draw)draw.source=null;
  if(g.index.array!==base.array){
   g.index.array=base.array;g.index.needsUpdate=true;
   g.setDrawRange(0,base.count);
  }
  return 0;
 }
 if(draw?.source===base&&draw.eye.distanceToSquared(eye)<draw.travel**2){
  let valid=true;
  if(draw.clipped)for(let j=0;j<4;j++){
   if(draw.planes[j].distanceToSquared(planes[j])>turn*turn){valid=false;break;}
  }
  if(valid)return (base.count-g.drawRange.count)/3;
 }
 if(!draw)draw=q.submission={eye:new T.Vector3(),planes:Array.from({length:4},()=>new T.Vector3())};
 const p=g.attributes.position.array,c=q.center,s=g.boundingSphere;
 const x=c.x-eye.x,y=c.y-eye.y,z=c.z-eye.z;
 const cx=x+s.center.x,cy=y+s.center.y,cz=z+s.center.z;
 const dist=Math.sqrt(cx*cx+cy*cy+cz*cz);
 const travel=Math.max(24,.018*dist),margin=travel+3;
 const guard=margin+turn*(dist+s.radius);
 draw.eye.copy(eye);draw.travel=travel;draw.source=base;
 let clipped=false;
 for(let j=0;j<4;j++){
  const n=draw.planes[j].copy(planes[j]);
  if(cx*n.x+cy*n.y+cz*n.z>=s.radius-guard)continue;
  if(!clipped){clipBits.fill(0);clipped=true;}
  const bit=1<<j,off=x*n.x+y*n.y+z*n.z+guard;
  for(let t=0,k=0;t<vertexCount;t++,k+=3)
   if(p[k]*n.x+p[k+1]*n.y+p[k+2]*n.z+off<0)clipBits[t]|=bit;
 }
 draw.clipped=clipped;
 const src=base.array;
 // Compare the surviving prefix when revisiting the same tile. A bank
 // can invalidate the clipping guard without changing any triangles.
 let dst=null,k=0,changed=false;
 for(let i=0;i<base.count;i+=3){
  const a=src[i],b=src[i+1],c=src[i+2];
  let outside=clipped&&(clipBits[a]&clipBits[b]&clipBits[c]);
  if(!outside&&!g.userData.deepWater){
   // FrontSide uses CCW winding. The plane distance changes by at most
   // the eye travel bound, independent of yaw, pitch and roll.
   const t=a*3,j=b*3,h=c*3,ax=p[t],ay=p[t+1],az=p[t+2];
   const bx=p[j]-ax,by=p[j+1]-ay,bz=p[j+2]-az;
   const ux=p[h]-ax,uy=p[h+1]-ay,uz=p[h+2]-az;
   const nx=by*uz-bz*uy,ny=bz*ux-bx*uz,nz=bx*uy-by*ux;
   const facing=nx*(x+ax)+ny*(y+ay)+nz*(z+az);
   outside=facing>0&&facing*facing>margin*margin*(nx*nx+ny*ny+nz*nz);
  }
  if(outside){
   if(!dst){
    dst=draw.indices??=pool.borrow(q);
    if(!dst)return 0;
    changed=dst!==g.index.array;
    for(let j=0;j<i;j++){
     if(!changed&&dst[j]!==src[j])changed=true;
     dst[j]=src[j];
    }
   }
   continue;
  }
  if(dst){
   if(!changed&&(dst[k]!==a||dst[k+1]!==b||dst[k+2]!==c))changed=true;
   dst[k]=a;dst[k+1]=b;dst[k+2]=c;
  }
  k+=3;
 }
 // Avoid updating the GPU for negligible savings. Capacity and attribute
 // identity stay constant, including after a view or neighbour change.
 if(base.count-k<48){
  if(draw.indices){pool.release(q);draw.source=base;}
  dst=null;k=base.count;
 }
 // A growing draw range may expose an old, never-uploaded suffix.
 if(dst?(changed||k>g.drawRange.count):g.index.array!==src){
  g.index.array=dst||src;g.index.needsUpdate=true;
 }
 if(g.drawRange.count!==k)g.setDrawRange(0,k);
 return (base.count-k)/3;
}
