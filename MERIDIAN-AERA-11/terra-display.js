// Canonical native surface display. Reuses the sole planetary authority and
// retains the exact Cube-Sphere geometry, scheduler, material and tile backing.
import * as T from './vendor/three.module.min.js';
import {AircraftShadow,AIRCRAFT_SHADOW_GLSL} from './aircraft-shadow.js';
import {ViewFrustum} from './view-frustum.js';
import {RiverDisplay} from './river-display.js';
import {ForestDisplay} from './forest-display.js';
import {TerrainHorizon,TERRAIN_HORIZON_GLSL} from './terrain-horizon.js';
import {oceanConstants,waterSkyGLSL} from './hydrosphere-display.js';
import {VesselSurface} from './vessel-surface.js';
import {REGIONAL_OCEAN_GLSL,WATER_COLUMN_GLSL} from './regional-ocean.js';
import {CRYOSPHERE_GLSL,createCryoMaterialGLSL} from './cryosphere-display.js';
import {LOW_MIST_GLSL,PLANET_LIGHT_GLSL} from './natural-light.js';
import {shadowUniforms,SHADOW_VERTEX_GLSL,SHADOW_FRAGMENT_GLSL} from './cloud-shadow.js';
import {R,WORLD_SEED,terrainFeatureSite,terrainRenderKernel} from './terrain.js';
import {dir,N,TILE,SW,vertexCount,selectTerrainEdges,TerrainSubmissions,topology,SplitSamples,patchRows,patch,childKey,makeTile,validateGroup} from './terra-mesh.js';
import {TerrainChannel} from './terra-channel.js';
const {coastCore,provinceCharts}=terrainRenderKernel;
const sat = x => x < 0 ? 0 : x > 1 ? 1 : x;
const mix = (a,b,t) => a + (b-a)*t;
function sm(a,b,x) {const u=sat((x-a)/(b-a));return u*u*(3-2*u);}
// A periodic, entirely code-generated four-channel material stamp (no downloaded image).
function makeDetail() {
 const s=128,data=new Uint8Array(s*s*4);
 function hash(x,y){let a=Math.imul(x+2793,1597334677)^Math.imul(y+731,3812015801);a=Math.imul(a^(a>>>16),2246822507);return ((a^(a>>>13))>>>0)/4294967296;}
 function noise(x,y,f){
   const X=x*f,Y=y*f,I=Math.floor(X),J=Math.floor(Y),u=X-I,v=Y-J;
   const k=f-1,uu=u*u*(3-2*u),vv=v*v*(3-2*v);
   return mix(mix(hash(I&k,J&k),hash((I+1)&k,J&k),uu),mix(hash(I&k,(J+1)&k),hash((I+1)&k,(J+1)&k),uu),vv);
 }
 for(let j=0;j<s;j++)for(let i=0;i<s;i++){
  const x=i/s,y=j/s,k=(j*s+i)*4;
  const a=noise(x,y,4),b=noise(x,y,8),c=noise(x,y,16),d=noise(x,y,32),e=noise(x,y,64);
  const fb=.28*a+.28*b+.24*c+.14*d+.06*e;
  // R stores the relief field, A the vegetation mask. Bake the periodic
  // derivatives after the complete height field is available.
  // A periodic soft-cell crown mask occupies alpha: at low altitude it reads as
  // clumps of canopy instead of a noisy green carpet, without adding draw calls.
  const gx=Math.floor(16*x),gy=Math.floor(16*y);let d1=9,d2=9;
  for(let yy=gy-1;yy<=gy+1;yy++)for(let xx=gx-1;xx<=gx+1;xx++){
    const dx=16*x-(xx+.16+.68*hash(xx&15,yy&15)),dy=16*y-(yy+.16+.68*hash((xx&15)+57,(yy&15)-81));
    const dd=dx*dx+dy*dy;
    if(dd<d1){d2=d1;d1=dd;}else if(dd<d2)d2=dd;
  }
  const crown=.26+.61*sm(0.,.42,Math.sqrt(d2)-Math.sqrt(d1))+.13*e;
  data[k]=255*fb;data[k+3]=255*crown;
 }
 const relief=(x,y)=>data[4*((y&(s-1))*s+(x&(s-1)))];
 const encode=g=>Math.min(255,Math.max(0,Math.round(127.5+4.5*g)));
 for(let j=0;j<s;j++)for(let i=0;i<s;i++){
   const k=(j*s+i)*4;
   data[k+1]=encode(relief(i+1,j)-relief(i-1,j));
   data[k+2]=encode(relief(i,j+1)-relief(i,j-1));
 }
 const tex=new T.DataTexture(data,s,s,T.RGBAFormat);
 tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.generateMipmaps=true;tex.needsUpdate=true;return tex;
}
// Seamless 420 m material patch. R is fractured rock, GB are signed
// slopes, A is the upper envelope of overlapping elliptical crowns.
// Keep the ocean, mist and water sparkle on their original field.
function makeLand(){
 const n=256,size=n*n,d=new Uint8Array(4*size),canopy=new Float32Array(size);
 const at=(x,y)=>(x&255)+((y&255)<<8);
 let seed=64381;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 for(let i=0;i<990;i++){
  const x=n*rand(),y=n*rand(),r=2.3+5.2*rand(),s=r*(.70+.56*rand()),h=.43+.56*rand();
  for(let j=Math.floor(y-s);j<=y+s;j++)for(let k=Math.floor(x-r);k<=x+r;k++){
   const v=1-((j-y)/s)**2-((k-x)/r)**2;
   if(v<=0)continue;
   const index=at(k,j);
   canopy[index]=Math.max(canopy[index],h*v*(.58+.42*v));
  }
 }
 // Warp narrow strata with a broader, periodic displacement. Billow
 // ridges meet at sharp contacts that survive into the lower mip levels.
 const field=new Float32Array(size);
 for(let freq=4,weight=.52;freq<=128;freq*=2,weight*=.61){
  const src=Float32Array.from({length:freq*freq},()=>rand()-.5),mask=freq-1;
  for(let y=0;y<n;y++){
   const t=y*freq/n,k=t|0,a=k*freq,b=((k+1)&mask)*freq,v=sm(0,1,t-k);
   for(let x=0;x<n;x++){
    const p=x*freq/n,i=p|0,j=(i+1)&mask,u=sm(0,1,p-i);
    field[y*n+x]+=weight*mix(mix(src[a+i],src[a+j],u),mix(src[b+i],src[b+j],u),v);
   }
  }
 }
 const byte=v=>Math.round(255*Math.max(0,Math.min(1,v)));
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const k=at(x,y),t=field[k],j=at(x+23+Math.round(t*18),y+91);
  const split=Math.abs(field[j]+.33*t);
  d[4*k]=byte(.44+.78*t+.18*sm(.004,.079,split)-.12*(1-sm(.003,.027,split)));
  d[4*k+1]=byte(.5+1.11*(canopy[at(x+1,y)]-canopy[at(x-1,y)]));
  d[4*k+2]=byte(.5+1.11*(canopy[at(x,y+1)]-canopy[at(x,y-1)]));
  d[4*k+3]=byte(canopy[k]);
 }
 const tex=new T.DataTexture(d,n,n,T.RGBAFormat);
 tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.magFilter=T.LinearFilter;
 tex.minFilter=T.LinearMipmapLinearFilter;tex.generateMipmaps=true;
 tex.name='Terrain / weathered bedrock and canopy';tex.needsUpdate=true;
 return tex;
}
function makeMat(sun,hydroBindings) {
 if(!hydroBindings?.surface?.uSeaAtlas||!hydroBindings?.regional?.uSeaRegions)throw TypeError('Terrain needs Hydrosphere water bindings');
 const detail=makeDetail();let land;
 try{return new T.ShaderMaterial({name:'Meridian / terrain', uniforms:{uPanelCover:{value:new T.Vector4(0,0,0,0)},uPanelViewport:{value:new T.Vector4()}, uLand:{value:land=makeLand()},uGroundLobe:{value:new T.Matrix3().multiplyScalar(0)},uGroundReturn:{value:new T.Vector3(.09,.091,.104)},uCatchment:{value:new T.Vector4()},uDownstream:{value:new T.Vector3(1,0,0)},uAcross:{value:new T.Vector3(0,0,1)},uNightMoon:{value:new T.Vector3()},uSun:{value:sun.clone().normalize()},uHeight:{value:0},uReliefDetail:{value:1},uMist:{value:0},uWeatherHaze:{value:0},uWeatherVisibility:{value:1e8},...hydroBindings.surface,uTurfOffset:{value:new T.Vector4()},uDetail:{value:detail},...hydroBindings.regional,...shadowUniforms(detail)}, extensions:{derivatives:true},
 vertexShader:`
 ${SHADOW_VERTEX_GLSL}
 ${TERRAIN_HORIZON_GLSL}
 ${LOW_MIST_GLSL}
 attribute float aCurvature;attribute vec3 aHabitat;attribute vec4 aWaters; attribute vec3 aRadial; attribute vec3 aGroundNormal; attribute vec3 aColor; attribute float aShelf; attribute float aSurfaceMSL,aInlandWater;
 varying vec4 vWaters; varying vec3 vRad; varying vec3 vNorm; varying vec3 vEye; varying vec3 vColor; varying float vShelf,vSurfaceMSL,vInlandWater;
 varying vec3 vAirTransmittance,vAirScatter,vDirect;
 varying vec4 vMist;
 #include <common>
 #include <logdepthbuf_pars_vertex>
 void main(){
  vWaters=aWaters;vRad=aRadial;vNorm=aGroundNormal;vColor=aColor;
  // The same riparian and marsh belt remains legible beyond instance range.
  float cover=(1.-aHabitat.z)*(1.-aInlandWater)*step(.00001,aShelf);
  float riverbank=aHabitat.y*(1.-.41*aHabitat.x);
  vColor=mix(vColor,vec3(.247,.398,.201),cover*min(.66,.53*riverbank+.32*aWaters.y));
  vShelf=aShelf;vSurfaceMSL=aSurfaceMSL;vInlandWater=aInlandWater;
  vec4 wp=modelMatrix*vec4(position,1.);vEye=cameraPosition-wp.xyz;
  meridianPrepareShadow(normalize(aRadial),vEye,aSurfaceMSL);
  vTerrainLight=terrainLight(aRadial);
  // Give eroded folds a local sky-access term, even beyond the moving
  // solar chart. The chart already accounts for much of a deep hollow.
  float ridge=max(0.,aCurvature),hollow=max(0.,-aCurvature);
  vTerrainLight.y*=1.-.40*hollow*vTerrainLight.y;
  vColor*=1.+vec3(.103,.089,.071)*ridge-vec3(.134,.105,.073)*hollow;
  // The atmospheric path changes over kilometres. Keep the slope, rock,
  // shore, foam, glints and all weather overlays at fragment frequency.
  float d=length(vEye),mu=dot(aRadial,uSun);
  meridianAirFactors(d,uHeight,aSurfaceMSL,mu,-dot(vEye,uSun)/max(.1,d),vAirTransmittance,vAirScatter);
  vMist=meridianMist(aRadial,d,uHeight,aSurfaceMSL,0.,mu,-dot(vEye,uSun)/max(.1,d));
  vDirect=meridianSurfaceSolarBeam(max(0.,aSurfaceMSL),mu);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  #include <logdepthbuf_vertex>
 }`,
 fragmentShader:`
 #include <common>
 #include <logdepthbuf_pars_fragment>
 uniform vec4 uPanelCover,uPanelViewport;
 #ifdef MERIDIAN_ESTUARY
 uniform vec4 uEstuary;
 #endif
 uniform mat3 uGroundLobe;
 uniform vec3 uGroundReturn,uSun,uNightMoon,uDownstream,uAcross; uniform vec4 uCatchment; uniform vec4 uTurfOffset; uniform float uHeight,uReliefDetail,uWeatherHaze,uWeatherVisibility,uOceanTime; uniform sampler2D uDetail,uLand,uSeaAtlas; uniform vec4 uSeaChart01; uniform vec2 uSeaChart2,uSeaRipple; uniform float uSeaState,uSeaQuality;uniform vec3 uSeaWind,uSeaRun,uSeaReach;uniform vec2 uSeaOffset;
  ${oceanConstants}
 ${REGIONAL_OCEAN_GLSL}
 ${WATER_COLUMN_GLSL}
 ${CRYOSPHERE_GLSL}
 ${createCryoMaterialGLSL([2,5,6].map(k=>terrainFeatureSite(k)),R)}
 ${PLANET_LIGHT_GLSL}
 varying vec4 vWaters; varying vec3 vRad; varying vec3 vNorm; varying vec3 vEye; varying vec3 vColor; varying float vShelf,vSurfaceMSL,vInlandWater;
 varying vec3 vAirTransmittance,vAirScatter,vDirect;
 varying vec4 vMist;
 ${SHADOW_FRAGMENT_GLSL}
 ${AIRCRAFT_SHADOW_GLSL}
 varying vec2 vTerrainLight;
 uniform sampler2D uReliefMap;
 uniform vec4 uHorizon;
 uniform vec3 uChartEast,uChartNorth;
 vec4 stamp(sampler2D tex,vec3 p,vec3 w,out vec3 slope){
  // Keep gradients coherent over the entire fragment quad. The single
  // packed lookup per axis supplies albedo, directional slope and coverage.
  vec4 x=texture2D(tex,p.yz),y=texture2D(tex,p.zx),z=texture2D(tex,p.xy);
  // Decode signed slopes in their own chart, then blend in world space.
  // Flat mips have a neutral slope. No 2x2 screen-derivative stair steps.
  slope=vec3(0.,x.gb-.5)*w.x+vec3(y.b-.5,0.,y.g-.5)*w.y+vec3(z.gb-.5,0.)*w.z;
  vec2 material=x.ra*w.x+y.ra*w.y+z.ra*w.z;
  return vec4(material.x,1.-abs(2.*material.x-1.),.70*material.x+.30*material.y,material.y);
 }
 // Cheap angular sky reflection shared between both ocean LOD paths. Like the
 // sky it has a cool zenith and a grazing optical path: the warm lobe sits
 // only on the solar side, not all around the horizon. No extra pass/texture.
 ${waterSkyGLSL}
 // At orbital distance a statistical facet lobe replaces unresolved normals.
 vec3 farOcean(vec3 base,vec3 N,vec3 V,float day,float ds,float flow,vec3 beam){
   float v=clamp(dot(N,V),0.,1.),f=1.-v;
   float fr=.0204+.9796*f*f*f*f*f;vec3 rr=reflect(-V,N);
   vec3 sky=waterSky(dot(rr,N),dot(rr,uSun),ds,day);
   vec3 sum=V+uSun;float h=max(0.,dot(N,sum*inversesqrt(max(1.e-6,dot(sum,sum)))));
   float gain=(1.-uWeatherHaze*.75)*flow*(.31+.69*smoothstep(-.01,.46,ds));
   return mix(base,sky,.90*fr)+beam*gain*(1.2*pow(h,101.)+.075*pow(h,24.));
 }
 void main(){
  #include <logdepthbuf_fragment>
  // Retain the exact opaque depth for sky, cloud and particle tests.
  // Only bypass material evaluation behind a certified opaque panel.
  if(uPanelCover.x>0.&&gl_FragCoord.w<.5){
    // Make one decision per 2x2 derivative quad. A per-fragment branch
    // leaves undefined mip gradients on either side of the curved edge.
    vec2 centre=floor(gl_FragCoord.xy*.5)*2.+1.;
    vec2 slope=(uPanelViewport.xy-centre)*uPanelViewport.zw;
    if(abs(slope.x)<uPanelCover.x&&slope.y<uPanelCover.y&&
       slope.y>uPanelCover.z+uPanelCover.w*slope.x*slope.x){
      gl_FragColor=vec4(0.,0.,0.,1.);return;
    }
  }
  #ifdef MERIDIAN_WATERLINE
   // VesselSurface surveys the local shore before publishing its wet
   // radius. Coarse parent triangles can interpolate a positive shelf
   // even over deep water and obscure the helm while children stream.
   // The wave mesh reaches sea level at 0.85 radii, inside this seam.
   if(uWaterGrid.w>0.){
    vec2 gap=marineXY(cameraPosition-vEye-uWaterGrid.xyz);
    if(dot(gap,gap)<.79*uWaterGrid.w*uWaterGrid.w)discard;
   }
  #endif
  vec3 N=normalize(vRad);
  float dist=length(vEye);vec3 V=vEye/max(.1,dist);
  // Pixel reconstruction of the *actual* signed zero contour, not an
  // 80-m-wide emissive beach outline. Far subpixel islands remain antialiased.
  float shoreAA=max(.000014,.58*fwidth(vShelf));
  float land=smoothstep(-shoreAA,shoreAA,vShelf), ice=meridianSeaIce(N.y);
  vec3 n=normalize(mix(N,vNorm,land));
  vec3 seaNormal=N;
  float steep=1.-clamp(dot(n,N),0.,1.), outcrop=smoothstep(.051,.25,steep);
  float opticFace=clamp(dot(N,V),0.,1.),bedFoot=dist/(440.*max(.045,opticFace));
  float bedDepth=0.,basinDepth=0.;vec3 water=vec3(0.);
  float sediment=vWaters.z*(1.-land);
  if(land<.9999){
   bedDepth=meridianBedDepth(N,vShelf,bedFoot,basinDepth);
   water=meridianWaterColour(N,bedDepth,basinDepth,bedFoot,opticFace,clamp(dot(N,uSun),0.,1.),vColor);
   #ifdef MERIDIAN_ESTUARY
    // Basin centres are separated by at least acos(.996) on the sphere.
    // vWaters.z encodes tidal flat over land, so gate it at the shoreline.
    if(uEstuary.w>=0.&&dot(N,uEstuary.xyz)>.9997){
     water=estuaryPigment(water,sediment*(.28+.42*uEstuary.w));
     sediment=0.;
    }
   #endif
  }
  // Keep sunlit rock planes distinct while avoiding a fully faceted grid.
  vec3 plane=cross(dFdx(vEye),dFdy(vEye));
  plane*=sign(dot(plane,N))*inversesqrt(max(dot(plane,plane),1.e-14));
  float reliefFace=land*smoothstep(.035,.29,steep)*(1.-smoothstep(13000.,41000.,dist));
  n=normalize(mix(n,plane,.113*reliefFace));
  float cryPixelM=6371000.*max(length(dFdx(N)),length(dFdy(N)));
  vec3 pack=vec3(ice,0.,.5);if(land<.999)pack=cryPack(ice,N,uOceanTime,dist,cryPixelM);
  float floe=pack.x;vec3 packSurface=mix(vec3(.69,.81,.85),vec3(.88,.92,.92),pack.z);
  packSurface=mix(packSurface,vec3(.47,.66,.73),.56*pack.y);
  water=mix(water,packSurface,floe);
  // Land colour is a coarse, geometry-aligned biome field; retain it at orbit
  // distance, and give slopes a restrained mineral tint even beyond the stamp
  // window.  Snow is identified from the cool high-albedo part of the palette,
  // not from latitude alone (high peaks above temperate forests are snow too).
  vec3 ground=vColor;
  float mesoShade=1.,relief=0.;
  // The zero-contour blend still runs both materials. Fully submerged
  // fragments contribute no rock, snow or soil to the output pigment.
  float snowCover=0.,steepRock=0.;
  if(land>0.){
    snowCover=meridianSnowCover(N.y,vSurfaceMSL,steep,.5)*(1.-clamp(vInlandWater,0.,1.));
    snowCover=crySnowFringe(snowCover,N,n,dist);
    ground=mix(ground,vec3(.88,.91,.92),snowCover);
    // Pole-facing slopes retain more snow in the climatic transition band.
    // n-N is physical slope, not detail-texture noise; both hemispheres handled.
    float aspect=(n.y-dot(n,N)*N.y)*sign(N.y);
    float snowFringe=4.*snowCover*(1.-snowCover);
    ground=mix(ground,vec3(.86,.89,.90),max(0.,aspect)*snowFringe*.42);
    steepRock=outcrop*(1.-snowCover);
    ground=mix(ground,vec3(.51,.48,.44),steepRock*.19);
  }
  if(dist<160000.&&land>.0001){
    // True terrain elevation gives cliff faces their own vertical texture
    // coordinate. Rock no longer smears downhill from a radial-only chart.
    vec3 w=abs(n);w=w*w;w=w*w;w/=dot(w,vec3(1));
    vec3 p=vRad*(1.+vSurfaceMSL/6371000.),largeSlope,smallSlope;
    // Replace the tiled local stamp by regional variations from high
    // altitude. Crossfade two fixed scales, so the terrain never swims.
    float regional=smoothstep(11500.,34000.,dist);
    float fine=1.-smoothstep(2500.,23500.,dist);
    vec4 a=vec4(.5),b=vec4(.5);
    largeSlope=vec3(0.);smallSlope=vec3(0.);
    if(regional<1.)a=stamp(uDetail,p*2310.,w,largeSlope);
    if(fine>0.)b=stamp(uLand,p*15169.+vec3(.27,.53,.71)+.09*(a.rrr-.5),w,smallSlope);
    if(regional>0.){
      vec3 hill;
      vec4 broad=stamp(uDetail,p*139.+vec3(.63,.21,.42),w,hill);
      a=mix(a,broad,regional);
      largeSlope=mix(largeSlope,.21*hill,regional);
    }
    float fade=1.-smoothstep(27000.,160000.,dist);
    // Do not shade a land material on full water fragments.  Both land and sea
    // reuse the two existing mipmapped stamps (no extra texture fetches).
    if(land>.0001){
      // Exposed rock faces alternate darker fissures with lighter strata.
      // Fade the fine frequency before it reaches the horizon; lit cliff
      // colours are desaturated while sheltered vegetation remains green.
      float strata=mix(a.b,b.b,fine*.70);
      float mineralPatch=clamp((a.x-.36)*1.8,0.,1.);
      // Wind-scoured faces above the snow line expose dark, broken rock.
      // A coherent outcrop extends down a slope rather than following a
      // horizontal height contour. Keep snow on shoulders and in gullies.
      float cliff=fade*smoothstep(.039,.21,steep);
      float fissure=0.,flake=0.;
      if(cliff>.003&&dist<mix(11200.,34000.,uReliefDetail)){
        // Project a stretched rock grain down the actual slope. Two
        // bands of folded noise give ledges, seams and snow-filled cuts.
        vec3 flank=normalize(n-N*dot(N,n)+.00001*N);
        vec3 along=normalize(cross(N,flank));
        vec3 cut;
        vec3 faceP=p*13417.-N*(vSurfaceMSL*.00158);
        vec4 slate=stamp(uDetail,faceP+vec3(.24,.63,.41)+.15*(a.rrr-.5),w,cut);
        float veins=slate.r-.47+.32*(b.r-.5);
        fissure=1.-smoothstep(.012,.119,abs(veins));
        flake=clamp(3.9*veins,-1.,1.);
        float crackShade=dot(along,cut)*sign(veins);
        float amount=cliff*(1.-smoothstep(11900.,34000.,dist))*(.65+.35*smoothstep(630.,2500.,vSurfaceMSL));
        n=normalize(n+along*clamp(1.74*crackShade,-.48,.48)*amount);
        fissure*=amount;flake*=amount;
      }
      float exposedRock=snowCover*fade*smoothstep(.139,.365,
         1.-dot(n,N)+.31*(a.r-.50)+.25*(b.r-.50)+.061*flake-.052*fissure);
      snowCover*=1.-exposedRock;
      ground=mix(ground,vec3(.26,.254,.249)*(.46+.47*a.r+.59*b.r),exposedRock);
      float rockMask=max(steepRock*fade,.36*exposedRock);
      vec3 rock=mix(vec3(.38,.36,.33),vec3(.68,.64,.56),mix(mineralPatch,strata,.30));
      // A generic grey cliff wash was hiding the colour contrast of strata and
      // darker volcanic outcrops. Mineral variation follows the existing rock
      // colour on warm/dark substrate; neutral rock retains a subdued stamp.
      float preserveStone=max(smoothstep(.09,.25,ground.r-ground.b),
          1.-smoothstep(.23,.43,max(ground.r,max(ground.g,ground.b))));
      rock=mix(rock,ground*(.86+.24*mineralPatch+.048*(strata-.5)),preserveStone);
      ground=mix(ground,rock,rockMask*(.65-.48*exposedRock));
      ground*=1.+(.13*flake-.24*fissure)*(1.-.73*snowCover);
      // Bedding is world-height anchored with a gentle regional dip, wider beds
      // interrupted by narrow resistant sills. High angle/shallow pixel footprints
      // fade unresolved bands. No new texture or per-frame CPU input is required.
      float oxideCliff=smoothstep(.038,.15,vColor.r-vColor.g)*
          smoothstep(.027,.13,vColor.g-vColor.b)*smoothstep(.030,.135,steep)*(1.-snowCover);
      if(oxideCliff>.001){
        float stratHeight=vSurfaceMSL+24000.*dot(N,vec3(.44,-.26,.19));
        float widePhase=stratHeight*.035+.22*sin(stratHeight*.012)+(a.x-.48)*.33;
        float beds=sin(widePhase)*.67+sin(widePhase*2.+.7)*.27;
        float footprint=dist/(535.*max(.10,abs(dot(n,V))));
        float bedFade=1.-smoothstep(15.,68.,footprint);
        float thin=(1.-smoothstep(3.,14.,footprint))*smoothstep(.70,.96,
                   sin(stratHeight*.218+.46*sin(widePhase*2.)));
        ground*=1.+oxideCliff*(.16*beds*bedFade+.075*thin);
      }
      float wood=smoothstep(.018,.095,ground.g-ground.r)*(1.-smoothstep(.41,.62,ground.r));
      wood*=(1.-rockMask)*smoothstep(.034,.12,ground.g-ground.b);
      // A third, much finer band at low altitude. Orient exposed chips
      // down the slope and resolve groups of dark trees in meadow clearings.
      float nearLand=1.-smoothstep(1450.,mix(1800.,8200.,uReliefDetail),dist);
      // Opposing flanks break at a different height as the strata fold.
      float exposed=cliff*(1.-snowCover)*(1.-vInlandWater)*fine;
      if(exposed>.002){
        float layer=.037*vSurfaceMSL+6.2*(a.r-.5)+1.95*(b.r-.5);
        float lamina=(1.-smoothstep(9.,45.,cryPixelM))*sin(layer);
        float chips=smoothstep(.28,.61,b.r+.13*flake+.08*lamina);
        vec3 mineral=mix(vec3(.72,.71,.74),vec3(1.14,1.095,1.02),chips);
        ground*=mix(vec3(1.),mineral*(1.+.07*lamina-.15*fissure),exposed);
      }
      float ledges=0.,meadow=0.;
      vec3 canopySlope=smallSlope;
      smallSlope*=wood;
      if(nearLand>.005){
        vec3 chips;
        vec4 grain3=stamp(uDetail,p*48823.+vec3(.21,.06,.48)+.13*(b.rrr-.5),w,chips);
        // Reuse the fine, mip-filtered land sample. Short plants resolve
        // over sun-bleached clearings and cooler pockets of ground cover.
        meadow=clamp(.5+(grain3.r-.5)*1.65+(grain3.a-.57)*.32+(b.r-.5)*.58,0.,1.);
        float frostRib=nearLand*smoothstep(.066,.27,steep)*snowCover;
        float ribs=smoothstep(.38,.74,.41*b.r+.20*a.r+.39*grain3.x);
        float naked=frostRib*smoothstep(.24,.76,ribs+.28*(b.r-.46));
        ground=mix(ground,vec3(.266,.267,.279)*(.66+.67*grain3.x),naked*.88);
        ledges=nearLand*(.6*rockMask+.64*frostRib);
        smallSlope+=chips*nearLand*(.42+.81*ledges);
        float grainShadow=mix(.65,1.19,smoothstep(.24,.84,.42*b.r+.58*grain3.r));
        ground*=1.+nearLand*(grainShadow-1.)*(.70*wood+.49*ledges);
        // Vein and sediment detail stays visible in dry valleys where
        // the broad triplanar relief would otherwise read as a smooth wall.
        ground*=1.+nearLand*(grain3.x-.49)*(.29+.27*steepRock);
      }
      float foliage=smoothstep(.29,.77,a.x*.65+a.a*.23+b.x*.12+(b.a-.50)*.12*fine);
      // Separate canopy patches and open meadows rather than applying
      // monochrome noise over every biome. Alpha contains soft cells with
      // shaded boundaries; the 16-cell stamp reads as groves at low altitude.
      vec3 canopy=mix(vec3(.74,.81,.64),vec3(1.13,1.09,.94),foliage);
      ground*=mix(vec3(1.),canopy,wood*fade*.42);
      float crown=(b.a-.31)*fine*.19*wood;
      float grain=(a.x-.50)*.24+(b.x-.50)*.23*fine;
      float dry=smoothstep(.025,.25,ground.r-ground.b)*(1.-wood);
      // Wind-sculpted, low-relief sand and sheltered vegetation are less
      // craggy than talus. Dry soil in concavities is a little darker.
      float sand=smoothstep(.09,.24,vColor.r-vColor.g)*smoothstep(.45,.75,vColor.r)*(1.-steepRock)*(1.-snowCover);
      ground*=mix(vec3(1.),vec3(1.045,.952,.845)*(.95+.09*a.x),sand*fade);
      ground*=mix(vec3(1.),vec3(.74,.83,.72),wood*(1.-vTerrainLight.y)*.91);
      // Drier sands remain warm. High snow acquires blue shaded bands
      // without losing the broad snowline inherited from the base palette.
      vec3 frost=mix(vec3(.84,.90,1.0),vec3(1.02,1.01,1.),smoothstep(.23,.68,a.x));
      ground*=mix(vec3(1.),frost,snowCover*fade*.64);
      ground*=1.+fade*(grain+(a.y-.82)*.095)*(1.-ice*.65)+crown;
      ground+=fade*dry*(a.b-.50)*vec3(.038,.024,.009);
      // Tangent-space perturbation on the actual slope, not on the sphere.
      vec3 grad=largeSlope*mix(.20,.38,rockMask)+smallSlope*fine*mix(.21,.45,rockMask);
      vec3 granule=n*dot(n,grad)-grad;
      float amount=fade*(1.-vInlandWater)*(1.-.78*snowCover)*(1.-.46*sand);
      n=normalize(n+granule*amount*inversesqrt(1.+dot(granule,granule)*5.3));
      relief=amount*clamp(.60*(a.x-.5)+.35*(a.y-.6)+.29*fine*(mix(b.r,b.a,wood)-.5),-.47,.32);
      mesoShade=1.+relief*(.62+.45*rockMask);
      float grove=smoothstep(.41,.65,a.x+.21*fine*(b.r-.5)+.15*(a.a-.5));
      ground*=mix(vec3(1.),mix(vec3(.61,.76,.77),vec3(1.03,1.03,.90),grove),amount*wood*(1.-.60*regional));
      // Resolve fine crowns as area coverage when they are too small for
      // separate geometry. The alpha cells already have filtered mipmaps.
      // The scale and colour depend on the same humid forest belt as trees.
      float forest=wood*amount*(1.-smoothstep(1870.,2410.,vSurfaceMSL))*
        smoothstep(5.,46.,vSurfaceMSL)*(1.-smoothstep(19800.,52000.,dist));
      float fill=smoothstep(420.,3240.,dist)*(.65+.35*smoothstep(.09,.39,opticFace));
      float thicket=smoothstep(.29,.68,.53*a.r+.24*a.a+.23*b.r);
      float tips=smoothstep(.03,.70,b.a+.19*(a.a-.5));
      vec3 understory=mix(vec3(.32,.43,.42),vec3(.84,.95,.81),tips);
      ground*=mix(vec3(1.),understory,forest*fill*(.52+.48*thicket));
      // Keep saturated map greens out of the distant landscape.
      vec3 leaf=ground*vec3(1.07,.87,.88);
      ground=mix(ground,mix(leaf,vec3(dot(leaf,vec3(.28,.60,.12))),.36),wood*fade);
      // The large-scale canopy already includes its own occlusion.
      // Avoid multiplying that darkness back into the floor below the trees.
      float undergrowth=nearLand*wood*(1.-snowCover)*(1.-vInlandWater);
      vec3 turf=mix(vec3(.226,.293,.174),vec3(.55,.565,.35),meadow);
      if(dist<180.&&undergrowth>.01&&uReliefDetail>.65&&uTurfOffset.w<100.){
        vec3 bladeSlope;
        vec4 grass=stamp(uDetail,(uTurfOffset.xyz-vEye)*.125,w,bladeSlope);
        float coverage=(1.-smoothstep(48.,180.,dist))*(1.-smoothstep(32.,100.,uTurfOffset.w));
        turf*=1.+coverage*.78*(grass.r-.5);
      }
      ground=mix(ground,turf,(.87-.54*fill)*undergrowth);
      // Contact darkening and a directional highlight survive the handoff
      // from instanced trees to their filtered plan view at high incidence.
      float crownLight=dot(canopySlope,N*dot(N,uSun)-uSun);
      ground*=1.+forest*fine*smoothstep(180.,1130.,dist)*
           (.39*crownLight*vTerrainLight.x-.21*(1.-tips)*thicket);
      ground=mix(ground,ground*vec3(.87,.89,.95),rockMask*.75);
    }
  }
  if(land>.001){
   ground=cryGlacier(ground,N,snowCover,steep,vInlandWater,vSurfaceMSL,dist,cryPixelM);
   float lakeIce=clamp(vInlandWater,0.,1.)*meridianLakeIce(N.y,vSurfaceMSL);
   ground=cryLake(ground,N,lakeIce,dist,cryPixelM);
  }
  // The procedural colour table and water palette are display-referred;
  // convert once before illumination, then let Three transform the output.
  vec3 pigment=clamp(mix(water,ground,land),vec3(.0),vec3(1.));
  vec3 albedo=mix(pigment/12.92,pow((pigment+.055)/1.055,vec3(2.4)),step(vec3(.04045),pigment));
  float ds=dot(N,uSun),day=smoothstep(-.10,.17,ds-meridianHorizonCos(vSurfaceMSL)),diff=max(0.,dot(n,uSun));
  // Planet shadow must suppress direct sunlight even on steep, sun-facing slopes.
  // At the terminator and from orbit keep the analytic horizon crossing.
  bool exactLight=uHeight>32000.||abs(ds)<.105;
  vec3 sunBeam=exactLight?meridianSurfaceSolarBeam(max(0.,vSurfaceMSL),ds):vDirect;
  float sunThroughCloud=meridianDirectTransmission(ds,uWeatherHaze,dist)*vTerrainLight.x;
  sunThroughCloud*=aircraftTransmission(vEye,uSun);
  #ifdef MERIDIAN_WATERLINE
   // Continue the vessel's shaded water into the coarser ring. The
   // distant terrain has its own shadow map, so ease back into that
   // estimate instead of multiplying two estimates of cloud extinction.
   float localWater=(1.-land)*(1.-smoothstep(230.,1750.,dist));
   sunThroughCloud=mix(sunThroughCloud,min(uSeaSky.y,sunThroughCloud),localWater);
  #endif
  // Local valleys receive less sky. Indirect light survives direct occlusion.
  float skyView=1.;
  vec3 skyFill=mix(vec3(.109,.155,.222),vec3(.234,.261,.289),.70*uWeatherHaze);
  // Open ocean has a radial receiver with the entire sky visible.
  // Use the exact horizontal limit of the land bounce expression.
  vec3 bounced=skyFill;
  if(land>0.){
    skyView=.5+.5*clamp(dot(n,N),-1.,1.);
    // Concave walls lose sky but receive part of the surrounding return.
    // Limit the local estimate to the same valley as the observer.
    float local=(1.-smoothstep(4800.,16400.,dist))*land;
    vec3 reflected=uGroundReturn+uGroundLobe*n;
    vec3 floorLight=mix(vec3(.039,.043,.056),.75*reflected,local);
    bounced=mix(floorLight,skyFill,skyView*skyView);
    bounced+=.48*local*reflected*(1.-vTerrainLight.y);
    // A small fraction of the daylight return re-illuminates shaded slopes.
    bounced+=.16*local*reflected*(1.-vTerrainLight.x)*(.3+.7*(1.-skyView));
  }
  vec3 indirect=vec3(.008,.013,.025)+day*bounced*mix(.93,1.,skyView)*vTerrainLight.y;
  // The lunar key follows the very same ECEF direction as the sky disc.
  // Some dark adaptation is built into the night fill for cockpit readability.
  float lunarMu=dot(uNightMoon,N);
  float lunar=(1.-day)*smoothstep(-.016,.19,lunarMu)*(.5-.5*dot(uSun,uNightMoon))*(1.-.72*uWeatherHaze);
  indirect+=(1.-day)*skyView*vec3(.031,.059,.113)+
            lunar*max(0.,dot(n,uNightMoon))*vec3(.113,.169,.264);
  // A low sun lights the surrounding horizon after most of its green/blue
  // direct beam has been removed. Upturned slopes see cool sky while a
  // slope facing the circumsolar horizon receives a warm *diffuse* lobe.
  // It is driven by the actual geometric normal, not orientation of the eye.
  float grazing=meridianSolarWarmth(ds,vSurfaceMSL)*smoothstep(-.085,.069,ds-meridianHorizonCos(vSurfaceMSL));
  float tiltToSun=max(0.,dot(n,uSun)-dot(n,N)*ds);
  vec3 horizonFill=grazing*(vec3(.042,.059,.108)*skyView+
    vec3(.43,.249,.118)*tiltToSun*(.38+.62*sunThroughCloud));
  vec3 light=indirect+horizonFill*vTerrainLight.y+1.61*diff*sunThroughCloud*sunBeam;
  // Cool sky bounce on sheltered slopes, warm direct light on ridges.
  float rockShadow=(1.-smoothstep(.015,.46,diff))*day*land;
  light*=mix(vec3(1.),vec3(.75,.88,1.08),rockShadow);
  light+=day*land*vec3(.14,.06,.013)*diff*sunThroughCloud*sunBeam;
  vec3 col=albedo*light*mesoShade;
  col*=mix(vec3(.68,.80,.97),vec3(1.),.20+.80*sunThroughCloud);
  // Open-water detail is now a directional spectrum, not six mostly static land
  // stamp reads. Materials stay separate on open-ocean/continental fragments.
  float openWater=(1.-land)*(1.-floe);
  if(openWater>.0001 && dist>=155000.){col=mix(col,farOcean(col,N,V,day,ds,sunThroughCloud,sunBeam),openWater);}
  else if(openWater>.0001){
    float face0=max(.012,abs(dot(N,V))), footprint=dist/(440.*face0);
    #ifdef MERIDIAN_WATERLINE
     footprint*=1.-.69*(1.-smoothstep(.04,.43,face0))*(1.-smoothstep(270.,1650.,dist));
    #endif
    float broad=(1.-smoothstep(125.,670.,footprint))*(1.-smoothstep(65000.,155000.,dist));
    float mid=(1.-smoothstep(18.,105.,footprint))*(1.-smoothstep(21000.,70000.,dist));
    float fine=(1.-smoothstep(1.4,12.,footprint))*(1.-smoothstep(1500.,13500.,dist))*mix(.78,1.,uSeaQuality);
    vec4 seaRegion=regionalOcean(N,vec4(uSeaState,uSeaWind));
    float weather=clamp(seaRegion.r,0.,1.),group=.5,crest=.23,foam=0.,wash=0.;vec3 slope=vec3(0.),regionWind=seaRegion.gba;
    float windPatch=.5,glitter=.5;
    {
      vec3 local=cameraPosition-vEye; // rebased ECEF metres
      vec2 metre=uSeaOffset+vec2(dot(local,uSeaRun),dot(local,uSeaReach));
      vec4 fetch=texture2D(uDetail,metre*vec2(.000173,.00041));
      vec2 warp=vec2(fetch.r-.5,fetch.g-.5);
      vec4 a=texture2D(uSeaAtlas,uSeaChart01.xy+vec2(dot(local,OA0),dot(local,OB0))/3900.+.085*warp);
      // Long undulations describe wave groups. A swell several hundred
      // metres wide should not tilt the entire sky by tens of degrees.
      group=mix(fetch.r,a.a,.34);crest=.38+.47*(a.b-.38);
      float nearRatio=mix(.13,.29,smoothstep(220.,3500.,dist));
      // The broad group modulates *unresolved roughness* as well as normals.
      // Very close to a vessel its analytic physical swell remains foremost.
      slope+=((a.r-.5)*OA0+(a.g-.5)*OB0)*broad*nearRatio*(.12+.75*weather);
      if(mid>.001){
        vec2 wuv=uSeaChart01.zw+vec2(dot(local,OA1),dot(local,OB1))/660.+vec2(.25*(a.a-.5)+.055*(a.r-.5),.21*(a.a-.5)+.09*(a.g-.5));vec4 b=texture2D(uSeaAtlas,wuv);
        vec2 stressUV=metre*vec2(.00107,.00328)+.29*warp;
        vec4 gust=texture2D(uDetail,stressUV);
        windPatch=smoothstep(.29,.69,.67*gust.r+.33*fetch.r);
        vec4 chop=texture2D(uSeaAtlas,metre.yx*vec2(.00281,.00451)+.19*(gust.rg-.5));
        vec3 localChop=(chop.r-.5)*uSeaReach+(chop.g-.5)*uSeaRun;
        float rippled=(.54+.86*windPatch)*mid;
        float resolved=1.-smoothstep(3.,32.,footprint);
        slope+=((b.r-.5)*OA1+(b.g-.5)*OB1)*rippled*(.070+.26*weather);
        slope+=localChop*rippled*(.070+.25*weather)*(.14+.86*resolved);
        // Microfacets below the pixel footprint broaden the highlight.
        // Mip-filtered slope noise breaks the remaining long bands.
        slope+=((gust.g-.5)*uSeaRun+(gust.b-.5)*uSeaReach)*rippled*(.038+.22*weather);
        glitter=clamp(.49+.55*(gust.a-.48)+.52*(chop.b-.41),0.,1.);
        crest=mix(crest,.39*b.b+.37*chop.b+.24*gust.a,.69*mid);
        // Sparse streaks at high breaking crests; never a uniformly white sea.
        foam=mid*smoothstep(.61,.96,b.b)*smoothstep(.38,.85,a.b*.58+a.a*.42);
        foam+=rippled*smoothstep(.31,.84,weather)*smoothstep(.63,.93,chop.b)
               *smoothstep(.45,.79,glitter)*(.33+.58*gust.a);
        if(fine>.001){
          vec4 c=texture2D(uSeaAtlas,uSeaChart2+vec2(dot(local,OA2),dot(local,OB2))/72.+vec2(.12*b.a,.18*b.a-.08*b.r));
          vec3 micro=(c.r-.5)*OA2+(c.g-.5)*OB2;
          // Wind biases short facet directions, not the position of the fixed swell.
          micro+=regionWind*dot(micro,regionWind)*(.20+.28*weather);
          slope+=micro*fine*(.17+.38*weather)*(.61+.68*windPatch);
          // Capillary ripples ride the longer crests. Keep this band beside
          // boats even on low, dropping it as soon as it is subpixel. The
          // phase is transported by Hydrosphere across floating-origin moves.
          float nearChop=(1.-smoothstep(.26,1.68,footprint))*(1.-smoothstep(130.,940.,dist));
          if(nearChop>.001){
            vec2 uv=uSeaRipple+vec2(dot(local,OA3),dot(local,OB3))/8.7+.17*(c.ag-.5);
            #ifdef MERIDIAN_WATERLINE
             // At low camera heights the footprint is elongated along
             // the viewing ray. Preserve the across-ray wave ridges.
             vec4 r=texture2D(uSeaAtlas,uv,-.56);
            #else
             vec4 r=texture2D(uSeaAtlas,uv);
            #endif
            vec3 cap=(r.r-.5)*OA3+(r.g-.5)*OB3;
            float energy=nearChop*(.14+.27*weather)*(.75+.58*c.a);
            #ifdef MERIDIAN_WATERLINE
             energy*=1.+.48*smoothstep(.097,.34,footprint);
            #endif
            slope+=energy*cap;
            #ifdef MERIDIAN_WATERLINE
             // Cross-wind facets split long reflections near the hull. The
             // integer change of basis preserves the wrapping chart phase
             // across a rebase. Average slopes to zero towards the horizon.
             float facets=(1.-smoothstep(.065,.59,footprint))*nearChop;
             if(facets>.001){
              vec2 patchUV=vec2(4.*uv.x+2.*uv.y,5.*uv.y-3.*uv.x)+.059*(r.ga-.5);
              vec4 facetsRG=texture2D(uSeaAtlas,patchUV,-.48);
              vec2 grad=mat2(.88,.44,-.53,.86)*(facetsRG.rg-.5);
              slope+=(OA3*grad.x+OB3*grad.y)*(.206+.154*weather)*facets;
              glitter=clamp(glitter+.68*(facetsRG.b-.32)*facets,0.,1.);
              crest+=.29*(facetsRG.b-.32)*facets;
             }
            #endif
            crest+=nearChop*(.28*(r.b-.37)+.36*(c.b-.37));
            foam+=nearChop*smoothstep(.49,.85,weather)*smoothstep(.48,.96,c.b)*r.b*.65;
          }
          foam*=mix(1.,.36+1.13*c.b,fine);
          if(weather>.44&&uSeaQuality>.5){vec2 down=vec2(dot(regionWind,OA1),dot(regionWind,OB1));float tail=texture2D(uSeaAtlas,wuv-down*(.010+.012*weather)).b;
           // Previous high crest stretches downwind, breaks into small cells
           // and dissipates in the trough. No additional pass or framebuffer.
           foam+=.64*smoothstep(.44,.94,weather)*smoothstep(.60,.93,tail)*smoothstep(.35,.77,a.b)*smoothstep(.23,.87,c.a)*(.32+.68*fine);
           // Turbulent remnants lie downwind of old breakers rather than
           // uniformly whitening the sea. Only the strongest sea states.
           float storm=smoothstep(.56,.94,weather);
           if(storm>.001){
            float tail2=texture2D(uSeaAtlas,wuv-down*(.035+.020*weather)).b;
            wash=storm*mid*fine*smoothstep(.50,.84,.57*tail+.43*tail2)*
                 (.30+.70*smoothstep(.38,.79,c.a))*(.16+.62*group);
           }}

        }
      }
      // Fractional, de-correlated bright crests at aerial distances, when
      // individual foam strands are subpixel but the train is still visible.
      foam+=broad*smoothstep(.77,.99,a.b)*smoothstep(.52,.88,a.a)*
            (.04+.11*weather)*smoothstep(.44,.75,glitter);
      foam*=mix(.010,1.45,weather*weather); // no mandatory whitecaps on a calm day
      // Model a depth-limited swash band, NOT an opaque line outlining
      // every island. Sandbank detail is fixed in space; breakers pulse.
      float breakerDepth=mix(.75,5.3,weather),shoaling=1.-smoothstep(.25,1.,bedDepth/breakerDepth);
      if(shoaling>.001){
       // An arriving swell only breaks along parts of the coast. Old isobath
       // bands gave exposed rock a pair of perfectly continuous white outlines.
       // Group/crest channels of the existing travelling spectrum supply both
       // along-shore phase spread and breaks in the line. No new random field.
       float groupStrike=.47*group+.35*crest+.18*a.r;
       float breaks=smoothstep(.40,.76,groupStrike);
       float surfPhase=bedDepth/(.78+1.40*weather)+1.65*(group-.5)+1.15*(crest-.5)-uOceanTime*.12;
       float crestPulse=pow(.5+.5*cos(6.283185*surfPhase),3.);
       float resolved=1.-smoothstep(7.,53.,footprint);
       foam+=shoaling*(.037+.60*weather)*breaks*(.13+.87*breaks)*
                   mix(.25,crestPulse,resolved);
      }
    }
    slope-=N*dot(N,slope);
    seaNormal=normalize(seaNormal-slope);
    float face=clamp(dot(seaNormal,V),0.,1.);
    float rim=1.-sqrt(face*face+(.006+.023*weather)*(.6+.81*windPatch)*(1.-face));
    float fresnel=.0204+.9796*rim*rim*rim*rim*rim;
    vec3 refl=reflect(-V,seaNormal);
    float re=dot(refl,N);
    vec3 skyReflection=waterSky(re,dot(refl,uSun),ds,day);
    // Grazing facets see the bright band just above the sea horizon.
    float glancing=1.-smoothstep(.025,.33,abs(re));
    skyReflection+=day*glancing*vec3(.047,.056,.064)*(.32+.68*sunThroughCloud);
    // Resolved sunlit and shadowed facets modulate the water's body colour;
    // this is visible when looking AWAY from the specular path, unlike V19b.
    float slopeLight=dot(-slope,uSun)*1.08+dot(-slope,V)*.31;
    float tonal=(.105*(crest-.44)*broad+.18*(group-.50)*broad)+slopeLight*1.35;
    vec3 body=col*clamp(1.+day*(tonal+.21*(windPatch-.5)*mid),.60,1.40);
    // Skylight scattered back through wave crests. It is subdued by both
    // cloud and ridge shadows, and vanishes at night.
    float backWave=smoothstep(.46,.84,crest)*(.36+.64*windPatch);
    body+=vec3(.001,.030,.036)*day*backWave*mid*sunThroughCloud*(.24+.76*weather);
    body+=vec3(.002,.012,.017)*day*max(0.,tonal);
    // Chromatic loss through the water column. A moving caustic band
    // follows submerged shelves while deep channels keep cool ink tones.
    float shelf=(1.-smoothstep(.8,61.,bedDepth))*day*(.55+.45*sunThroughCloud);
    body*=mix(vec3(.60,.85,.94),vec3(.80,1.055,1.04),shelf);
    float ripple=clamp(.54+1.9*(crest-.50)+.76*(group-.5),0.,1.);
    body+=vec3(.004,.082,.075)*shelf*(.35+.65*ripple)*smoothstep(.0,2.8,bedDepth);
    skyReflection*=.70+.30*sunThroughCloud;
    skyReflection+=day*vec3(.009,.017,.024)*(windPatch-.5)*mid;
    #ifdef MERIDIAN_WATERLINE
     // Indirect light on the lee side stays cool. Low sun tints only
     // facets reflecting the bright horizon on the solar side.
     float lowKey=grazing*glancing*smoothstep(.09,.95,dot(refl,uSun));
     skyReflection+=lowKey*vec3(.37,.137,.032)*(.25+.75*sunThroughCloud);
    #endif
    vec3 surf=mix(body,skyReflection,clamp(fresnel*(.93+.10*weather),0.,1.));
    vec3 halfSun=V+uSun;
    float ndh=clamp(dot(seaNormal,halfSun)*inversesqrt(max(1.e-8,dot(halfSun,halfSun))),0.,1.);
    // Microfacet-like glitter: calm water has a narrow bright ribbon,
    // rougher water spreads the same illumination over a wider footprint.
    float roughSea=smoothstep(.08,.92,weather);
    float gloss=mix(340.,90.,roughSea)*mix(1.34,.78,windPatch);
    // Outside the reflection cone even the broadest rough-sea lobe
    // is below .125 * .58^18. Skip the four much narrower lobes too.
    // The low-sun ribbon is gated separately by the reflected ray.
    float spec=0.;
    if(ndh>.58&&ds>-.105){
      spec=pow(ndh,gloss)*mix(1.30,.68,roughSea)*(.55+.64*group)+
                 mix(.050,.125,roughSea)*pow(ndh,mix(37.,18.,roughSea));
      float flecks=smoothstep(.58,.84,crest+.25*(group-.5));
      spec+=pow(ndh,690.)*(.12+flecks*1.92)*broad;
      spec*=mix(.68,1.32,glitter);
      spec+=pow(ndh,1120.)*smoothstep(.52,.91,glitter)*mid*3.3;
    }
    float direct=(.34+.66*smoothstep(.015,.54,ds))*(1.-uWeatherHaze*.75)*sunThroughCloud;
    // Grazing sun path. Widen the ribbon with wind while retaining
    // individual unresolved glints near its axis. Beam already contains
    // the finite-disk gate and atmospheric transmission.
    float glancingKey=(1.-smoothstep(.06,.44,ds))*smoothstep(-.002,.068,ds);
    float reflection=max(0.,dot(refl,uSun));
    if(glancingKey>0.&&reflection>.85){
      float streak=pow(reflection,mix(440.,109.,roughSea))*(.12+2.6*glitter*glitter);
      spec+=glancingKey*streak*(.76+1.35*mid);
    }
    surf+=direct*(1.38+2.94*glancingKey)*spec*sunBeam;
    if(lunar>.001){
      vec3 halfMoon=V+uNightMoon;
      float lobe=clamp(dot(seaNormal,halfMoon)*inversesqrt(max(1e-5,dot(halfMoon,halfMoon))),0.,1.);
      surf+=lunar*vec3(.23,.36,.54)*(.34+.86*group)*(pow(lobe,gloss*1.6)+.07*pow(lobe,24.));
    }
    surf+=(1.-day)*vec3(.0028,.0068,.017)*(.51+.65*group);
    #ifdef MERIDIAN_WATERLINE
     surf=waterline(surf,cameraPosition-vEye,N,refl,uSun,fresnel,day,direct,ripple);
    #endif
    float shoalEdge=(1.-smoothstep(.15,5.8,bedDepth))*smoothstep(.0,.55,bedDepth);
    foam+=shoalEdge*(.12+.61*weather)*smoothstep(.37,.66,crest+.19*group)*broad;
    vec3 whitecap=mix(vec3(.005,.012,.021),vec3(.42,.55,.56)*(.62+.38*sunThroughCloud),day);
    surf=mix(surf,whitecap*.73,clamp(wash,0.,.41));
    surf=mix(surf,whitecap,clamp(foam,0.,.84));
    if(dist>86000.)surf=mix(surf,farOcean(col,N,V,day,ds,sunThroughCloud,sunBeam),smoothstep(86000.,155000.,dist));
    col=mix(col,surf,openWater);
  }
  // Inland water is meshed at the authoritative spill/river elevation.
  // Detail advects down the local valley. Filter by footprint at altitude.
  float wet=vWaters.y,tidal=wet*vWaters.z;
  float flooded=wet*smoothstep(.49,1.02,wet+.54*uCatchment.x+.36*tidal*uCatchment.y);
  float fresh=land*max(vInlandWater,flooded*(.24+.42*tidal+.18*uCatchment.x))*(1.-meridianLakeIce(N.y,vSurfaceMSL));
  if(fresh>.004){
    vec3 across=uAcross;
    float flow=vWaters.x;
    vec2 riverUV=vec2(dot(N,uDownstream),dot(N,across))*6371000.;
    riverUV.x-=mod(uOceanTime,3600.)*(.35+flow*(3.8+uCatchment.x*3.1));
    float nearFlow=1.-smoothstep(37.,170.,cryPixelM);
    vec4 grains=texture2D(uDetail,riverUV*vec2(.0014,.0038));
    vec2 ripples=grains.gb-.5;
    vec3 rn=normalize(N+.34*nearFlow*(ripples.x*uDownstream+ripples.y*across));
    vec3 reflected=reflect(-V,rn);
    vec3 sky=waterSky(dot(reflected,N),dot(reflected,uSun),ds,day);
    float fresnel=.044+.92*pow(1.-clamp(dot(V,rn),0.,1.),4.);
    vec3 tint=mix(vec3(.017,.108,.108),vec3(.041,.158,.135),grains.x);
    tint=mix(tint,vec3(.028,.245,.222),smoothstep(.47,.6,vColor.g)*(1.-smoothstep(.0,.06,flow)));
    tint=mix(tint,vec3(.075,.113,.058),wet);
    vec3 stream=mix(tint*(.14+.73*day)*(.57+.56*sunThroughCloud),sky,fresnel*(.88-.52*wet));
    float glitter=pow(max(0.,dot(reflected,uSun)),160.);
    stream+=glitter*sunBeam*sunThroughCloud*.63;
    float foam=smoothstep(.33,.9,flow)*smoothstep(.26,.68,grains.x+.19*grains.a);
    foam*=.6+.4*nearFlow;
    stream=mix(stream,vec3(.68,.81,.83)*(.035+.88*day),foam);
    col=mix(col,stream,smoothstep(.03,.82,fresh));
  }
  if(land>.001&&wet>.003){
    float pools=smoothstep(.48,.91,wet)*uCatchment.z;
    col=mix(col,col*vec3(.66,.73,.71),min(1.,(.38*uCatchment.w+pools)*wet));
    col+=pools*vec3(.038,.057,.063)*day;
  }
  if(land<.999){
    float reef=vWaters.w;
    if(reef>.005){
      vec3 tropic=mix(vec3(.014,.26,.31),vec3(.097,.50,.39),smoothstep(.26,.83,reef));
      float surf=smoothstep(.74,1.,reef)*(.62+.38*sin(1570000.*N.x+uOceanTime*1.3));
      tropic=mix(tropic,vec3(.70,.83,.78),.77*surf);
      col=mix(col,tropic*day*(.4+.56*sunThroughCloud),(1.-land)*smoothstep(.0,.56,reef)*.89);
    }
    col=mix(col,day*vec3(.126,.141,.078),sediment*(.28+.42*uCatchment.x));
  }
  /*MERIDIAN_SURFACE_DRIFT*/
  col=exactLight?meridianAerialPath(col,dist,uHeight,vSurfaceMSL,ds,dot(-V,uSun)):col*vAirTransmittance+vAirScatter;
  col=mix(col,vMist.rgb,vMist.a);
  // Local weather extinction: fades with altitude before entering orbital views.
  if(uWeatherHaze>0.){
    float weatherFog=(1.-exp(-dist/max(150.,uWeatherVisibility)))*uWeatherHaze;
    vec3 fogColor=meridianWeatherAir(ds,vSurfaceMSL,dot(-V,uSun),day);
    col=mix(col,fogColor,clamp(weatherFog,0.,.94));
  }
  if(uHeight>4000.||dist>12000.){
    vec3 upEye=normalize(N*(6371000.+vSurfaceMSL)+vEye);
    float weight=max(smoothstep(12000.,36000.,dist),smoothstep(4000.,14800.,uHeight));
    vec3 limb=meridianLimb(col,uHeight,dot(-V,upEye),dot(uSun,upEye),dot(-V,uSun));
    col=mix(col,limb,weight*(1.-uWeatherHaze));
  }
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`});}catch(error){try{detail.dispose();land?.dispose();}catch{}throw error;}
}
// AERA-TERRA-01: budget ONLY the private representation. No guarantee is made about
// WebGL driver completion; simulation/ice/ocean queries remain on their original call path.
const terraAttrBytes=vertexCount*53,terraHeightBytes=TILE*8;
const terraScratchBytes=SW*SW*(1+8+8+4+3+4+3);
const terraStageBytes=terraScratchBytes+4*(terraAttrBytes+terraHeightBytes);
const terraContent='P1:authority/geoforms:2'; // Immutable in this module realm; ECEF metres. Not a display revision.
function terraTileBytes(q){return Object.values(q.g.attributes).reduce((n,a)=>n+a.array.byteLength,0)+(q.heights?.byteLength||0);}
function terraRecurse(q,fn){fn(q);if(q.children)q.children.forEach(c=>terraRecurse(c,fn));}
function terraChartDeps(p){
 const result=new Set(),tmp=new T.Vector3(),sample=new T.Vector3();
 for(let k=0;k<4;k++){
  const [f,l,i,j]=childKey(p,k),s=2/2**l;
  dir(f,-1+s*(i+.5),-1+s*(j+.5),tmp);
  // The cube-face normalization is 1-Lipschitz in angular length over a straight
  // face path (unnormalized radius >= 1). Include the +/- one-sample normal halo.
  const radius=Math.SQRT2*s*(.5+1/N);
  for(const o of provinceCharts){
   // grid() lies within both the province cap and its +/-44 km tangent-coordinate box.
   const chart=Math.min(Math.acos(o.outer),Math.asin(Math.SQRT2*44/(R/1000)));
   if(result.has(o)||tmp.x*o.ux+tmp.y*o.uy+tmp.z*o.uz<Math.cos(Math.min(Math.PI,chart+radius+1e-10)))continue;
   if(l>4){result.add(o);continue;}
   // Cold coarse faces can span hundreds of km between samples: a chart in
   // the patch footprint need not be sampled at all. Inspect just the dyadic
   // sample lattice (+halo); do NOT evaluate a second surface or grid().
   const bound=Math.cos(chart+1e-10),u=-1+s*i,v=-1+s*j;
   coarse:for(let b=-1;b<=N+1;b++)for(let a=-1;a<=N+1;a++){
    dir(f,u+s*a/N,v+s*b/N,sample);
    if(sample.x*o.ux+sample.y*o.uy+sample.z*o.uz>=bound){result.add(o);break coarse;}
   }
  }
 }return Array.from(result);
}
let terraOwners=0;
class TerraCooperative{
 constructor(t,options){
  this.t=t;this.worker=null;this.owner=++terraOwners;this.serial=0;this.gens=new WeakMap();this.gen=0;this.job=null;
  this.geometryInput=Object.freeze({provider:this.owner,revision:terraContent,chartRevision:1,worldSeed:WORLD_SEED});
  this.resident=topology.byteLength;this.cache=new Map();this.warm=new Set();this.events=[];this.trace=!!options.trace;
  const val=(v,d,lo,hi)=>Number.isFinite(v)?Math.min(hi,Math.max(lo,v)):d;
  this.ms=val(options.sliceMs,2.4,.05,50);this.maxSteps=Math.floor(val(options.maxSteps,140,1,840));
  this.failedAttach=null;this.publishFault=null;this.maxGroups=Math.floor(val(options.maxGroups,2,1,8));this.stageCap=val(options.stageBytes,128*1024,0,2**30);
  this.byteCap=val(options.cacheBytes,20*1024*1024,0,2**30);this.faultHold=null;this.budgetHold=null;this.cutGeneration=0;this.surfaceEpoch=0;this.frameGlEpoch=null;
  this.journal=null;this.journalStore=[];this.glInvalid=false;this.c={attempts:0,commits:0,cancelled:0,acks:0,rejectedAcks:0,rejectedCommits:0,faults:0,stagedDisposed:0,retired:0,chartQuanta:0,rowCuts:0,budgetRefusals:0,evictedGroups:0,actualUploadCallbackBytes:0,uploadCallbacks:0,firstDrawCallbacks:0,peakStageReservation:0,peakGeometryReservedBytes:0,contextLosses:0,firstCutTiles:0,softBudgetOverruns:0};
  // A mode switch may encounter an instrumented setter which throws AFTER
  // installing its hook. Original tree/material/backings remain owned by Terrain.
  try{for(const q of t.roots)terraRecurse(q,n=>this.adopt(n));}
  catch(e){for(const [q,m] of this.cache)this.unwatch(q,m);this.cache.clear();throw e;}
  this.lastReason=null;
 }
 event(state,j=null,detail=null){if(!this.trace)return;this.events.push({frame:this.t.frame,state,attempt:j?.id??null,parent:j?.parentGen??null,detail});if(this.events.length>96)this.events.shift();}
 genOf(p){let g=this.gens.get(p);if(!g){g=++this.gen;this.gens.set(p,g);}return g;}
 adopt(q,fromStage=false){
  if(this.cache.has(q))throw Error('duplicate terrain backing');
  const bytes=terraTileBytes(q),m={bytes,uploadMask:0,first:false,before:[],hooks:[],oldAfter:q.mesh.onAfterRender};this.cache.set(q,m);this.gens.set(q,++this.gen);this.resident+=bytes;
  const attrs=[...Object.values(q.g.attributes),q.g.index];m.attrs=attrs;
  for(let k=0;k<attrs.length;k++){const a=attrs[k],self=this,prev=a.onUploadCallback;
   const hook=function(...args){
    const r=prev?.apply(this,args);if(!self.glInvalid&&self.cache.get(q)===m){m.uploadMask|=1<<k;self.c.actualUploadCallbackBytes+=a.array.byteLength;self.c.uploadCallbacks++;}return r;
   };m.before.push(prev);m.hooks.push(hook);a.onUpload(hook);
  }
  const self=this;m.after=function(...args){const r=m.oldAfter?.apply(this,args);
   if(!self.glInvalid&&!m.first&&self.cache.get(q)===m){m.first=true;self.c.firstDrawCallbacks++;self.event('FirstDraw',null,q.mesh.name);}return r;};
  q.mesh.onAfterRender=m.after;
  if(!fromStage)this.c.peakGeometryReservedBytes=Math.max(this.c.peakGeometryReservedBytes,this.resident+(this.job?.reserved||0));
 }
 unwatch(q,m){for(let i=0;i<m.hooks.length;i++)if(m.attrs[i].onUploadCallback===m.hooks[i])m.attrs[i].onUploadCallback=m.before[i];
  if(m.after&&q.mesh.onAfterRender===m.after)q.mesh.onAfterRender=m.oldAfter;}
 // Owner-only release; no release by coordinates. Shared topology is counted once per domain estimate.
 release(q){
  if(this.job?.p===q)this.cancel('parent-released');const m=this.cache.get(q);
  if(!m)return false; // includes old instances with identical face/level/address
  this.unwatch(q,m);this.cache.delete(q);this.resident-=m.bytes;this.c.retired++;this.event('Retired',null,q.mesh.name);
  if(this.faultHold===q){this.faultHold=null;this.budgetHold=null;}
  if(this.budgetHold?.kind==='cache')this.t._pending=true;
  return true;
 }
 start(p){const j={owner:this.owner,id:++this.serial,p,parentGen:this.genOf(p),input:this.geometryInput,
   demand:{parent:p,generation:this.serial},phase:'Requested',reserved:0,deps:null,dep:0,scratch:null,
   pieces:[],owned:new Set(),stepper:null,rowCuts:0};this.job=j;this.c.attempts++;this.event('Requested',j);return j;}
 // The private generator owns only local buffers. A remote copy can drain independently.
 cancel(why){const j=this.job;if(!j)return false;j.phase='CancelPending';this.c.cancelled++;this.lastReason=why;this.event('CancelPending',j,why);
  this.worker?.cancel(j);if(j.stepper)j.stepper.return();return this.ack(j);}
 ack(j){if(!j||j!==this.job||j.owner!==this.owner||j.phase!=='CancelPending'){this.c.rejectedAcks++;return false;}
  // Stop reading the buffers, dispose each acquired geometry once even when Mesh construction failed.
  this.event('ACK',j);this.c.acks++;this.job=null;j.stepper=null;j.scratch=null;j.reserved=0;
  for(const g of j.owned){g.dispose();this.c.stagedDisposed++;}j.owned.clear();j.pieces.length=0;j.phase='Retired';this.event('Retired',j);return true;}
 valid(j,scan){return !!j&&j===this.job&&j.owner===this.owner&&j.input===this.geometryInput&&
   this.cache.has(j.p)&&this.gens.get(j.p)===j.parentGen&&!j.p.children&&j.demand.parent===j.p&&
   (scan.jobs[0]?.[1]===j.p||j.remote&&scan.jobs.some(entry=>entry[1]===j.p))&&!this.glInvalid&&j.phase!=='CancelPending'&&j.phase!=='Retired';}
 trimFor(bytes){
  if(this.resident+bytes<=this.byteCap)return true;
  // Protect roots, current coverage and descendants needed by that coverage. Never evict half a quartet.
  const active=this.t.active,cold=[];const nowJob=this.job?.p;
  function walk(q){let childPinned=false;if(q.children){for(const c of q.children)childPinned=walk(c)||childPinned;
    if(!childPinned)cold.push(q);}return childPinned||active.has(q)||q===nowJob;}
  this.t.roots.forEach(walk);cold.sort((a,b)=>a.last-b.last||a.l-b.l);
  for(const q of cold){if(!this.cache.has(q)||!q.children)continue;
   for(const c of q.children)this.t._release(c);q.children=null;q.split=false;this.c.evictedGroups++;
   if(this.resident+bytes<=this.byteCap)return true;
  }return false;
 }
 // Group.add/remove do not themselves mean buffers have been submitted to GL. Add first within a frame.
 attach(leaves){
  // During startup only populate the CPU cache. The first actual camera
  // stamp is still the sole authority for attaching visible meshes.
  if(this.prefetching)return;
  const t=this.t,old=t.active,adds=[],removes=[];
  try{
   for(const q of leaves)if(!old.has(q)){adds.push(q);t.group.add(q.mesh);}
   for(const q of old)if(!leaves.has(q)){removes.push(q);t.group.remove(q.mesh);}
  }catch(e){
   for(const q of adds)if(q.mesh.parent===t.group)t.group.remove(q.mesh);
   for(const q of removes)if(q.mesh.parent!==t.group)t.group.add(q.mesh);
   throw e;
  }
  t.active=leaves;if(adds.length||removes.length)this.cutGeneration++;
  if(!this.c.firstCutTiles&&leaves.size)this.c.firstCutTiles=leaves.size;
  for(const q of adds)this.event('Attached',null,q.mesh.name);
 }
 service(j,scan,end){
  if(!j.reserved){
   if(terraStageBytes>this.stageCap||!this.trimFor(terraStageBytes)){this.c.budgetRefusals++;
    // No impossible group is retried every tick. Movement to a different request or toggling mode may retry.
    this.faultHold=j.p;this.budgetHold={kind:terraStageBytes>this.stageCap?'stage':'cache',cut:this.cutGeneration,used:this.resident};this.cancel('reservation-refused: retained current cut');return false;}
   j.reserved=terraStageBytes;this.c.peakStageReservation=Math.max(this.c.peakStageReservation,j.reserved);
   this.c.peakGeometryReservedBytes=Math.max(this.c.peakGeometryReservedBytes,this.resident+j.reserved);
   if(this.worker?.request(j)){
    j.remote=true;j.phase='WorkerPending';this.event(j.phase,j);
   }
  }
  if(j.remote){
   const tiles=this.worker.take(j);
   if(tiles===null)return false;
   if(tiles){
    for(const raw of tiles)j.pieces.push(this.t._finishTile(makeTile(raw,g=>j.owned.add(g))));
    j.phase='CPUReady';this.event(j.phase,j);return true;
   }
   // Startup errors, timeouts and malformed replies only disable offloading.
   j.remote=false;j.phase='Requested';
  }
  j.deps??=terraChartDeps(j.p);
  if(j.dep<j.deps.length){if(j.phase!=='BlockedOnChart'){j.phase='BlockedOnChart';this.event(j.phase,j);}
   while(j.dep<j.deps.length){const o=j.deps[j.dep];
    if(!this.warm.has(o)||!o.ready){this.c.chartQuanta++;
      if(!o.warmSome(Math.max(.05,Math.min(1.25,end-performance.now()))))return false;
      this.warm.add(o);
    }j.dep++;if(performance.now()>=end)return false;
   }
  }
  if(!j.scratch){
   j.scratch=new SplitSamples().seed(j.p);
   j.phase='Building';this.event(j.phase,j);
  }
  if(!j.stepper){const key=childKey(j.p,j.pieces.length);
   j.stepper=patchRows(...key,j.scratch,true,g=>j.owned.add(g));
  }
  const r=j.stepper.next();if(!r.done){j.rowCuts++;this.c.rowCuts++;return false;}
  j.pieces.push(this.t._finishTile(r.value));j.stepper=null;
  if(j.pieces.length===4){j.phase='CPUReady';this.event(j.phase,j);return true;}return false;
 }
 // Called only after all four children are isolated; true geometry and CPU ownership are separate from upload.
 publish(j,scan,rescan){
  if(!this.valid(j,scan)||j.pieces.length!==4){this.c.rejectedCommits++;if(j===this.job)this.cancel('stale-before-publish');return scan;}
  j.phase='Eligible';this.event(j.phase,j);const p=j.p,children=j.pieces,wasSplit=p.split,t=this.t;
  // A publication is one synchronous JS transaction. Attach or rescan failure restores exact previous tree & cut.
  try{
   p.children=children;t.cacheTiles+=4;
   for(const q of children)this.adopt(q,true);
   j.phase='Published';this.event(j.phase,j);
   this.journal=this.journalStore;this.journal.length=0;const next=rescan();this.attach(next.leaves);this.journal=null;this.journalStore.length=0;
   j.owned.clear();j.pieces=[];j.reserved=0;j.scratch=null;this.job=null;this.c.commits++;this.publishFault=null;this.lastReason=null;return next;
  }catch(e){
   if(this.journal){for(let i=this.journal.length-3;i>=0;i-=3){const q=this.journal[i];q.last=this.journal[i+1];q.split=this.journal[i+2];}this.journal=null;this.journalStore.length=0;}
   p.children=null;p.split=wasSplit;t.cacheTiles-=4;
   for(const q of children){const m=this.cache.get(q);if(m){this.unwatch(q,m);this.resident-=m.bytes;this.cache.delete(q);}}
   throw e;
  }
 }
 observeStamp(stamp){
  if(this.frameGlEpoch===null&&Number.isFinite(stamp?.glEpoch))this.frameGlEpoch=stamp.glEpoch;
  else if(Number.isFinite(stamp?.glEpoch)&&stamp.glEpoch!==this.frameGlEpoch){this.frameGlEpoch=stamp.glEpoch;this.contextLost();}
 }
 update(scan,rescan,stamp){
  if(this.glInvalid)return scan; // context loss requires refresh, NOT a successful restoration.
  try{this.attach(scan.leaves);if(this.failedAttach){this.failedAttach=null;this.lastReason=null;}}
  catch(e){
   const old=this.failedAttach,same=old&&old.set.size===scan.leaves.size&&[...scan.leaves].every(q=>old.set.has(q));
   this.failedAttach={set:scan.leaves,tries:same?old.tries+1:1};
   this.lastReason='attachment-fault: '+e.message;this.c.faults++;this.cancel(this.lastReason);return scan;
  }
  const slice=this.ms*this.t.service,start=performance.now(),end=start+slice;let steps=0,commits=0;
  do{
   const p=scan.jobs[0]?.[1];if(this.job&&!this.valid(this.job,scan))this.cancel('demand-changed');
   if(this.faultHold&&(this.faultHold!==p||(this.budgetHold?.kind==='cache'&&
      (this.budgetHold.cut!==this.cutGeneration||this.budgetHold.used!==this.resident)))){this.faultHold=null;this.budgetHold=null;}
   if(!p||p===this.faultHold)break;
   try{const j=this.job||this.start(p);steps++;if(this.service(j,scan,end)){scan=this.publish(j,scan,rescan);commits++;}}
   catch(e){this.c.faults++;
    const pub=this.job?.phase==='Eligible'||this.job?.phase==='Published';
    if(pub){const n=this.publishFault?.p===p?this.publishFault.tries+1:1;this.publishFault={p,tries:n};this.faultHold=n>=3?p:null;}
    else this.faultHold=p;
    this.lastReason=(pub?'publication-fault: ':'private-build-fault: ')+String(e.message||e);
    this.cancel(this.lastReason);break;}
  }while(this.job?.phase!=='WorkerPending'&&this.job?.phase!=='BlockedOnChart'&&commits<this.maxGroups&&steps<this.maxSteps&&performance.now()<end);
  if(performance.now()-start>slice)this.c.softBudgetOverruns++;
  return scan;
 }
 contextLost(){if(this.glInvalid)return;this.c.contextLosses++;this.surfaceEpoch++;this.cancel('graphics-context-lost');this.worker?.stop();this.glInvalid=true;
  for(const m of this.cache.values()){m.uploadMask=0;m.first=false;}this.lastReason='graphics context unavailable; refresh required';}
 close(){this.cancel('domain-close');this.worker?.stop();this.failedAttach=null;this.publishFault=null;for(const [q,m] of this.cache)this.unwatch(q,m);this.cache.clear();}
 snapshot(){
  // Diagnostics only; never calls selection/authority. Attribute callback = submission issued, not pixels or VRAM.
  let readyCharts=0;for(const o of this.warm)if(o.ready)readyCharts++;
  let never=0,observed=0,pendingBytes=0,stagedPayload=0;
  for(const q of this.t.active){const m=this.cache.get(q);if(!m)continue;if(!m.first)never++;else observed++;
   for(let k=0;k<m.attrs.length;k++)if(!(m.uploadMask&(1<<k)))pendingBytes+=m.attrs[k].array.byteLength;}
  if(this.job)for(const g of this.job.owned)for(const a of Object.values(g.attributes))stagedPayload+=a.array.byteLength;
  return {mode:'cooperative',worker:this.worker?.snapshot()??null,owner:this.owner,worldSeed:WORLD_SEED,authorityRevision:terraContent,
   phase:this.job?.phase||'Idle',attempt:this.job?.id??null,parentGeneration:this.job?.parentGen??null,
   resource:{residentBackingBytes:this.resident,viewIndexBytes:this.t.submissions.bytes,uniqueSharedIndexBytes:topology.byteLength,
    retainedNativeSplitCacheBytes:terraScratchBytes,stageReservationBytes:this.job?.reserved||0,stagedCompletedAttributeBytes:stagedPayload,
    maxGroupReservationBytes:terraStageBytes,stageCapBytes:this.stageCap,totalCapBytes:this.byteCap,
    attachedWithoutFirstDraw:never,attachedWithFirstDraw:observed,unobservedAttachedUploadBytes:pendingBytes,
    verifiedReadyCharts:readyCharts,verifiedChartResidentBytes:readyCharts*65*65*16,chartBakeTypedScratchLowerBound:65*65*55,externalChartBackingsNotCounted:true,driverCompletion:null,physicalVRAMBytes:null},glEpoch:this.surfaceEpoch,glInvalid:this.glInvalid,
   lastReason:this.lastReason,cachedCutAttachAttempts:this.failedAttach?.tries||0,activeCutHeldAfterAttachFault:!!this.failedAttach,counters:{...this.c},events:this.trace?this.events.slice():[]};
 }
}


// A conservative skyline in a gravity-aligned perspective projection. Bank
// angle does not matter. A continuous row of surface edges covers every
// horizontal slope between its endpoints. Its lowest projected elevation
// and greatest depth bound the whole row, since all depths are positive.
// Partial bins cannot hide anything. Never infer visibility across gaps.
const bins=640,zoom=bins/4;
export class RidgeOcclusion{
 constructor(){
  this.horizon=new Float64Array(bins);this.depth=new Float64Array(bins);
  this.strand=new Float64Array(bins);
  this.forward=new T.Vector3();this.side=new T.Vector3();this.front=[];
 }
 cull(tiles,eye,up,focus,alt,atSea=false){
  if(alt<(atSea?1:60)||alt>15500||tiles.size<112||Math.abs(up.dot(focus))>.83)return 0;
  const side=this.side.crossVectors(focus,up).normalize();
  const f=this.forward.crossVectors(up,side);
  const front=this.front,horizon=this.horizon,depth=this.depth;
  front.length=0;
  for(const q of tiles){
   if(!q.mesh.visible||q.l<7)continue;
   const b=q.g.boundingSphere,c=b.center,r=b.radius+5;
   const x=q.center.x-eye.x+c.x,y=q.center.y-eye.y+c.y,z=q.center.z-eye.z+c.z;
   const forward=x*f.x+y*f.y+z*f.z;
   if(forward-r<=60)continue;
   q.ridgeDepth=forward;
   q.ridgeSide=x*side.x+y*side.y+z*side.z;
   front.push(q);
  }
  if(front.length<26){front.length=0;return 0;}
  front.sort((a,b)=>a.ridgeDepth-b.ridgeDepth);
  horizon.fill(-Infinity);depth.fill(Infinity);
  let culled=0;
  for(const q of front){
   const r=q.g.boundingSphere.radius+5,min=q.ridgeDepth-r,max=q.ridgeDepth+r;
   const left=q.ridgeSide-r,right=q.ridgeSide+r;
   const l=Math.floor(bins/2+zoom*left/(left<0?min:max));
   const h=Math.ceil(bins/2+zoom*right/(right<0?min:max));
   if(l>=bins||h<=0)continue;
   // dot(vertex, up) <= |vertex|. Add guards for quantization, camera
   // movement during submission and a small skyline gap in projection.
   const top=q.g.userData.highest-alt+8;
   const bound=top/(top>0?min:max)+.001;
   if(l>=0&&h<=bins&&l<h){
    let hidden=true;
    for(let i=l;i<h;i++)if(depth[i]>=min||horizon[i]<=bound){hidden=false;break;}
    if(hidden){q.mesh.visible=false;culled++;continue;}
   }
   if(!q.g.userData.hasLand||q.l<8||q.l>15)continue;
   // The wet disk may replace geometry near the boat. Only opaque
   // land well outside that disk can establish a new marine skyline.
   if(atSea&&min<750)continue;
   const p=q.g.attributes.position.array,c=q.center;
   const ox=c.x-eye.x,oy=c.y-eye.y,oz=c.z-eye.z;
   // A whole row can descend from a ridge to the valley floor. Bound
   // each fully covered bin by the edges that actually cross it. Taking
   // their minimum is conservative even when the row folds back on itself.
   const row=this.strand;
   for(let line=0;line<10;line++){
    const strand=2+3*(line%5);
    const step=line<5?3:3*(N+1);
    let k=line<5?3*strand*(N+1):3*strand;
    let a=Infinity,b=-Infinity,far=0,prev=0,e=0;
    row.fill(Infinity,Math.max(0,l),Math.min(bins,h));
    for(let v=0;v<=N;v++,k+=step){
     const x=ox+p[k],y=oy+p[k+1],z=oz+p[k+2];
     const d=x*f.x+y*f.y+z*f.z;
     const u=bins/2+zoom*(x*side.x+y*side.y+z*side.z)/d;
     const t=(x*up.x+y*up.y+z*up.z)/d;
     a=Math.min(a,u);b=Math.max(b,u);far=Math.max(far,d);
     const bin=Math.floor(u);
     if(v){
      const stop=Math.min(bins-1,Math.max(prev,bin)),lower=Math.min(e,t);
      for(let i=Math.max(0,Math.min(prev,bin));i<=stop;i++)row[i]=Math.min(row[i],lower);
     }
     prev=bin;e=t;
    }
    const end=Math.min(bins,Math.floor(b-.01));
    for(let i=Math.max(0,Math.ceil(a+.01));i<end;i++){
     if(row[i]!==Infinity&&row[i]>horizon[i]){horizon[i]=row[i];depth[i]=far+8;}
    }
   }
  }
  front.length=0;
  return culled;
 }
}

export class TerraDisplay {
 #lastDisplayFrame=0; #displayGlEpoch=null; #contextInvalid=false; #ownedGroup; #ownedMaterial=null; #detailTexture=null;

 constructor(scene,sunDir,hydroBindings,estuaryTrial=false){
  if(!scene?.isScene||!sunDir?.isVector3||!(sunDir.lengthSq()>0)||![sunDir.x,sunDir.y,sunDir.z].every(Number.isFinite)||
     !hydroBindings?.surface?.uSeaAtlas?.value?.isTexture||!hydroBindings?.regional?.uSeaRegions?.value?.isTexture)
    throw new TypeError('Terra requires native scene, finite sun and borrowed Hydro bindings');
  this.#ownedGroup=this.group=new T.Group();this.group.name='Globe / adaptive quads';
  this.frustum=new ViewFrustum();
  this.material=null;this.roots=[];this.frame=0;this.cacheTiles=0;
  this._terra=null;this.active=new Set();this.addresses=new Set();this.submissions=new TerrainSubmissions();this.ridges=new RidgeOcclusion();this.pixelFocal=0;this.lastPosition=new T.Vector3(Infinity,0,0);this.stats={};
  this._unit=new T.Vector3();this.focus=new T.Vector3();this.lastFocus=new T.Vector3();this.detail=1;this.nearDetail=1;this.service=1;this.delta=new T.Vector3();this._pending=true;this._samples=new SplitSamples();
  try{
   scene.add(this.group);
   this.#ownedMaterial=this.material=makeMat(sunDir,hydroBindings);
   if(estuaryTrial){
    this.material.defines.MERIDIAN_ESTUARY=1;
    this.material.uniforms.uEstuary={value:new T.Vector4(0,0,0,-1)};
    this.material.uniforms.uMouthTint={value:0};
   }
   this.#detailTexture=this.material.uniforms.uDetail.value;
   this.vesselSurface=new VesselSurface(this.group,this.material);
   this.aircraftShadow=new AircraftShadow();
   Object.assign(this.material.uniforms,this.aircraftShadow.uniforms);
   this.forest=new ForestDisplay(this.material,N);
   this.rivers=new RiverDisplay(this.group,this.material);
   this.horizon=new TerrainHorizon();Object.assign(this.material.uniforms,this.horizon.uniforms);
   for(let f=0;f<6;f++)this.roots.push(this._make(f,0,0,0));
  }catch(error){try{this.dispose();}catch{}throw error;}
 }
 // Native and cooperative trees share the SAME mesh/material binding. Registrations are separate.
 _finishTile(q){q.g.computeBoundingBox();q.mesh=new T.Mesh(q.g,this.material);q.mesh.name='terrain '+[q.f,q.l,q.i,q.j].join('/');q.mesh.matrixAutoUpdate=false;q.mesh.position.copy(q.center);q.mesh.updateMatrix();return q;}
 _make(f,l,i,j,cache=null){let owned=null;try{const q=this._finishTile(patch(f,l,i,j,cache,g=>{owned=g;}));this.cacheTiles++;return q;}catch(e){owned?.dispose();throw e;}}
 setExecutionMode(mode,options={}){
  if(this._disposed||this.#contextInvalid)throw Error('Terra display retired or context lost');
  if(mode==='cooperative'){if(!this._terra)this._terra=new TerraCooperative(this,options);this._pending=true;return 'cooperative';}
  if(mode!=='legacy')throw new TypeError('Terra mode must be legacy or cooperative');
  if(this._terra){this._terra.close();this._terra=null;this._pending=true;}return 'legacy';
 }
 enableWorker(create){
  if(!this._terra||this.#contextInvalid||this._disposed||this._terra.worker)return false;
  this._terra.worker=new TerrainChannel(create);
  return true;
 }
 // Borrow unused time while shaders and volume data are pending. Use
 // the normal split queue, byte limits, ownership and worker validation.
 // Stop at coarse terrain, before any visibility, upload or frame work.
 primeDeparture(position,forward){
  const service=this._terra;
  if(this.frame||this._disposed||this.#contextInvalid||!service||service.glInvalid||
     service.c.faults||this.cacheTiles>=150)return false;
  const rr=position.length(),up=this._unit.copy(position).normalize();
  const horizon=Math.acos(Math.min(1,R/Math.max(R,rr)))+.056;
  this.focus.copy(forward);
  const scan=()=>{
   const result=this._scan(position,up,horizon);
   result.jobs=result.jobs.filter(([,q])=>q.l<12);
   return result;
  };
  service.prefetching=true;
  try{
   const pending=service.update(scan(),scan);
   return pending.jobs.length>0&&!service.faultHold;
  }finally{
   service.prefetching=false;
   this._pending=true;
  }
 }
 // Receive one camera direction and a budget tier. Keep private display
 // resources and the choice of detail inside the surface domain.
 setViewPolicy(camera,profile,visualSpeed=0,cinema=false,height=0,cockpit=null,viewport=null,native=false){
  const cover=this.material.uniforms.uPanelCover.value;
  const panel=cockpit?.visible&&cockpit.userData?.panelCover;
  // Submerged views bypass the split-resolution flight compositor.
  const w=native?viewport?.widthPx:viewport?.environmentWidth;
  const h=native?viewport?.heightPx:viewport?.environmentHeight;
  if(panel&&!cinema&&w>=120&&h>=120&&camera.near<.8){
   // Inset by six environment pixels for derivatives, MSAA and both
   // reconstruction taps. The cockpit is rigid in the camera frame.
   const proj=camera.projectionMatrix.elements,dx=2/(w*proj[0]),dy=2/(h*proj[5]);
   this.material.uniforms.uPanelViewport.value.set(w*.5,h*.5,dx,dy);
   const pad=6*Math.max(dx,dy);
   const [half,bottom,top,bend]=panel;
   cover.set(half-pad,bottom-pad,top+pad*(1+2*half*bend),bend);
  }else cover.set(0,0,0,0);
  // Quantise the focal scale so head motion doesn't invalidate the cut.
  const focal=height>0?Math.min(1500,48*Math.round(height*camera.projectionMatrix.elements[5]/96)):0;
  if(this.pixelFocal!==focal){
    this.pixelFocal=focal;this._pending=true;this.forest.pixelFocal=focal;this.forest.timer=0;
  }
  const track=cinema&&!profile.mobile;
  if(this.telephoto!==track){this.telephoto=track;this._pending=true;}
  if(this.forest.telephoto!==track){this.forest.telephoto=track;this.forest.timer=0;this.forest.selected=[];}
  this.forest.speed=Number.isFinite(visualSpeed)?Math.max(0,visualSpeed):0;
  camera.getWorldDirection(this.focus);
  // A stationary orbit can expose a different ridge without travelling far
  // enough to invalidate the position-based cut. Ignore small camera shake.
  if(this.focus.dot(this.lastFocus)<.9945)this._pending=true;
  this.forest.mobile=profile.mobile;
  this.service=profile.service??1;
  const near=profile.nearRelief??profile.relief;
  if(Math.abs(this.nearDetail-near)>.01||Math.abs(this.detail-profile.relief)>.01){
   this.nearDetail=near;
   this.detail=profile.relief;
   this._pending=true;
  }
  this.material.uniforms.uReliefDetail.value=this.nearDetail;
 }
 get visible(){return this.group.visible;}
 setVisible(on){if(this._disposed)throw Error('Terra display retired');this.group.visible=!!on;}
 getTerraStats(){return this._terra?this._terra.snapshot():{mode:'legacy'};}
 noteTerraContextLoss(){this.#contextInvalid=true;if(this._terra)this._terra.contextLost();}
 _release(q){if(this._terra&&!this._terra.release(q))return;if(q.children){for(const c of q.children)this._release(c);q.children=null;}
  this.group.remove(q.mesh);this.active.delete(q);q.g.dispose();this.cacheTiles--;}
 _prune(q,age){
  if(!q.children)return;
  // Only retire hidden descendants; every visible parent remains cached and ready.
  if(q.last<this.frame-age || (!q.split&&q.children.every(c=>c.last<this.frame-age))){
    for(const c of q.children)this._release(c);q.children=null;q.split=false;
  } else for(const c of q.children)this._prune(c,age);
 }
 _collect(q,eye,U,horizon,leaves,jobs){
  if(q.normal.dot(U)<Math.cos(Math.min(Math.PI,horizon+q.ang)))return;
  if(this._terra?.journal)this._terra.journal.push(q,q.last,q.split);
  q.last=this.frame;
  const distance=q.center.distanceTo(eye),basePriority=q.size/(distance+1);
  // Actual roughness controls extra work in marked terrain; cap the screen
  // refinement to about 1–2 levels. The original per-frame time/patch budget stays.
  const priority=q.geomError?Math.max(basePriority,Math.min(basePriority*(1+(q.coastalTile?1.55:1.35)*(1-sm(q.coastalTile?28000:12500,q.coastalTile?74000:27000,distance))),350*q.geomError/(distance+1))):basePriority;
  // Give the coastal headlands a little more silhouette resolution; oceans,
  // polar/continental terrain and orbital budgets retain the ordinary split threshold.
  const scenic=q.l>=6&&q.l<14&&coastCore(q.normal)&&q.g.userData.hasLand;
  const crest=q.l>=7&&q.l<13&&q.g.userData.hasLand&&q.center.length()>R+1900&&distance<24000;
  // Spend additional samples on silhouettes in the direction of view.
  // Preserve the ordinary coarse cover behind the camera for rapid turns.
  const look=this.delta.copy(q.center).sub(eye).dot(this.focus)/(distance+1.);
  const interest=sm(.26,.76,look);
  // Anchor terrain immediately around the viewer. Only extra splits on
  // distant ridges respond to the frame controller. No change to elevation.
  const relevance=mix(this.nearDetail,this.detail,sm(2000,8700,distance));
  const boost=relevance*interest*(1-sm(13500,31700,distance));
  const mountain=q.l>=7&&q.l<14&&q.g.userData.hasLand&&(crest||q.geomError>37);
  let goal=mountain?.94-.475*boost:scenic?.92-.17*boost:1;
  // Project the measured parent-to-child height residual into this view.
  // Promote rough, grazing silhouettes and curved shorelines, with a
  // limited response at the edge of the frame and on constrained devices.
  let skyline=0;
  if(this.pixelFocal&&!this.telephoto&&q.l>=7&&q.l<16&&q.geomError>0&&interest>0){
    const pixels=this.pixelFocal*q.geomError/Math.max(10,distance);
    const grazing=1.-sm(.22,.76,Math.abs(this.delta.dot(U))/(distance+1));
    const ridge=sm(1.7,7.8,pixels)*sm(.48,.90,look)*(.53+.47*grazing);
    const quality=sm(.53,.97,relevance);
    goal*=1.-mix(.115,.36,sm(6400,16200,distance))*ridge*quality*(1.-sm(33500,63000,distance));
    // Large blocks can straddle the visible skyline with their centre
    // already past the ordinary range fade. Test their near edge as well.
    // Limit this extra split to coarse, high-relief tiles in front.
    if(q.l<=11&&q.geomError>230&&basePriority>.23){
     const extent=Math.max(1,distance-.31*q.size);
     skyline=Math.min(448,Math.max(336,this.pixelFocal))*q.geomError/extent*quality*
       sm(.29,.69,look+.19*basePriority)*sm(13200.,18300.,distance)*(1.-sm(34000.,50500.,distance));
    }
  }
  // Unmarked terrain (including inland coastal peaks) has the same
  // sampled relief as a showcase site. Budget extra work by its actual
  // projected error, independently of the authored province multiplier.
  if(this.pixelFocal&&q.reliefError>0&&!q.geomError&&q.l<=14&&interest>0&&basePriority>.24){
    const focal=Math.min(650,Math.max(320,this.pixelFocal));
    const error=focal*q.reliefError/Math.max(40,distance-.22*q.size);
    const view=sm(.34,.72,look+.12*basePriority);
    const weight=relevance*view*(1.-sm(26000,49500,distance-.22*q.size));
    skyline=error*weight*1.68;
  }
  // Short headlands can miss the mountain threshold by hundreds of metres.
  // Test coarse mixed tiles for a projected shoreline shift of ~4 pixels.
  // Fade out flat beaches and subpixel relief to keep the split budget.
  if(this.pixelFocal&&q.shoreError>0&&q.l<=11&&basePriority>.18&&interest>0){
    const extent=Math.max(40,distance-.31*q.size),focal=Math.min(520,Math.max(320,this.pixelFocal));
    const view=sm(.4,.78,look)*sm(.53,.97,relevance)*(1-sm(25000,34000,distance));
    const relief=sm(.35,.9,focal*q.reliefError/extent);
    skyline=Math.max(skyline,1.5*view*relief*focal*q.shoreError/extent);
  }
  // Narrow lenses magnify the error of a distant skyline. Spend up to
  // one more level on rough land in the shot, sharing the usual job budget.
  if(this.telephoto&&q.l>=7&&q.l<15&&q.g.userData.hasLand&&q.geomError>18)
    goal*=1.-.39*relevance*sm(.73,.94,look)*sm(1200,4500,distance)*(1-sm(27000,60000,distance));
  const coverage=.53+.47*interest;
  const allowance=relevance*(coverage+(1.-coverage)*relevance);
  const effective=basePriority+(priority-basePriority)*allowance;
  // Away from shores and reefs the sea is spherical. Stop splitting a
  // distant patch once even the longest interior chord deviates by
  // under 5 cm. Keep the near sea dense for low flight and boat views.
  const offshore=q.g.userData.deepWater&&q.l>=11&&basePriority<(q.split?1.38:1.64);
  const want=!offshore&&!q.g.userData.openSea&&q.l<17&&(q.l<1||effective>(q.split?.72:.87)*goal||skyline>(q.split?5.1:6.05));
  if(want&&q.children){q.split=true;for(const c of q.children)this._collect(c,eye,U,horizon,leaves,jobs);}
  else{
    q.split=false;leaves.add(q);
    if(want){
      // Resolve coarse shorelines in the viewing cone before refinements
      // of nearby summits. Keep the same total service budget and split set.
      const coastCover=q.l<10&&q.g.userData.hasLand?1.+1.26*interest:1.;
      // Bring forward eligible jobs in the next two seconds of flight.
      // This only changes the queue order, never the final cut.
      const ahead=sm(95,470,this.forest.speed)*interest*sm(300,1800,distance)*
          (1-sm(3600,10200,distance-2*this.forest.speed));
      jobs.push([effective*Math.max(coastCover,1.+boost*1.25)*(1+.58*ahead),q]);
    }
  }
 }
 _scan(eye,U,h){
  const leaves=new Set(),jobs=[];
  for(const q of this.roots)this._collect(q,eye,U,h,leaves,jobs);
  jobs.sort((a,b)=>b[0]-a[0]);return {leaves,jobs};
 }
 // Native geometry preparation; Hydro and Cryosphere are independent owners.
 prepareView(cameraWorld,origin,viewStamp){
  if(this._disposed||this.#contextInvalid||this.group!==this.#ownedGroup||this.material!==this.#ownedMaterial)throw Error('Terra display retired, context lost or ownership changed');
  const matches=(v,a)=>v?.isVector3&&Array.isArray(a)&&Object.isFrozen(a)&&a.length===3&&
   Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)&&v.x===a[0]&&v.y===a[1]&&v.z===a[2];
  if(!Object.isFrozen(viewStamp)||!Number.isSafeInteger(viewStamp?.frameId)||viewStamp.frameId<=this.#lastDisplayFrame||
     !Number.isSafeInteger(viewStamp.glEpoch)||viewStamp.glEpoch<1||
     this.#displayGlEpoch!==null&&viewStamp.glEpoch!==this.#displayGlEpoch||
     !matches(cameraWorld,viewStamp.eye)||!matches(origin,viewStamp.origin))
    throw Error('Stale or inconsistent Terra view stamp');
  this.#lastDisplayFrame=viewStamp.frameId;this.#displayGlEpoch=viewStamp.glEpoch;

  if(this._terra)this._terra.observeStamp(viewStamp);
  ++this.frame;
  const rr=cameraWorld.length(),alt=rr-R,U=this._unit.copy(cameraWorld).multiplyScalar(1/Math.max(1,rr));
  this.material.uniforms.uHeight.value=alt;
  this.rivers.update(U,alt,this.forest.mobile,this.world);
  // Preserve centimetre precision for the repeating soil texture after rebasing.
  this.material.uniforms.uTurfOffset.value.set(cameraWorld.x%8,cameraWorld.y%8,cameraWorld.z%8,this.forest.speed);
  if(!this._terra?.glInvalid)this.horizon.update(U,alt,(this.forest.mobile?.34:.52)*this.service,this.material.uniforms.uSun.value);
  if(!this._terra?.glInvalid&&(this._pending||this.lastPosition.distanceToSquared(cameraWorld)>Math.pow(Math.max(5,.018*Math.max(100,alt)),2))){
    const horizon=Math.acos(Math.min(1,R/Math.max(R,rr)))+.056;
    let scan=this._scan(cameraWorld,U,horizon);
    if(this._terra){scan=this._terra.update(scan,()=>this._scan(cameraWorld,U,horizon),viewStamp);}
    else {
    const first=this.frame===1,start=performance.now();
    // Bound the intro upload hitch: refine progressively instead of monopolizing the first render.
    // Parent remains visible until all four children exist; no empty frames on fast travel.
    let count=0;
    while(scan.jobs.length && (count===0||performance.now()-start<(first?8:2.4)) && count<(first?4:3)){
      const p=scan.jobs[0][1],samples=this._samples.seed(p);p.children=[
        this._make(p.f,p.l+1,p.i*2,p.j*2,samples),this._make(p.f,p.l+1,p.i*2+1,p.j*2,samples),
        this._make(p.f,p.l+1,p.i*2,p.j*2+1,samples),this._make(p.f,p.l+1,p.i*2+1,p.j*2+1,samples)];
      scan=this._scan(cameraWorld,U,horizon);count++;
    }
    for(const old of this.active)if(!scan.leaves.has(old))this.group.remove(old.mesh);
    for(const next of scan.leaves)if(!this.active.has(next))this.group.add(next.mesh);
    this.active=scan.leaves;}
    this._pending=this._terra?.failedAttach?this._terra.failedAttach.tries<3:scan.jobs.length>0&&(!this._terra||this._terra.faultHold!==scan.jobs[0][1]);this.lastPosition.copy(cameraWorld);this.lastFocus.copy(this.focus);
    if(!this._terra?.failedAttach&&this.cacheTiles>560)for(const q of this.roots)this._prune(q,44);
    if(!this._terra?.failedAttach&&this.cacheTiles>1024)for(const q of this.roots)this._prune(q,1);
    let level=0;for(const q of this.active)level=Math.max(level,q.l);
    this.stats={worker:this._terra?.worker?.state??'off',tiles:this.active.size,maxLevel:level,triangles:selectTerrainEdges(this.active,this.addresses,this.submissions),cached:this.cacheTiles,pending:scan.jobs.length};
  }
  // One translation for the entire terrain. Three multiplies the group and
  // the integer per-tile centre on the CPU (Float64) before uploading each
  // camera-relative world matrix, exactly as center - origin used to do.
  this.group.position.copy(origin).negate();
  const clip=this.frustum.set(viewStamp)?this.frustum:null;
  this.stats.waveTriangles=this.vesselSurface.update(cameraWorld,origin,clip?.forward??this.focus,clip?viewStamp:null,
    this.forest.mobile||this.material.uniforms.uSeaQuality?.value<.5);
  if(this.world?.estuary){
   const water=this.stats.waveTriangles?this.world.sampleEstuary(cameraWorld,this.world.timeSeconds,this._mouth??={}):null;
   this.material.uniforms.uMouthTint.value=water?.basinId?
    .28*water.mask+.42*water.turbidity:0;
  }
  // Horizon distance on a sphere of radius R-4 m, leaving room for
  // mesh chords, skirts and rounding. A whole tile can be rejected if
  // even its nearest point is farther than the two tangent segments.
  // An upper bound on radial height protects mountain peaks and islands.
  const marineCut=!!(this.stats.waveTriangles&&clip&&this.active.size>40);
  const reach=marineCut?Math.sqrt(2*R*(Math.max(0,alt)+4)+alt*alt)+40:Infinity;
  this.stats.hiddenSea=this.stats.behindHorizon=0;
  // Test actual displaced vertices (including skirts) before Three processes
  // the mesh. Keep off-camera tiles in the cut for instant turns and reuse.
  for(const q of this.active){
    const c=q.center;
    q.mesh.visible=!clip||clip.intersects(q.g.boundingBox,
      c.x-cameraWorld.x,c.y-cameraWorld.y,c.z-cameraWorld.z,4);
    if(q.mesh.visible&&marineCut&&q.l>=7){
     const b=q.g.boundingSphere,h=q.g.userData.highest;
     const limit=reach+Math.sqrt(2*R*(h+4)+h*h)+b.radius;
     if(this.delta.addVectors(c,b.center).distanceToSquared(cameraWorld)>limit*limit){
      q.mesh.visible=false;this.stats.behindHorizon++;
      if(!q.g.userData.hasLand)this.stats.hiddenSea++;
     }
    }
  }
  this.stats.occluded=clip?this.ridges.cull(this.active,cameraWorld,U,this.focus,alt,marineCut):0;
  this.stats.trimmed=this.submissions.update(this.active,cameraWorld,clip?.planes);
  if(!this._terra?.glInvalid)this.forest.update(this.group,this.active,cameraWorld,this.focus,clip);
 }
 dispose(){
  if(this._disposed)return;this._disposed=true;this.#contextInvalid=true;
  const failures=[],attempt=fn=>{try{fn();}catch(error){failures.push(error);}};
  const scheduler=this._terra;this._terra=null;if(scheduler)attempt(()=>scheduler.close());
  // The live cut and hidden cached tiles share only immutable index backing;
  // each owned geometry is retired once. External children (e.g. fjord ice)
  // are not traversed for disposal: their own domain retires them separately.
  const tiles=[];for(const q of this.roots)terraRecurse(q,t=>tiles.push(t));
  this.submissions.dispose();
  const seen=new Set();for(const q of tiles){attempt(()=>q.mesh?.removeFromParent());if(!seen.has(q.g)){seen.add(q.g);attempt(()=>q.g.dispose());}}
  this.roots.length=0;this.active.clear();this.cacheTiles=0;
  const detail=this.#detailTexture,material=this.#ownedMaterial,group=this.#ownedGroup;
  this.#detailTexture=null;this.#ownedMaterial=null;this.#ownedGroup=null;
  attempt(()=>this.vesselSurface?.dispose());attempt(()=>this.rivers?.dispose());attempt(()=>this.forest?.dispose());attempt(()=>this.horizon?.dispose());
  attempt(()=>material?.uniforms.uLand.value.dispose());attempt(()=>detail?.dispose());attempt(()=>material?.dispose());attempt(()=>group?.removeFromParent());
  if(failures.length)throw new AggregateError(failures,'Terra display cleanup failed');
 }
}
