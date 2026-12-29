// Fictional recreational submersibles. Hull coordinates in metres, starboard
// +X, up +Y and bow -Z. Cockpit geometry lives in the camera's local frame.
// The shared marine painter batches the metal, enamel, windows and lenses.
import * as T from './vendor/three.module.min.js';
import {UNDERWATER_PROFILES} from './dive-profiles.js';

const tau=2*Math.PI,ink='#15262d',gasket='#101e24',alloy='#b2bdbc',ivory='#ece9d9';
const bronze='#b4976c',ice='#a6ebdc',amber='#fdba69',dusk='#1d343d';
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));

function geometry(positions,indices){
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 g.setIndex(indices);g.computeVertexNormals();
 return g;
}
function rect(p,c,x,y,z,w,h,l='l'){
 p.quad(c,[x-w/2,y-h/2,z],[x+w/2,y-h/2,z],[x+w/2,y+h/2,z],[x-w/2,y+h/2,z],l);
}
function stroke(p,c,x,y,z,a,b,w,l='l'){
 const r=.5*w/Math.hypot(a-x,b-y),dx=(b-y)*r,dy=(x-a)*r;
 p.quad(c,[x+dx,y+dy,z],[a+dx,b+dy,z],[a-dx,b-dy,z],[x-dx,y-dy,z],l);
}

// Old research pod: two recessed switch banks, lit rocker caps and lever
// guards in the existing batches. Leave its speed arc and depth digits free.
export function augmentSubHelm(p){
 for(const side of [-1,1]){
  const x=.484*side;
  p.box('#31484b',[x,-.457,-.978],[.155,.131,.080]);
  p.box('#8e9f99',[x,-.457,-.94],[.142,.119,.016],'m');
  rect(p,ink,x,-.457,-.93,.131,.107,'h');
  for(let j=-1;j<=1;j++){
   const u=x+j*.038;
   rect(p,gasket,u,-.462,-.927,.028,.058,'h');
   rect(p,j===side?amber:ice,u,-.419,-.925,.021,.006);
   for(let i=0;i<3;i++)rect(p,'#a9b2ac',u,-.496-.003*i,-.925,.017-.003*i,.0014);
   const y=j===side?-.481:-.444;
   p.rod('#aebab8',[u,-.46,-.93],[u,y,-.904],.005,'m',5,.008);
   rect(p,'#6c8388',u,y,-.895,.018,.009,'h');
  }
  for(const j of [-1,1])p.rod('#bda678',[x+j*.061,-.496,-.925],[x+j*.061,-.416,-.925],.004,'m',6);
 }
}

// A row is a closed section. Shared indexed ribs carry normals along each
// fairing. Paint is sampled after placement in the local hull frame.
function skin(p,layer,c,rows){
 const vertices=[],ix=[],n=rows[0].length;
 for(let j=0;j<rows.length;j++)for(let i=0;i<n;i++){
  vertices.push(...rows[j][i]);
  if(j){
   const a=(j-1)*n+i,b=(j-1)*n+(i+1)%n;
   ix.push(a,b,a+n,b,b+n,a+n);
  }
 }
 p.add(layer,c,geometry(vertices,ix));
}
const ring=(x,y,z,rx,ry,n=32)=>Array.from({length:n},(_,i)=>{
 const a=tau*i/n;return [x+rx*Math.cos(a),y+ry*Math.sin(a),z];
});
function fairing(p,c,sections,n=32,front=c,back=c){
 const ribs=sections.map(([z,w,y,h,x=0])=>ring(x,y,z,w,h,n));
 skin(p,'h',c,ribs);
 // Separate end normals keep the seam crisp. Leave the front open only
 // where a pressure window carries the shell forward.
 for(const [cap,row,reverse] of [[front,ribs[0],true],[back,ribs.at(-1),false]]){
  if(!cap)continue;
  const ix=[];
  for(let i=2;i<n;i++)if(reverse)ix.push(0,i,i-1);else ix.push(0,i-1,i);
  p.add('h',cap,geometry(row.flat(),ix));
 }
}
function flange(p,layer,c,sections,n){
 skin(p,layer,c,sections.map(([z,w,y,h])=>ring(0,y,z,w,h,n)));
}
// One forward-facing acrylic surface with a shared pole. Keep all seats,
// controls and dark returns behind the glazing in the ordinary opaque pass.
function bubble(p,centre,radii,stop,n=32,rows=10){
 const [x,y,z]=centre,[rx,ry,rz]=radii,points=[x,y,z-rz],ix=[];
 for(let j=1;j<=rows;j++){
  const a=stop*j/rows,r=Math.sin(a);
  for(let i=0;i<n;i++){
   const b=tau*i/n,k=1+(j-1)*n+i,t=1+(j-1)*n+(i+1)%n;
   points.push(x+r*rx*Math.cos(b),y+r*ry*Math.sin(b),z-rz*Math.cos(a));
   if(j===1)ix.push(0,t,k);else ix.push(k-n,t-n,k,t-n,t,k);
  }
 }
 p.add('g','#7aa1aa',geometry(points,ix));
}
function lensPair(p,lamp,r){
 const {x,y,z,pitch}=lamp,ax=new T.Vector3(0,-pitch,-1).normalize();
 for(const sign of [-1,1]){
  const at=t=>[sign*x,y+ax.y*t,z+ax.z*t];
  p.rod(gasket,at(-2.08*r),at(-.21*r),r*1.14,'h',16,r*1.29);
  p.rod(alloy,at(-.44*r),at(-.06*r),r*1.29,'m',16,r*1.22);
  p.rod(ink,at(-.14*r),at(-.03*r),r*1.12,'h',16,r*1.1);
  p.rod('#fff5ca',at(-.07*r),at(0),r,'l',18);
 }
}
function seat(p,cushion,x,y,z,s){
 const block=(color,ox,oy,oz,a,b,d)=>cushion(p,color,[x+s*ox,y+s*oy,z+s*oz],[a*s,b*s,d*s],.54,12);
 block(ink,0,-.33,-.145,.31,.079,.337);
 block('#374851',0,-.016,.136,.287,.32,.073);
 block('#637477',0,.313,.157,.19,.093,.072);
 for(const sign of [-1,1]){
  block('#233339',.273*sign,-.063,.012,.062,.22,.158);
  block('#435356',.329*sign,-.15,-.212,.058,.05,.221);
  p.rod('#ba783d',[x+.13*s*sign,y+.253*s,z+.05*s],[x+.174*s*sign,y-.266*s,z-.053*s],.023*s,'h',6);
 }
}
function hatch(p,x,y,z,r,trim){
 const at=d=>[x,y+r*d,z];
 p.rod(gasket,at(-.12),at(.045),r,'h',24);
 p.rod(trim,at(.024),at(.098),.93*r,'m',24,.81*r);
 p.rod('#536262',at(.087),at(.118),.63*r,'h',18);
 for(let j=0;j<6;j++){
  const a=j*tau/6,u=x+.765*r*Math.cos(a),v=z+.765*r*Math.sin(a);
  p.rod(alloy,[u,y+.082*r,v],[u,y+.136*r,v],.056*r,'m',6);
 }
}
// Rolled inlet, shadowed bore, bearing struts and stator behind the screw.
function nozzles(p,drive,color,trim){
 const {x,y,z,r}=drive;
 for(const sign of [-1,1]){
  const u=x*sign;
  const shell=(layer,c,stations)=>skin(p,layer,c,stations.map(([a,d])=>ring(u,y,z+r*d,r*a,r*a,24)));
  shell('h',color,[[1.03,-2.8],[1.15,-2.14],[1.12,-.43],[1.06,.42]]);
  shell('m',trim,[[1.06,.42],[1.035,.53],[.91,.53],[.87,.42]]);
  shell('h',gasket,[[.87,.42],[.875,-1.54],[.905,-2.78],[1.03,-2.8]]);
  shell('h',ink,[[1.11,-.37],[1.115,-.24]]);
  p.rod(ink,[u,y,z-2.44*r],[u,y,z+.18*r],.25*r,'h',16,.166*r);
  p.rod(trim,[u,y,z+.15*r],[u,y,z+.24*r],.173*r,'m',14,.127*r);
  for(let i=0;i<4;i++){
   const a=tau*(i+.5)/4;
   p.rod('#6c8084',[u,y,z-r],[u+r*.9*Math.cos(a),y+r*.9*Math.sin(a),z-.55*r],r*.062,'m',6);
  }
 }
}
// These are the final metal vertices. UV carries the signed hub; turning
// both position and normal in the shader avoids rebuilding any LOD.
function screws(p,drive){
 const {x,y,z,r,blades}=drive;
 for(const side of [-1,1])for(let i=0;i<blades;i++){
  const at=(s,t)=>{
   const rad=r*(.139+.675*s);
   const a=i*tau/blades+side*(.67*s*s+t*(.54-.265*s));
   return [side*x+rad*Math.cos(a),y+rad*Math.sin(a),z+r*(.083*s-.18*t)];
  };
  for(let j=0;j<4;j++)p.quad(['#657370','#d5ad65','#e8ce9a','#655641'],
   at(j/4,0),at(j/4,1),at((j+1)/4,1),at((j+1)/4,0),'m');
 }
}
function installDrive(plane,drive){
 const metal=plane.getObjectByName('Brushed marine fittings'),{geometry:g,material:m}=metal;
 const count=g.attributes.position.count,tags=new Int8Array(2*count),n=drive.blades*16;
 for(let i=count-2*n;i<count;i++)tags[2*i]=i<count-n?-1:1;
 g.setAttribute('uv',new T.BufferAttribute(tags,2));
 const rotor={value:new T.Vector4(drive.x,drive.y,0,0)};
 m.onBeforeCompile=shader=>{
  if(!shader.vertexShader?.includes('#include <beginnormal_vertex>'))return;
  shader.uniforms.uDiveRotor=rotor;
  shader.vertexShader='uniform vec4 uDiveRotor;\n'+shader.vertexShader
   .replace('#include <beginnormal_vertex>',`$&
    float rotC=abs(uv.x)*uDiveRotor.z,rotS=uv.x*uDiveRotor.w;
    mat2 diff=mat2(rotC,rotS,-rotS,rotC);
    objectNormal.xy+=diff*objectNormal.xy;`)
   .replace('#include <begin_vertex>',`$&
    transformed.xy+=diff*(transformed.xy-vec2(uv.x*uDiveRotor.x,uDiveRotor.y));`);
 };
 m.customProgramCacheKey=()=>'meridian-dive-rotor-v1';
 let phase=0;
 return (state,dt)=>{
  const speed=state?.horizontalSpeed;
  if(!(dt>0&&Number.isFinite(dt)&&Number.isFinite(speed)&&Math.abs(speed)>.015))return;
  phase=(phase+Math.min(.15,dt)*drive.rate*speed)%tau;
  rotor.value.z=Math.cos(phase)-1;rotor.value.w=Math.sin(phase);
 };
}

export function buildUnderwaterModel(id,tools){
 const spec=UNDERWATER_PROFILES[id];
 if(!spec)throw RangeError('Unknown dive craft '+id);
 const p=tools.painter(),make=id==='reefpod'?skiff:id==='bathyscaphe'?workPod:manta;
 const {camera,drive}=make(p,tools);
 lensPair(p,spec.lamp,id==='reefpod'?.068:id==='mantis'?.084:.133);
 screws(p,drive);
 const plane=p.end(spec.name),spin=installDrive(plane,drive);
 const pane=plane.getObjectByName('Ocean-tinted glazing'),material=pane.material;
 pane.name=material.name='Observation acrylic • single surface';
 pane.userData.decorativeAcrylic=true;
 Object.assign(material,{transparent:true,opacity:.26,side:T.FrontSide,depthWrite:false,forceSinglePass:true,roughness:.16,metalness:.045});
 material.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
   float edge=1.-abs(dot(normalize(normal),normalize(vViewPosition)));
   diffuseColor.a*=.68+1.16*edge*edge;
   #include <opaque_fragment>`);
 };
 material.customProgramCacheKey=()=>'meridian-dive-pane-v1';
 // The pressure window, its seat and the nozzle lips share panel edges.
 // Retain their original seam positions through geometry-only reductions.
 for(const part of plane.children)part.geometry.userData.preserveLODBoundaries=true;
 const cockpit=observationSeat(spec,camera,tools);
 const w=spec.span/2,tip=[w,0,0];
 const airflowAnchors={tip,innerTip:[w*.8,0,0],overWing:[w*.6,0,0],nose:[0,0,-spec.length/2]};
 Object.assign(plane.userData,{aircraftId:id,vehicleId:id,noAircraftAirflow:true,
  airflowAnchors:{wingtipLeft:[-w,0,0],wingtipRight:tip}});
 return {plane,cockpit,camera,airflowAnchors,update(state,dt,mode){
  if(mode===1)cockpit.userData.syncInstruments(state);else spin(state,dt);
 }};
}

function skiff(p,{bent,cushion}){
 const lime='#b5d738',teal='#20625d',drive={x:.82,y:-.062,z:1.397,r:.248,blades:4,rate:4.5};
 // A wraparound single seat backed by a short ballast casing.
 bubble(p,[0,.087,-.443],[.703,.748,1.158],1.826,36,12);
 const ribs=[
  [-.184,.695,.084,.752],[-.048,.721,.069,.774],[.131,.715,.052,.76],[.42,.656,.044,.665],
  [.79,.551,-.01,.528],[1.116,.437,-.027,.40],[1.389,.308,-.039,.313],[1.55,.178,-.049,.202],[1.611,.024,-.056,.042]];
 fairing(p,(x,y,z,nx,ny,nz,c)=>c.set(y<-.31?teal:lime),ribs,36,'#253b40');
 flange(p,'h',ink,[[-.183,.675,.087,.715],[-.183,.706,.087,.746],[-.149,.738,.087,.784],
  [-.052,.748,.081,.807],[-.018,.711,.078,.765]],36);
 flange(p,'m',alloy,[[-.146,.74,.087,.787],[-.123,.748,.087,.801],[-.091,.741,.087,.795]],36);
 seat(p,cushion,0,.051,-.34,.87);
 cushion(p,ink,[0,-.214,-1.037],[.376,.094,.112],.48,14);
 rect(p,'#67af9e',0,-.21,-.923,.29,.071);
 // Curved battery pan showing underneath the acrylic.
 fairing(p,teal,[[-1.434,.136,-.387,.056],[-1.212,.422,-.421,.169],[-.9,.594,-.46,.225],
  [-.277,.633,-.482,.246],[.177,.608,-.435,.237],[.811,.448,-.35,.149],[1.195,.116,-.321,.051]]);
 for(const sign of [-1,1]){
  const a=(x,y,z)=>[sign*x,y,z];
  // The bright booms sweep down into the two guarded pump pods.
  fairing(p,lime,[[-1.115,.074,-.297,.068,sign*.755],[-.999,.145,-.26,.137,sign*.737],
   [-.631,.177,-.184,.177,sign*.735],[.076,.184,-.125,.21,sign*.757],
   [.429,.204,-.076,.205,sign*.817],[.844,.23,-.061,.227,sign*.82]],18,teal,gasket);
  p.rod(teal,a(.392,-.36,-.704),a(.745,-.239,-.684),.109,'h',10);
  p.rod(teal,a(.407,-.168,.624),a(.792,-.087,.764),.149,'h',10);
  bent(p,alloy,[a(.741,-.359,-1.049),a(.843,-.212,-.855),a(.887,-.006,-.396),
   a(.89,.056,.136),a(.87,.018,.564)],.023,'m',7,.096);
  bent(p,teal,[a(.41,-.532,-.976),a(.488,-.857,-.831),a(.485,-.89,.804),
   a(.436,-.7,.975),a(.303,-.36,.93)],.048,'h',8,.115);
  p.rod(ink,a(.482,-.89,-.698),a(.485,-.89,.637),.056,'h',8);
  p.rod(alloy,a(.427,-.365,.16),a(.485,-.85,.169),.034,'m',8);
  p.rod(ink,a(.389,-.18,-.449),a(.348,.008,-.652),.019,'h',7);
  p.ell('#b8c1b4',a(.341,.017,-.654),[.035,.064,.035],'m',8);
  // Louvres follow the tapered ballast shell instead of cutting through it.
  const onSkin=(z,angle,pad)=>{
   let j=1;while(ribs[j][0]<z)j++;
   const l=ribs[j-1],r=ribs[j],t=(z-l[0])/(r[0]-l[0]);
   const section=k=>l[k]+t*(r[k]-l[k]);
   return a((section(1)+pad)*Math.cos(angle),section(2)+(section(3)+pad)*Math.sin(angle),z);
  };
  for(let j=0;j<6;j++){
   const z=.373+j*.106;
   bent(p,dusk,[onSkin(z,.63,0),onSkin(z+.025,.344,.006),onSkin(z+.049,.094,.001)],.018,'h',6,.076);
  }
  for(let j=2;j<8;j++){
   const u=ribs[j][0],v=ribs[j+1][0];
   p.quad(ivory,onSkin(u,-.251,.005),onSkin(v,-.251,.005),onSkin(v,-.137,.005),onSkin(u,-.137,.005));
  }
  bent(p,ivory,[a(.214,.608,.361),a(.221,.721,.401),a(.22,.73,.591),a(.227,.525,.733)],.024,'m',6,.036);
  p.ell(sign===1?'#51dbac':'#ef6a4a',a(.892,.127,.516),[.057,.034,.083],'l',8);
 }
 hatch(p,0,.823,.042,.293,teal);
 p.rod(ink,[0,.483,.814],[0,.877,.727],.038,'h',8);
 p.rod(amber,[0,.869,.729],[0,.955,.708],.052,'l',10);
 p.rod(teal,[0,-.057,1.52],[0,-.057,1.642],.108,'h',14,.092);
 p.rod('#ff993c',[0,-.057,1.631],[0,-.057,1.655],.046,'l',10);
 nozzles(p,drive,teal,ivory);
 return {drive,camera:{seat:[0,.116,-.576],chase:[1.25,1.21,4.55],look:[0,-.075,-.63],sightPitch:-.226,orbitDistance:5.2}};
}

// Both the external and pilot views use these articulated sampling tools.
// The left wrist carries a paired gripper. The right carries a suction head.
function samplers(p,camera=null){
 const q=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-(camera?.sightPitch||0));
 const seat=camera?new T.Vector3(...camera.seat):null;
 for(const sign of [-1,1]){
  // The forearms angle up to place both tool tips in the lower window.
  const at=(x,y,z)=>{
   const lift=Math.max(0,-2.2-z)*.174;
   const v=new T.Vector3(sign*x,y+lift,z);
   return (camera?v.sub(seat).applyQuaternion(q):v).toArray();
  };
  const socket=at(1.195,-.639,-1.28),elbow=at(1.025,-.983,-2.203);
  const wrist=at(.733,sign<0?-.906:-.982,-2.69);
  // The shoulder and cable entry are behind the pressure wall.
  if(!camera){
   p.rod('#d99c47',socket,elbow,.132,'h',12,.107);
   p.rod(ink,at(1.173,-.538,-1.314),at(1.044,-.871,-2.207),.037,'h',8);
  }
  p.rod(ink,elbow,wrist,.086,'h',10,.066);
  p.rod('#d99441',elbow,at(.829,-.963,-2.557),.095,'h',10,.078);
  p.rod(alloy,at(1.094,-.914,-2.221),at(.83,-.879,-2.53),.026,'m',8);
  p.rod(gasket,at(.898,-.983,-2.203),at(1.152,-.983,-2.203),.136,'h',14);
  p.rod(alloy,at(.88,-.983,-2.203),at(.916,-.983,-2.203),.084,'m',12);
  p.rod(bronze,wrist,at(.676,sign<0?-.884:-.958,-2.76),.093,'m',12);
  if(sign<0){
   for(const k of [-1,1]){
    const joint=at(.633+k*.102,-.85,-2.872);
    p.rod('#b3b7a9',at(.674+k*.044,-.881,-2.753),joint,.033,'m',7);
    p.rod('#89969b',joint,at(.547+k*.03,-.807,-3.005),.032,'m',7,.018);
   }
  }else{
   p.rod('#d7d5c2',at(.684,-.954,-2.751),at(.56,-.905,-2.94),.057,'m',12,.096);
   p.rod(ink,at(.575,-.912,-2.926),at(.545,-.901,-2.966),.106,'h',12);
  }
 }
}
function workPod(p,{bent,cushion}){
 const ochre='#e67c24',steel='#526567',drive={x:1.287,y:-.287,z:2.638,r:.384,blades:5,rate:4.65};
 // Terminate the pressure sphere at the inner edge of the bolted port.
 // A ray from the seat through the centre sees no opaque forward cap.
 const sphere=Array.from({length:14},(_,i)=>{
  const a=Math.PI*(.25+i*.055);
  return [-.806-1.068*Math.cos(a),1.07*Math.sin(a),.03,1.112*Math.sin(a)];
 });
 fairing(p,'#45575d',sphere,32,null);
 flange(p,'h',ink,[[-1.992,.69,.061,.69],[-1.885,.724,.061,.724],sphere[0]],32);
 flange(p,'m',bronze,[[-2.019,.589,.061,.589],[-2.019,.684,.061,.684],[-1.998,.705,.061,.705],
  [-1.907,.728,.061,.728],[-1.907,.698,.061,.698]],32);
 flange(p,'h',gasket,[[-1.566,.575,.046,.575],[-2.049,.509,.061,.509],
  [-2.049,.591,.061,.591],[-1.992,.605,.061,.605]],32);
 flange(p,'m',alloy,[[-1.566,.577,.046,.577],sphere[0]],32);
 bubble(p,[0,.061,-2.032],[.529,.529,.21],1.49,30,8);
 for(let j=0;j<20;j++){
  const a=j*tau/20,x=.637*Math.cos(a),y=.061+.637*Math.sin(a);
  p.rod(alloy,[x,y,-2.007],[x,y,-2.047],.032,'m',6);
 }
 hatch(p,0,1.149,-.797,.47,alloy);
 seat(p,cushion,0,-.051,-.787,1.1);
 cushion(p,ink,[0,-.319,-1.525],[.441,.101,.173],.49,16);
 rect(p,'#80c4c1',0,-.309,-1.347,.309,.053);
 // Deep side pontoons and the removable foam blocks sit inside a welded
 // tubular cage. The dark joints remain visible in the chase view.
 cushion(p,steel,[0,-.27,.837],[1.09,.911,1.499],.32,18);
 for(const sign of [-1,1]){
  const a=(x,y,z)=>[sign*x,y,z];
  for(let k=0;k<3;k++){
   const z=-.64+k*1.032;
   cushion(p,k===1?ivory:ochre,a(1.177,.418,z),[.37,.552,.503],.27,14);
   p.box('#34424a',a(1.55,.46,z),[.034,.886,.065]);
   p.box(alloy,a(1.564,.309,z),[.032,.088,.149],'m');
  }
  for(let k=0;k<2;k++){
   const x=.467+k*.408;
   p.rod(ivory,a(x,.791,-.067),a(x,.791,2.108),.192,'h',18);
   for(const z of [.123,1.864])p.rod(steel,a(x,.791,z),a(x,.791,z+.086),.209,'m',14);
   p.rod(ink,a(x,.791,2.107),a(x,.791,2.226),.118,'h',12,.068);
  }
  // Twin landing skids and cage uprights carry the lift points.
  bent(p,ochre,[a(1.189,-1.101,-1.832),a(1.189,-1.349,-1.539),
   a(1.189,-1.349,1.923),a(1.189,-1.135,2.14)],.074,'h',8,.16);
  for(const z of [-1.177,.37,1.876]){
   bent(p,'#c9d1c9',[a(1.188,-1.341,z),a(1.653,-.44,z),a(1.653,.83,z),a(1.397,1.144,z),a(.90,1.144,z)],.047,'m',7,.087);
   p.rod(steel,a(.877,-1.052,z),a(1.575,-.526,z),.063,'h',8);
   p.rod(gasket,a(1.658,.209,z),a(1.658,.544,z),.055,'h',7);
  }
  p.rod(ochre,a(1.612,.083,-1.257),a(1.612,.083,2.05),.076,'h',10);
  p.rod(steel,a(1.42,1.127,-1.177),a(1.42,1.127,1.922),.041,'m',8);
  // Recessed vertical thrusters with a safety grid.
  p.rod(ink,a(1.167,.957,.032),a(1.167,1.068,.032),.297,'h',18);
  for(let j=-2;j<=2;j++){
   const half=Math.sqrt(.283**2-(.095*j)**2);
   p.rod(alloy,a(1.167+.095*j,1.086,.032-half),a(1.167+.095*j,1.086,.032+half),.014,'m',6);
  }
  bent(p,steel,[a(1.535,.453,-1.051),a(1.281,.418,-1.746),a(1.155,.32,-1.96)],.072,'m',8,.091);
  p.rod(ochre,a(1.243,.50,-1.085),a(1.155,.292,-1.86),.075,'h',9);
  p.rod(steel,a(1.134,-.348,-.497),a(1.19,-.672,-1.298),.153,'h',10);
  p.rod(ink,a(1.587,-.243,.77),a(1.758,-.226,1.537),.083,'h',8);
  p.ell(sign>0?'#5acc95':'#f0754a',a(1.685,.18,1.991),[.127,.078,.061],'l',8);
 }
 for(const z of [-1.177,.37,1.876]){
  p.rod(steel,[-1.17,-1.31,z],[1.17,-1.31,z],.058,'m',8);
  p.rod('#b8c7c5',[-1.398,1.137,z],[1.398,1.137,z],.044,'m',7);
 }
 // Instrument rack with protected cabling, rear ballast and strobe.
 p.box(ochre,[0,.127,2.305],[1.326,1.072,.293]);
 p.box(ink,[0,.157,2.46],[.904,.428,.04]);
 for(let i=0;i<6;i++)p.box(steel,[0,-.009+i*.067,2.489],[.798,.023,.034],'m');
 bent(p,bronze,[[-.53,-.347,2.406],[-.467,-.578,2.657],[.051,-.676,2.686],[.613,-.294,2.418]],.037,'m',7,.116);
 p.rod(steel,[0,.58,1.351],[0,1.456,1.351],.076,'m',10);
 p.rod(amber,[0,1.445,1.351],[0,1.621,1.351],.098,'l',10);
 p.rod(ink,[0,.554,.126],[0,1.411,.126],.093,'h',12);
 p.box('#e3d7b7',[0,1.412,.113],[.387,.199,.235]);
 p.rod(gasket,[0,1.412,.012],[0,1.412,-.064],.077,'h',14);
 nozzles(p,drive,ochre,alloy);
 samplers(p);
 return {drive,camera:{seat:[0,.051,-1.155],chase:[2.31,1.97,7.94],look:[0,-.021,-.977],sightPitch:-.216,orbitDistance:9.47}};
}

// Spanwise hydrofoil sections. The leading edge sweeps much farther aft
// than the trailing edge; the outboard section turns up into a winglet.
function foil(p,sign){
 const stations=[[.407,-1.838,2.414,-.101,.308],[.839,-1.651,2.451,-.129,.224],
  [1.255,-1.207,2.36,-.127,.174],[1.695,-.802,2.21,-.061,.112],
  [2.382,.191,2.14,.076,.081],[2.782,1.02,2.07,.151,.047],
  [2.888,1.321,2.045,.237,.033],[2.942,1.572,2.011,.447,.019]];
 const contour=[[0,0],[.039,.57],[.157,.96],[.34,1],[.56,.74],[.782,.36],[.984,.041],
  [1,0],[.94,-.087],[.717,-.33],[.436,-.62],[.217,-.72],[.067,-.54]];
 const at=(s,[t,d],h=0)=>{
  const [x,a,b,y,r]=s;
  return [sign*x,y+r*d+.033*(1-t)+h,a+(b-a)*t];
 };
 const rows=stations.map(s=>contour.map(t=>at(s,t)));
 if(sign<0)for(const r of rows)r.reverse();
 skin(p,'h',(x,y,z,nx,ny,nz,c)=>c.set(ny<-.16?'#285069':Math.abs(x)>2.75?'#248d98':'#d8e0dd'),rows);
 const cap=rows.at(-1).flat(),ix=[];
 for(let j=2;j<contour.length;j++)ix.push(0,j-1,j);
 p.add('h','#428e9c',geometry(cap,ix));
 // Replaceable flap joint and the thin copper pressure strips.
 for(let j=1;j<5;j++){
  const a=stations[j],b=stations[j+1];
  for(const [t,d,col] of [[.157,.96,'#78a2a8'],[.782,.36,'#405761']]){
   p.quad(col,at(a,[t,d],.006),at(b,[t,d],.006),at(b,[t+.018,d],.006),at(a,[t+.018,d],.006));
  }
 }
}
function manta(p,{cushion,bent}){
 const cyan='#267e8d',porcelain='#e0e6df',drive={x:1.031,y:-.012,z:3.437,r:.292,blades:6,rate:1.77};
 // The hull splits below the canopy. The two seat backs sit inside the
 // transparent blister and the polished rails trace its lower edges.
 fairing(p,(x,y,z,nx,ny,nz,c)=>c.set(y<-.312?'#233e52':y<-.184?cyan:porcelain),[
  [-3.766,.016,-.216,.041],[-3.647,.204,-.203,.113],[-3.421,.451,-.176,.212],
  [-3.153,.633,-.164,.269],[-2.737,.763,-.174,.312],[-2.17,.839,-.213,.36],
  [-1.492,.908,-.245,.393],[-.71,.937,-.261,.413],[.058,.933,-.25,.422],
  [.911,.898,-.229,.421],[1.713,.793,-.16,.39],[2.477,.644,-.111,.338],
  [3.057,.491,-.061,.263],[3.491,.27,-.047,.179],[3.749,.041,-.023,.046]],36);
 const arch=[[-3.115,.104,.044],[-2.784,.361,.21],[-2.46,.504,.389],[-1.977,.617,.547],[-1.471,.662,.635],
   [-.879,.678,.696],[-.11,.664,.701],[.458,.611,.651],[.932,.532,.583],[1.344,.449,.47],[1.692,.301,.329]];
 const span=24;
 const at=([z,w,h],j,pad=0)=>{
  const a=Math.PI*j/span;
  return [(w+pad)*Math.cos(a),.103+(h+pad)*Math.sin(a),z];
 };
 const v=[],ix=[];
 for(const row of arch)for(let j=0;j<=span;j++){
  const k=v.length/3;
  v.push(...at(row,j));if(j&&k>span)ix.push(k-span-2,k-span-1,k-1,k-span-1,k,k-1);
 }
 p.add('g','#83b5bf',geometry(v,ix));
 for(const j of [0,4,8,10])for(let k=0;k<span;k++){
  const row=arch[j];
  const back=t=>{const v=at(row,t,.021);v[2]+=.062;return v;};
  p.quad('#364c5a',at(row,k,.019),at(row,k+1,.019),back(k+1),back(k),'m');
 }
 for(const s of [-1,1]){
  bent(p,ink,arch.map(([z,w])=>[s*w,.111,z]),.042,'h',8,.095);
  bent(p,alloy,arch.map(([z,w])=>[s*(w+.045),.113,z]),.014,'m',6,.08);
  foil(p,s);
  fairing(p,cyan,[[.601,.282,-.054,.167,1.056*s],[1.178,.362,-.046,.28,1.067*s],
   [1.71,.4,-.026,.354,1.052*s],[2.182,.38,-.024,.361,1.031*s],[2.831,.318,-.013,.321,1.031*s]],20,ink,gasket);
  // Flush intakes, raked tail vanes and wingtip navigation lamps.
  for(let j=0;j<5;j++){
   const z=.962+.108*j;
   p.rod(ink,[.919*s,.214+.019*j,z],[1.23*s,.193+.019*j,z+.092],.018,'h',7);
  }
  const vanes=[[.775,-.035,1.21],[.899,.249,1.83],[1.358,.894,3.239],
   [1.411,.903,3.506],[1.284,.458,3.011],[1.133,.113,3.14],[.946,-.045,3.15]];
  const face=(j,d)=>[(vanes[j][0]+d)*s,vanes[j][1],vanes[j][2]];
  for(const d of [-.027,.027]){
   const pts=vanes.flatMap((_,j)=>face(j,d));
   p.add('h',d<0?'#1e697d':cyan,geometry(pts,[0,1,5,0,5,6,1,4,5,1,2,4,2,3,4]));
  }
  for(let j=0;j<vanes.length;j++){
   const k=(j+1)%vanes.length;
   p.quad(j<3?porcelain:ink,face(j,-.027),face(j,.027),face(k,.027),face(k,-.027));
  }
  p.ell(s<0?'#ff6546':'#6ce1b3',[2.934*s,.409,1.817],[.019,.031,.128],'l',8);
  p.rod(gasket,[.522*s,-.504,-1.824],[.541*s,-.533,1.162],.054,'h',8);
 }
 seat(p,cushion,0,.306,-.916,.84);
 seat(p,cushion,0,.375,.211,.86);
 cushion(p,ink,[0,.157,-2.216],[.453,.104,.137],.43,16);
 rect(p,ice,0,.167,-2.068,.291,.054);
 fairing(p,porcelain,[[1.215,.365,.311,.254],[1.599,.437,.282,.291],
  [2.058,.382,.201,.301],[2.585,.331,.142,.237],[3.208,.216,.069,.154],[3.66,.045,.02,.051]]);
 hatch(p,0,.528,1.986,.261,cyan);
 p.rod(ink,[0,-.032,3.689],[0,-.01,3.759],.08,'h',10);
 p.rod('#f39d5b',[0,-.015,3.742],[0,-.011,3.792],.057,'l',10);
 nozzles(p,drive,cyan,porcelain);
 return {drive,camera:{seat:[0,.442,-1.369],chase:[2.75,2.16,8.67],look:[0,-.083,-1.143],sightPitch:-.146,orbitDistance:10.63}};
}

// The three seats have separate sight lines, window returns, grab rails,
// switch gear and panel layouts. No transparent layer covers the pilot.
function pressureWindow(p,work){
 const metal=work?bronze:alloy,n=work?48:56;
 const frame=work?[
  [.816,.736,-1.173],[.807,.73,-1.116],[.846,.765,-1.067],[.855,.774,-1.018],
  [.939,.849,-1.018],[.976,.891,-1.041],[5.63,3.2,-.93]
 ]:[
  [1.089,.752,-1.201],[1.108,.768,-1.16],[1.124,.785,-1.12],[1.143,.797,-1.123],
  [1.205,.836,-1.084],[1.226,.846,-1.081],[5.63,3.2,-.96]
 ];
 const colors=work?['#69767a',ink,'#726343',metal,'#424745','#233035']:
  ['#304f52',alloy,ink,'#7d942d','#778985','#1b333b'];
 for(let j=1;j<frame.length;j++){
  const loops=frame.slice(j-1,j+1).map(([x,y,z])=>ring(0,.018,z,x,y,n));
  skin(p,j===3||j===4?'m':'h',colors[j-1],loops);
 }
 const count=work?24:16;
 for(let i=0;i<count;i++){
  const a=tau*(i+.5)/count,x=(work?.896:1.17)*Math.cos(a),y=.018+(work?.814:.817)*Math.sin(a);
  if(y<-.411||y>.687)continue;
  const z=work?-1.01:-1.09;
  p.rod(gasket,[x,y,z-.017],[x,y,z+.006],work?.033:.019,'h',7);
  p.rod(alloy,[x,y,z+.004],[x,y,z+.021],work?.023:.013,'m',6,.019);
  if(work)rect(p,ink,x,y,z+.024,.023,.006,'h');
 }
}
function flightWindow(p,bent){
 // The low blister has two forked arch members and a dropped roof lip.
 // Keep the cabin closed above that lip even at the widest zoom.
 rect(p,gasket,0,2.27,-1.86,18,2.52,'h');
 const rim=(m,z,h)=>Array.from({length:23},(_,i)=>{
  const x=(i-11)*m/11;return [x,h-.136*x*x,z+.281*x*x];
 });
 for(const [c,a,b,l] of [[gasket,0,.022,'h'],[alloy,.022,.037,'m'],[dusk,.037,.23,'h']]){
  const lower=rim(1.367,-1.38,.72+a),upper=rim(1.367,-1.36,.72+b);
  for(let j=1;j<lower.length;j++)p.quad(c,lower[j-1],lower[j],upper[j],upper[j-1],l);
 }
 for(const sign of [-1,1]){
  const strip=(d,z)=>[[1.012,-.42,-1.051],[.974,-.119,-1.097],[.888,.272,-1.16],
   [.77,.551,-1.213],[.708,.699,-1.25]].map(([u,y,v])=>[sign*(u+d),y,v+z]);
  for(const [c,a,b,d,l] of [[alloy,0,.019,.008,'m'],['#254355',.019,.097,.027,'h'],
    [gasket,.097,.125,.044,'h'],['#162b34',.125,5.3,.043,'h']]){
   const low=strip(a,0),high=strip(b,d);
   for(let j=1;j<low.length;j++)p.quad(c,low[j-1],low[j],high[j],high[j-1],l);
  }
  bent(p,'#2d858f',strip(.046,.043),.012,'m',6,.073);
  // The outer edges of the nose run down beneath the cutaway.
  const at=(x,y,z)=>[sign*x,y,z];
  p.quad('#9eafad',at(.347,-.393,-1.275),at(1.31,-.394,-1.061),
   at(1.484,-.305,-1.566),at(.723,-.359,-1.992));
  p.rod(ink,at(.519,-.385,-1.317),at(.946,-.332,-1.723),.018,'h',7);
 }
}
function casting(p,x,y,w,h,trim,face){
 const at=(margin,z)=>{
  const a=w*.5+margin,b=h*.5+margin,r=Math.min(.029,.24*b);
  return [[-a+r,-b],[a-r,-b],[a,-b+r],[a,b-r],[a-r,b],[-a+r,b],[-a,b-r],[-a,-b+r]]
   .map(([u,v])=>[x+u,y+v,z]);
 };
 const body=at(.007,-1.063),lip=at(.014,-1.001),edge=at(.008,-.98),seat=at(0,-.985);
 skin(p,'h',ink,[body,lip]);skin(p,'m',trim,[lip,edge]);
 skin(p,'h',gasket,[edge,seat]);
 p.add('h',face,geometry(seat.flat(),[0,1,2,0,2,3,0,3,4,0,4,5,0,5,6,0,6,7]));
}
// Short engraved instrument legends, expressed as strokes so the numerals
// and labels stay legible without a texture, font or extra rendering pass.
const legends={
 D:['00041423211000'],E:['20000424','0212'],P:['040020221202'],T:['0020','1014'],
 H:['0004','2024','0222'],G:['200004242212'],K:['0004','200224'],M:['0400112024'],
 V:['001420'],S:['200002222404'],W:['0004122420'],R:['0400202202','1224'],
 ' ':[],'.':['0414'],0:['0004242000'],1:['011014','0424'],2:['002022020424'],
 3:['00202404','0222'],4:['000222','2024'],5:['200002222404'],6:['200004242202'],
 7:['002014'],8:['0004242000','0222'],9:['042420000222']
};
function label(p,text,x,y,h,c){
 const r=h*.25;
 for(let j=0;j<text.length;j++){
  const sx=x+(j-(text.length-1)*.5)*3.4*r-r;
  for(const path of legends[text[j]]){
   for(let i=2;i<path.length;i+=2)stroke(p,c,sx+path[i-2]*r,y-path[i-1]*r,-.964,
    sx+path[i]*r,y-path[i+1]*r,.38*r);
  }
 }
}
function scale(p,x,y,color,maximum){
 // The needle has its own transform. Its full sweep is aligned to these
 // calibrated ticks at 0, 25, 50, 75 and 100 percent of dial speed.
 p.rod(alloy,[x,y,-1.01],[x,y,-.978],.078,'m',32,.075);
 p.rod(gasket,[x,y,-.98],[x,y,-.969],.071,'h',32,.068);
 p.rod('#14262e',[x,y,-.97],[x,y,-.966],.067,'l',32);
 for(let j=0;j<=32;j++){
  const a=2.48-5.03*j/32,u=-Math.sin(a),v=Math.cos(a),big=j%8===0;
  const r=big?.047:.056;
  stroke(p,big?ivory:j>26?amber:color,x+r*u,y+r*v,-.96,x+.064*u,y+.064*v,big?.0045:.0022);
 }
 label(p,'KT',x,y-.032,.013,color);
 label(p,'0',x-.027,y-.014,.011,ivory);
 label(p,String(maximum),x+.027,y-.014,.011,ivory);
 label(p,String(maximum/2),x,y+.037,.011,ivory);
}
const masks=[63,6,91,79,102,109,125,7,127,111];
function readout(p,x,y,units,c){
 rect(p,'#0c2027',x,y,-.977,.181,.12);
 rect(p,'#607476',x,y+.059,-.971,.17,.003);
 label(p,units,x,y+.051,.02,c);
}
// The final 66 lens quads are two live three-digit readouts, a drive
// strip and a signed climb strip. Retain the full static vertex prefix.
function displays(p,layout){
 const dim='#20363a',gy=layout.y;
 for(const x of [layout.depth,layout.course])for(let j=-1;j<=1;j++){
  const u=x+.043*j,v=gy-.015;
  for(const [a,b,c,d] of [[0,1,1,1],[1,1,1,0],[1,0,1,-1],[1,-1,0,-1],
    [0,-1,0,0],[0,0,0,1],[0,0,1,0]]){
   stroke(p,dim,u+.03*(a-.5),v+.031*b,-.967,u+.03*(c-.5),v+.031*d,.0048);
  }
 }
 for(const x of [layout.power,layout.climb])for(let j=0;j<12;j++){
  rect(p,dim,x,gy-.049+.007*j,-.965,.042,.0047);
 }
}
function instrumentSync(cockpit,layout,spec){
 const colors=cockpit.getObjectByName('Instrument and navigation lenses').geometry.attributes.color;
 const base=colors.count-66*4,needle=cockpit.getObjectByName('Live marine speed');
 const primary=new T.Color(layout.lit),lit=new T.Color(ice),warn=new T.Color(amber),off=new T.Color('#20363a');
 const paint=(k,c)=>{
  for(let j=0;j<4;j++)colors.setXYZ(base+4*k+j,c.r,c.g,c.b);
 };
 const prev=new Int32Array(4).fill(-5000);
 colors.setUsage(T.DynamicDrawUsage);
 return state=>{
  const speed=state?.indicatedSpeed??state?.horizontalSpeed??0;
  const vmax=(state?.profile?.maxSpeedKts||spec.maxSpeedKts)*1852/3600;
  needle.rotation.z=2.48-5.03*clamp(Number.isFinite(speed)?speed/vmax:0,0,1);
  const depth=Number.isFinite(state?.depth)?clamp(Math.round(state.depth),0,999):-1;
  const heading=Number.isFinite(state?.heading)?(Math.round(state.heading)%360+360)%360:-1;
  const gas=state?.enginePower??state?.throttle;
  const power=Number.isFinite(gas)?clamp(Math.round(gas*12),0,12):0;
  const climb=Number.isFinite(state?.verticalSpeed)?clamp(Math.round(state.verticalSpeed*6/spec.climbRate),-6,6):0;
  if(prev[0]===depth&&prev[1]===heading&&prev[2]===power&&prev[3]===climb)return;
  // The model may be synchronised more than once before GL consumes a
  // change. Keep one range for all live lenses until the next upload.
  for(let j=0;j<2;j++){
   const value=j?heading:depth;if(value===prev[j])continue;
   prev[j]=value;
   for(let k=0,place=100;k<3;k++,place/=10){
    const bits=value<0?64:!j&&place>1&&value<place?0:masks[Math.floor(value/place)%10];
    for(let i=0;i<7;i++)paint(j*21+k*7+i,bits&(1<<i)?(j?lit:primary):off);
   }
  }
  if(prev[2]!==power||prev[3]!==climb){
   prev[2]=power;prev[3]=climb;
   for(let j=0;j<12;j++){
    paint(42+j,j<power?(j>9?warn:lit):off);
    paint(54+j,j>=6&&j<6+climb?lit:j<6&&j>=6+climb?warn:off);
   }
  }
  colors.clearUpdateRanges();colors.addUpdateRange(base*3,66*4*3);
  colors.needsUpdate=true;
 };
}
function observationSeat(spec,camera,{painter,bent,cushion}){
 const p=painter(),work=spec.id==='bathyscaphe',fast=spec.id==='mantis';
 const color=work?'#596164':fast?'#255164':'#3f5a52',trim=work?bronze:alloy;
 const top=work?-.374:fast?-.32:-.363,y=top-.073;
 const layout=work?{y,speed:0,depth:-.221,course:.221,power:-.388,climb:.388,lit:amber}:
  fast?{y,speed:-.346,depth:0,course:.282,power:-.174,climb:.144,lit:'#83e0ee'}:
  {y,speed:-.218,depth:0,course:.218,power:-.386,climb:.386,lit:'#e3d791'};
 if(fast)flightWindow(p,bent);else pressureWindow(p,work);
 if(work)samplers(p,camera);
 // Leave the centre open. The occlusion rectangle is entirely contained
 // by the fixed opaque front wall, including the outer corners.
 rect(p,dusk,0,top-.89,-1.04,10.5,1.78,'h');
 p.quad(color,[-1.448,top,-1.04],[1.448,top,-1.04],[1.472,top+.012,-1.396],[-1.472,top+.012,-1.396]);
 rect(p,trim,0,top-.004,-1.027,2.837,.014,'m');
 if(fast){
  casting(p,0,y-.012,.895,.189,'#5d858a',ink);
  casting(p,layout.depth,y,.223,.143,alloy,dusk);
 }else if(work){
  for(const x of [layout.depth,layout.course])casting(p,x,y,.199,.149,bronze,dusk);
  casting(p,0,y,.188,.184,alloy,ink);
 }else{
  cushion(p,color,[0,y-.044,-1.066],[.489,.158,.072],.34,18);
  casting(p,0,y,.9,.155,alloy,'#345851');
 }
 scale(p,layout.speed,y,layout.lit,spec.maxSpeedKts);
 readout(p,layout.depth,y,'DEPTH M',layout.lit);
 readout(p,layout.course,y,'HDG',ice);
 for(const [x,title] of [[layout.power,'PWR'],[layout.climb,'VS']]){
  rect(p,gasket,x,y,-.976,.069,.132);
  label(p,title,x,y+.054,.016,ivory);
  if(title==='VS')rect(p,ivory,x,y-.0105,-.968,.054,.002);
 }
 for(const sign of [-1,1]){
  const a=(x,y,z)=>[sign*x,y,z];
  // Separate sill castings flank the instruments. Work boat handles
  // stay clear of the manipulators; the fast seat has a short side stick.
  casting(p,sign*.573,y-.04,.181,.172,trim,color);
  for(let j=0;j<3;j++){
   const x=(.514+j*.058)*sign;
   p.rod(gasket,[x,y,-.984],[x,y,-.96],.021,'h',9);
   p.rod(j===2?amber:ice,[x,y,-.964],[x,y,-.954],.012,'l',8);
   p.rod(alloy,[x,y-.064,-.974],[x,y-.039,-.94],.008,'m',7,.012);
  }
  if(fast){
   bent(p,ink,[a(.701,-.539,-.773),a(.682,-.395,-.795),a(.645,-.342,-.862)],.053,'h',9,.059);
   p.rod(trim,a(.68,-.39,-.796),a(.67,-.378,-.81),.056,'m',10);
   p.rod(sign<0?amber:ice,a(.643,-.316,-.862),a(.643,-.305,-.862),.026,'l',9);
  }else{
   const bar=work?.74:.809;
   bent(p,work?'#d99a41':'#a9c841',[a(.677,-.504,-.994),a(bar,-.368,-.95),
    a(bar+.062,-.188,-.988),a(bar+.139,-.096,-1.09)],.028,'m',8,.063);
   p.rod('#2a3a40',a(bar,-.359,-.95),a(bar+.058,-.205,-.985),.037,'h',9);
  }
 }
 displays(p,layout);
 const cockpit=p.end(spec.name+' · 观察舱');
 const pointer=geometry([-.003,-.01,0,.003,-.01,0,.001,.049,0,-.001,.049,0],[0,1,2,0,2,3]);
 pointer.computeBoundingSphere();
 const hand=new T.Mesh(pointer,new T.MeshBasicMaterial({name:'Marine instrument needle',color:'#ffa457',side:T.DoubleSide}));
 hand.name='Live marine speed';hand.position.set(layout.speed,y,-.948);cockpit.add(hand);
 cockpit.userData.marineHelm=true;
 cockpit.userData.panelCover=[1.25,.93,-top/1.04+.02,0];
 cockpit.userData.syncInstruments=instrumentSync(cockpit,layout,spec);
 return cockpit;
}
