// Procedural tree crowns, rooted on the actual displayed terrain triangles.
// No image files, separate DEM, raycasts or moving ground-space grids.
import * as T from './vendor/three.module.min.js';
import {WORLD_SEED,R} from './terrain.js';
import {TERRAIN_HORIZON_GLSL} from './terrain-horizon.js';
import {LOW_MIST_GLSL,PLANET_LIGHT_GLSL} from './natural-light.js';

const clamp=x=>Math.max(0,Math.min(1,x));
// The pole-facing component of the slope changes sign at the equator.
// A dry, steep, sun-facing slope loses canopy. Stream banks retain shade.
// Use terrain attributes only: a passing shower must never move a tree.
export function canopyRetention(radialY,normalY,up,dry,bank){
 const aspect=clamp((up*radialY-normalY)*radialY*3.6);
 const drainage=clamp((1-up)*4);
 return 1-(.09+.24*aspect)*drainage*clamp(.35+dry*1.6)*(1-clamp(bank*1.6));
}
function random(x){
 x=Math.imul(x^(x>>>16),0x7feb352d);
 x=Math.imul(x^(x>>>15),0x846ca68b);
 return ((x^(x>>>16))>>>0)/4294967296;
}
import {crowns,groveAtlas,crownPalette,CROWN_TYPES,BOUGH_START,ATLAS_COLUMNS,ATLAS_ROWS,REDWOOD,SEQUOIA} from './vegetation-atlas.js';

// Atlas cells 0–3 are the two original conifers and two broadleaf shapes.
// Short vegetation has independent, nested world grids. Palm crowns replace
// some low, warm coastal trees and share the full canopy range.
export const VEGETATION_RANGES=Object.freeze({
 desktop:Object.freeze({tree:5250,shrub:480,grass:132,shrubCap:2900,grassCap:2000}),
 mobile:Object.freeze({tree:2950,shrub:265,grass:76,shrubCap:840,grassCap:500})
});
// World seed + face grid address. An observer or floating-origin shift
// cannot move an established tree. Ignore skirts, water and steep talus.
const GROVE=30;
export function scatterTrees(q,N,coarse){return scatterLayer(q,N,coarse,0);}
export function scatterLayer(q,N,coarse,kind){
 const grove=kind===GROVE,short=kind===4||kind===5,grass=kind===5;
 if(grove&&(q.l>16||q.l<10))return null;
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
 const level=grove?16:short?grid:Math.max(q.l,Math.min(19,q.l+6,coarse?18:18+(q.l>=14?1:0)));
 const count=2**(level-q.l),out=[],stride=N/count,span=N+1;
 const edge=level<=18,root=new T.Vector3(),A=root.clone(),B=root.clone(),C=root.clone(),normal=root.clone();
 const cold=latitude>.57,temperate=!short&&latitude>.52&&latitude<.74;
 // Old growth occupies a subset of the level 18 grid. When a nearby
 // stand refines, keep the parent tree in the child containing its root.
 const seedBase=WORLD_SEED^(q.f*1741)^Math.imul(kind,0x3183d57b);
 const gridSeed=(x,y)=>Math.imul(x,0x3de29b3d)^Math.imul(y,0x1f123bb5)^seedBase;
 for(let j=0;j<count;j++)for(let i=0;i<count;i++){
   let X=q.i*count+i,Y=q.j*count+j,seed=gridSeed(X,Y),oldGrowth=temperate&&level===18;
   let u0=.03+.94*random(seed),v0=.03+.94*random(seed+1);
   if(temperate&&level===19){
    const parent=gridSeed(X>>1,Y>>1),px=.06+1.88*random(parent),py=.06+1.88*random(parent+1);
    if((px|0)===(X&1)&&(py|0)===(Y&1)){
     u0=px-(X&1);v0=py-(Y&1);X>>=1;Y>>=1;seed=parent;oldGrowth=true;
    }
   }
   const x=(i+u0)*stride,y=(j+v0)*stride;
   const ix=x|0,iy=y|0,a=iy*span+ix,u=x-ix,v=y-iy;
   let I,J,K,s,t;
   // Use the same diagonal and barycentric coordinates as the parent mesh.
   const cross=q.ridgeIndex?q.ridgeIndex[6*(iy*N+ix)+2]===a+span:(ix+iy)&1;
   if(cross){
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
   if(!short&&marsh<=.22&&!desert)
    chance*=canopyRetention(q.normal.y,normal.y,exposure,dry,bank);
   if(grove){
    if(alt<22||desert||marsh>.22||exposure<.84)continue;
    // A coarser global grid samples the same humidity, frost, river,
    // exposure and shelf limits. Break the treeline into uneven pockets.
    const growth=.5+.26*Math.sin(.79*X+.28*Y+.86*Math.cos(.19*Y))+.24*Math.cos(.65*Y-.42*X);
    const cover=clamp(.52+growth*.94);
    if(random(seed+2)>clamp(chance*1.61)*cover*clamp((exposure-.84)*10))continue;
    root.copy(A).addScaledVector(B,s).addScaledVector(C,t);
    const old=temperate&&dry<.23&&bare<.14&&exposure>.92&&g-r>16&&bank<.48&&shelf;
    const belt=old&&shore<.115&&alt>32&&alt<820?4:old&&alt>1170&&alt<2130?6:
       (cold||alt>1330?0:2);
    const height=(belt===4?98:belt===6?82:belt===0?31:26)*(.63+.22*growth+.33*random(seed+4));
    const width=Math.min(202,q.size/count)*(1.08+.34*growth+.51*random(seed+6));
    out.push(root.x,root.y,root.z,normal.x,normal.y,normal.z,height,
       belt+(random(seed+7)>.5?1:0),random(seed+5),width);
    continue;
   }
   const density=.68+.26*Math.sin(.115*X+1.47*Math.cos(.15*Y))+.24*Math.cos(.32*Y+.19*X)+.17*random(seed+7);
   chance*=clamp(density)*clamp((exposure-.711)*5);
   if(random(seed+2)>chance)continue;
   root.copy(A).addScaledVector(B,s).addScaledVector(C,t);
   // A shared patch bias produces small mixed stands, independent of camera
   // movement. Substitute species within the existing instance budget.
   const patch=random(gridSeed(X>>2,Y>>2)^0x64d95ac3);
   const pick=.62*random(seed+11)+.38*patch;
   if(marsh>.22){
    const cattail=short&&!grass&&tide<.12&&latitude<.78&&pick<.47;
    const height=short?(grass?1.29:1.92):6.25;
    out.push(root.x,root.y,root.z,normal.x,normal.y,normal.z,height*(.73+.68*random(seed+4)),short?(cattail?23:8):9,random(seed+5),short?.91:1.74);
    continue;
   }
   if(desert){
    const agave=short&&!grass&&latitude<.58&&bank<.32&&alt<1300&&pick<.35;
    const height=short?(grass?.39:agave?1.14:.86):6.5;
    out.push(root.x,root.y,root.z,normal.x,normal.y,normal.z,height*(.7+.82*random(seed+4)),short?(grass?11:agave?22:10):12,random(seed+5),short?1.58:1.63);
    continue;
   }
   if(short){
    const fern=grass&&!alpine&&dry<.19&&(bank>.25||g-r>25)&&pick<.44;
    const h=(grass?(fern?.53:.36):1.04)*(1+1.1*random(seed+4));
    out.push(root.x,root.y,root.z,normal.x,normal.y,normal.z,h,fern?21:alpine&&!grass?15:kind,random(seed+5),
       (grass?1.15:1.24)+random(seed+6)*.57);
    continue;
   }
   if(palmSite>0&&exposure>.895&&random(seed+6)<palmSite){
     const curved=random(seed+3)<.5;
     out.push(root.x,root.y,root.z,normal.x,normal.y,normal.z,
        (curved?14:11)*(.75+.57*random(seed+4)),curved?6:7,random(seed+5),curved?.80:1.06);
     continue;
   }
   // Mild, humid lowlands near the shelf favour coast redwoods. The
   // separate montane belt supports broad, shorter giant sequoias.
   if(oldGrowth&&dry<.23&&bare<.14&&exposure>.92&&g-r>16&&bank<.48&&shelf){
    const coastal=shore<.115&&alt>32&&alt<820;
    const upland=alt>1170&&alt<2130;
    if((coastal||upland)&&pick<(coastal?.46:.35)){
     const size=random(seed+4),height=coastal?48+46*size:42+39*size;
     out.push(root.x,root.y,root.z,normal.x,normal.y,normal.z,height,coastal?REDWOOD:SEQUOIA,
       random(seed+5),(coastal?.211:.32)+.073*random(seed+6));
     continue;
    }
   }
   const fir=cold||alt>1330;
   const willow=bank>.26&&alt<1250&&latitude<.7&&random(seed+8)<bank;
   const birch=latitude>.43&&latitude<.78&&alt<1610&&random(seed+10)<.36;
   let variant=willow?14:birch?13:(fir?0:2)+(random(seed+3)>.48?1:0);
   let stature=fir?14:11,width=willow?1.4:birch?.72:fir?.91:1.11;
   if(bank>.21&&alt<1250&&latitude<.46&&pick<.45){
    variant=20;stature=9;width=.69;
   }else if(bank>.19&&alt<1290&&latitude>=.46&&latitude<.78&&pick<.43){
    variant=17;stature=19;width=.44;
   }else if(latitude<.39&&alt<680&&dry<.17&&g-r>16&&pick<.37){
    variant=18;stature=13;width=1.54;
   }else if(!willow&&latitude>.39&&latitude<.67&&shore<.085&&alt<820&&dry>.12&&pick<.31){
    variant=19;stature=12;width=1.04;
   }else if(!willow&&fir&&latitude>.47&&alt<2160&&pick<.43){
    variant=16;stature=16;width=.71;
   }
   const height=stature*(edge?1.38:1)*(.76+.78*random(seed+4))*(.74+.26*chance);
   out.push(root.x,root.y,root.z,normal.x,normal.y,normal.z,height,variant,random(seed+5),width*(edge?1.38:1)*(.87+.26*random(seed+16)));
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
 uniform float uOceanTime,uRange,uBreeze,uWeatherHaze,uSpeed,uWeatherVisibility,uHeight;
 // The caster and its projection share the individual crown and handedness.
 float crownSide(){return tree.y+(tree.y>=${REDWOOD}.&&tree.z>.5?4.:0.);}
 float crownMirror(){return fract(tree.z*3.)<.5?-1.:1.;}
 vec2 atlasUV(float tile,vec2 uv){
   float row=floor(tile/${ATLAS_COLUMNS}.);
   return (vec2(tile-row*${ATLAS_COLUMNS}.,row)+uv)/vec2(${ATLAS_COLUMNS}.,${ATLAS_ROWS}.);
 }
 vec2 crownUV(float tile){
   return atlasUV(tile,vec2(.5+crownMirror()*.988*position.x,.004+.992*position.y));
 }
 vec3 standEast(){
   return normalize(cross(uUp,abs(uUp.y)<.999?vec3(0.,1.,0.):vec3(1.,0.,0.)));
 }
 uniform vec2 uGroundRange;
 float plantFade(float k,float d){
   bool brush=k==4.||k==8.||k==10.||k==15.||k==22.||k==23.,grass=k==5.||k==11.||k==21.;
   float r=grass?uGroundRange.y:(brush?uGroundRange.x:uRange);
   // Fade projected size and visibility continuously before retiring the
   // entire short layer. Crowns continue to mark the skyline at jet speed.
   float fast=grass?smoothstep(21.,68.,uSpeed):(brush?smoothstep(72.,180.,uSpeed):0.);
   r*=1.-.44*fast;
   r=mix(r,min(r,3.*max(150.,uWeatherVisibility)),smoothstep(.44,.85,uWeatherHaze));
   float thinning=smoothstep(.52*tree.z,.52*tree.z+.48,fast);
   return (1.-thinning)*(1.-smoothstep(.59*r,r,d));
 }
 varying vec3 vLeaf;
 varying vec3 vLight;
 varying vec4 vTint;
`;
const leafPalette=`
 varying vec4 vBase,vTip;
 varying vec2 vPlan;
 varying vec3 vAirT,vAirL;
`;
const canopyAir=PLANET_LIGHT_GLSL+LOW_MIST_GLSL+TERRAIN_HORIZON_GLSL+`
 void canopyLight(vec3 eye,float d,float height){
   float bed=uHeight-dot(eye,uUp);
   meridianAirFactors(d,uHeight,bed+height,vLight.y,-vLight.z,vAirT,vAirL);
   vec4 mist=meridianMist(normalize(uUp+root/6371000.),d,uHeight,bed,height,vLight.y,-vLight.z);
   vAirT*=1.-mist.a;
   vAirL=mix(vAirL,mist.rgb,mist.a);
 }`;
const leafVS=parameters+leafPalette+canopyAir+`
 uniform vec4 uCrownBase[${CROWN_TYPES.length}],uCrownTop[${CROWN_TYPES.length}];
 varying vec2 vCrownPlane;
 void main(){
  vec3 eye=cameraPosition-(modelMatrix*vec4(root,1.)).xyz;
  float d=max(1.,length(eye)),t=position.y;
  float farFade=plantFade(tree.y,d);
  if(farFade<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec3 V=eye/d,right=cross(uUp,V);
  right=dot(right,right)<.000001?standEast():normalize(right);
  float h=tree.x*farFade;
  float gust=sin(tree.z*8.+1.54*uOceanTime)+.45*sin(2.33*uOceanTime+tree.z);
  bool giant=tree.y>=${REDWOOD}.;
  float shortPlant=(tree.y==4.||tree.y==5.||tree.y==8.||tree.y==10.||tree.y==11.||tree.y==15.||(tree.y>=21.&&tree.y<=23.))?1.:0.;
  vec3 lean=uFlowAlong*min(.043,uBreeze*.0022)*(.57+.38*gust)*(1.+2.6*shortPlant);
  if(giant)lean*=.27;
  float tile=crownSide(),mirror=crownMirror();
  vec3 stem=uUp*t+lean*t*t+right*position.x*tree.w;
  float across=dot(right,uSun);
  vPlan=vec2(0.);vCrownPlane=vec2(0.);
  if(shortPlant>0.||tree.y==6.||tree.y==7.||tree.y==20.){
   vec3 vertical=normalize(mix(uUp,cross(V,right),smoothstep(.27,.91,dot(uUp,V))));
   stem+=(vertical-uUp)*(t-.37);
  }else if(dot(uUp,V)>.43){
   // Keep trunks upright on approach. Reuse the two plan views for
   // pointed and spreading crowns, sized and coloured by species.
   bool spire=tree.y<2.||tree.y==16.||tree.y==${REDWOOD}.;
   float center=giant?.78:spire?.57:.68;
   vec3 toEye=eye-h*center*uUp;
   float elevation=dot(uUp,toEye)/max(1.,length(toEye));
   float plan=smoothstep(giant?.66:.43,giant?.92:.81,elevation);
   if(plan>0.){
    float width=tree.w*(giant?1.:spire?.79:tree.y==13.?.84:1.);
    vec3 offsetXZ=position.x*right+(t-.5)*cross(uUp,right);
    stem=mix(stem,center*(uUp+center*lean)+width*offsetXZ,plan);
    // Anchor the texture and the horizontal normal axes to the stand.
    // At nadir the view-facing square may turn, the crown does not.
    vec3 E=standEast(),N=cross(uUp,E);
    vCrownPlane=vec2(mirror*dot(offsetXZ,E),dot(offsetXZ,N));
    vPlan=vec2(dot(N,uSun),plan);
    across=mix(across,dot(E,uSun),plan);
   }
  }
  vec3 p=root+h*stem;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  #include <logdepthbuf_vertex>
  vLeaf=vec3(crownUV(tile),t);
  vBase=uCrownBase[int(tree.y)];
  vTip=uCrownTop[int(tree.y)];
  float ds=dot(uUp,uSun);
  vLight=vec3(mirror*across,ds,dot(uSun,V));
  vec2 light=terrainLight(normalize(uUp+root/6371000.));
  vTint=vec4(tree.z,light.x*smoothstep(-.025,.24,ds),d,tree.y);
  // The stand is local to the eye. Use the same air as the ground, evaluated
  // at each end of the tree so a tall crown can stand clear of valley haze.
  canopyLight(eye,d,h*dot(stem,uUp));
 }`;
const leafFS=leafPalette+`
 ${PLANET_LIGHT_GLSL}
 #include <common>
 #include <logdepthbuf_pars_fragment>
 uniform sampler2D uCrown;
 uniform float uSpeed;
 uniform float uWeatherHaze,uRange,uWeatherVisibility;
 #ifndef TIMBER
 varying vec2 vCrownPlane;
 #endif
 varying vec3 vLeaf;
 varying vec3 vLight;
 varying vec4 vTint;
 void main(){
  // Reduce the negative LOD bias for fine blades and narrow palm fronds.
  // Footprints wider than a leaf then integrate into a stable crown.
  float lodBias=mix(vTint.w>=24.?-.84:vTint.w>3.5?-.52:-1.02,-.13,smoothstep(70.,215.,uSpeed));
  #ifdef TIMBER
    vec4 leaf=vPlan.x<0.?vec4(.5,.5,.63,1.):texture2D(uCrown,vLeaf.xy,lodBias);
  #else
    vec4 leaf=texture2D(uCrown,vLeaf.xy,lodBias);
    if(vPlan.y>0.){
      bool spire=vTint.w<2.||vTint.w==16.||vTint.w==${REDWOOD}.;
      float col=spire?${CROWN_TYPES.length%ATLAS_COLUMNS}.:${(CROWN_TYPES.length+1)%ATLAS_COLUMNS}.;
      vec2 uv=(vec2(col,1.)+.5+.98*clamp(vCrownPlane,-.5,.5))/vec2(${ATLAS_COLUMNS}.,${ATLAS_ROWS}.);
      vec4 cap=texture2D(uCrown,uv,lodBias);
      cap*=1.-smoothstep(.228,.25,dot(vCrownPlane,vCrownPlane));
      leaf=mix(leaf,cap,vPlan.y);
    }
  #endif
  if(leaf.a<.39)discard;
  #include <logdepthbuf_fragment>
  leaf.rgb/=max(.56,leaf.a);
  vec2 slope=2.*leaf.rg-1.;
  float day=smoothstep(-.116,.163,vLight.y);
  vec2 projected=mix(vLight.yz,vec2(vPlan.x,vLight.y),vPlan.y);
  float sun=clamp(.19+.87*dot(slope,vec2(vLight.x,projected.x))+.44*projected.y,.0,1.);
  #ifdef TIMBER
    if(vPlan.x<0.){
      // Shade bark from its radial normal. Fade longitudinal furrows
      // below pixel scale to avoid shimmer during a pass.
      float grain=dot(vLeaf.xy,vec2(22.,35.))+1.5*sin(16.*vLeaf.z);
      leaf.b*=.91+.14*sin(grain)*(1.-smoothstep(.78,3.,fwidth(grain)));
      sun=clamp(.16+.84*vLight.x,0.,1.);
    }
  #endif
  float t=mix(vLeaf.z,1.,vPlan.y);
  float blend=vBase.w<0.?(vBase.w< -1.5?t*t:t):smoothstep(vBase.w,vTip.w,t);
  vec3 foliage=mix(vBase.rgb,vTip.rgb,blend);
  // Chlorophyll-rich shadowed leaves reflect much less yellow than the
  // sunlit crown. Deciduous undersides keep a cooler, softer value.
  foliage*=mix(vec3(.63,.73,.86),vec3(1.02,1.,1.),sun);
  foliage=mix(foliage,vec3(dot(foliage,vec3(.26,.65,.09))),.14);
  foliage*=mix(vec3(.68,.74,.80),vec3(1.26,1.13,.92),vTint.x);
  vec3 beam=mix(vec3(1.58,.68,.24),vec3(1.08,.98,.82),smoothstep(.035,.56,vLight.y));
  // Skylight falls away under the crown. Backlighting reaches the eye
  // through the outer sprays and thin edges, even on the shaded side.
  float edge=clamp(dot(slope,slope)+1.-leaf.a,0.,1.);
  float through=smoothstep(.08,.94,-vLight.z)*smoothstep(.22,.67,t);
  #ifdef TIMBER
    if(vPlan.x<0.)through=0.;
  #endif
  float sky=.38+.62*t;
  vec3 shade=vec3(.132,.189,.264)*sky+beam*vTint.y*(1.-.82*uWeatherHaze)*
    (sun*(.58+1.36*t)+through*(.12+1.28*edge)*vec3(1.34,1.,.58));
  vec3 col=foliage*(.085+1.4*leaf.b)*mix(vec3(.028,.046,.089)*sky,shade,day);
  col=col*vAirT+vAirL;
  // Match the ground's air column through the same rain and cloud bank.
  float veil=(1.-exp(-vTint.z/max(150.,uWeatherVisibility)))*uWeatherHaze;
  col=mix(col,meridianWeatherAir(vLight.y,0.,-vLight.z,day),clamp(veil,0.,.94));
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`;
const shadeVS=parameters+TERRAIN_HORIZON_GLSL+`
 varying vec2 vFoot;
 void main(){
  float d=length(cameraPosition-(modelMatrix*vec4(root,1.)).xyz);
  float fade=(1.-smoothstep(870.,2450.,d))*plantFade(tree.y,d);
  if(fade<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
  // Project the vertical stem along the solar ray into its supporting
  // triangle. Limit oblique projections before the local plane breaks down.
  float beam=dot(face,uSun);
  vec3 projectionRay=uUp-uSun*(dot(face,uUp)/max(.05,beam));
  float reach=length(projectionRay);
  vec3 fall=reach>.001?projectionRay/reach:normalize(cross(face,abs(face.y)<.9?vec3(0,1,0):vec3(1,0,0)));
  vec3 side=normalize(cross(fall,face));
  float width=tree.w,depth=min(2.3,reach);
  float spread=width*.54/(1.+depth);
  // Extend the same quad under the bole, including the sunward half
  // of its diffuse contact patch. Preserve the profile's projected UV.
  float along=mix(-.21*width,depth+.79*spread,position.y);
  float t=(along+.21*spread)/(depth+spread);
  vec3 p=root+min(.12,.016*tree.x)*face+tree.x*fade*(side*position.x*width+fall*along);
  vLeaf=vec3(atlasUV(crownSide(),vec2(.5+.988*crownMirror()*position.x,.004)),t);
  vFoot=vec2(along/width,fade*(1.-smoothstep(250.,740.,d)));
  vec2 horizon=terrainLight(normalize(uUp+root/6371000.));
  float direct=horizon.x*smoothstep(.0,.21,dot(uUp,uSun))*smoothstep(.04,.38,beam);
  vLight=vec3(position.x*2.,fade*(1.-.81*uWeatherHaze)*direct,1.-smoothstep(420.,1200.,d));
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  #include <logdepthbuf_vertex>
 }`;
const shadeFS=`
 #include <common>
 #include <logdepthbuf_pars_fragment>
 uniform sampler2D uCrown;
 varying vec3 vLeaf;
 varying vec3 vLight;
 varying vec2 vFoot;
 void main(){
  #include <logdepthbuf_fragment>
  vec2 uv=vec2(vLight.x,2.*vLeaf.z-1.);
  float soft=1.-smoothstep(.04,1.,dot(uv,uv));
  vec2 shadowUV=vLeaf.xy+vec2(0.,.992*max(0.,vLeaf.z)/${ATLAS_ROWS}.);
  float shape=texture2D(uCrown,shadowUV,1.32).a*step(0.,vLeaf.z);
  float shade=mix(.43*soft,.68*shape+.11*soft,vLight.z);
  float contact=.29*vFoot.y*(1.-smoothstep(.001,.044,.25*vLight.x*vLight.x+vFoot.x*vFoot.x));
  gl_FragColor=vec4(.006,.014,.024,mix(shade*vLight.y,1.,contact));
 }`;

// The two nearest layers share a terrain-fixed trunk and folded branch
// shader. Large trees add a ring of flared roots and higher, longer boughs.
export const BOUGH_LIMIT=76,WOOD_LIMIT=192;
const woodVS=parameters+leafPalette+canopyAir+`
 uniform vec4 uCrownTop[${CROWN_TYPES.length}];
 uniform float uWoodRange,uBoughRange;
 attribute vec4 limb; // layer (negative for bark), angle, reach, atlas cell
 void main(){
   vec3 eye=cameraPosition-(modelMatrix*vec4(root,1.)).xyz;
   float d=max(1.,length(eye)),layer=limb.x;
   #ifdef GIANT
    float fade=(1.-smoothstep(.47*uBoughRange,uBoughRange,d))*(1.-smoothstep(105.,188.,uSpeed));
   #else
    float fade=(1.-smoothstep(.54*uWoodRange,uWoodRange,d))*(1.-smoothstep(85.,156.,uSpeed));
   #endif
   if(fade<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
   float a=limb.y+tree.z*6.2831853;
   vec3 east=standEast();
   vec3 radial=east*cos(a)+cross(uUp,east)*sin(a);
   float gust=sin(tree.z*8.+1.54*uOceanTime)+.45*sin(2.33*uOceanTime+tree.z);
   vec3 lean=uFlowAlong*min(.043,uBreeze*.0022)*(.57+.38*gust);
   #ifdef GIANT
    lean*=.27;
    bool coast=tree.y==${REDWOOD}.;
    float base=(coast?.295:.386)+.086*step(.5,tree.z)+.048*fract(tree.z*7.);
   #else
    bool spire=tree.y<2.||tree.y==16.;
    bool flatTop=tree.y==12.||tree.y==19.;
    float base=spire?.17:flatTop?.61:.32;
   #endif
   float facing=dot(radial,uSun),ds=dot(uUp,uSun),tip=position.x;
   bool bark=layer<0.;
   vec3 offset,tint;
   float t;
   if(bark){
     // Let the opaque inner crown take over above the first branches.
     t=position.y==1.?base+.069:position.y;
     #ifdef GIANT
      offset=radial*position.x*tree.w;
      tint=coast?vec3(.126,.060,.036):vec3(.163,.080,.049);
      tint*=.64+.36*limb.z+.16*smoothstep(0.,.18,t);
     #else
      offset=radial*position.x*(.88+.32*tree.z);
      tint=tree.y==13.?vec3(.39,.35,.264):vec3(.135,.078,.044);
     #endif
     tint*=.72+.37*facing;
     vLeaf=vec3(cos(a),sin(a),max(t,0.));
   }else{
     #ifdef GIANT
      float spread=coast?1.-.794*layer:1.-.63*layer*layer;
      float reach=tree.w*limb.z*spread;
      float sway=sin(1.87*uOceanTime+limb.y+tree.z*8.)*min(.09,uBreeze*.003);
      // A drooping fan, banked independently on either side of the
      // leader. The raised midrib remains visible along a level sightline.
      float fold=.18*tip*(layer-.63)-.54*abs(position.z)+position.z*position.y;
      t=mix(base,.952,layer)+reach*fold;
      offset=reach*(radial*tip+cross(radial,uUp)*position.z+uFlowAlong*(tip*sway));
     #else
      float spread=spire?1.-.82*layer:sqrt(max(.04,1.-pow(abs(1.46*layer-.57),2.)));
      float reach=tree.w*limb.z*spread;
      float rise=spire?-.064:flatTop?.046:.101;
      t=mix(base,.883,layer)+tip*rise-abs(position.z)*(spire?.21:.13);
      offset=reach*(radial*tip+cross(radial,uUp)*position.z);
     #endif
     tint=uCrownTop[int(tree.y)].rgb*(.76+.25*tip+.17*facing);
     vLeaf=vec3(atlasUV(limb.w,.005+.99*vec2(tip,.5+position.z/.97)),t);
   }
   vec3 p=root+tree.x*(uUp*t+lean*t*t+fade*offset);
   gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
   #include <logdepthbuf_vertex>
   vPlan=vec2(bark?-1.:0.,0.);
   vBase=vTip=vec4(tint,-1.);
   vLight=vec3(facing,ds,dot(uSun,eye/d));
   float lit=terrainLight(normalize(uUp+root/6371000.)).x;
   vTint=vec4(tree.z,lit*smoothstep(-.025,.24,ds),d,tree.y);
   canopyLight(eye,d,tree.x*t);
 }`;

function makeBranches(parent,uniforms,giant){
 const p=[],index=[],limbs=[];
 const sides=giant?8:6,layers=giant?24:14;
 const profile=giant?[[.15,-.036],[.085,.114],[.043,1]]:[[.023,-.026],[.007,1]];
 for(let i=0;i<sides;i++){
   const a=2*Math.PI*i/sides,foot=giant&&i%2?.69:1;
   for(let j=0;j<profile.length;j++){
     const [radius,t]=profile[j];
     p.push(radius*(j?1:foot),t,0);
     limbs.push(-1,a,foot,0);
     if(j){
       const k=profile.length*i+j-1,n=profile.length*((i+1)%sides)+j-1;
       index.push(k,n,k+1,k+1,n,n+1);
     }
   }
 }
 for(let i=0;i<layers;i++){
   const n=p.length/3,a=i*2.399963+.39*random(i+364);
   const r=giant?.41+.25*random(i+613):.41+.18*random(i+85);
   const bank=giant?.86*(random(i+477)-.5):0;
   for(const z of [-.485,0,.485])for(const x of [0,1]){
     p.push(x,bank,z);
     limbs.push(i/layers,a,r,BOUGH_START+(i&1));
   }
   for(let k=n;k<n+4;k+=2)index.push(k,k+1,k+2,k+1,k+3,k+2);
 }
 const limit=giant?BOUGH_LIMIT:WOOD_LIMIT;
 const name=giant?'Old growth / radial boughs':'Forest / stems and folded branches';
 const g=new T.InstancedBufferGeometry();
 g.setIndex(index);
 g.setAttribute('position',new T.Float32BufferAttribute(p,3));
 g.setAttribute('limb',new T.Float32BufferAttribute(limbs,4));
 const instances=new T.InstancedInterleavedBuffer(new Float32Array(limit*10),10,1).setUsage(T.DynamicDrawUsage);
 for(const [name,n,k] of [['root',3,0],['face',3,3],['tree',4,6]])
   g.setAttribute(name,new T.InterleavedBufferAttribute(instances,n,k));
 const material=new T.ShaderMaterial({name,vertexShader:woodVS,fragmentShader:leafFS,uniforms,side:T.DoubleSide,
   defines:giant?{TIMBER:1,GIANT:1}:{TIMBER:1}});
 const m=new T.Mesh(g,material);m.name=material.name;m.frustumCulled=false;
 m.userData.distances=new Float32Array(limit);
 m.userData.uploaded=0;
 g.instanceCount=0;m.visible=false;parent.add(m);
 return m;
}

// A terrain-aligned cluster spans the tangent plane across its width. The
// roots follow slope, but gravity keeps trunks upright. Fade into the ground
// canopy for steep look-down angles, where side views would read as strips.
const groveVS=parameters+leafPalette+canopyAir+`
 uniform float uGroveRange;
 void main(){
  vec3 eye=cameraPosition-(modelMatrix*vec4(root,1.)).xyz;
  float d=max(1.,length(eye)),t=position.y;
  vec3 V=eye/d;
  vec3 right=cross(uUp,V);
  right*=inversesqrt(max(dot(right,right),.00001));
  float near=smoothstep(uRange*(.30+.18*tree.z),uRange*(.61+.22*tree.z),d);
  float far=1.-smoothstep(uGroveRange*(.54+.27*tree.z),uGroveRange,d);
  float gaze=smoothstep(.16,.50,dot(V,uUp));
  float fade=near*far*(1.-gaze)*smoothstep(.0012,.0038,tree.x/d);
  if(fade<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
  float young=tree.y<4.?1.:0.;
  vPlan=vec2(fade*(1.-young*.15),position.x);
  float width=min(tree.w,mix(3.08,3.60,young)*tree.x)*position.x;
  float tilt=dot(face,right)/max(.62,dot(face,uUp));
  float h=tree.x*(.68+.32*fade);
  vec3 p=root+right*width+uUp*(h*(t-.06)-width*tilt);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  #include <logdepthbuf_vertex>
  vLeaf=vec3((tree.y+.5+.982*crownMirror()*position.x)/8.,.012+.976*t,t);
  float ds=dot(uUp,uSun);
  vLight=vec3(dot(right,uSun)*crownMirror(),ds,dot(uSun,V));
  vec2 shade=terrainLight(normalize(uUp+root/6371000.));
  vTint=vec4(tree.z,shade.x*smoothstep(-.035,.23,ds),d,tree.y);
  canopyLight(eye,d,h*t);
 }`;
const groveFS=leafPalette+PLANET_LIGHT_GLSL+`
 #include <common>
 #include <logdepthbuf_pars_fragment>
 varying vec3 vLeaf,vLight;
 varying vec4 vTint;
 uniform sampler2D uStands;
 uniform float uWeatherHaze,uWeatherVisibility;
 void main(){
  vec4 spray=texture2D(uStands,vLeaf.xy,-.54);
  float edge=1.-smoothstep(.27,.50,abs(vPlan.y));
  float opacity=smoothstep(.056,.57,spray.a)*vPlan.x*edge;
  if(opacity<.018)discard;
  #include <logdepthbuf_fragment>
  vec3 leaf=spray.rgb/max(.37,spray.a);
  float day=smoothstep(-.116,.163,vLight.y);
  float lit=clamp(.33+.79*dot(2.*leaf.rg-1.,vLight.xy)+.42*vLight.z,0.,1.);
  vec3 base=(vTint.w==2.||vTint.w==3.)?vec3(.070,.125,.043):vec3(.047,.089,.050);
  base*=mix(vec3(.72,.80,.86),vec3(1.31,1.15,.96),vTint.x);
  vec3 beam=mix(vec3(1.62,.69,.26),vec3(1.08,.99,.86),smoothstep(.03,.59,vLight.y));
  float through=smoothstep(.25,.93,-vLight.z)*vLeaf.z;
  vec3 light=vec3(.14,.22,.31)*(.52+.48*vLeaf.z)+
    beam*vTint.y*(1.-.82*uWeatherHaze)*(.6+1.5*vLeaf.z)*(lit+.38*through);
  vec3 col=base*(.10+1.36*leaf.b)*(.72+.34*smoothstep(.04,.66,vLeaf.z))*mix(vec3(.023,.044,.09),light,day);
  col=col*vAirT+vAirL;
  float veil=(1.-exp(-vTint.z/max(150.,uWeatherVisibility)))*uWeatherHaze;
  col=mix(col,meridianWeatherAir(vLight.y,0.,-vLight.z,day),clamp(veil,0.,.94));
  gl_FragColor=vec4(col,opacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`;

class DistantStands{
 constructor(){
  this.cache=new WeakMap();this.rows=[];this.selection=[];this.mesh=null;this.planes=Array.from({length:4},()=>new T.Vector3());
  this.anchor=new T.Vector3();this.direction=new T.Vector3();this.count=0;
 }
 init(parent,owner){
  const geometry=new T.InstancedBufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([-.5,0,0,.5,0,0,.5,1,0,-.5,1,0],3));
  geometry.setIndex([0,1,2,0,2,3]);
  const buffer=this.buffer=new T.InstancedInterleavedBuffer(new Float32Array((owner.mobile?1200:5200)*10),10,1).setUsage(T.DynamicDrawUsage);
  for(const [key,n,i] of [['root',3,0],['face',3,3],['tree',4,6]])
   geometry.setAttribute(key,new T.InterleavedBufferAttribute(buffer,n,i));
  this.atlas=groveAtlas(owner.atlas);
  const uniforms={...owner.uniforms,uStands:{value:this.atlas},uGroveRange:{value:0},uUp:{value:new T.Vector3()}};
  const mat=new T.ShaderMaterial({uniforms,side:T.DoubleSide,vertexShader:groveVS,fragmentShader:groveFS,
    transparent:true,depthWrite:false});
  mat.forceSinglePass=true;
  this.mesh=new T.Mesh(geometry,mat);this.mesh.name='Forest / distant mixed stands';this.mesh.renderOrder=-49;
  this.mesh.frustumCulled=false;parent.add(this.mesh);
 }
 hide(){
  if(this.mesh)this.mesh.visible=false;
  this.count=0;this.selection.length=0;
 }
 update(owner,parent,active,eye,focus,frustum,near){
  const u=owner.terrain.uniforms;
  // At a small render extent, leaf groups cover a fraction of a pixel.
  // Hand off earlier to the mip-filtered ground canopy. Keep a minimum
  // of two kilometres of overlap with near trees even on small screens.
  const focal=owner.pixelFocal||480;
  const resolution=clamp((focal-144)/288);
  const max=owner.mobile?8700:9200+6400*resolution;
  const range=(u.uWeatherHaze?.value??0)>.8?Math.min(max,4*(u.uWeatherVisibility?.value??1e8)):max;
  if(range<near*.55){this.hide();return;}
  const rows=this.rows;rows.length=0;
  for(const q of active){
   if(q.l<10||q.l>16||!q.g.userData.hasLand||!q.g.attributes?.position)continue;
   const d=owner.d.copy(q.center).sub(eye),dist=d.length();
   if(dist>range+.82*q.size||dist+.82*q.size<near*.34||d.dot(focus)<.31*dist-.8*q.size)continue;
   if(frustum&&q.g.boundingBox&&!frustum.intersects(q.g.boundingBox,d.x,d.y,d.z,490+.085*dist))continue;
   rows.push(q);
  }
  rows.sort((a,b)=>a.center.distanceToSquared(eye)-b.center.distanceToSquared(eye));
  const end=performance.now()+(owner.mobile?.29:.58),selected=[];
  for(const q of rows){
   let a=this.cache.get(q);
   if(a===undefined){
    if(performance.now()>=end)continue;
    a=scatterLayer(q,owner.N,owner.mobile,GROVE);
    this.cache.set(q,a);
   }
   if(a)selected.push(q);
  }
  if(!selected.length){this.hide();return;}
  if(this.count&&this.range===range&&this.near===near&&this.anchor.distanceToSquared(eye)<160**2&&
     this.direction.dot(focus)>.997&&this.selection.length===selected.length&&
     selected.every((q,k)=>q===this.selection[k])&&this.clipped===!!frustum&&
     (!frustum||this.planes.every((p,i)=>p.distanceToSquared(frustum.planes[i])<.073**2)))return;
  this.clipped=!!frustum;
  if(frustum)for(let i=0;i<4;i++)this.planes[i].copy(frustum.planes[i]);
  if(!owner.geometry)owner.init(parent);
  if(!this.mesh)this.init(parent,owner);
  this.selection=selected;this.range=range;this.near=near;
  this.direction.copy(focus);this.anchor.copy(eye);
  const dst=this.buffer.array,planes=frustum?.planes;
  const up=this.mesh.material.uniforms.uUp.value.copy(eye).normalize();
  const capacity=owner.mobile?dst.length:Math.min(dst.length,10*Math.round(1600+3600*resolution));
  let k=0,limit=range;
  outer:for(const q of selected){
   const a=this.cache.get(q),d=owner.d.copy(q.center).sub(eye);
   next:for(let j=0;j<a.length;j+=10){
    const x=d.x+a[j],y=d.y+a[j+1],z=d.z+a[j+2],d2=x*x+y*y+z*z;
    if(d2>(range+180)**2||d2<(near*.38-180)**2)continue;
    const dist=Math.sqrt(d2);
    if(-(x*up.x+y*up.y+z*up.z)>.50*dist+265||a[j+6]<.0012*(dist-180))continue;
    const guard=432+.08*dist;
    if(planes)for(let l=0;l<4;l++){
     const p=planes[l];if(x*p.x+y*p.y+z*p.z< -guard)continue next;
    }
    if(k>=capacity){limit=Math.min(range,Math.max(near*1.55,q.center.distanceTo(eye)-q.size*.24));break outer;}
    dst[k]=x;dst[k+1]=y;dst[k+2]=z;
    for(let i=3;i<10;i++)dst[k+i]=a[j+i];
    k+=10;
   }
  }
  const m=this.mesh;
  this.count=m.geometry.instanceCount=k/10;m.visible=k>0;
  if(!k)return;
  m.position.copy(eye);

  m.material.uniforms.uGroveRange.value=limit;
  this.buffer.clearUpdateRanges();this.buffer.addUpdateRange(0,k);this.buffer.needsUpdate=true;
 }
 dispose(){
  this.hide();this.rows.length=0;
  if(this.mesh){
   this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.material.dispose();this.atlas.dispose();
  }
 }
}

// Keep the closest trees across tile boundaries. Cache travel margins
// in the buffer so moving the camera only changes a draw count.
function uploadBranches(m,roots,dst,anchor,uniform,range){
 if(!m)return;
 const buf=m.geometry.attributes.root.data,distances=m.userData.distances;
 const n=m.userData.uploaded=Math.min(distances.length,roots.length);
 if(!n)return;
 const dist2=i=>dst[i]**2+dst[i+1]**2+dst[i+2]**2;
 roots.sort((a,b)=>dist2(a)-dist2(b));
 uniform.value=roots.length>n?Math.min(range,.96*Math.sqrt(dist2(roots[n]))):range;
 for(let i=0;i<n;i++){
   distances[i]=dist2(roots[i]);
   for(let j=0;j<10;j++)buf.array[i*10+j]=dst[roots[i]+j];
 }
 m.position.copy(anchor);
 buf.clearUpdateRanges();buf.addUpdateRange(0,n*10);buf.needsUpdate=true;
}
function drawBranches(m,enabled,range){
 const {distances,uploaded}=m.userData;
 let n=0,end=enabled?uploaded:0;
 const r2=range*range;
 while(n<end){
   const mid=(n+end)>>>1;
   if(distances[mid]<r2)n=mid+1;
   else end=mid;
 }
 m.geometry.instanceCount=n;
 m.visible=n>0;
}

export class ForestDisplay{
 get farCount(){return this.distant.count;}
 constructor(material,N){
  this.distant=new DistantStands();this.atlas=crowns();this.terrain=material;this.N=N;this.cache=new WeakMap();this.rows=[];this.timer=0;
  this.understory=[new WeakMap(),new WeakMap()];this.speed=0;this.shortBatches=[];
  this.plants={canopy:0,shrubs:0,grass:0,palms:0,redwoods:0,sequoias:0};
  this.anchor=new T.Vector3();this.d=new T.Vector3();this.mobile=false;
  this.clipPlanes=Array.from({length:4},()=>new T.Vector3());this.clipped=false;
  this.wood=null;this.nearTrees=[];this.boughs=null;this.nearGiants=[];
  this.geometry=null;this.count=0;this.selected=[];this.lastEye=new T.Vector3();
  this.lastFocus=new T.Vector3();this.shadeCount=0;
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
  const uniforms=this.uniforms={uUp:{value:this.anchor.clone().normalize()},uHeight:u.uHeight??{value:0},uSun:u.uSun,uOceanTime:u.uOceanTime,
   uMist:u.uMist??{value:0},uDetail:u.uDetail??{value:null},
   uChartNorth:u.uChartNorth,uChartEast:u.uChartEast,uHorizon:u.uHorizon,uReliefMap:u.uReliefMap,
   uFlowAlong:u.uFlowAlong??{value:new T.Vector3()},uRange:{value:4800},uWoodRange:{value:245},uBoughRange:{value:440},uBreeze:{value:0},
   uGroundRange:{value:this.mobile?new T.Vector2(265,76):new T.Vector2(480,132)},uSpeed:{value:0},
   ...crownPalette(),uCrown:{value:this.atlas},uWeatherHaze:u.uWeatherHaze,uWeatherVisibility:u.uWeatherVisibility??{value:1e8}};
  // The shadow shader fades to zero at 2450 m. Reuse the same GPU buffer,
  // but give the shorter draw its own instance count.
  const shadows=new T.InstancedBufferGeometry();
  shadows.setIndex(g.index);
  for(const [key,attribute] of Object.entries(g.attributes))shadows.setAttribute(key,attribute);
  const build=(name,vertexShader,fragmentShader,shadow=false)=>{
    const mat=new T.ShaderMaterial({name,vertexShader,fragmentShader,uniforms,side:T.DoubleSide,transparent:shadow,depthWrite:!shadow});
    mat.forceSinglePass=true;
    const mesh=new T.Mesh(shadow?shadows:g,mat);mesh.name=name;mesh.frustumCulled=false;
    mesh.visible=false;mesh.position.copy(this.anchor);
    if(shadow)mesh.renderOrder=-50;
    parent.add(mesh);return mesh;
  };
  this.leaves=build('Forest / windblown crowns',leafVS,leafFS);
  this.shade=build('Forest / local shade',shadeVS,shadeFS,true);
 }
 _woodView(eye){
  if(!this.wood&&!this.boughs)return;
  const travel=this.anchor.distanceTo(eye);
  if(this.wood)drawBranches(this.wood,!this.mobile&&this.speed<156,this.uniforms.uWoodRange.value+travel);
  if(this.boughs)drawBranches(this.boughs,!this.mobile&&this.speed<188,this.uniforms.uBoughRange.value+travel);
 }
 _shadows(eye){
  const g=this.shade.geometry;
  // On a large move use the full set until the next buffer refresh.
  g.instanceCount=this.anchor.distanceToSquared(eye)<128**2?this.shadeCount:this.count;
  this.shade.visible=!this.mobile&&g.instanceCount>0&&this.uniforms.uUp.value.dot(this.uniforms.uSun.value)>0;
 }
 update(parent,active,eye,focus,frustum=null){
  const u=this.terrain.uniforms,spec=this.mobile?VEGETATION_RANGES.mobile:VEGETATION_RANGES.desktop;
  const h=eye.length()-R,speed=this.speed;
  const clear=()=>{
    if(this.leaves)this.leaves.visible=this.shade.visible=false;
    for(const m of [this.boughs,this.wood])if(m){m.visible=false;m.geometry.instanceCount=m.userData.uploaded=0;}
    this.nearTrees.length=this.nearGiants.length=0;
    this.count=0;this.selected=[];this.shortBatches=[];
    this.plants.canopy=this.plants.shrubs=this.plants.grass=this.plants.palms=this.plants.redwoods=this.plants.sequoias=0;
  };
  if(h>8300||h< -20){this.distant.hide();if(this.geometry)clear();this.timer=0;return;}
  if(this.uniforms){
    this.uniforms.uBreeze.value=u.uGust?.value.x||0;
    this.uniforms.uSpeed.value=speed;
  }
  if(this.count)this._shadows(eye);
  this._woodView(eye);
  // Cache against the actual uploaded view. A change of FOV or bank can
  // move a side plane even with an unchanged forward direction.
  const planes=frustum?.planes;
  const stale=(this.selected.length||this.shortBatches.length)&&(this.clipped!==!!planes||
    this.anchor.distanceToSquared(eye)>110**2||
    planes&&this.clipPlanes.some((p,i)=>p.distanceToSquared(planes[i])>.06**2));
  if(!stale&&this.timer++%(speed>180?9:6)&&this.lastEye.distanceToSquared(eye)<125**2&&
     this.lastFocus.dot(focus)>.998)return;
  this.lastEye.copy(eye);this.lastFocus.copy(focus);
  const range=Math.round(spec.tree*(this.telephoto?1:.68)),rows=this.rows;rows.length=0;
  for(const q of active){
   if(h>6050||q.l<11||!q.g.userData.hasLand)continue;
   const d=this.d.copy(q.center).sub(eye),dist=d.length();
   if(dist>.75*q.size+range||d.dot(focus)<.47*dist-.75*q.size)continue;
   // Guard for plant/shadow extent, the next 125 m of travel and a
   // 3.6 degree view turn before the next stand selection.
   if(frustum&&q.g.boundingBox&&!frustum.intersects(q.g.boundingBox,d.x,d.y,d.z,355+.065*range))continue;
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
  const last=selected.at(-1);
  const reach=last&&total>=(this.mobile?7900:29500)?
   Math.min(range,Math.max(760,last.center.distanceTo(eye)-last.size*.18)):range;
  this.distant.update(this,parent,active,eye,focus,frustum,reach);
  if(this.uniforms)this.uniforms.uRange.value=reach;
  if(!total&&!shortBatches.length){clear();return;}
  if(!this.geometry)this.init(parent);
  this.uniforms.uBreeze.value=u.uGust?.value.x||0;
  this.uniforms.uSpeed.value=speed;
  this.uniforms.uGroundRange.value.set(spec.shrub,spec.grass);
  this.leaves.visible=true;

  if(!stale&&this.selected.length===selected.length&&selected.every((q,i)=>q===this.selected[i])&&
     this.shortBatches.length===shortBatches.length&&shortBatches.every(({data,n},i)=>
       this.shortBatches[i].data===data&&this.shortBatches[i].n===n))return;
  this.clipped=!!planes;
  if(planes)for(let i=0;i<4;i++)this.clipPlanes[i].copy(planes[i]);
  this.selected=selected;this.shortBatches=shortBatches;
  this.anchor.copy(eye);this.leaves.position.copy(eye);this.shade.position.copy(eye);
  this.uniforms.uUp.value.copy(eye).normalize();
  // If the buffer fills first, roll off the last stands ahead of the
  // effective range. No sudden wall of missing trees over a dense valley.
  this.uniforms.uRange.value=reach;
  let k=0,palms=0,redwoods=0,sequoias=0;this.shadeCount=0;
  const dst=this.values,nearTrees=this.nearTrees,nearGiants=this.nearGiants;
  nearTrees.length=nearGiants.length=0;
  const append=(q,a,n)=>{
    const d=this.d.copy(q.center).sub(eye);
    for(let j=0;j<n*10&&k<dst.length;j+=10){
      const x=a[j]+d.x,y=a[j+1]+d.y,z=a[j+2]+d.z,dist2=x*x+y*y+z*z;
      if(dist2>(range+128)**2)continue;
      const shadow=dist2<(2450+129)**2;
      // Keep the complete projected silhouette, including a grazing cast
      // shadow and the travel/rotation margin above. Cull only after the
      // terrain hierarchy and deterministic density decisions are complete.
      if(planes){
        const radius=a[j+6]*(shadow&&!this.mobile?3.05:1.84);
        const guard=radius+112+.061*Math.sqrt(dist2);
        let outside=false;
        for(let i=0;i<4;i++){
          const p=planes[i];
          if(x*p.x+y*p.y+z*p.z < -guard){outside=true;break;}
        }
        if(outside)continue;
      }
      dst[k]=x;dst[k+1]=y;dst[k+2]=z;
      for(let i=3;i<10;i++)dst[k+i]=a[j+i];
      if(shadow)this.shadeCount=k/10+1;
      const type=a[j+7];
      if(type>=REDWOOD&&!this.mobile&&dist2<554**2)nearGiants.push(k);
      if(dist2<357**2&&!this.mobile&&(type<4||type===9||type>=12&&type<=14||type>=16&&type<=19))
        nearTrees.push(k);
      if(type===6||type===7)palms++;
      else if(type===REDWOOD)redwoods++;
      else if(type===SEQUOIA)sequoias++;
      k+=10;
    }
  };
  // Budget priority is unchanged. Pack the short-range plants before
  // the distance-ordered canopy so shadows need only the near prefix.
  this.plants.shrubs=0;this.plants.grass=0;
  for(const {q,data,n,layer} of shortBatches){
   const base=k;append(q,data,n);this.plants[layer?'grass':'shrubs']+=(k-base)/10;
  }
  const shortCount=k/10;
  for(const q of selected){const data=this.cache.get(q);append(q,data,data.length/10);}
  this.plants.canopy=k/10-shortCount;this.plants.palms=palms;
  this.plants.redwoods=redwoods;this.plants.sequoias=sequoias;
  if(nearGiants.length)this.boughs??=makeBranches(parent,this.uniforms,true);
  if(nearTrees.length)this.wood??=makeBranches(parent,this.uniforms,false);
  uploadBranches(this.boughs,nearGiants,dst,this.anchor,this.uniforms.uBoughRange,440);
  uploadBranches(this.wood,nearTrees,dst,this.anchor,this.uniforms.uWoodRange,245);
  this._woodView(eye);
  this.buffer.clearUpdateRanges();
  if(k){this.buffer.addUpdateRange(0,k);this.buffer.needsUpdate=true;}
  this.count=this.geometry.instanceCount=k/10;this._shadows(eye);
 }
 dispose(){
   if(this.geometry){
    for(const m of [this.shade,this.leaves]){m.removeFromParent();m.material.dispose();}
    this.shade.geometry.dispose();this.geometry.dispose();
   }
   for(const m of [this.boughs,this.wood])if(m){
     m.removeFromParent();m.material.dispose();m.geometry.dispose();
   }
   this.nearTrees.length=this.nearGiants.length=0;
   this.distant.dispose();this.atlas.dispose();this.cache=new WeakMap();this.understory=[];this.shortBatches.length=0;this.selected.length=this.rows.length=0;
 }
}
