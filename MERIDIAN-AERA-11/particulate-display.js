import {ShaderMaterial,Vector2,Vector3,Vector4} from './vendor/three.module.min.js';
const TAU=2*Math.PI, sat=x=>Math.min(1,Math.max(0,x));
function step(a,b,x){const y=sat((x-a)/(b-a));return y*y*(3-2*y);}
const wrap=x=>x-Math.floor(x/TAU)*TAU;
// Local optical transfer and a near-ground drift field. Bounded horizon path and an
// analytic finite layer avoid fogging the zenith with near-ground dust. The texture
// is anchored in absolute doubles on CPU, sampled in relative metres on the GPU.
// Overlapping advected phase windows wrap smoothly at any simulation time. No UVs,
// camera-speed-driven motion, per-pixel weather queries, particles, mesh, or extra pass.
export const PARTICULATE_GLSL=`
 uniform vec3 uPartColor,uPartUp,uPartPhaseA,uPartPhaseB;
 uniform vec3 uFlowAlong,uFlowAcross;
 uniform vec2 uDrift;
 uniform vec4 uGust; // horizontal speed, suspended sand, snow, salt spray
 uniform vec3 uAshOrigin0,uAshOrigin1,uAshOrigin2,uAshOrigin3;
 uniform vec3 uAshShape0,uAshShape1,uAshShape2,uAshShape3; // observer minus lobe centre (km); inverse radii
 uniform vec4 uAshWeights;uniform vec3 uAshClock;
 uniform vec3 uAshWind,uAshCross,uAshUp,uPartFlow;
 uniform vec2 uPartLocal; // white-aerosol ratio and near-surface band ratio
 uniform vec4 uPartOpt; // extinction/m, scale height/m, overlap, world-strand contrast
 // Smoothed triangle harmonics keep spatial variation continuous; no texture fetches or trig.
 float partStrand(vec3 f){vec3 w=abs(fract(f*.159154943+.25)-.5)*2.;
  w=w*w*(3.-2.*w);return .08+dot(w,vec3(.43,.32,.17));}
 float ashPrimitive(float u){float u2=u*u;return u*(1.+u2*(-.666666667+.2*u2));}
 // Normalised compact quadratic density integrated exactly along a clipped segment.
 float ashNoiseHash(vec3 p){p=mod(p,64.);p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
 float ashNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float a=ashNoiseHash(i),b=ashNoiseHash(i+vec3(1,0,0)),c=ashNoiseHash(i+vec3(0,1,0)),d=ashNoiseHash(i+vec3(1,1,0));
  float e=ashNoiseHash(i+vec3(0,0,1)),g=ashNoiseHash(i+vec3(1,0,1)),h=ashNoiseHash(i+vec3(0,1,1)),j=ashNoiseHash(i+vec3(1));
  return mix(mix(mix(a,b,f.x),mix(c,d,f.x),f.y),mix(mix(e,g,f.x),mix(h,j,f.x),f.y),f.z);}
 vec2 ashPath(vec3 o,vec3 ray,vec3 invR,float maxKm){
  vec3 a=o*invR,b=ray*invR;
  float b2=max(dot(b,b),1.e-8),t0=-dot(a,b)/b2;
  vec3 nearPt=a+t0*b;float k=1.-dot(nearPt,nearPt);
  if(k<=0.)return vec2(0.);
  float halfLen=sqrt(k/b2);
  vec2 lim=clamp((vec2(0.,maxKm)-t0)/max(.00001,halfLen),-1.,1.);
  float integral=1000.*k*k*halfLen*(ashPrimitive(lim.y)-ashPrimitive(lim.x));
  return vec2(integral,integral*(t0+halfLen*.5*(lim.x+lim.y)));
 }
 vec3 meridianPartRadiance(vec3 base,vec3 ray,float rayM,float solarElev){
  bool ashOn=uAshWeights.x>0.;
  float k=uPartOpt.x;if(k<=0.&&!ashOn)return base;
  float day=smoothstep(-.105,.17,solarElev),sunlit=smoothstep(-.035,.12,solarElev);
  float mu=clamp(dot(ray,uSun),-1.,1.);
  float fwd=max(0.,mu);fwd=fwd*fwd;fwd=fwd*fwd;
  vec3 ambient=mix(vec3(.017,.024,.043),vec3(.77,.82,.90),day);
  vec3 direct=mix(vec3(1.,.47,.22),vec3(1.,.96,.88),smoothstep(.015,.44,solarElev))*sunlit;
  if(ashOn){
   vec3 rr=vec3(dot(ray,uAshWind),dot(ray,uAshCross),dot(ray,uAshUp));
   vec2 column=vec2(0.);
      column+=uAshWeights.x*ashPath(uAshOrigin0,rr,uAshShape0,rayM*.001);
   column+=uAshWeights.y*ashPath(uAshOrigin1,rr,uAshShape1,rayM*.001);
   column+=uAshWeights.z*ashPath(uAshOrigin2,rr,uAshShape2,rayM*.001);
   column+=uAshWeights.w*ashPath(uAshOrigin3,rr,uAshShape3,rayM*.001);
   if(column.x>.01){
    float tau=column.x*.0024,T=exp(-min(8.,tau));
    // Scatter/albedo microstructure only; the integrated extinction stays identical
    // to the analytic envelope. The sample point follows the clipped sightline in
    // vent space, not a camera texture. Fine billows drift/rise with world time.
    vec3 q=(uAshOrigin0+rr*(column.y/column.x))*vec3(4.4,5.3,5.0)-uAshClock;
    float n=ashNoise(q),n2=ashNoise(2.*q+vec3(9.3,-2.8,3.1));
    float puff=smoothstep(.29,.72,.70*n+.30*n2);
    vec3 L=vec3(dot(uSun,uAshWind),dot(uSun,uAshCross),dot(uSun,uAshUp));
    float relief=clamp(.55+1.8*(n-ashNoise(q+.58*L)),.13,1.);
    vec3 mineral=mix(vec3(.033,.031,.037),vec3(.32,.27,.225),clamp(.13*T+.73*puff,0.,1.));
    vec3 tint=mineral*(ambient*(.58+.37*relief)+direct*(.09+.32*fwd+.65*relief*T));
    base=mix(tint,base,T);
   }
  }
  if(k<=0.)return base;
  float up=dot(ray,uPartUp),H=uPartOpt.y;
  float distH=H/(.045+.92*max(0.,up)+.22*max(0.,-up));
  float len=min(min(rayM,10500.),distH),mid=min(len*.43,1700.);vec3 q=ray*mid;
  vec3 ph=vec3(dot(q,vec3(.004,.002,-.0031)),dot(q,vec3(-.007,.005,.002)),dot(q,vec3(.0019,-.0032,.006)));
  float band=mix(partStrand(uPartPhaseA+ph),partStrand(uPartPhaseB+ph),uPartOpt.z);
  // A short line filter elongates the fine bands along the *world* wind.
  // All three phases are tied to absolute simulation coordinates and clock.
  vec3 axial=uPartFlow*145.;
  vec3 off=vec3(dot(axial,vec3(.004,.002,-.0031)),dot(axial,vec3(-.007,.005,.002)),dot(axial,vec3(.0019,-.0032,.006)));
  float band2=mix(partStrand(uPartPhaseA+ph+off),partStrand(uPartPhaseB+ph+off),uPartOpt.z);
  float depth=clamp((.75*band+.25*band2-.47)*(1.25+.77*uPartLocal.y),-.67,.76);
  // Separate elevated haze from dense low streamers, especially on the
  // sunward side. At altitude less of the upper hemisphere is within dust.
  float mineral=smoothstep(.002,.15,uGust.y);
  float mineralScale=(.52-.27*smoothstep(.01,.49,up))*(.93+.14*band2);
  float tau=k*len*(1.+uPartOpt.w*depth)*mix(1.,mineralScale,mineral);
  // Mineral dust stays ochre toward sunset; ice/salt brightens markedly in glancing light.
  vec3 tint=uPartColor*(ambient+direct*(.27+(.38+.63*uPartLocal.x)*fwd));
  vec3 scatter=uPartColor*(ambient*vec3(.65,.59,.53)+direct*(.19+.75*fwd+.27*band*band));
  tint=mix(tint,scatter,mineral);
  return mix(base,tint,1.-exp(-min(6.,tau)));
 }
`;
const Ax=[[.004,.002,-.0031],[-.007,.005,.002],[.0019,-.0032,.006]];

// Executed only on the existing landscape receiver. The warped half-width
// and downwind lengths below are in metres. The same procedural material
// tile supplies turbulence, so no particle billboards or texture allocation.
const windSurface=`
 if(uGust.x>2.5 && land>.01 && dist<15500. && vInlandWater<.1){
   float loft=clamp(2.65*uGust.y+1.4*uGust.z,0.,1.);
   float grass=smoothstep(.016,.123,vColor.g-vColor.r)*(1.-snowCover)*(1.-steepRock);
   if(loft>.004||grass>.02){
     vec2 metre=uDrift-vec2(dot(vEye,uFlowAlong),dot(vEye,uFlowAcross));
     vec4 roll=texture2D(uDetail,metre*vec2(.00047,.00164));
     vec2 uv=metre*vec2(.00197,.0103)+vec2(.30*roll.r,.18*roll.r+.082*roll.g);
     vec4 curl=texture2D(uDetail,uv);
     float envelope=smoothstep(.28,.67,.67*roll.r+.33*curl.r);
     float fleck=smoothstep(.37,.70,.64*curl.r+.36*curl.a);
     float close=1.-smoothstep(1450.,9800.,dist);
     float breeze=smoothstep(2.5,14.,uGust.x);
     // Shimmer only on vegetation, strongest on windward slopes.
     float exposed=clamp(.75-.91*dot(n,uFlowAlong),.14,1.);
     col*=1.+grass*exposed*breeze*close*(.27*(envelope-.48)+.105*(fleck-.43));
     if(loft>.004){
       vec4 fineDust=texture2D(uDetail,uv*3.19+vec2(.19*curl.b,.073*roll.a));
       float ragged=.5+.5*smoothstep(.15,.76,fineDust.r*.67+.33*fineDust.a);
       float filaments=smoothstep(.31,.7,curl.r*.69+fineDust.r*.31);
       float load=envelope*(.063+.55*filaments+.12*fleck)*ragged;
       // Integrate three short paths above the surface. The local
       // elevation chart supplies clearance over the next dune. As the
       // camera moves, raised dust passes in front of the stony ground.
       if(uHorizon.w>.01&&dist<6100.){
        vec3 surface=(N-uHorizon.xyz)*6371000.;
        vec2 chart=.5+vec2(dot(surface,uChartEast),dot(surface,uChartNorth))/112.;
        vec2 travel=vec2(dot(V,uChartEast),dot(V,uChartNorth))/112.;
        vec2 air=vec2(dot(V,uFlowAlong),dot(V,uFlowAcross));
        float suspended=0.;
        for(int j=0;j<3;j++){
          float t=min(dist*.84,295.)*(.10+.18*float(j)+.135*float(j*j));
          vec2 probe=chart+travel*t;
          float msl=dot(texture2D(uReliefMap,probe).rg,vec2(16320.,63.75));
          float above=vSurfaceMSL+dot(V,N)*t-msl;
          vec2 p=(metre+air*t)*vec2(.00098,.00233)+.28*roll.rg;
          float wisp=texture2D(uDetail,p).r;
          suspended+=smoothstep(.38,.69,wisp)*(1.-smoothstep(4.,108.,above))*
            smoothstep(-46.,-4.,above)*(1.-smoothstep(.38,.5,max(abs(probe.x-.5),abs(probe.y-.5))));
        }
        load+=.151*suspended*uHorizon.w*(1.-smoothstep(4200.,6100.,dist));
       }
       float grazingDust=1.-smoothstep(.13,.71,abs(dot(V,N)));
       float powder=clamp(uGust.z/max(.001,uGust.z+uGust.y),0.,1.);
       float forward=pow(max(0.,dot(-V,uSun)),4.);
       vec3 dustLit=mix(vec3(.83,.48,.21),vec3(.76,.86,.98),powder);
       vec3 irradiance=indirect*1.14+sunBeam*sunThroughCloud*(.63+.54*forward+.21*fleck);
       float strength=loft*load*(.68+.33*exposed)*(.87+.29*grazingDust)*(.20+.80*close);
       col=mix(col,dustLit*irradiance,clamp(strength,0.,.74));
     }
   }
 }`;
const owners=new WeakMap();
const main='void main()';
const hooks=[['gl_FragColor=vec4(col,1.);','col=meridianPartRadiance(col,-V,dist,dot(uPartUp,uSun));'],
 ['gl_FragColor=vec4(color,1.);','color=meridianPartRadiance(color,D,155000.,dot(uPartUp,uSun));']];
function unique(s,k){const i=s.indexOf(k);return i>=0&&s.indexOf(k,i+k.length)<0;}
function prepare(mat,hook,uniforms){
 if(!(mat instanceof ShaderMaterial)||owners.has(mat)||typeof mat.fragmentShader!=='string'||
    !unique(mat.fragmentShader,main)||!unique(mat.fragmentShader,hook[0])||
    !mat.uniforms||!Object.isExtensible(mat.uniforms)||
    Object.keys(uniforms).some(k=>k in mat.uniforms))
  throw new Error('ParticulateDisplay: incompatible or already owned receiver');
 const before=mat.fragmentShader;
 const after=before.replace(main,PARTICULATE_GLSL+'\n'+main).replace(hook[0],hook[1]+'\n  '+hook[0])
   .replace('/*MERIDIAN_SURFACE_DRIFT*/',windSurface);
 return {mat,before,after,uniformObject:mat.uniforms};
}
export class ParticulateDisplay {
 #receiver=null; #closed=false; #source; #update; #uniforms;
 constructor(source){
  if(!source||!Object.isFrozen(source)||!Number.isFinite(source.terrainSeed)||!Number.isFinite(source.phase)||
    (source.ventUnit!==null&&(!Array.isArray(source.ventUnit)||!Object.isFrozen(source.ventUnit)||source.ventUnit.length!==3||!source.ventUnit.every(Number.isFinite))))
    throw new TypeError('ParticulateDisplay: invalid optical source');
  this.#source=source;
 }
 attachReceivers(terrainMaterial,skyMaterial){
  if(this.#closed||this.#receiver||terrainMaterial===skyMaterial)throw new Error('ParticulateDisplay: attachment is one-shot');
  const {phase,ventUnit}=this.#source;
  const vent=ventUnit&&new Vector3(...ventUnit);
 const u={uPartColor:{value:new Vector3()},uPartUp:{value:new Vector3(0,1,0)},uPartOpt:{value:new Vector4(0,1,0,1)},
   uPartPhaseA:{value:new Vector3()},uPartPhaseB:{value:new Vector3()},
   uAshOrigin0:{value:new Vector3()},uAshShape0:{value:new Vector3()},
   uAshOrigin1:{value:new Vector3()},uAshShape1:{value:new Vector3()},
   uAshOrigin2:{value:new Vector3()},uAshShape2:{value:new Vector3()},
   uAshOrigin3:{value:new Vector3()},uAshShape3:{value:new Vector3()},
   uAshWeights:{value:new Vector4(0,0,0,0)},uAshClock:{value:new Vector3()},uAshWind:{value:new Vector3()},uAshCross:{value:new Vector3()},uAshUp:{value:new Vector3()},
   uFlowAlong:{value:new Vector3()},uFlowAcross:{value:new Vector3()},
   uDrift:{value:new Vector2()},uGust:{value:new Vector4()},
   uPartFlow:{value:new Vector3()},uPartLocal:{value:new Vector2()}};
 const origins=[u.uAshOrigin0.value,u.uAshOrigin1.value,u.uAshOrigin2.value,u.uAshOrigin3.value],shapes=[u.uAshShape0.value,u.uAshShape1.value,u.uAshShape2.value,u.uAshShape3.value];

  // Stage both hooks completely before modifying either borrowed receiver.
  const staged=[prepare(terrainMaterial,hooks[0],u),prepare(skyMaterial,hooks[1],u)];
  if(staged[0].uniformObject===staged[1].uniformObject)throw new Error('ParticulateDisplay: aliased receivers');
  const touched=[];
  try{
   for(const s of staged){touched.push(s);Object.assign(s.uniformObject,u);s.mat.fragmentShader=s.after;s.mat.needsUpdate=true;owners.set(s.mat,this);}
  }catch(e){
   for(const s of touched){for(const k of Object.keys(u))if(s.uniformObject[k]===u[k])delete s.uniformObject[k];s.mat.fragmentShader=s.before;s.mat.needsUpdate=true;if(owners.get(s.mat)===this)owners.delete(s.mat);}
   throw e;
  }
  this.#receiver=staged;this.#uniforms=u;
  const oColor=u.uPartColor.value,scratch=new Vector3();
  const anchor=new Vector3(),drift=new Vector3(),horizontal=new Vector3(),offset=new Vector3();
  let lastTime=NaN;
  this.#update=(s,p,t,wind,enabled=true)=>{
  const uash=u.uAshWeights.value;uash.set(0,0,0,0);u.uPartOpt.value.x=0;
  u.uGust.value.set(0,0,0,0);
  if(!enabled||!p||!s){lastTime=NaN;return;}
  const up=u.uPartUp.value.copy(p).normalize(),vol=s.ashRegion;
  if(vol){
   const sec=Number.isFinite(t)?t:0;u.uAshClock.value.set((sec/43)%64,0,(sec/72)%64);
   const lod=1-step(76000,105000,vol.rangeM);
   u.uAshWind.value.copy(vol.axis);u.uAshCross.value.copy(vol.side);u.uAshUp.value.copy(vent);
   for(let i=0;i<4;i++){
    const c=vol.centers[i];scratch.set((p.x-c.x)*.001,(p.y-c.y)*.001,(p.z-c.z)*.001);
    origins[i].set(scratch.dot(vol.axis),scratch.dot(vol.side),scratch.dot(vent));
    shapes[i].copy(vol.invRadii[i]);uash.setComponent(i,vol.weight[i]*lod);
   }
  }
  // Integrate horizontal advection in ECEF doubles. Rotate the field only
  // when establishing a new region, never on every instantaneous gust.
  if(wind&&Number.isFinite(t)&&Number.isFinite(wind.x+wind.y+wind.z)){
    horizontal.copy(wind).addScaledVector(up,-up.dot(wind));
    const speed=horizontal.length();
    const along=u.uFlowAlong.value,across=u.uFlowAcross.value;
    if(!Number.isFinite(lastTime)||lastTime>t||anchor.distanceToSquared(p)>75000**2||along.lengthSq()<.1){
      anchor.copy(p);drift.set(0,0,0);
      along.copy(horizontal).normalize();across.crossVectors(up,along).normalize();
    }else drift.addScaledVector(horizontal,t-lastTime);
    lastTime=t;
    offset.copy(p).sub(anchor).sub(drift);
    u.uDrift.value.set(offset.dot(along),offset.dot(across));
    u.uGust.value.set(speed,(s.dust||0)+.9*(s.surfaceDust||0),s.blowingSnow||0,s.marineAerosol||0);
  }
  const beta=s.localExtinctionPerM??s.extinctionPerM;if(!(beta>0))return;
  const c=s.localColor??s.color;oColor.set(c.r,c.g,c.b);
  const white=sat((s.blowingSnow*.0021+s.marineAerosol*.00034)/beta);
  u.uPartLocal.value.set(white,sat((s.blowingSnow*.0021+s.marineAerosol*.00034+s.surfaceDust*.00069)/beta));
  const contrast=.90+.22*white;
  const period=41,clock=Number.isFinite(t)?t:0,phaseT=(clock/period-Math.floor(clock/period)),a=phaseT*period,b=((phaseT+.5)%1)*period;
  const dt=.5+.5*Math.cos(phaseT*TAU); // just-wrapped A has zero weight; B wraps when B's weight is zero.
  u.uPartOpt.value.set(beta,s.localScaleHeightM??s.scaleHeightM,dt,contrast);
  const wd=wind?wind.x*up.x+wind.y*up.y+wind.z*up.z:0;
  const wx=(wind?.x??0)-wd*up.x,wy=(wind?.y??0)-wd*up.y,wz=(wind?.z??0)-wd*up.z;
  u.uPartFlow.value.set(wx,wy,wz).normalize();
  for(let j=0;j<3;j++){const [X,Y,Z]=Ax[j],base=(X*p.x+Y*p.y+Z*p.z)+phase*(j+1),adv=(X*wx+Y*wy+Z*wz);
   u.uPartPhaseA.value.setComponent(j,wrap(base-adv*a));u.uPartPhaseB.value.setComponent(j,wrap(base-adv*b));}

  };
  return this;
 }
 get uniforms(){return this.#uniforms;}
 isCurrent(){
  // Terrain's marine-wave render variant legitimately changes its shader source
  // after attachment, inheriting these optical cells. No per-frame shader scans.
  return !this.#closed&&!!this.#receiver&&this.#receiver.every(s=>owners.get(s.mat)===this&&
   s.mat.uniforms===s.uniformObject&&Object.keys(this.#uniforms).every(k=>s.uniformObject[k]===this.#uniforms[k]));
 }
 update(s,p,t,wind,enabled=true){
  if(!this.isCurrent())throw new Error('ParticulateDisplay: stale or unattached receivers');
  this.#update(s,p,t,wind,enabled);
 }
 dispose(){
  if(this.#closed)return;this.#closed=true;if(!this.#receiver)return;
  this.#uniforms.uGust.value.set(0,0,0,0);
  this.#uniforms.uAshWeights.value.set(0,0,0,0);this.#uniforms.uPartOpt.value.x=0;
  // The owner of any downstream terrain shader variants must retire them first.
  // Never dispose borrowed materials, textures or other modules' uniforms.
  for(const s of this.#receiver){
   if(owners.get(s.mat)!==this)continue;
   for(const k of Object.keys(this.#uniforms))if(s.uniformObject[k]===this.#uniforms[k])delete s.uniformObject[k];
   if(s.mat.fragmentShader===s.after){s.mat.fragmentShader=s.before;s.mat.needsUpdate=true;}
   owners.delete(s.mat);
  }
  this.#receiver=null;this.#update=null;
 }
}
