/* MERIDIAN · local airflow cue, entirely procedural. This is a pilot aid,
 * not a prediction of condensation/humidity, smoke, nor a flight force.
 * Every distance is in metres. Body axes: starboard +X, up +Y, nose −Z.
 * One indexed ribbon batch; frames only change uniforms and its rigid pose. */
import * as T from './vendor/three.module.min.js';

const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
const smooth = (a,b,x) => { const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t); };

// A real full-throttle run from our 3.5 km coastal spawn reaches ~106 m/s.
// Keep trim (~95 m/s TAS) clear, but make the effect visible without a dive.
export function airflowStrength(speed,rho,speedScale=1,trigger=1) {
  if(!Number.isFinite(speed)||!Number.isFinite(rho)||speed<=0||rho<=0)return 0;
  const q=.5*rho*speed*speed;
  speedScale=clamp(Number(speedScale)||1,.35,4);
  const speedRelative=speed/(speedScale*trigger);
  const onset=.32*smooth(95,96.9,speedRelative)+.44*smooth(96,104,speedRelative)+.24*smooth(104,138,speedRelative);
  // The density gate is separate: orbital TAS alone cannot make vapor in a vacuum.
  return onset*smooth(350*speedScale*speedScale,3250*speedScale*speedScale,q)*smooth(.003,.11,rho);
}

// x,y,z, length, half width, roll-up, lift over surface, opacity, phase, type.
// Accents deliberately vary a little between ports, but tip locations are
// exact model anchors. Type 0 trailing vortex, 1 surface, 2 cockpit periphery.
const lanes=[];
for(const s of [-1,1]){
  const d=s>0?.19:0;
  lanes.push(
    [s*9.52,1.605,3.64, 21,.182,1,.00,.84,.48+d,0],
    [s*9.12,.548,3.58, 12,.105,.56,.00,.37,.82+d,0],
    [s*4.75,.255,-.01, 10.2,.129,0,.41,.52,.19+d,1],
    [s*1.32,.50,-6.86, 7.1,.103,0,.60,.32,.67+d,1],
    [s,.0,0, 3.25,.044,0,0,.46,s<0?.12:.64,2]
  );
}
const STEPS=28;
function geometry(lanesToUse=lanes,radius=36) {
  const pos=[],lane=[],ribbon=[],type=[],index=[],cabinIndex=[];
  for(const a of lanesToUse){
    const [x,y,z,l,w,roll,lift,alpha,seed,kind]=a;
    const visibleIndex=kind===2?cabinIndex:index;
    const first=pos.length/3;
    for(let j=0;j<=STEPS;j++)for(const edge of [-1,1]){
      pos.push(x,y,z);lane.push(l,w,roll,lift);
      ribbon.push(j/STEPS,edge,alpha,seed);type.push(kind);
      if(j<STEPS&&edge===-1){
        const n=first+2*j;visibleIndex.push(n,n+1,n+2,n+2,n+1,n+3);
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('aLane',new T.Float32BufferAttribute(lane,4));
  g.setAttribute('aRibbon',new T.Float32BufferAttribute(ribbon,4));
  g.setAttribute('aType',new T.Float32BufferAttribute(type,1));
  // Preserve order within each visible group but do not send invisible lanes to the GPU.
  g.userData.externalIndexCount=index.length;g.userData.cabinIndexCount=cabinIndex.length;
  g.setIndex(index.concat(cabinIndex));g.setDrawRange(0,index.length);
  // Bounds include the shader extrusion rather than just the rest anchors.
  g.boundingSphere=new T.Sphere(new T.Vector3(0,0,0),radius);
  return g;
}
const vert=`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 aLane,aRibbon;
attribute float aType;
uniform vec3 uWind;
uniform float uStrength,uTime,uCabin;
varying vec4 vRibbon;
varying vec2 vExtra;
// Return eye-space centre. Width is extruded only after viewing, like a
// soft cylindrical filament rather than a flat strip seen edge-on.
vec3 center(float t){
  float signX=sign(position.x), seed=aRibbon.w;
  vec3 along=uWind;
  vec3 wind=(modelViewMatrix*vec4(along,0.)).xyz;
  if(aType>1.5){
    // Two short wisps in a local volume ahead of the peripheral windshield,
    // not lines across the HUD. Framing is retained on wide/narrow screens.
    vec3 start=vec3(signX*(.72+.045*seed)*9./projectionMatrix[0][0],
                    (-.22-.11*seed)*9./projectionMatrix[1][1],-9.);
    return start+wind*(aLane.x*t)+vec3(signX*.10*t,.08*t,0.);
  }
  float m=t*aLane.x*mix(.56,1.,uStrength);
  vec3 p=position+along*m;
  if(aType<.5){
    // The rolled-up tip vortices have opposite handedness on left/right.
    // Their centres stay at the physical trailing corners at t=0.
    vec3 right=normalize(cross(abs(along.y)<.88?vec3(0,1,0):vec3(1,0,0),along));
    vec3 up=cross(along,right);
    float phi=7.5*t-6.2831853*uTime*.36+6.2831853*seed;
    float eddy=aLane.z*smoothstep(.0,.62,t)*(.11+.13*uStrength);
    p+=right*(signX*(.24*t+eddy*cos(phi)))+
       up*(-.62*t*t*aLane.z+eddy*sin(phi));
  }else{
    float over=smoothstep(0.,.26,t)*(1.-smoothstep(.31,1.,t));
    p.x+=signX*(aLane.w*.32*over+.14*t);
    p.y+=aLane.w*over-.16*t*t;
  }
  return (modelViewMatrix*vec4(p,1.)).xyz;
}
void main(){
  float t=aRibbon.x, w=aRibbon.y;
  vec3 eye=center(t), tangent=center(min(1.,t+.009))-center(max(0.,t-.009));
  tangent/=max(length(tangent),.0001);
  vec3 toEye=-eye/max(length(eye),.0001),side=cross(tangent,toEye);
  float across=length(side);side/=max(across,.0001);
  float width=aLane.y*(aType<.5?(.68+1.36*t):(.96+.86*t));
  eye+=side*w*width*mix(.76,1.,uStrength);
  gl_Position=projectionMatrix*vec4(eye,1.);
  float visibility=aType>1.5?uCabin:(1.-uCabin);
  vRibbon=vec4(t,w,aRibbon.z*visibility*smoothstep(.008,.095,across),aRibbon.w);
  vExtra=vec2(aType,gl_Position.x/max(.001,gl_Position.w));
  #include <logdepthbuf_vertex>
}
`;
const frag=`
#include <logdepthbuf_pars_fragment>
uniform float uStrength,uTime,uDay;
varying vec4 vRibbon;
varying vec2 vExtra;
void main(){
  float t=vRibbon.x, w=abs(vRibbon.y), seed=vRibbon.w, kind=vExtra.x;
  float crossSection=.58*(1.-smoothstep(.0,.44,w))+.42*(1.-smoothstep(.05,1.,w));
  float ends=smoothstep(0.,kind<.5?.073:.13,t)*(1.-smoothstep(.36,1.,t));
  // Density bands travel towards the tail. Soft overlapping bands read as
  // fluid, not sparks, solid laser lines or a camera-fixed star field.
  float wave=.5+.5*cos(6.2831853*(t*(kind<.5?1.56:1.03)-uTime+seed));
  float textureAlpha=kind<1.5?(.72+.28*wave*wave):(.15+.85*wave*wave);
  float alpha=uStrength*vRibbon.z*ends*crossSection*textureAlpha*mix(.43,1.,uDay);
  if(kind>1.5)alpha*=smoothstep(.62,.78,abs(vExtra.y));
  if(alpha<.003)discard;
  vec3 tint=mix(vec3(.41,.51,.59),vec3(.76,.87,.92),uDay);
  gl_FragColor=vec4(tint,alpha);
  #include <logdepthbuf_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// A soft mantle around the wing roots at transonic speeds. Rendered only
// during the local Mach crossing. Geometry and materials are shared over time.
function vaporMantle(){
 const geometry=new T.PlaneGeometry(1,1,52,20);
 const material=new T.ShaderMaterial({
  uniforms:{phase:{value:0},opacity:{value:0},day:{value:1}},
  transparent:true,side:T.DoubleSide,depthTest:true,depthWrite:false,
  vertexShader:`
   #include <common>
   #include <logdepthbuf_pars_vertex>
   uniform float phase;
   varying vec3 coord;
   void main(){
    float a=uv.x*6.2831853,t=uv.y;
    vec2 axis=vec2(cos(a),sin(a));
    float r=.12+.78*pow(t,.78)+.025*t*sin(7.*a+phase*6.);
    vec3 p=vec3(axis*r,.9*t-.33+.035*t*cos(5.*a-phase*4.));
    coord=vec3(axis,t);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    #include <logdepthbuf_vertex>
   }`,
  fragmentShader:`
   #include <logdepthbuf_pars_fragment>
   uniform float phase,opacity,day;
   varying vec3 coord;
   void main(){
    float t=coord.z, a=atan(coord.y,coord.x);
    float b=.76+.14*cos(12.*a+7.*t-phase*4.)+.10*sin(19.*a-11.*t+phase*6.);
    float mask=smoothstep(.02,.47,t)*(1.-smoothstep(.52,1.,t));
    gl_FragColor=vec4(mix(vec3(.21,.28,.4),vec3(.89,.95,1.),day),opacity*b*mask);
    #include <logdepthbuf_fragment>
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 });
 material.forceSinglePass=true;
 const m=new T.Mesh(geometry,material);m.visible=false;m.name='Airflow · transonic mist';m.renderOrder=4.9;
 geometry.boundingSphere=new T.Sphere(new T.Vector3(),1.4);return m;
}

// A caller may adjust these public settings if desired. Balanced defaults
// are already calibrated for the included aircraft. Setting strength = 0
// is equivalent to hiding the visual aid, never to altering the flight state.
export class Airflow {
  constructor(scene){
    this.settings={strength:1,trigger:1};this.mist=vaporMantle();scene.add(this.mist);this.speedScale=1;
    this.intensity=0;this.phase=0;this.disposed=false;
    this._inv=new T.Quaternion();
    this._light=scene.children.find(o=>o.isDirectionalLight);
    this.material=new T.ShaderMaterial({
      name:'Airflow · translucent white filaments',transparent:true,depthTest:true,depthWrite:false,
      side:T.DoubleSide,blending:T.NormalBlending,vertexShader:vert,fragmentShader:frag,
      uniforms:{uWind:{value:new T.Vector3(0,0,1)},uStrength:{value:0},uTime:{value:0},uCabin:{value:0},uDay:{value:1}}
    });
    this.material.forceSinglePass=true;
    this.mesh=new T.Mesh(geometry(),this.material);this.mesh.name='Airflow · acceleration cue';
    this.mesh.visible=false;this.mesh.renderOrder=5;
    scene.add(this.mesh);
  }
  get threshold(){return 95*this.speedScale*this.settings.trigger;}
  update(flight,origin,dt,mode=0,enabled=true){
    if(this.disposed)return;
    this.mist.visible=false;
    const m=this.mesh,u=this.material.uniforms;
    const airMotion=flight.airVelocity?.isVector3?flight.airVelocity:flight.vel;
    const speed=airMotion.length(),rho=flight.density,amp=clamp(this.settings.strength,0,1.5);
    if(!enabled||flight.crashed||!Number.isFinite(speed)||!Number.isFinite(rho)||rho<=.003||!(amp>0)){
      this.intensity=0;u.uStrength.value=0;m.visible=false;return;
    }
    const elapsed=clamp(Number.isFinite(dt)?dt:0,0,.15),target=Math.min(1,amp*airflowStrength(speed,rho,this.speedScale,this.settings.trigger));
    this.intensity+=(target-this.intensity)*-Math.expm1(-elapsed*(target>this.intensity?4.8:3.3));
    if(this.intensity<.002){this.intensity=0;u.uStrength.value=0;m.visible=false;return;}
    m.position.copy(flight.pos).sub(origin);m.quaternion.copy(flight.q);
    if(speed>1e-5)u.uWind.value.copy(airMotion).multiplyScalar(-1/speed).applyQuaternion(this._inv.copy(flight.q).invert()).normalize();
    this.phase=(this.phase+elapsed*(.58+.83*this.intensity))%100;
    u.uTime.value=this.phase;u.uStrength.value=this.intensity;u.uCabin.value=mode===1?1:0;
    const {externalIndexCount:ext,cabinIndexCount:cab}=m.geometry.userData;
    m.geometry.setDrawRange(mode===1?ext:0,mode===1?cab:ext);
    u.uDay.value=this._light?clamp(this._light.intensity/2.35,0,1):1;
    m.visible=true;
    const mach=Number.isFinite(flight.mach)?flight.mach:0;
    const opacity=.43*this.intensity*smooth(.88,.993,mach)*(1-smooth(1.012,1.13,mach));
    if(mode!==1&&opacity>.004){
      const fog=this.mist,mu=fog.material.uniforms;
      fog.position.copy(m.position);fog.quaternion.copy(m.quaternion);
      mu.phase.value=this.phase;mu.opacity.value=opacity;mu.day.value=u.uDay.value;fog.visible=true;
    }
  }
  // Retarget the geometric anchors when the aircraft is changed, never each frame.
  setAircraft(anchors,referenceSpeed=95){
    this.mist.visible=false;
    this.speedScale=clamp(referenceSpeed/95,.35,4);
    this.intensity=0;this.material.uniforms.uStrength.value=0;this.mesh.visible=false;
    if(!anchors)return;
    const good=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);
    if(![anchors.tip,anchors.innerTip,anchors.overWing,anchors.nose].every(good))throw new Error('Invalid airflow anchors');
    const scale=clamp(Math.abs(anchors.tip[0])/9.52,.40,3);
    const half=Math.abs(anchors.tip[0]);this.mist.scale.set(half,half*.61,half*1.15);
    const custom=[];
    for(const sign of [-1,1]){
      const mirror=a=>[Math.abs(a[0])*sign,a[1],a[2]];
      const d=sign>0?.19:0;
      custom.push([...mirror(anchors.tip),24*scale,.213*scale,1,.0,.84,.48+d,0],
        [...mirror(anchors.innerTip),12*scale,.105*scale,.56,.0,.37,.82+d,0],
        [...mirror(anchors.overWing),11.4*scale,.246*scale,0,.41*scale,.52,.19+d,1],
        [...mirror(anchors.nose),7.1*scale,.103*scale,0,.60*scale,.32,.67+d,1],
        [sign,0,0,3.25,.044,0,0,.46,sign<0?.12:.64,2]);
    }
    const radius=Math.max(...[anchors.tip,anchors.innerTip,anchors.nose].map(a=>Math.hypot(...a)))+30*scale+15;
    const old=this.mesh.geometry;this.mesh.geometry=geometry(custom,radius);old.dispose();
  }
  dispose(){
    if(this.disposed)return;this.disposed=true;
    const failures=[],attempt=fn=>{try{fn();}catch(error){failures.push(error);}};
    for(const [o,m] of [[this.mist,this.mist.material],[this.mesh,this.material]]){
      attempt(()=>o.removeFromParent());attempt(()=>o.geometry.dispose());attempt(()=>m.dispose());}
    if(failures.length)throw new AggregateError(failures,'Airflow display cleanup failed');
  }
}
