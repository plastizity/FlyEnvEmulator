// Native authored observation-window resources only: no camera/clock owner.
// Existing geometry, shader, light and screen-relative pose logic unchanged.
const D=Math.PI/180,clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
function makeWindow(T,scene){
 const g=new T.Group();g.name='观景窗 · 便携天象镜';g.visible=false;const geometries=[],materials=[];
 function ribbon(path,wide,depth,colors){
  const p=[],col=[],indices=[];const ca=new T.Color(colors[0]),cb=new T.Color(colors[1]);
  for(let i=0;i<path.length;i++){const a=path[Math.max(0,i-1)],b=path[Math.min(path.length-1,i+1)],q=path[i],dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy)||1,nx=-dy/l,ny=dx/l,half=.5*wide;
   for(const k of [-1,1]){p.push((q[0]+k*half*nx)*depth,(q[1]+k*half*ny)*depth,-depth);const c=k<0?ca:cb;col.push(c.r,c.g,c.b);}
   if(i){const j=i*2;indices.push(j-2,j-1,j+1,j-2,j+1,j);}
  }
  const ge=new T.BufferGeometry();ge.setAttribute('position',new T.Float32BufferAttribute(p,3));ge.setAttribute('color',new T.Float32BufferAttribute(col,3));ge.setIndex(indices);
  const m=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,opacity:1,depthTest:false,depthWrite:false,toneMapped:false});
  const mesh=new T.Mesh(ge,m);mesh.frustumCulled=false;mesh.renderOrder=10001;g.add(mesh);geometries.push(ge);materials.push(m);return m;
 }
 // Two narrow decorative glass panes. Coloured light glides across their
 // engraved edges only during the HOME movie chapter. No altitude, speed,
 // temperature, atmospheric or vehicle data enters this effect.
 const glass=[];
 function etchedLight(sign){
  const pp=[],uv=[],ii=[],depth=1.185,knots=[[-.98,.66,.18],[-.74,.77,.19],[-.47,.85,.15],[-.17,.87,.13],[.13,.90,.10],[.40,.95,.065],[.57,.985,.025]];
  for(let j=0;j<knots.length;j++){const [y,inner,w]=knots[j];for(const b of [0,1]){pp.push(sign*(inner+w*b)*depth,y*depth,-depth);uv.push(b,j/(knots.length-1));}if(j){const i=2*j;ii.push(i-2,i-1,i+1,i-2,i+1,i);}}
  const ge=new T.BufferGeometry();ge.setAttribute('position',new T.Float32BufferAttribute(pp,3));ge.setAttribute('uv',new T.Float32BufferAttribute(uv,2));ge.setIndex(ii);
  const ma=new T.ShaderMaterial({transparent:true,depthTest:false,depthWrite:false,side:T.DoubleSide,toneMapped:false,
   uniforms:{uProgram:{value:0},uWindow:{value:sign},uGain:{value:0}},vertexShader:`varying vec2 vGlass;void main(){vGlass=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:`varying vec2 vGlass;uniform float uProgram,uWindow,uGain;
   void main(){float y=vGlass.y,x=vGlass.x,t=uProgram*.32+.79*uWindow;
    float f=.45+.15*sin(7.*y-t)+.068*sin(16.*y+1.4*t),p=x-f;
    float a=exp(-abs(p)*19.),b=exp(-abs(p-.15-.045*sin(22.*y-t))*24.);
    float warm=.32*exp(-abs(p-.02)*4.6),fade=smoothstep(0.,.16,y)*(1.-smoothstep(.70,1.,y))*smoothstep(0.,.13,x)*(1.-smoothstep(.81,1.,x));
    float alpha=clamp((.83*a+.39*b+warm)*uGain*fade,0.,.77);
    if(alpha<.003)discard; vec3 col=mix(vec3(.78,.22,.067),vec3(1.,.84,.47),clamp(a*.92+b*.26,0.,1.));
    gl_FragColor=vec4(col,alpha);
    #include <colorspace_fragment>
   }`});
  const me=new T.Mesh(ge,ma);me.renderOrder=10000;me.frustumCulled=false;me.visible=false;g.add(me);geometries.push(ge);materials.push(ma);glass.push(me);
 }
 etchedLight(-1);etchedLight(1);
 const cerule=[0x344b53,0x101e26],bronze=[0xa78358,0x3e4b4b],led=[0xcea77a,0xf9d7a2],acc=[];
 for(const k of [-1,1]){
  const flip=pts=>pts.map(([x,y])=>[x*k,y]),track=flip([[-1.04,.65],[-.97,.52],[-.973,-.47],[-.835,-.854],[-.66,-1.04]]);
  ribbon(track,.050,1.23,cerule);
  ribbon(flip([[-1.015,.635],[-.955,.514],[-.958,-.47],[-.82,-.838],[-.651,-1.02]]),.007,1.22,bronze);
  acc.push(ribbon(flip([[-.960,-.47],[-.895,-.655],[-.826,-.821]]),.0045,1.21,led));
  ribbon(flip([[-1.04,.80],[-.93,.93],[-.80,1.035]]),.045,1.20,cerule);
  ribbon(flip([[-1.,-.948],[-.875,-.95],[-.80,-1.04]]),.038,1.17,cerule);
 }
 const style={group:g,set(cam){const tan=Math.tan(clamp(cam.fov||60,1,175)*D*.5)/(cam.zoom||1),dep=Math.max(1.,(cam.near||.18)*2.5);
  g.position.copy(cam.position);g.quaternion.copy(cam.quaternion);g.scale.set(tan*(cam.aspect||1)*dep,tan*dep,dep);g.updateMatrixWorld(true);},
  light(v,program){for(const m of acc)m.color.setRGB(.45+.55*v,.51+.35*v,.55+.17*v);
   const ramp=x=>{x=clamp(x,0,1);return x*x*(3-2*x);},gain=.96*ramp((program-59)/3.4)*(1-ramp((program-68.0)/3.5));
   for(const me of glass){me.material.uniforms.uProgram.value=program;me.material.uniforms.uGain.value=gain;me.visible=gain>.002;}
  },
  dispose(){const failures=[],attempt=fn=>{try{fn();}catch(error){failures.push(error);}};attempt(()=>g.removeFromParent());
   for(const q of geometries)attempt(()=>q.dispose());for(const q of materials)attempt(()=>q.dispose());attempt(()=>g.clear());
   if(failures.length)throw new AggregateError(failures,'Observation window cleanup failed');}};
 try{scene.add(g);}catch(error){try{style.dispose();}catch(cleanup){throw new AggregateError([error,cleanup],'Observation window attach/cleanup failed',{cause:error});}throw error;}
 return style;
}

export class ObservationPresentation{
 #style;#disposed=false;#lastFrame=0;#lamp=NaN;#program=NaN;
 constructor(T,scene){
  if(!T?.Group||!scene?.isScene)throw TypeError('ObservationPresentation requires a primary scene');
  this.#style=makeWindow(T,scene);
 }
 get visible(){return !!this.#style?.group.visible;}
 snapshot(){return Object.freeze({disposed:this.#disposed,lastFrameId:this.#lastFrame,visible:this.visible});}
 prepare(plan,camera,decor){
  if(this.#disposed||!Object.isFrozen(plan)||!Number.isSafeInteger(plan?.frameId)||plan.frameId<=this.#lastFrame||
    typeof decor?.active!=='boolean'||decor.active!==(plan.kind==='observation')||!camera?.isPerspectiveCamera||
    (decor.active&&(!Number.isFinite(decor.lamp)||!Number.isFinite(decor.program))))throw Error('Invalid or stale observation display request');
  this.#lastFrame=plan.frameId;
  const style=this.#style;style.group.visible=decor.active;
  let lightUpdated=false;
  if(decor.active){
   if(decor.lamp!==this.#lamp||decor.program!==this.#program){
    style.light(decor.lamp,decor.program);this.#lamp=decor.lamp;this.#program=decor.program;lightUpdated=true;
   }
   style.set(camera);
  }
  return Object.freeze({frameId:plan.frameId,active:decor.active,prepared:decor.active,lightUpdated});
 }
 dispose(){if(this.#disposed)return;this.#disposed=true;const style=this.#style;this.#style=null;style.dispose();}
}
