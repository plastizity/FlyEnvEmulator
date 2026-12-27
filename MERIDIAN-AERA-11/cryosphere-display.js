import * as T from './vendor/three.module.min.js';
import {seaIceCoverage,snowCoverage} from './cryosphere.js';

// Keep this GLSL math in lockstep with the CPU. The independent transform-
// feedback test executes the actual string on GLES rather than retyping it.
export const CRYOSPHERE_GLSL=`
float meridianTemperatureK(float unitY,float mslM){
 float a=clamp(unitY,-1.,1.),s=a*a;
 return 299.65-30.*s-9.*s*s*s-.00645*clamp(mslM,-500.,11000.);
}
float meridianSolidFraction(float tempK){return 1.-smoothstep(272.15,275.15,tempK);}
float meridianSeaIce(float unitY){
 float a=clamp(unitY,-1.,1.),s=a*a;
 return 1.-smoothstep(269.15,272.65,300.-34.5*s*s);
}
float meridianLakeIce(float unitY,float surfaceMsl){
 return 1.-smoothstep(269.15,273.15,meridianTemperatureK(unitY,surfaceMsl));
}
float meridianSnowCover(float unitY,float surfaceMsl,float slope,float humidityIndex){
 float retained=meridianTemperatureK(unitY,surfaceMsl)+4.*(.5-clamp(humidityIndex,0.,1.));
 return (1.-smoothstep(267.15,274.15,retained))*(1.-.93*smoothstep(.18,.6,clamp(slope,0.,1.)));
}
// Small drifting visual ice rafts only in a marginal sea-ice band. World-
// locked 3-D phases avoid a longitude seam; weak advection is cosmetic. Fade
// to the scalar mean before the floes become subpixel. Physics uses regional
// meridianSeaIce, not a binary floe collision surface.
float meridianFloeDetail(float ice,vec3 unitPos,float worldSeconds,float distanceM){
 if(ice<=0.||ice>=1.||distanceM>=65000.)return ice;
 vec3 p=unitPos*19500.;
 float k=worldSeconds*.00016;
 // Uniform translation of the same chart: no reseeding or appearance popping.
 p+=vec3(.69,.22,-.61)*k;
 float a=sin(dot(p,vec3(.73,.38,-.51))+.61*sin(dot(p,vec3(.23,.39,.13))));
 float b=sin(dot(p,vec3(-.44,.62,.55))-.43*sin(dot(p,vec3(.22,-.18,.33))));
 float c=sin(dot(p,vec3(.91,-.74,.47)));
 float breakup=.5+.19*a+.17*b+.095*c;
 float detail=1.-smoothstep(ice-.085,ice+.085,breakup);
 float blend=(1.-smoothstep(12000.,65000.,distanceM))*smoothstep(0.,.09,ice)*(1.-smoothstep(.91,1.,ice));
 return mix(ice,detail,blend);
}
`;

// The material layers below describe *appearance* of an existing snow/ice state.
// They are not a second temperature model, collision surface or sea-ice solver.
// Geological charts use the same seeded axes as the terrain, measured in km.
// Code is injected in the fragment stage only. No added textures or global grid.
export function createCryoMaterialGLSL(sites,radiusM){
 const vec=(a)=>'vec3('+a.map(x=>x.toFixed(9)).join(',')+')';
 const charts=sites.map(o=>{
  const c=vec([o.ux,o.uy,o.uz]),f=vec([o.fx,o.fy,o.fz]),s=vec([o.rx,o.ry,o.rz]);
  return `if(dot(N,${c})>${o.outer.toFixed(9)}){
    vec3 d=N-${c};P=vec2(dot(d,${f}),dot(d,${s}));
    m=1.-smoothstep(${(Math.acos(o.inner)*radiusM/1000).toFixed(5)},${(Math.acos(o.outer)*radiusM/1000).toFixed(5)},length(d)*${(radiusM/1000).toFixed(3)});
    kind=${o.kind.toFixed(1)};pq=vec2(${o.p.toFixed(7)},${o.q.toFixed(7)});
   }`;
 }).join('else ');
 return `
 float cryHash(vec2 x){vec3 p=fract(vec3(x.xyx)*vec3(.1031,.11369,.13787));p+=dot(p,p.yzx+19.19);return fract((p.x+p.y)*p.z);}
 float cryNoise(vec2 p){
  vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
  return mix(mix(cryHash(i),cryHash(i+vec2(1.,0.)),u.x),mix(cryHash(i+vec2(0.,1.)),cryHash(i+vec2(1.)),u.x),u.y);
 }
 // Cellular grain on a fixed polar plane. d2-d1 traces irregular floe boundaries;
 // each floe gets a stable, independently hashed occupancy and albedo grain.
 vec3 cryCell(vec2 p){
  vec2 ip=floor(p),fp=fract(p),key=vec2(0.);float a=4.,b=4.;
  for(int j=-1;j<=1;j++){for(int i=-1;i<=1;i++){
   vec2 ij=vec2(float(i),float(j)),c=ip+ij;
   vec2 x=ij+vec2(.22)+.56*vec2(cryHash(c+vec2(7.,31.)),cryHash(c-vec2(19.,5.)))-fp;
   float v=dot(x,x);
   if(v<a){b=a;a=v;key=c;}else{b=min(b,v);}
  }}
  return vec3(sqrt(b)-sqrt(a),cryHash(key+vec2(57.,-81.)),cryHash(key+vec2(-77.,21.)));
 }
 // x=visible ice fraction, y=refrozen seam/pressure ridge shading, z=ice grain.
 // End points are exact: no fake polar open water, no ice on open water. Advection
 // moves the material only; the physical sea state keeps the regional concentration.
 vec3 cryPack(float ice,vec3 N,float sec,float dist,float pixelM){
  if(ice<=0.||dist>120000.)return vec3(ice,0.,.5);
  vec2 p=N.xz*${(radiusM/1160).toFixed(6)}+sec*vec2(.000031,-.000013);
  vec2 crumple=vec2(cryNoise(p*2.1+vec2(41.,13.)),cryNoise(p*2.7+vec2(17.,36.)));
  p+=vec2(cryNoise(p*.43),cryNoise(p*.43+vec2(44.,21.)))*.68+.19*(crumple-.5);
  vec3 c=cryCell(p);float px=clamp(pixelM/1160.,.002,.20);
  float area=clamp(ice+.11*ice*(1.-ice),0.,1.);
  float occupancy=smoothstep(c.y-.03,c.y+.03,area);
  float lead=(.044+.016*c.z)*(1.-ice);
  float edge=smoothstep(lead-px,lead+px,c.x);
  float detail=mix(occupancy*edge,1.,smoothstep(.965,1.,ice));
  float ridge=(1.-smoothstep(.0,.044+px,c.x))*smoothstep(.21,.70,crumple.x);
  float fade=(1.-smoothstep(28000.,120000.,dist))*(1.-smoothstep(55.,220.,pixelM));
  return vec3(mix(ice,detail,fade*smoothstep(0.,.045,ice)),ridge*fade,mix(.5,clamp(.25*c.z+.90*crumple.y+.11*crumple.x-.08,0.,1.),fade));
 }
 // A bounded visual redistribution in the transitional snowline; exact 0 and 1 and
 // no change to the world snow mass index. Terrain-normal exposure fixes aspect.
 float crySnowFringe(float coverage,vec3 N,vec3 normal,float dist){
  if(coverage<=0.||coverage>=1.||dist>=98000.)return coverage;
  vec3 p=N*2030.;float mottling=.56*sin(p.x+.51*p.y+1.7*sin(.34*p.z))+.44*sin(p.z-.31*p.y+1.3*sin(.61*p.x));
  float pole=sign(N.y)*(normal.y-dot(normal,N)*N.y);
  return clamp(coverage+coverage*(1.-coverage)*(.98*mottling+1.14*pole)*(1.-smoothstep(37000.,98000.,dist)),0.,1.);
 }
 // Grounded ice is geologically masked (not inferred from blue/white RGB).
 // Icefields and cold valley tongues use different fabrics: snowdrift and bands,
 // or lateral flow lines with spatially grouped transverse fracture arcs.
 vec3 cryGlacier(vec3 base,vec3 N,float snow,float slope,float water,float hMSL,float dist,float pxM){
  if(snow<.055||water>.997||dist>=125000.)return base;
  float m=0.,kind=0.;vec2 P=vec2(0.),pq=vec2(0.);
  ${charts}
  if(m<=0.)return base;
  float axis=(kind>5.5)?2.15*sin(P.x*.112+pq.x)+.92*sin(.274*P.x+pq.y)+.055*P.x:
    (.48*sin(.19*P.x+pq.x)+.55*sin(P.x*.071+pq.y));
  float g=P.y-axis;float sheet=1.-step(.4,abs(kind-5.));
  // Use true subalpine trough coordinates, and expose bedrock on steep headwalls.
  float tongue=(1.-smoothstep(1.5,5.3,abs(g)))*(1.-smoothstep(.20,.42,slope));
  // A glacial valley is not automatically a present-day glacier. Keep the cool
  // low-elevation lake and valley floor separate; never paint moraine over them.
  float cold=1.-smoothstep(264.,270.,meridianTemperatureK(N.y,hMSL));
  tongue*=cold*smoothstep(1240.,2100.,hMSL);
  float mask=m*mix(tongue,1.-smoothstep(.09,.30,slope),sheet)*(1.-water)*smoothstep(.06,.77,snow);
  if(mask<.001)return base;
  float nearF=(1.-smoothstep(18.,140.,pxM))*(1.-smoothstep(26000.,95000.,dist));
  float k=cryNoise(P*.26+pq);float wide=cryNoise(P*vec2(.097,.23)-pq);
  vec3 firn=mix(vec3(.56,.72,.78),vec3(.91,.945,.944),clamp(.31+.92*wide+.12*k,0.,1.));
  vec3 color=mix(base,firn,mask*(.62+.18*sheet));
  if(nearF<.0001)return color;
  float ripple=cryNoise(P*vec2(1.1,2.1)+pq);
  float bend=.07*g*g+.25*sin(g*1.32+P.x*.36+pq.x)+.13*sin(g*2.3+.61*P.x+pq.y)+.19*ripple;
  float drift=cryNoise(P*vec2(3.45,1.63)+3.*ripple+pq);
  float distanceToCrack=abs(fract((P.x+bend)*mix(3.7,2.3,sheet)+.24*k+.30*(drift-.5))-.5);
  float aw=clamp(pxM*.0022,.003,.10);
  float stagger=smoothstep(.33,.69,.57*ripple+.43*cryNoise(vec2(P.x*.80,P.y*2.21)+3.));
  // Fractures occur in separated fields. Exclude steep exposed rock and
  // taper each crevasse before it spans the full glacier.
  float rifts=smoothstep(.44,.70,.50*drift+.50*cryNoise(P*vec2(5.7,4.8)+ripple));
  float crackMask=smoothstep(.33,.72,k)*smoothstep(.14,.46,wide)*stagger*
                  rifts*(1.-smoothstep(.061,.18,slope));
  float fracture=(1.-smoothstep(.013,.039+aw,distanceToCrack))*crackMask;
  // Slightly brighter lip just upslope with blue compressed ice in the shadow.
  float lip=(1.-smoothstep(.039,.065+aw,distanceToCrack))*crackMask;
  float medial=(1.-smoothstep(.035,.185+aw,abs(g-(.67+.31*sin(P.x*.18+pq.x)+.18*k))))*(1.-sheet)*
    smoothstep(.23,.79,.65*wide+.35*k);
  float ribbons=sin((g+.18*sin(P.x*.57+pq.y))*12.3+2.2*wide)*.022;
  color+=mask*nearF*(vec3(ribbons)+vec3(.11,.09,.06)*lip);
  color=mix(color,vec3(.43,.47,.45),medial*mask*nearF*.50);
  color=mix(color,vec3(.30,.53,.63),fracture*mask*nearF*.58);
  return color;
 }
 // Specific to authoritative freshwater footprints. Unlike the pack this stays
 // continuous and stationary, with intersecting stress lines under veils of snow.
 vec3 cryLake(vec3 base,vec3 N,float ice,float dist,float pxM){
  if(ice<=.001||dist>=70000.)return base;
  vec3 v=N*${(radiusM/1950).toFixed(4)};
  vec2 p=vec2(dot(v,vec3(.769,.181,-.613)),dot(v,vec3(.366,.658,.659)));
  float wind=cryNoise(p*.88);p+=vec2(.09*wind,.08*cryNoise(p+31.));
  // Broken plates. Fade incomplete boundaries before the projected line
  // width falls below a pixel. Only nearby frozen water pays for the cells.
  float cracks=0.;
  if(pxM<56.){
   vec2 q=p*3.6+vec2(cryNoise(p*5.2),cryNoise(p*6.3+7.))*.27;
   vec2 cell=floor(q),f=fract(q);
   float first=9.,second=9.;
   for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 o=vec2(float(i),float(j)),u=cell+o;
    vec2 d=o+.08+.84*vec2(cryHash(u),cryHash(u+73.))-f;
    float v=dot(d,d);
    second=min(second,max(first,v));first=min(first,v);
   }
   float edge=sqrt(second)-sqrt(first);
   float aa=clamp(pxM/600.,.003,.042);
   cracks=(1.-smoothstep(.001,.008+aa,edge))*smoothstep(.24,.72,cryNoise(p*1.82+11.));
   cracks*=1.-smoothstep(7.,56.,pxM);
  }
  vec3 lake=mix(vec3(.42,.64,.71),vec3(.80,.88,.89),smoothstep(.21,.77,wind));
  lake=mix(lake,vec3(.83,.94,.95),cracks*.42);
  return mix(base,lake,ice*.81*(1.-smoothstep(19000.,70000.,dist)));
 }`;
}

// Sparse synthetic tidewater-ice scenery. Never a collision object or a ship
// hazard. One batched opaque mesh at most, allocated only upon approaching the
// seeded fjord; nothing follows the camera. No global iceberg population.
function createFjordIceField(T,parent,site,R,seed,waterMask,elevation,terrainUniforms,lightGLSL){
 const km=R/1000,up=new T.Vector3(site.ux,site.uy,site.uz);
 const forward=new T.Vector3(site.fx,site.fy,site.fz).divideScalar(km),right=new T.Vector3(site.rx,site.ry,site.rz).divideScalar(km);
 const anchor=up.clone().multiplyScalar(R),coords=(f,s)=>up.clone().multiplyScalar(Math.sqrt(Math.max(0,1-(f*f+s*s)/(km*km)))).addScaledVector(forward,f/km).addScaledVector(right,s/km);
 const abs3=(t,a,x,b,y,c,z)=>t.clone().addScaledVector(a,x).addScaledVector(b,y).addScaledVector(c,z);
 let mesh=null,built=false,prepared=false;let pieces=[];
 function build(){
  built=true;
  const vertices=[],normals=[],attrs=[],grainCoords=[];let grainMid,grainX,grainZ,grainUp;
  let state=(seed^0x275911e9)>>>0;const rand=()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296;};
  const normal=new T.Vector3(),other=new T.Vector3();
  function tri(a,b,c,vals){
   normal.crossVectors(other.subVectors(b,a),c.clone().sub(a)).normalize();
   // Ring winding in the forward-right chart is inward because forward×right
   // points toward the ground. Orient explicitly to the requested outward face.
   if(normal.dot(vals.face)<0){[b,c]=[c,b];normal.negate();}
   for(const v of [a,b,c]){vertices.push(v.x,v.y,v.z);normals.push(normal.x,normal.y,normal.z);attrs.push(vals.facet,vals.top,vals.glaze);const local=v.clone().sub(grainMid);grainCoords.push(local.dot(grainX),local.dot(grainZ),local.dot(grainUp));}
  }
  for(let i=0;i<9;i++){
   const f=3.1+i*1.7+rand()*.8;
   const axial=2.85*Math.sin(.115*f+site.p)+1.48*Math.sin(.184*f+site.q)+.086*f;
   const s=axial+(rand()-.5)*1.3;
   const unit=coords(f,s);
   // No bergs on land or consolidated sea ice. Confirm a snow-covered coastal
   // source in the SAME province instead of assuming that any fjord is glacial.
   if(waterMask(unit)>-.0035||seaIceCoverage(unit.y)>.82)continue;
   let source=0;
   for(const side of [-1,1])for(const gap of [3.5,5.5,7.5]){
    const u=coords(f,axial+gap*side);if(waterMask(u)>0){const h=elevation(u);if(h>420)source=Math.max(source,snowCoverage(u.y,h));}
   }
   if(source<.60)continue;
   const span=22+64*rand(),width=span*(.42+.36*rand()),height=span*(.19+.35*rand());
   const q=rand()*Math.PI,ax=forward.clone().applyAxisAngle(up,q),bx=right.clone().applyAxisAngle(up,q);
   const mid=unit.clone().multiplyScalar(R).sub(anchor),count=8+Math.floor(rand()*4),lower=[],ledge=[],rim=[],deck=[];grainMid=mid;grainX=ax;grainZ=bx;grainUp=unit;
   const sizes=[],azs=[],tops=[],glaze=.24+.54*rand(),peaky=rand();
   for(let j=0;j<count;j++){azs.push(2*Math.PI*(j+(rand()-.5)*.26)/count);sizes.push(.81+.30*rand());tops.push(.57+.32*rand());}
   const crest=abs3(mid,ax,(rand()-.5)*span*.45,bx,(rand()-.5)*width*.42,unit,height*(.93+.15*peaky));
   for(let j=0;j<count;j++){
    const a=azs[j],x=span*Math.cos(a)*sizes[j],z=width*Math.sin(a)*sizes[j];
    lower.push(abs3(mid,ax,x*.93,bx,z*.94,unit,-Math.max(4,height*.56)));
    ledge.push(abs3(mid,ax,x,bx,z,unit,height*(.15+.14*Math.cos(a+q))));
    const top=tops[j]*(.80+.20*Math.sin(a+q));
    rim.push(abs3(mid,ax,x*(.88+.07*peaky),bx,z*.93,unit,height*(.84*top+.10)));
    const shelf=.63+.12*Math.cos(a+q)+.13*Math.sin(2.*a-q);
    deck.push(abs3(mid,ax,x*.54+span*.06,bx,z*.32-width*.07,unit,height*(shelf+.18*top+.09*peaky*Math.max(0,Math.cos(a)))));
   }
   for(let j=0;j<count;j++){
    const k=(j+1)%count,shade=rand(),face=ledge[j].clone().add(ledge[k]).multiplyScalar(.5).sub(mid);face.addScaledVector(unit,-face.dot(unit));
    const side={face,facet:shade,top:0,glaze};tri(lower[j],lower[k],ledge[k],side);tri(lower[j],ledge[k],ledge[j],side);
    const wall={face,facet:shade,top:.39,glaze};tri(ledge[j],ledge[k],rim[k],wall);tri(ledge[j],rim[k],rim[j],wall);
    const snow={face:unit,facet:rand(),top:1.,glaze};
    tri(rim[j],rim[k],deck[k],snow);tri(rim[j],deck[k],deck[j],snow);tri(deck[j],deck[k],crest,snow);
   }
   pieces.push({f,s,center:unit.toArray(),spanM:span,widthM:width,visibleHeightM:height,sourceSnowIndex:source});
  }
  if(!vertices.length)return;
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setAttribute('iceNormal',new T.Float32BufferAttribute(normals,3));g.setAttribute('iceLayer',new T.Float32BufferAttribute(attrs,3));g.setAttribute('iceGrain',new T.Float32BufferAttribute(grainCoords,3));g.computeBoundingSphere();
  const mat=new T.ShaderMaterial({name:'Glacial erratics / floating ice',uniforms:{uSun:terrainUniforms.uSun,uWeatherHaze:terrainUniforms.uWeatherHaze,uWeatherVisibility:terrainUniforms.uWeatherVisibility,uFjordUp:{value:up}},vertexShader:`
   #include <common>
   #include <logdepthbuf_pars_vertex>
   attribute vec3 iceNormal,iceLayer,iceGrain;varying vec3 vIceN,vIceLayer,vIceEye,vIceP;
   void main(){vec4 s=modelViewMatrix*vec4(position,1.);vIceN=iceNormal;vIceLayer=iceLayer;vIceP=iceGrain;vIceEye=-s.xyz;gl_Position=projectionMatrix*s;
    #include <logdepthbuf_vertex>
   }`,fragmentShader:`
    #include <common>
    #include <logdepthbuf_pars_fragment>
    uniform vec3 uSun,uFjordUp;uniform float uWeatherHaze,uWeatherVisibility;
    varying vec3 vIceN,vIceLayer,vIceEye,vIceP;
    ${lightGLSL}
    void main(){
     #include <logdepthbuf_fragment>
     float solar=dot(uFjordUp,uSun),inc=max(0.,dot(normalize(vIceN),uSun)),day=smoothstep(-.10,.17,solar);
     float disk=meridianSolarVisibility(solar,12.),mist=1.-exp(-length(vIceEye)/max(180.,uWeatherVisibility));
     vec3 a=mix(vec3(.29,.52,.62),vec3(.47,.74,.79),vIceLayer.z);
     a=mix(a,vec3(.82,.91,.93),.44*smoothstep(.02,.33,vIceLayer.y));
     a=mix(a,vec3(.88,.94,.95),smoothstep(.56,.96,vIceLayer.y))*(.91+.13*vIceLayer.x);
     // Metre-scale grain: narrow blue translucent-looking bands on cliff faces,
     // broader scoured pockets on the weathered snow roof. Albedo only, no refraction.
     float str=sin(vIceP.z*.88+.064*vIceP.y+.37*sin(vIceP.x*.22));
     float fleck=.5+.5*sin(vIceP.x*.27+.53*sin(vIceP.y*.33))*cos(vIceP.y*.19+.27*sin(vIceP.z*.34));
     float horizontal=smoothstep(.94,.999,str)*(1.-vIceLayer.y)*(.18+.32*fleck);
     float thin=smoothstep(.991,1.,cos(vIceP.x*.54+.17*vIceP.y+.16*sin(vIceP.z*.6)))*smoothstep(.37,.75,fleck);
     float grainFade=1.-smoothstep(320.,3100.,length(vIceEye));
     a=mix(a,vec3(.49,.75,.82),grainFade*(horizontal+thin*.19));
     a+=vec3(.026,.021,.014)*(fleck-.48)*grainFade;
     vec3 lit=vec3(.010,.016,.030)+day*vec3(.17,.22,.27)+disk*inc*(1.-.68*uWeatherHaze)*vec3(1.31,1.18,1.03)*mix(vec3(1.),vec3(1.,.60,.35),meridianSolarWarmth(solar,12.));
     vec3 col=mix(pow(a,vec3(2.2))*lit,mix(vec3(.008,.014,.023),vec3(.36,.46,.54),day),clamp(mist,0.,.94));
     gl_FragColor=vec4(col,1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`});
  mesh=new T.Mesh(g,mat);mesh.name='Fjord / floating calved ice';mesh.position.copy(anchor);parent.add(mesh);prepared=true;
 }
 return {
  update(eye){const near=eye.distanceToSquared(anchor)<(built?64000*64000:57000*57000);if(near&&!built)build();if(mesh)mesh.visible=near;},
  get mesh(){return mesh;},get pieces(){return pieces;},get prepared(){return prepared;},
  dispose(){if(mesh){mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose();mesh=null;}pieces=[];}
 };
}

// Independent world-anchored render owner. The supplied chart and callbacks
// are authoritative borrowed inputs; no camera-dependent climate state.
export class CryosphereDisplay {
 #field; #disposed=false;
 constructor({parent,site,R,seed,waterMask,elevation,terrainUniforms,lightGLSL}){
  if(!parent?.isObject3D||!site||!Number.isFinite(R)||!(R>0)||!Number.isFinite(seed)||
    !['ux','uy','uz','fx','fy','fz','rx','ry','rz','p','q'].every(k=>Number.isFinite(site[k]))||
    typeof waterMask!=='function'||typeof elevation!=='function'||typeof lightGLSL!=='string'||
    !['uSun','uWeatherHaze','uWeatherVisibility'].every(k=>terrainUniforms?.[k]&&'value' in terrainUniforms[k]))
   throw new TypeError('CryosphereDisplay: invalid borrowed chart/optical contract');
  this.#field=createFjordIceField(T,parent,site,R,seed,waterMask,elevation,terrainUniforms,lightGLSL);
 }
 update(eye,demand=true){
  if(this.#disposed)throw new Error('CryosphereDisplay: disposed');
  if(!demand){if(this.#field.mesh)this.#field.mesh.visible=false;return;}
  this.#field.update(eye);
 }
 get mesh(){return this.#field.mesh;}
 get pieces(){return this.#field.pieces;}
 get prepared(){return !this.#disposed&&this.#field.prepared;}
 dispose(){if(this.#disposed)return;this.#disposed=true;this.#field.dispose();}
}
