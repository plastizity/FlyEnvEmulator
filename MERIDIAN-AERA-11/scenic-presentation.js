// Owns the Cruiser's external geometry, movable surfaces and nozzle light.
// The independent controller supplies the current pose and game telemetry.
import {createVehicle} from './models/hypersonic-cruiser.js';
// Two swept, flattened ribbons of light share one dynamic material. Attached
// to the model's own exhaust sockets, with the same log-depth path as the hull.
function makeExhaust(T,model){
 const port=model.vehicle.attachment?.('PortExhaust'),starboard=model.vehicle.attachment?.('StarboardExhaust');
 if(!port||!starboard)return null;
 const xyz=[],coords=[],indices=[];
 const segments=24,rings=16;
 for(const socket of [port,starboard]){
  const {x,y,z}=socket.position,base=xyz.length/3;
  for(let i=0;i<=rings;i++)for(let j=0;j<=segments;j++){
   const u=i/rings,v=j/segments,a=v*Math.PI*2;
   const width=(1-.91*u)*(.85+.15*Math.sin(Math.PI*u*2.1));
   const lateral=1.88*Math.cos(a)*width;
   xyz.push(x+lateral,y+.61*Math.sin(a)*(1-.82*u),z-.84*Math.sign(x)*lateral-.22);
   coords.push(u,v);
   const k=base+i*(segments+1)+j;
   if(i<rings&&j<segments)indices.push(k,k+1,k+segments+1,k+1,k+segments+2,k+segments+1);
  }
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(coords,2));g.setIndex(indices);
 const m=new T.ShaderMaterial({name:'Cruiser / ion stream',transparent:true,side:T.DoubleSide,
   blending:T.AdditiveBlending,depthTest:true,depthWrite:false,
   uniforms:{uPower:{value:0},uClock:{value:0},uAir:{value:0}},
   vertexShader:`
    #include <common>
    #include <logdepthbuf_pars_vertex>
    uniform float uPower;
    varying vec2 vFlow;
    void main(){
      vFlow=uv;
      vec3 p=position;
      p.z+=uv.x*(4.+17.*uPower);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      #include <logdepthbuf_vertex>
    }`,
   fragmentShader:`
    #include <common>
    #include <logdepthbuf_pars_fragment>
    uniform float uPower,uClock,uAir;
    varying vec2 vFlow;
    void main(){
      #include <logdepthbuf_fragment>
      float d=vFlow.x;
      float pulse=.94+.06*sin(37.*d-8.*uClock+sin(12.566*vFlow.y));
      float glow=(1.-smoothstep(.0,1.,d))*exp(-2.3*d)*pulse;
      vec3 tint=mix(vec3(.065,.305,1.),vec3(.51,.18,.95),uAir*d);
      tint=mix(tint,vec3(.69,.94,1.),exp(-9.*d));
      gl_FragColor=vec4(tint,glow*(.28+.53*uPower));
      #include <colorspace_fragment>
    }`});
 m.forceSinglePass=true;
 const mesh=new T.Mesh(g,m);mesh.frustumCulled=false;mesh.renderOrder=18;
 mesh.name='Cruiser · twin light trails';model.add(mesh);
 return {update(s){
   const u=m.uniforms;
   u.uPower.value=s.drive??0;u.uClock.value=s.time??0;u.uAir.value=s.airGlow??0;
 },dispose(){mesh.removeFromParent();g.dispose();m.dispose();}};
}

// Analytic sky/ground reflection for the satin hull, glass and dark tips.
// Normals are already resolved by Three, including the flexible elevons.
// The probe rotates with the planet and reads the same sun as the sky.
function finishHull(T,palette,sun){
 if(!palette||!sun?.isVector3)return null;
 const up=new T.Vector3(),sky={value:new T.Vector4(0,1,0,0)};
 for(const material of Object.values(palette)){
   material.onBeforeCompile=shader=>{
     Object.assign(shader.uniforms,{uCruiserUp:{value:up},uCruiserSun:{value:sun},uCruiserSky:sky});
     shader.fragmentShader='uniform vec3 uCruiserUp,uCruiserSun;uniform vec4 uCruiserSky;\n'+
       shader.fragmentShader.replace('#include <opaque_fragment>',`
         vec3 eyeDir=normalize(vViewPosition);
         vec3 mirrorDir=inverseTransformDirection(reflect(-eyeDir,normal),viewMatrix);
         float altitude=dot(mirrorDir,uCruiserUp)-uCruiserSky.x;
         float edge=exp(-abs(altitude)*5.);
         float sunward=smoothstep(-.1,1.,dot(mirrorDir,uCruiserSun));
         vec3 earth=mix(vec3(.028,.064,.09),vec3(.075,.188,.36),smoothstep(-.32,.41,altitude));
         vec3 light=mix(earth,mix(vec3(.29,.445,.684),vec3(.94,.717,.54),sunward*uCruiserSky.z),edge);
         float grazing=pow(1.-clamp(dot(eyeDir,normal),0.,1.),3.);
         float gloss=(.13+.64*grazing)*(.33+.82*metalnessFactor)*(1.05-.69*roughnessFactor);
         outgoingLight+=light*gloss*(.028+.97*uCruiserSky.y);
         #include <opaque_fragment>`);
   };
 }
 return state=>{
   const ratio=6371000/Math.max(6371000,state.pos.length());
   const limb=-Math.sqrt(1-ratio*ratio);
   up.copy(state.pos).normalize();
   const mu=up.dot(sun)-limb;
   sky.value.set(limb,T.MathUtils.smoothstep(mu,-.135,.08),1-T.MathUtils.smoothstep(mu,.04,.45),0);
 };
}

let nextGeneration=0;
export class ScenicPresentation{
 #T;#scene;#factory;#asset=null;#exhaust=null;
 #sun=null;#reflect=null;
 #pose={PortElevon:0,StarboardElevon:0};#disposed=false;#generation=++nextGeneration;#lastFrame=0;
 constructor(T,scene,factory=createVehicle,sun=null){
  this.#sun=sun;
  if(!T?.Group||!scene?.isScene||typeof factory!=='function')throw TypeError('Invalid scenic display resources');
  this.#T=T;this.#scene=scene;this.#factory=factory;
 }
 get active(){return !!this.#asset;}
 get visible(){return !!this.#asset?.visible;}
 get lodStats(){return {level:'fixed',triangles:89888,baseTriangles:89888};}
 snapshot(){return Object.freeze({active:this.active,visible:this.visible,disposed:this.#disposed,generation:this.#generation,lastFrameId:this.#lastFrame,exhaust:!!this.#exhaust,controls:{...this.#pose}});}
 activate(){
  if(this.#disposed)throw Error('ScenicPresentation disposed');
  if(this.#asset)return false;
  const model=this.#factory(this.#T);
  try{
   if(!model?.isObject3D||typeof model.vehicle?.dispose!=='function')throw TypeError('Invalid opaque scenic display asset');
   this.#exhaust=makeExhaust(this.#T,model);
   const palette=model.vehicle.materials;
   this.#reflect=finishHull(this.#T,palette,this.#sun);
   if(palette?.Pearl){palette.Pearl.roughness=.39;palette.Pearl.color.setHex(0xcdd7df);}
   if(palette?.Ceramic)palette.Ceramic.emissive.setHex(0x388cfa);
   model.visible=false;this.#scene.add(model);this.#asset=model;return true;
  }catch(error){
   const failures=[];this.#release(model,failures);
   if(failures.length)throw new AggregateError([error,...failures],'ScenicPresentation attach/cleanup failed',{cause:error});
   throw error;
  }
 }
 applyDecor(camera,origin,mode,state,frameId){
  if(this.#disposed||!this.#asset||!origin?.isVector3||!state?.pos?.isVector3||!state?.q?.isQuaternion||!Number.isInteger(mode)||mode<0||mode>2||
    !Number.isSafeInteger(frameId)||frameId<=this.#lastFrame)throw Error('Invalid or stale scenic display request');
  this.#lastFrame=frameId;
  const model=this.#asset;
  const pitch=-.105*(state.pitchInput??0),roll=.092*(state.rollInput??0);
  this.#pose.PortElevon=pitch+roll;this.#pose.StarboardElevon=pitch-roll;
  model.vehicle.pose?.(this.#pose);
  this.#exhaust?.update(state);this.#reflect?.(state);
  const nozzle=model.vehicle.materials?.Ceramic;
  if(nozzle)nozzle.emissiveIntensity=.11+.68*(state.drive??0);
  model.visible=mode!==1;model.position.copy(state.pos).sub(origin);model.quaternion.copy(state.q);model.updateMatrixWorld(true);
 }
 hide(){if(this.#asset)this.#asset.visible=false;}
 #release(model,failures){
  if(!model)return;
  try{this.#exhaust?.dispose();}catch(error){failures.push(error);}
  this.#exhaust=null;this.#reflect=null;
  this.#pose.PortElevon=this.#pose.StarboardElevon=0;
  try{model.removeFromParent?.();}catch(error){failures.push(error);}
  try{model.vehicle?.dispose?.();}catch(error){failures.push(error);}
 }
 deactivate(){
  const model=this.#asset;this.#asset=null;const failures=[];
  this.#release(model,failures);
  if(failures.length)throw new AggregateError(failures,'ScenicPresentation cleanup failed');
  return !!model;
 }
 dispose(){if(this.#disposed)return;this.#disposed=true;this.deactivate();}
}
