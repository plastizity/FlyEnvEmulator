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
// Save a bounded line of release poses in Earth coordinates. Wind at
// release carries each parcel independently. Subtract the live position
// in double precision *before* uploading metre-scale body coordinates.
// Both wings and their secondary strands reuse the same 17 poses.
const STATIONS=16, HISTORY=64;
function release(){
  return {pos:new T.Vector3(),q:new T.Quaternion(),wind:new T.Vector3(),
    back:new T.Vector3(),time:0,travel:0};
}
class WakePath {
  constructor(){
    this.samples=Array.from({length:HISTORY},release);
    this.live=release();
    this.centres=Array.from({length:STATIONS+1},()=>new T.Vector3());
    this.turns=Array.from({length:STATIONS+1},()=>new T.Quaternion());
    this.b=new T.Vector3();this.inverse=new T.Quaternion();
    this.reset();
  }
  reset(){
    this.count=0;this.head=-1;this.clock=null;
    this.live.travel=this.live.time=0;
  }
  record(f,air,speed,elapsed,range){
    const now=this.live,clock=Number.isFinite(f.time)?f.time:null;
    const dt=clock!==null&&this.clock!==null?clock-this.clock:elapsed;
    const distance=now.pos.distanceTo(f.pos);
    const length=.5*(speed+(this.speed??speed))*dt;
    // A reset, time jump or a teleported vehicle must never paint a line
    // through the intervening landscape. A held pose has no new wake.
    if(this.count&&(dt<0||dt>.24||distance>3+2*length+now.wind.length()*dt||
       (dt===0&&distance>.01)||Math.abs(now.q.dot(f.q))<.88||
       (dt>0&&distance<1e-6&&length>.01)))this.reset();
    if(this.count){now.travel+=length;now.time+=dt;}
    this.clock=clock;this.speed=speed;
    now.pos.copy(f.pos);now.q.copy(f.q);
    now.wind.copy(f.vel??air).sub(air);
    now.back.copy(air).normalize().negate();
    // Keep at least one complete trace even at high refresh rates.
    if(this.count&&now.travel-this.samples[this.head].travel<range/(HISTORY-2))return;
    this.head=(this.head+1)%HISTORY;
    const slot=this.samples[this.head];
    slot.pos.copy(now.pos);slot.q.copy(now.q);slot.wind.copy(now.wind);slot.back.copy(now.back);
    slot.travel=now.travel;slot.time=now.time;
    this.count=Math.min(HISTORY,this.count+1);
  }
  projected(out,point){
    return out.copy(point.pos).sub(this.live.pos).addScaledVector(point.wind,this.live.time-point.time);
  }
  resolve(range){
    const now=this.live,inv=this.inverse.copy(now.q).invert();
    let offset=0,newer=now,older=this.samples[this.head];
    // Walk the history once, from aircraft to tail. A short initial
    // history is extended along the oldest known air-relative velocity.
    for(let i=1;i<=STATIONS;i++){
      const travel=now.travel-i*range/STATIONS;
      while(older.travel>travel&&offset+1<this.count){
        newer=older;older=this.samples[(this.head+HISTORY-++offset)%HISTORY];
      }
      const p=this.projected(this.centres[i],older),q=this.turns[i].copy(older.q);
      if(travel<older.travel){
        p.addScaledVector(older.back,older.travel-travel);
      }else{
        const t=(travel-older.travel)/Math.max(1e-9,newer.travel-older.travel);
        p.lerp(this.projected(this.b,newer),t);
        q.slerp(newer.q,t);
      }
      p.applyQuaternion(inv);q.premultiply(inv);
      // q and -q encode the same attitude. Adjacent uniforms must use
      // the same hemisphere so interpolation stays finite through rolls.
      if(q.dot(this.turns[i-1])<0)q.set(-q.x,-q.y,-q.z,-q.w);
    }
  }
}

const vert=`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 aLane,aRibbon;
attribute float aType;
uniform vec3 uWind,uSun;
uniform vec3 uPath[${STATIONS+1}];
uniform vec4 uTurn[${STATIONS+1}];
uniform float uStrength,uTime,uCabin,uWidth,uLoad,uRange,uCirculation;
varying vec4 vRibbon,vExtra;
vec3 rotateWake(vec4 q,vec3 p){
  return p+2.*cross(q.xyz,cross(q.xyz,p)+q.w*p);
}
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
  float m=t*aLane.x*mix(.56,1.,uStrength)*(1.+.075*(uWidth-1.)+.08*uLoad);
  vec3 p=position+along*m;
  if(aType<.5){
    float station=min(${STATIONS}.-.0001,m*${STATIONS}./uRange);
    int i=int(station);float f=fract(station);
    vec3 trail=mix(uPath[i],uPath[i+1],f);
    vec4 frame=normalize(mix(uTurn[i],uTurn[i+1],f));
    // The pair mutually descends in positive lift. Wing sheets roll
    // inwards, with opposite helicity and a widening, diffusing core.
    // Both the anchor and the offset inherit the attitude at release.
    float sense=uCirculation,spin=abs(sense);
    float scale=uRange/30.,radius=smoothstep(0.,.46,t)*aLane.z;
    float phi=(10.6*t-6.2831853*uTime*.61+6.2831853*seed);
    phi+=.42*t*sin(phi*1.71+seed);
    float eddy=radius*(.085+.15*spin+.13*uLoad);
    float inner=(1.-aLane.z)*.94*smoothstep(.08,.65,t);
    float roll=signX*(-.47*spin*t+inner+eddy*cos(phi));
    float sink=sense*(-(.42+.34*uLoad)*t*t*aLane.z+eddy*sin(phi));
    p=trail+rotateWake(frame,position+scale*vec3(roll,sink,0.));
  }else{
    // Bound streamlines rise over the lifting surface, then feather out
    // in the local slipstream. Only the downstream section may wander.
    float over=smoothstep(0.,.26,t)*(1.-smoothstep(.31,1.,t));
    float curl=sin(10.*t-6.2831853*(uTime*.85-seed))*t;
    p.x+=signX*aLane.w*(.41*over+.28*t+.15*curl);
    p.y+=aLane.w*(over*(1.+.36*uLoad)-.35*t*t+.18*curl);
  }
  return (modelViewMatrix*vec4(p,1.)).xyz;
}
void main(){
  float t=aRibbon.x, w=aRibbon.y;
  vec3 eye=center(t), tangent=center(min(1.,t+.009))-center(max(0.,t-.009));
  tangent/=max(length(tangent),.0001);
  vec3 toEye=-eye/max(length(eye),.0001),side=cross(tangent,toEye);
  float across=length(side);side/=max(across,.0001);
  float width=aLane.y*(aType<.5?(.79+1.66*t):aType<1.5?(1.09+1.32*t):(.96+.86*t));
  // Keep the peripheral cues compact even in the widest exterior setting.
  float expansion=aType>1.5?mix(1.,uWidth,.49):uWidth*(1.+.29*uLoad);
  eye+=side*w*width*expansion*mix(.76,1.,uStrength);
  gl_Position=projectionMatrix*vec4(eye,1.);
  float visibility=aType>1.5?uCabin:(1.-uCabin);
  vRibbon=vec4(t,w,aRibbon.z*visibility*smoothstep(.008,.095,across),aRibbon.w);
  vec3 key=(viewMatrix*vec4(uSun,0.)).xyz;
  vExtra=vec4(aType,gl_Position.xw,dot(-toEye,key));
  #include <logdepthbuf_vertex>
}
`;
const frag=`
#include <logdepthbuf_pars_fragment>
uniform float uStrength,uTime,uDay,uLoad,uHumidity,uCirculation;
varying vec4 vRibbon,vExtra;
void main(){
  float t=vRibbon.x, w=abs(vRibbon.y), seed=vRibbon.w, kind=vExtra.x;
  // An entrained sheet wraps the central filament. A second, finer
  // helix loses contrast as it mixes with the surrounding air.
  float turn=6.2831853*(2.75*t-uTime*1.12+seed);
  float coil=sin(turn+.55*sin(.83*turn+seed))*smoothstep(.0,.39,t);
  float x=vRibbon.y-.109*coil;
  float core=1.-smoothstep(.01,.36,abs(x));
  float veil=1.-smoothstep(.02,1.,w);
  float strand=1.-smoothstep(.016,.21,abs(vRibbon.y+.49*coil));
  float micro=sin(2.23*turn+4.*vRibbon.y+3.*seed);
  float wrap=1.-smoothstep(.03,.18,abs(vRibbon.y-.47*coil-.087*micro));
  float air=kind<.5?(.37*core+.33*veil+.30*strand+.14*wrap):
            (.28*core+.55*veil+.11*strand+.06*wrap);
  float crossSection=air*(1.-smoothstep(.74,1.,w));
  float ends=smoothstep(0.,kind<.5?.056:.12,t)*(1.-smoothstep(.33,1.,t));
  float wave=.5+.5*cos(6.2831853*(t*(kind<.5?1.85:1.16)-uTime+seed)+.55*coil);
  float textureAlpha=kind<1.5?(.71+.29*wave*wave+.084*micro*t):(.14+.79*wave*wave);
  float forward=pow(max(0.,vExtra.w),6.);
  float alpha=uStrength*vRibbon.z*ends*crossSection*textureAlpha*mix(.41,1.,uDay);
  if(kind>1.5){
    // Reconstruct NDC after interpolation so the protected windshield
    // aperture holds even for extreme sideslip and a narrow FOV.
    alpha*=smoothstep(.64,.79,abs(vExtra.y/max(.001,vExtra.z)));
  }else{
    float lift=kind<.5?.65+.46*abs(uCirculation):1.+.26*uLoad;
    alpha*=lift*(.98+.27*uHumidity)*(.99+.22*forward);
  }
  if(alpha<.003)discard;
  vec3 tint=mix(vec3(.32,.42,.57),vec3(.71,.82,.91),uDay);
  tint+=uDay*(.09*core+.24*forward)*vec3(1.,.86,.62);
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
    this.settings={strength:1,trigger:1,width:1.85};this.mist=vaporMantle();scene.add(this.mist);this.speedScale=1;
    this.intensity=0;this.phase=0;this.disposed=false;
    this._inv=new T.Quaternion();this.wake=new WakePath();this.sun=new T.Vector3(0,1,0);
    this._light=scene.children.find(o=>o.isDirectionalLight);
    this.material=new T.ShaderMaterial({
      name:'Airflow · translucent white filaments',transparent:true,depthTest:true,depthWrite:false,
      side:T.DoubleSide,blending:T.NormalBlending,vertexShader:vert,fragmentShader:frag,
      uniforms:{uPath:{value:this.wake.centres},uTurn:{value:this.wake.turns},
        uSun:{value:this.sun},uRange:{value:30},uHumidity:{value:.5},uCirculation:{value:1},
        uWind:{value:new T.Vector3(0,0,1)},uLoad:{value:0},uWidth:{value:this.settings.width},uStrength:{value:0},uTime:{value:0},uCabin:{value:0},uDay:{value:1}}
    });
    this.material.forceSinglePass=true;
    this.mesh=new T.Mesh(geometry(),this.material);this.mesh.name='Airflow · acceleration cue';
    this.mesh.visible=false;this.mesh.renderOrder=5;
    scene.add(this.mesh);
  }
  get threshold(){return 95*this.speedScale*this.settings.trigger;}
  update(flight,origin,dt,mode=0,enabled=true,humidity=.5){
    if(this.disposed)return;
    this.mist.visible=false;
    const m=this.mesh,u=this.material.uniforms;
    const airMotion=flight.airVelocity?.isVector3?flight.airVelocity:flight.vel;
    const speed=airMotion.length(),rho=flight.density,amp=clamp(this.settings.strength,0,1.5);
    if(!enabled||flight.crashed||!Number.isFinite(speed)||!Number.isFinite(rho)||rho<=.003||!(amp>0)){
      this.wake.reset();this.intensity=0;u.uLoad.value=0;u.uCirculation.value=1;u.uStrength.value=0;m.visible=false;return;
    }
    const elapsed=clamp(Number.isFinite(dt)?dt:0,0,.15),target=Math.min(1,amp*airflowStrength(speed,rho,this.speedScale,this.settings.trigger));
    const g=Number.isFinite(flight.loadFactor)?Math.abs(flight.loadFactor):1;
    u.uLoad.value+=(smooth(1.08,3.8,g)-u.uLoad.value)*-Math.expm1(-elapsed*6);
    u.uWidth.value=clamp(Number(this.settings.width)||1,1,2.7);
    this.intensity+=(target-this.intensity)*-Math.expm1(-elapsed*(target>this.intensity?4.8:3.3));
    if(this.intensity<.002){this.wake.reset();this.intensity=0;u.uStrength.value=0;m.visible=false;return;}
    m.position.copy(flight.pos).sub(origin);m.quaternion.copy(flight.q);
    if(speed>1e-5)u.uWind.value.copy(airMotion).multiplyScalar(-1/speed).applyQuaternion(this._inv.copy(flight.q).invert()).normalize();
    // Signed circulation follows lift per unit airspeed. The visual
    // cue retains the selected speed threshold in both wet and dry air.
    const lift=Number.isFinite(flight.loadFactor)?flight.loadFactor:1;
    const turn=clamp(lift*this.threshold/Math.max(1,speed),-1.45,1.45);
    u.uCirculation.value+=(turn-u.uCirculation.value)*-Math.expm1(-elapsed*9);
    u.uHumidity.value=clamp(Number.isFinite(humidity)?humidity:.5,0,1);
    this.wake.record(flight,airMotion,speed,elapsed,u.uRange.value);
    if(mode!==1)this.wake.resolve(u.uRange.value);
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
    this.wake.reset();this.material.uniforms.uCirculation.value=1;
    this.speedScale=clamp(referenceSpeed/95,.35,4);
    this.intensity=0;this.material.uniforms.uStrength.value=0;this.material.uniforms.uLoad.value=0;this.mesh.visible=false;
    if(!anchors)return;
    const good=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);
    if(![anchors.tip,anchors.innerTip,anchors.overWing,anchors.nose].every(good))throw new Error('Invalid airflow anchors');
    const scale=clamp(Math.abs(anchors.tip[0])/9.52,.40,3);
    this.material.uniforms.uRange.value=30*scale;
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
    const radius=Math.max(...[anchors.tip,anchors.innerTip,anchors.overWing,anchors.nose].map(a=>Math.hypot(...a)))+32*scale+15;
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
