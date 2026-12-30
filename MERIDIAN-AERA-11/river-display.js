// One temporary cascade near the viewer. The same ledge, river axis and
// actual sampled banks shape the mesh, including its crest and plunge pool.
import * as T from './vendor/three.module.min.js';
import {drainageAt,R} from './terrain.js';
import {sedimentSupply} from './estuary.js';
const vs=`
 #include <common>
 #include <logdepthbuf_pars_vertex>
 varying vec2 st;
 void main(){
  st=uv;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  #include <logdepthbuf_vertex>
 }`;
const colour=`
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
`;
const shared=`
 #include <common>
 #include <logdepthbuf_pars_fragment>
 uniform float clockS,light,opacity,runoff;
`;
const sheet=shared+`
 varying vec2 st;
 void main(){
  #include <logdepthbuf_fragment>
  float v=st.y-.166*clockS;
  float u=st.x+.0037*sin(30.*v+18.*st.x);
  float strands=.55+.22*sin(119.*u+1.7*sin(42.*v))+.18*sin(210.*u-12.*v)+.08*sin(45.*v);
  float edge=smoothstep(.0,.155,min(st.x,1.-st.x));
  float ledges=smoothstep(.17,.42,.6+.28*sin(28.*u)+.18*sin(55.*u)+.18*runoff);
  vec3 white=mix(vec3(.14,.32,.36),vec3(.88,.96,1.),clamp(strands+.21*st.y,.0,1.));
  gl_FragColor=vec4(white*light,opacity*edge*ledges*(.38+.58*strands)*(1.-smoothstep(.97,1.,st.y)));
  `+colour+`
 }`;
const mistVS=`
 #include <common>
 #include <logdepthbuf_pars_vertex>
 uniform float clockS,scale;
 uniform vec3 up,across,downstream,wind;
 varying float alpha;
 void main(){
  float t=fract(position.z+clockS*(.18+.11*position.y));
  vec3 p=across*(position.x*(1.+.19*t))+up*(6.+t*(46.+56.*position.y))+
   downstream*(position.y*70.+28.*t)+wind*(t*t*44.);
  vec4 mv=modelViewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*mv;
  gl_PointSize=clamp((28.+t*88.)*scale/max(1.,-mv.z),1.,94.);
  alpha=sin(t*3.141593)*.27;
  #include <logdepthbuf_vertex>
 }`;
const mistFS=shared+`
 varying float alpha;
 void main(){
  #include <logdepthbuf_fragment>
  vec2 p=gl_PointCoord*2.-1.;
  gl_FragColor=vec4(vec3(.74,.86,.91)*light,(1.-smoothstep(0.,1.,dot(p,p)))*alpha*opacity);
  `+colour+`
 }`;

export class RiverDisplay{
 constructor(parent,material){
  this.parent=parent;this.material=material;this.near=null;
  this.eye=new T.Vector3();this.origin=new T.Vector3();
 }
 clear(){
  for(const m of [this.mist,this.sheet])if(m){m.removeFromParent();m.material.dispose();m.geometry.dispose();}
  this.mist=this.sheet=this.near=null;
 }
 build(region){
  const b=region.basin,f=b.lip,top=b.grade(f-.056),bottom=b.grade(f+.29);
  const up=new T.Vector3(region.ux,region.uy,region.uz);
  const forward=new T.Vector3(region.fx,region.fy,region.fz).normalize();
  const right=new T.Vector3(region.rx,region.ry,region.rz).normalize();
  const at=(x,y,h)=>up.clone().multiplyScalar(Math.sqrt(1-(x*x+y*y)*1e6/(R*R)))
      .addScaledVector(forward,x*1000/R).addScaledVector(right,y*1000/R).multiplyScalar(R+h);
  const pos=[],uv=[],indices=[],local={};
  let half=.045;
  for(;half<.59;half+=.012){
    b.sample(f,b.axis(f)+half,local);if(local.river<.75)break;
  }
  const base=at(f+.26,b.axis(f+.26),bottom);
  this.near=region;
  const u=this.uniforms={clockS:{value:0},light:{value:1},runoff:{value:0},opacity:{value:1},scale:{value:480},
   up:{value:base.clone().normalize()},across:{value:right},wind:this.material.uniforms.uFlowAlong??{value:new T.Vector3()},
   downstream:{value:forward}};
  for(let j=0;j<=16;j++)for(let i=0;i<=42;i++){
   const t=j/16,x=i/42;
   const along=f-.067+.342*t+.024*t*Math.sin(39*x);
   const across=b.axis(along)+half*(x*2-1)*(.86+.36*t);
   const level=Math.max(b.grade(along)+1.5,top+3-(top-bottom+4)*t*t);
   const pt=at(along,across,level+3*Math.sin(x*61+t*4)*t).sub(base);
   pos.push(pt.x,pt.y,pt.z);uv.push(x,t);
   if(i<42&&j<16){const k=i+j*43;indices.push(k,k+43,k+1,k+1,k+43,k+44);}
  }
  const g=new T.BufferGeometry();g.setIndex(indices);
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  const make=(geo,vertexShader,fragmentShader,isMist)=>{
   const mat=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:u,transparent:true,depthWrite:false,side:T.DoubleSide});
   mat.forceSinglePass=true;
   const obj=isMist?new T.Points(geo,mat):new T.Mesh(geo,mat);
   obj.position.copy(base);obj.name=isMist?'Waterfall / windborne spray':'Waterfall / overfall';
   this.parent.add(obj);return obj;
  };
  this.sheet=make(g,vs,sheet,false);
  const fog=new T.BufferGeometry(),particles=[];
  for(let i=0;i<90;i++)particles.push(half*940*Math.sin(i*19),i*.61803%1,i*.76241%1);
  fog.setAttribute('position',new T.Float32BufferAttribute(particles,3));
  this.mist=make(fog,mistVS,mistFS,true);
  fog.boundingSphere=new T.Sphere(new T.Vector3(),half*1100+280);
 }
 update(up,alt,mobile,world){
  const o=drainageAt(up),m=this.material.uniforms,forcing=m.uCatchment.value;
  const trial=world?.estuary;
  if(trial){
   const band=m.uEstuary.value;
   band.w=-1;
   const source=world.weatherEnabled&&alt<=95000?trial.forBasin(o):null;
   if(source){
    const q=source.flow(world,world.timeSeconds);
    if(Number.isFinite(q))band.set(o.ux,o.uy,o.uz,sedimentSupply(q,source.mud));
   }
  }
  if(!o||alt>95000){if(this.near)this.clear();forcing.set(0,0,0,0);return;}
  const state=world?.basinWeather?.get(world,o);
  const seconds=world?.timeSeconds??m.uOceanTime.value;
  forcing.set(state?.pulse??.1,state?.tide??.5,state?.pools??0,state?.receding??0);
  m.uDownstream.value.set(o.fx,o.fy,o.fz).normalize();
  m.uAcross.value.set(o.rx,o.ry,o.rz).normalize();
  const f=up.x*o.fx+up.y*o.fy+up.z*o.fz,s=up.x*o.rx+up.y*o.ry+up.z*o.rz;
  const distance=Math.hypot(f-o.basin.lip,s-o.basin.axis(o.basin.lip),alt*.001-1);
  const limit=mobile?6:13;
  if(this.near&&(o!==this.near||distance>limit+2))this.clear();
  if(distance>limit){if(this.near)this.sheet.visible=this.mist.visible=false;return;}
  if(!this.near)this.build(o);
  const u=this.uniforms;
  u.clockS.value=seconds%3600;u.light.value=.021+.91*Math.max(0,up.dot(m.uSun.value))**.44;
  u.opacity.value=Math.min(1,(limit-distance)*.4)*Math.exp(-distance*m.uWeatherHaze.value*.25);
  u.runoff.value=forcing.x;u.scale.value=mobile?260:490;
  this.sheet.visible=true;this.mist.visible=distance<(mobile?2.4:6.5);
  this.mist.geometry.setDrawRange(0,mobile?28:90);
 }
 dispose(){this.clear();}
}
