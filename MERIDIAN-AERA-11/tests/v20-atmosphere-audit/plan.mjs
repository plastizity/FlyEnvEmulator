// Witnesses from unchanged runtime fields. No weather parameters, densities or types forced.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';
const src=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]); const mod=n=>import(pathToFileURL(path.join(src,n)).href);
const T=await mod('vendor/three.module.min.js'),{WeatherSystem}=await mod('weather.js'),{CloudVolumes}=await mod('cloud-volumes.js'),{R,landMask}=await mod('terrain.js');
const D=Math.PI/180,t=60,seed=1234,V=(...x)=>new T.Vector3(...x),geo=(a,b)=>V(Math.cos(a*D)*Math.cos(b*D),Math.sin(a*D),-Math.cos(a*D)*Math.sin(b*D)),east=n=>V(n.z,0,-n.x).normalize();
const north=n=>V().crossVectors(n,east(n)).normalize(), azi=(x,y)=>{const y1=y.clone().addScaledVector(x,-y.dot(x));return (360+Math.atan2(y1.dot(east(x)),y1.dot(north(x)))/D)%360;};
const latlon=n=>[Math.asin(n.y)/D,Math.atan2(-n.z,n.x)/D], norm=a=>V(...a).normalize();
const sc=new T.Scene(),wx=new WeatherSystem(seed),v=new CloudVolumes(sc,V(.48,.78,.4).normalize(),wx);v.setQuality('medium');
const at=(n,h)=>n.clone().multiplyScalar(R+h), scan=(n,h)=>{let p=at(n,h);v.update(p,p,t,true);return v.describeCenters();};
const phi=(1+Math.sqrt(5))/2;
const cand={};const set=(k,p,score)=>{if(!cand[k]||score>cand[k].score)cand[k]={score,...p};};
// Four established optical field witnesses resampled here. Cloudiness is not pixel coverage.
for(const [k,a,b,p,h] of [['clear',19.827,-23.2146,-19,135],['broken',36.1635,17.4998,-23,145],['dense',-25,57.2,-22,155],['cirrus',38.5755,118.9284,5,72]]){
  const n=geo(a,b);set(k,{n:n.toArray(),h,p,source:'V19a render-evidenced, seed-1234 site; remeasured per-layer pixel contribution in this audit'},0);
}
for(let i=0;i<2600;i++){
 const y=1-2*((i*1277%2600)+.5)/2600,a=i*2*Math.PI/phi,j=Math.sqrt(1-y*y),n=V(j*Math.cos(a),y,j*Math.sin(a));
 const h=wx.sample(at(n,1550),t).humidity; if(!((h>.37&&h<.64)||h>.82))continue;
 const cells=scan(n,11000),eye=at(n,11000);
 for(const c of cells){
  const cn=norm(c.core||c.xyz),distance=n.distanceTo(cn)*R,heading=azi(n,cn);
  if(distance<4500||distance>30000)continue;
  if((c.species==='humilis'||c.species==='mediocris')&&h>.37&&h<.62&&cells.length<=3&&c.opacity>.12&&distance<21000){
   // Sufficiently visible for a real pixel test; wet CG patches are not called dry.
   const score=c.opacity*3-.46*(cells.length-1)-Math.abs(h-.45)*2-Math.abs(distance-16000)/70000+(c.species==='mediocris'?.4:0)+Math.min(.3,c.verticalExtent/5000);
   set('sparse',{n:n.toArray(),h:heading,target:cn.toArray(),targetHeight:(c.base+c.top)*.5,targetId:c.id,source:'Sampled sparse region with a real low-level runtime volume'},score);
  }
  if(c.species==='cumulonimbus'&&c.verticalExtent>7600&&c.opacity>.5&&distance>13500&&c.anchor==='regional'){
   const score=c.opacity*4+c.verticalExtent/8000-Math.abs(distance-23000)/25000-(cells.length-1)*.18;
   set('cb',{n:n.toArray(),h:heading,target:cn.toArray(),targetHeight:(c.base+c.top)*.52,targetId:c.id,source:'Sampled mature natural regional Cb, never the scripted coastal showcase'},score);
  }
 }
}
if(!cand.sparse||!cand.cb)throw Error('Missing natural witness');
// Development scout initially found one 3D cumulus in a visually overcast column. Reject
// that proxy-count-only classification. Freeze the following actual V19b pixel witnesses
// from the independent full/on-versus-component-omitted scout (never force any cloud).
cand.sparse={n:[.35766767803039956,.2251875,-.9062915766661921],h:187.8381788822697,target:[.35831651376339796,.22217827058514447,-.9067778625684679],targetHeight:2537.5750539677583,targetId:'cell-893160457',source:'Natural mediocris plus real openings; optical shortlist scout-sparse candidate #09, seed 1234.'};
cand.cirrus={n:[-.04603801779387148,.08143775828880913,-.99561458026814],h:72.70000000000027,source:'Natural high-ice candidate #07 from scout-ice; strongest distinguishing upper layer at both 11 and 17 km.'};
const plan=[];
for(const id of ['clear','sparse','broken','dense','cb','cirrus']) {
 const q=cand[id],n=norm(q.n);let [lat,lon]=latlon(n);
 for(const alt of [5000,8000,11000,14000,17000]){
  const cs=scan(n,alt),w=wx.sample(at(n,alt),t);let pitch=q.p;
  if(q.target){const dir=at(norm(q.target),q.targetHeight).sub(at(n,alt)).normalize();pitch=Math.asin(n.dot(dir))/D;}
  if(id==='cirrus'){const hh=11600-4650*n.y*n.y;pitch=alt<hh?18:-22;}
  plan.push({id:id+'-'+alt,point:n.toArray(),regime:id,lat,lon,alt,pitch,heading:q.h,solar:.61,seconds:t,seed,
   siteSource:q.source,targetId:q.targetId??null,baselineCellCount:cs.length,baselineTargetActive:q.targetId?cs.some(x=>x.id===q.targetId):null,
   originalSiteWind:w.wind.toArray(),baselineHumidity:w.humidity,baselineCloudinessNotCoverage:w.cloudiness,
   baselineSeaDepthSign:landMask(n)});
 }
}
fs.writeFileSync(out,JSON.stringify(plan,null,2));console.log(JSON.stringify(Object.fromEntries(Object.entries(cand).map(([k,c])=>[k,{latlon:latlon(norm(c.n)),h:c.h,targetId:c.targetId}]))));
v.dispose();
