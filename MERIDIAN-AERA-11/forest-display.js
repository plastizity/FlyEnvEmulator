// Procedural tree crowns, rooted on the actual displayed terrain triangles.
// No image files, separate DEM, raycasts or moving ground-space grids.
import * as T from './vendor/three.module.min.js';
import {WORLD_SEED,R} from './terrain.js';
import {TERRAIN_HORIZON_GLSL} from './terrain-horizon.js';
import {PLANET_LIGHT_GLSL} from './natural-light.js';

const clamp=x=>Math.max(0,Math.min(1,x));
function random(x){
 x=Math.imul(x^(x>>>16),0x7feb352d);
 x=Math.imul(x^(x>>>15),0x846ca68b);
 return ((x^(x>>>16))>>>0)/4294967296;
}
import {crowns} from './vegetation-atlas.js';

// Atlas cells 0–3 are the two original conifers and two broadleaf shapes.
// Short vegetation has independent, nested world grids. Palm crowns replace
// some low, warm coastal trees and share the full canopy range.
export const VEGETATION_RANGES=Object.freeze({
 desktop:Object.freeze({tree:5250,shrub:480,grass:132,shrubCap:2900,grassCap:2000}),
 mobile:Object.freeze({tree:2950,shrub:265,grass:76,shrubCap:840,grassCap:500})
});
// World seed + face grid address. An observer or floating-origin shift
// cannot move an established tree. Ignore skirts, water and steep talus.
export function scatterTrees(q,N,coarse){return scatterLayer(q,N,coarse,0);}
export function scatterLayer(q,N,coarse,kind){
 const short=kind===4||kind===5,grass=kind===5;
 const grid=(grass?22:20)-(coarse?1:0);
 if(short&&q.l<grid-6)return null;
 const shelf=q.g.attributes.aShelf?.array,latitude=Math.abs(q.normal.y);
 const warm=clamp((.55-latitude)/.17);
 const {position,aColor,aSurfaceMSL,aInlandWater,aWaters}=q.g.attributes;
 const wet=aWaters?.array,eco=q.g.attributes.aHabitat?.array;
 const field=(array,i,j,k,b,s,t,stride,channel)=>array?
   (array[i*stride+channel]*b+array[j*stride+channel]*s+array[k*stride+channel]*t)/255:0;
 const colors=aColor.array,water=aInlandWater.array,h=aSurfaceMSL.array;
 let fertile=false;
 for(let i=0;i<(N+1)**2;i++){
   if(eco&&eco[i*3+2]>136)continue;
   if(eco&&h[i]>3&&h[i]<2380&&water[i]<.1&&(eco[3*i+1]>26||eco[3*i]>86)){fertile=true;break;}
   if(wet&&wet[i*4+1]>44&&h[i]>.3&&water[i]<.1){fertile=true;break;}
   if(h[i]>3&&h[i]<2440&&water[i]<.09&&
     (colors[i*3+1]>colors[i*3]+(short?-2:8)||(warm&&shelf&&h[i]<98&&shelf[i]>0&&shelf[i]<.011))){fertile=true;break;}
 }
 if(!fertile)return null;
 const level=short?grid:Math.max(q.l,Math.min(19,q.l+6,coarse?18:18+(q.l>=14?1:0)));
 const count=2**(level-q.l),out=[],stride=N/count,span=N+1;
 const edge=level<=18,root=new T.Vector3(),A=root.clone(),B=root.clone(),C=root.clone(),normal=root.clone();
 const cold=latitude>.57;
 for(let j=0;j<count;j++)for(let i=0;i<count;i++){
   const X=q.i*count+i,Y=q.j*count+j;
   const seed=Math.imul(X,0x3de29b3d)^Math.imul(Y,0x1f123bb5)^WORLD_SEED^(q.f*1741)^Math.imul(kind,0x3183d57b);
   const x=(i+.03+.94*random(seed))*stride,y=(j+.03+.94*random(seed+1))*stride;
   const ix=x|0,iy=y|0,a=iy*span+ix,u=x-ix,v=y-iy;
   let I,J,K,s,t;
   // Use the same diagonal and barycentric coordinates as the parent mesh.
   if((ix+iy)&1){
    if(u+v<1){I=a;J=a+1;K=a+span;s=u;t=v;}
    else{I=a+span+1;J=a+span;K=a+1;s=1-u;t=1-v;}
   }else if(v<u){I=a;J=a+1;K=a+span+1;s=u-v;t=v;}
   else{I=a;J=a+span+1;K=a+span;s=u;t=v-u;}
   const b=1-s-t,alt=h[I]*b+h[J]*s+h[K]*t;
   const marsh=wet?(wet[I*4+1]*b+wet[J*4+1]*s+wet[K*4+1]*t)/255:0;
   if(alt<(marsh>.22?.3:short?7:4)||alt>2380||water[I]*b+water[J]*s+water[K]*t>.035)continue;
   const bare=field(eco,I,J,K,b,s,t,3,2);
   if(bare>.5)continue;
   const dry=field(eco,I,J,K,b,s,t,3,0),bank=field(eco,I,J,K,b,s,t,3,1);
   const tide=marsh>.22?field(wet,I,J,K,b,s,t,4,2):0;
   const r=colors[3*I]*b+colors[3*J]*s+colors[3*K]*t;
   const g=colors[3*I+1]*b+colors[3*J+1]*s+colors[3*K+1]*t;
   const blue=colors[3*I+2]*b+colors[3*J+2]*s+colors[3*K+2]*t;
   let chance=clamp((g-r-6)/21)*clamp((g-blue-7)/22)*clamp((alt-9)/22)*clamp((2380-alt)/500);
   const shore=shelf?shelf[I]*b+shelf[J]*s+shelf[K]*t:0;
   if(shelf&&shore<=0)continue;
   const palmSite=short||!warm||!shelf?0:warm*clamp((.011-shore)/.009)*clamp((108-alt)/65)*
        clamp((alt-4)/6)*clamp((g-r+13)/15)*clamp((g-blue-11)/18);
   if(short){
    const meadows=clamp((g-r+3)/17)*clamp((g-blue-8)/18);
    const openings=1-.58*clamp((g-r-15)/25);
    chance=meadows*openings*clamp((alt-7)/13)*clamp((2200-alt)/680)*(grass?.96:.58);
   }else chance=Math.max(chance,.79*palmSite);
   const desert=dry>.41,alpine=alt>1440||latitude>.69;
   if(desert){
    const runoff=clamp(bank*1.85);
    chance=short?(grass?.17:.24)*(.57+runoff):warm*clamp((.97-dry)*.35+.69*runoff);
   }else if(bank>.2)chance=Math.max(chance,(short?.7:.85)*bank);
   if(marsh>.22)chance=short?(grass?.91:.74)*marsh:warm*marsh*clamp((tide-.09)*2.4)*.91;
   chance*=1-bare*1.7;
   if(chance<=0)continue;
   A.fromBufferAttribute(position,I);B.fromBufferAttribute(position,J).sub(A);C.fromBufferAttribute(position,K).sub(A);
   normal.crossVectors(B,C).normalize();
   const exposure=normal.dot(q.normal);
   if(exposure<(grass?.88:.711))continue;
   const density=.68+.26*Math.sin(.115*X+1.47*Math.cos(.15*Y))+.24*Math.cos(.32*Y+.19*X)+.17*random(seed+7);
   chance*=clamp(density)*clamp((exposure-.711)*5);
   if(random(seed+2)>chance)continue;
   root.copy(A).addScaledVector(B,s).addScaledVector(C,t);
   if(marsh>.22){
    const height=short?(grass?1.29:1.92):6.25;
    out.push(root.x,root.y,root.z,normal.x,normal.y,normal.z,height*(.73+.68*random(seed+4)),short?8:9,random(seed+5),short?.91:1.74);
    continue;
   }
   if(desert){
    const height=short?(grass?.39:.86):6.5;
    out.push(root.x,root.y,root.z,normal.x,normal.y,normal.z,height*(.7+.82*random(seed+4)),short?(grass?11:10):12,random(seed+5),short?1.58:1.63);
    continue;
   }
   if(short){
    const h=(grass?.36:1.04)*(1+1.1*random(seed+4));
    out.push(root.x,root.y,root.z,normal.x,normal.y,normal.z,h,alpine&&!grass?15:kind,random(seed+5),
       (grass?1.15:1.24)+random(seed+6)*.57);
    continue;
   }
   if(palmSite>0&&exposure>.895&&random(seed+6)<palmSite){
     const curved=random(seed+3)<.5;
     out.push(root.x,root.y,root.z,normal.x,normal.y,normal.z,
        (curved?14:11)*(.75+.57*random(seed+4)),curved?6:7,random(seed+5),curved?.80:1.06);
     continue;
   }
   const fir=cold||alt>1330;
   const willow=bank>.26&&alt<1250&&latitude<.7&&random(seed+8)<bank;
   const birch=latitude>.43&&latitude<.78&&alt<1610&&random(seed+10)<.36;
   const variant=willow?14:birch?13:(fir?0:2)+(random(seed+3)>.48?1:0);
   const height=(fir?14:11)*(edge?1.38:1)*(.76+.78*random(seed+4))*(.74+.26*chance);
   out.push(root.x,root.y,root.z,normal.x,normal.y,normal.z,height,variant,random(seed+5),(willow?1.4:birch?.72:fir?.91:1.11)*(edge?1.38:1));
 }
 return out.length?new Float32Array(out):null;
}

// One bounded instanced draw for the whole visible stand. A second
// near-only draw projects soft contact shadows along the solar vector.
const parameters=`
 #include <common>
 #include <logdepthbuf_pars_vertex>
 attribute vec3 root,face;
 attribute vec4 tree;
 uniform vec3 uUp,uSun,uFlowAlong;
 uniform float uOceanTime,uRange,uBreeze,uWeatherHaze,uSpeed,uWeatherVisibility;
 uniform vec2 uGroundRange;
 float plantFade(float k,float d){
   bool brush=k==4.||k==8.||k==10.||k==15.,grass=k==5.||k==11.;
   float r=grass?uGroundRange.y:(brush?uGroundRange.x:uRange);
   // Fade projected size and visibility continuously before retiring the
   // entire short layer. Crowns continue to mark the skyline at jet speed.
   float fast=grass?smoothstep(21.,68.,uSpeed):(brush?smoothstep(72.,180.,uSpeed):0.);
   r*=1.-.44*fast;
   r=mix(r,min(r,3.*max(150.,uWeatherVisibility)),smoothstep(.44,.85,uWeatherHaze));
   float thinning=smoothstep(.52*tree.z,.52*tree.z+.48,fast);
   return (1.-thinning)*(1.-smoothstep(.59*r,r,d));
 }
 varying vec2 vLeaf;
 varying vec3 vLight;
 varying vec4 vTint;
`;
const leafVS=parameters+TERRAIN_HORIZON_GLSL+`
 void main(){
  vec3 eye=cameraPosition-(modelMatrix*vec4(root,1.)).xyz;
  float d=max(1.,length(eye)),t=position.y;
  float farFade=plantFade(tree.y,d);
  vec3 V=eye/d,right=cross(uUp,V);
  right=length(right)<.001?vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x):normalize(right);
  vec3 vertical=normalize(mix(uUp,cross(V,right),smoothstep(.27,.91,dot(uUp,V))));
  float h=tree.x*farFade;
  float gust=sin(tree.z*8.+1.54*uOceanTime)+.45*sin(2.33*uOceanTime+tree.z);
  float shortPlant=(tree.y==4.||tree.y==5.||tree.y==8.||tree.y==10.||tree.y==11.||tree.y==15.)?1.:0.;
  vec3 lean=uFlowAlong*min(.043,uBreeze*.0022)*(.57+.38*gust)*(1.+2.6*shortPlant);
  // The base stays on its triangle for every look angle. Tilt the crown
  // toward the camera only above the lower trunk.
  vec3 p=root+h*(position.x*tree.w*right+uUp*.37+vertical*(t-.37)+lean*t*t);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  #include <logdepthbuf_vertex>
  float mirror=tree.z<.5?-1.:1.;
  vLeaf=vec2((tree.y+.5+mirror*.988*position.x)*.0625,t);
  float ds=dot(uUp,uSun);
  vLight=vec3(mirror*dot(right,uSun),ds,dot(uSun,V));
  vec2 light=terrainLight(normalize(uUp+root/6371000.));
  vTint=vec4(tree.z,light.x*clamp(dot(face,uSun)*1.46+.13,0.,1.),d/uRange,tree.y);
 }`;
const leafFS=`
 ${PLANET_LIGHT_GLSL}
 #include <common>
 #include <logdepthbuf_pars_fragment>
 uniform sampler2D uCrown;
 uniform float uSpeed;
 uniform float uWeatherHaze,uRange,uWeatherVisibility;
 varying vec2 vLeaf;
 varying vec3 vLight;
 varying vec4 vTint;
 void main(){
  // Reduce the negative LOD bias for fine blades and narrow palm fronds.
  // Footprints wider than a leaf then integrate into a stable crown.
  float lodBias=mix(vTint.w>3.5?-.52:-1.02,-.13,smoothstep(70.,215.,uSpeed));
  vec4 leaf=texture2D(uCrown,vLeaf,lodBias);
  if(leaf.a<.39)discard;
  #include <logdepthbuf_fragment>
  leaf.rgb/=max(.56,leaf.a);
  vec2 slope=2.*leaf.rg-1.;
  float day=smoothstep(-.116,.163,vLight.y);
  float sun=clamp(.28+.73*dot(slope,vLight.xy)+.31*vLight.z,.0,1.);
  vec3 foliage=mix(vec3(.052,.083,.048),vec3(.064,.126,.041),step(1.5,vTint.w));
  if(vTint.w>14.5)foliage=vec3(.058,.11,.078);
  else if(vTint.w>13.5)foliage=mix(vec3(.066,.102,.046),vec3(.134,.211,.067),vLeaf.y);
  else if(vTint.w>12.5)foliage=mix(vec3(.39,.35,.264),vec3(.138,.201,.061),smoothstep(.22,.40,vLeaf.y));
  else if(vTint.w>11.5)foliage=mix(vec3(.147,.088,.046),vec3(.148,.164,.055),smoothstep(.42,.63,vLeaf.y));
  else if(vTint.w>10.5)foliage=mix(vec3(.194,.124,.048),vec3(.56,.393,.158),vLeaf.y);
  else if(vTint.w>9.5)foliage=mix(vec3(.097,.094,.045),vec3(.235,.225,.111),vLeaf.y);
  else if(vTint.w>8.5)foliage=mix(vec3(.092,.063,.03),vec3(.04,.134,.071),smoothstep(.24,.49,vLeaf.y));
  else if(vTint.w>7.5)foliage=mix(vec3(.076,.112,.032),vec3(.37,.326,.109),vLeaf.y*vLeaf.y);
  else if(vTint.w>5.5){
    vec3 frond=mix(vec3(.036,.084,.051),vec3(.092,.174,.068),vLeaf.y);
    foliage=mix(vec3(.20,.127,.064),frond,smoothstep(.48,.63,vLeaf.y));
  }else if(vTint.w>4.5){
    foliage=mix(vec3(.056,.078,.031),vec3(.248,.268,.102),vLeaf.y);
  }else if(vTint.w>3.5){
    foliage=mix(vec3(.045,.062,.03),vec3(.114,.157,.063),vLeaf.y);
  }
  foliage*=mix(vec3(.63,.76,.84),vec3(1.29,1.17,.91),vTint.x);
  vec3 beam=mix(vec3(1.32,.83,.41),vec3(1.04,1.,.94),smoothstep(.035,.53,vLight.y));
  vec3 shade=vec3(.213,.267,.291)+sun*beam*(.18+1.15*vTint.y)*(1.-.7*uWeatherHaze);
  vec3 col=foliage*(.14+1.31*leaf.b)*mix(vec3(.028,.046,.089),shade,day);
  float air=clamp(vTint.z*(.128+.34*uWeatherHaze),.0,.67);
  col=mix(col,vec3(.164,.238,.316)*day,air);
  // Match the ground's air column through the same rain and cloud bank.
  float veil=(1.-exp(-vTint.z*uRange/max(150.,uWeatherVisibility)))*uWeatherHaze;
  col=mix(col,meridianWeatherAir(vLight.y,0.,-vLight.z,day),clamp(veil,0.,.94));
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`;
const shadeVS=parameters+`
 void main(){
  vec3 eye=cameraPosition-(modelMatrix*vec4(root,1.)).xyz;
  float fade=(1.-smoothstep(870.,2450.,length(eye)))*plantFade(tree.y,length(eye));
  float beam=dot(face,uSun);
  vec3 side=normalize(cross(face,uSun)+vec3(.00001));
  vec3 fall=normalize(cross(face,side));
  float reach=.49+min(1.63,length(cross(face,uSun))/max(.12,beam));
  vec3 p=root+.16*face+tree.x*fade*(side*position.x*tree.w*.93+fall*(position.y*reach-.23));
  vLeaf=vec2(position.x*2.,position.y*2.-1.);
  vLight.x=fade*smoothstep(.0,.24,dot(uUp,uSun))*smoothstep(-.16,.35,beam);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  #include <logdepthbuf_vertex>
 }`;
const shadeFS=`
 #include <common>
 #include <logdepthbuf_pars_fragment>
 varying vec2 vLeaf;
 varying vec3 vLight;
 void main(){
  #include <logdepthbuf_fragment>
  gl_FragColor=vec4(.014,.027,.039,.47*(1.-smoothstep(.10,1.,dot(vLeaf,vLeaf)))*vLight.x);
 }`;

export class ForestDisplay{
 constructor(material,N){
  this.atlas=crowns();this.terrain=material;this.N=N;this.cache=new WeakMap();this.rows=[];this.timer=0;
  this.understory=[new WeakMap(),new WeakMap()];this.speed=0;this.shortBatches=[];
  this.plants={canopy:0,shrubs:0,grass:0,palms:0};
  this.anchor=new T.Vector3();this.d=new T.Vector3();this.mobile=false;
  this.geometry=null;this.count=0;this.selected=[];this.lastEye=new T.Vector3();
 }
 init(parent){
  const cap=this.mobile?7900:29500;
  const g=this.geometry=new T.InstancedBufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([-.5,0,0,.5,0,0,.5,1,0,-.5,1,0],3));
  g.setIndex([0,1,2,0,2,3]);
  this.values=new Float32Array(cap*10);
  const buffer=this.buffer=new T.InstancedInterleavedBuffer(this.values,10,1).setUsage(T.DynamicDrawUsage);
  for(const [name,n,offset] of [['root',3,0],['face',3,3],['tree',4,6]])
    g.setAttribute(name,new T.InterleavedBufferAttribute(buffer,n,offset));

  const u=this.terrain.uniforms;
  const uniforms=this.uniforms={uUp:{value:this.anchor.clone().normalize()},uSun:u.uSun,uOceanTime:u.uOceanTime,
   uChartNorth:u.uChartNorth,uChartEast:u.uChartEast,uHorizon:u.uHorizon,uReliefMap:u.uReliefMap,
   uFlowAlong:u.uFlowAlong??{value:new T.Vector3()},uRange:{value:4800},uBreeze:{value:0},
   uGroundRange:{value:this.mobile?new T.Vector2(265,76):new T.Vector2(480,132)},uSpeed:{value:0},
   uCrown:{value:this.atlas},uWeatherHaze:u.uWeatherHaze,uWeatherVisibility:u.uWeatherVisibility??{value:1e8}};
  const build=(name,vertexShader,fragmentShader,shadow=false)=>{
    const mat=new T.ShaderMaterial({name,vertexShader,fragmentShader,uniforms,side:T.DoubleSide,transparent:shadow,depthWrite:!shadow});
    mat.forceSinglePass=true;
    const mesh=new T.Mesh(g,mat);mesh.name=name;mesh.frustumCulled=false;
    mesh.visible=false;mesh.position.copy(this.anchor);
    if(shadow)mesh.renderOrder=-50;
    parent.add(mesh);return mesh;
  };
  this.leaves=build('Forest / windblown crowns',leafVS,leafFS);
  this.shade=build('Forest / local shade',shadeVS,shadeFS,true);
 }
 update(parent,active,eye,focus){
  const u=this.terrain.uniforms,spec=this.mobile?VEGETATION_RANGES.mobile:VEGETATION_RANGES.desktop;
  const h=eye.length()-R,speed=this.speed;
  const clear=()=>{
    if(this.leaves)this.leaves.visible=this.shade.visible=false;
    this.count=0;this.selected=[];this.shortBatches=[];
    this.plants.canopy=this.plants.shrubs=this.plants.grass=this.plants.palms=0;
  };
  if(h>6050||h< -20){if(this.count)clear();this.timer=0;return;}
  if(this.uniforms){
    this.uniforms.uBreeze.value=u.uGust?.value.x||0;
    this.uniforms.uSpeed.value=speed;
  }
  if(this.timer++%(speed>180?9:6)&&this.lastEye.distanceToSquared(eye)<125**2)return;
  this.lastEye.copy(eye);
  const range=spec.tree,rows=this.rows;rows.length=0;
  for(const q of active){
   if(q.l<11||!q.g.userData.hasLand)continue;
   const d=this.d.copy(q.center).sub(eye),dist=d.length();
   if(dist>.75*q.size+range||d.dot(focus)<.47*dist-.75*q.size)continue;
   rows.push(q);
  }
  rows.sort((a,b)=>a.center.distanceToSquared(eye)-b.center.distanceToSquared(eye));
  const deadline=performance.now()+.86,selected=[];let total=0;
  for(const q of rows){
   let data=this.cache.get(q);
   if(data===undefined){
    if(performance.now()>deadline)continue;
    data=scatterTrees(q,this.N,this.mobile);
    this.cache.set(q,data);
   }
   if(!data)continue;
   selected.push(q);total+=data.length/10;
   if(total>=(this.mobile?7900:29500))break;
  }
  // The canopy has priority. Understory uses the remaining instance slots,
  // generation deadline and vertex upload. Retire each layer only once faded.
  let free=(this.mobile?7900:29500)-total;
  const shortBatches=[];
  for(let layer=0;layer<2&&free>0;layer++){
   if(speed>=(layer?68:180))continue;
   const near=layer?spec.grass:spec.shrub,cache=this.understory[layer];
   let allowance=Math.min(free,layer?spec.grassCap:spec.shrubCap);
   for(const q of rows){
     if(q.l<(layer?16:14)||q.center.distanceToSquared(eye)>(near+q.size*.76)**2)continue;
     let data=cache.get(q);
     if(data===undefined){
       if(performance.now()>deadline)continue;
       data=scatterLayer(q,this.N,this.mobile,4+layer);cache.set(q,data);
     }
     if(!data)continue;
     const n=Math.min(data.length/10,allowance);
     shortBatches.push({q,data,n,layer});free-=n;allowance-=n;
     if(allowance<=0)break;
   }
  }
  if(!total&&!shortBatches.length){clear();return;}
  if(!this.geometry)this.init(parent);
  this.uniforms.uBreeze.value=u.uGust?.value.x||0;
  this.uniforms.uSpeed.value=speed;
  this.uniforms.uGroundRange.value.set(spec.shrub,spec.grass);
  this.leaves.visible=true;
  const nearest=rows[0];
  this.shade.visible=!this.mobile&&eye.distanceTo(nearest.center)<2450+nearest.size*.7;
  if(this.selected.length===selected.length&&selected.every((q,i)=>q===this.selected[i])&&
     this.shortBatches.length===shortBatches.length&&shortBatches.every(({data,n},i)=>
       this.shortBatches[i].data===data&&this.shortBatches[i].n===n))return;
  this.selected=selected;this.shortBatches=shortBatches;
  this.anchor.copy(eye);this.leaves.position.copy(eye);this.shade.position.copy(eye);
  this.uniforms.uUp.value.copy(eye).normalize();
  // If the buffer fills first, roll off the last stands ahead of the
  // effective range. No sudden wall of missing trees over a dense valley.
  const last=selected.at(-1);
  this.uniforms.uRange.value=last&&total*10>=this.values.length?
   Math.min(range,Math.max(760,last.center.distanceTo(eye)-last.size*.18)):range;
  let k=0,palms=0;
  const append=(q,a,n)=>{
    const d=this.d.copy(q.center).sub(eye),len=Math.min(this.values.length-k,n*10);
    this.values.set(len===a.length?a:a.subarray(0,len),k);
    for(const end=k+len;k<end;k+=10){
      this.values[k]+=d.x;this.values[k+1]+=d.y;this.values[k+2]+=d.z;
      if(this.values[k+7]===6||this.values[k+7]===7)palms++;
    }
  };
  for(const q of selected){const data=this.cache.get(q);append(q,data,data.length/10);}
  this.plants.canopy=k/10;this.plants.palms=palms;
  this.plants.shrubs=0;this.plants.grass=0;
  for(const {q,data,n,layer} of shortBatches){
   const base=k;append(q,data,n);this.plants[layer?'grass':'shrubs']+=(k-base)/10;
  }
  this.buffer.clearUpdateRanges();this.buffer.addUpdateRange(0,k);this.buffer.needsUpdate=true;
  this.count=this.geometry.instanceCount=k/10;
 }
 dispose(){
   if(this.geometry){
    for(const m of [this.shade,this.leaves]){m.removeFromParent();m.material.dispose();}
    this.geometry.dispose();
   }
   this.atlas.dispose();this.cache=new WeakMap();this.understory=[];this.shortBatches.length=0;this.selected.length=this.rows.length=0;
 }
}
