// Verify a sparse weather/view witness by actual frame ablation, not by counting nearby proxies alone.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';
const src=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]),mod=x=>import(pathToFileURL(path.join(src,x)).href);
const T=await mod('vendor/three.module.min.js'),{WeatherSystem}=await mod('weather.js'),{CloudVolumes}=await mod('cloud-volumes.js');const R=6371000,seed=1234,t=60,V=(...x)=>new T.Vector3(...x),D=Math.PI/180;
const sc=new T.Scene(),wx=new WeatherSystem(seed),vol=new CloudVolumes(sc,V(.6,.8,0).normalize(),wx);vol.setQuality('medium');
const east=n=>V(n.z,0,-n.x).normalize(),north=n=>V().crossVectors(n,east(n)).normalize();
const at=(n,h)=>n.clone().multiplyScalar(R+h),H=n=>wx.sample(at(n,1550),t).humidity;
const shift=(n,km,azi)=>{const a=km*1000/R;return n.clone().multiplyScalar(Math.cos(a)).addScaledVector(north(n),Math.sin(a)*Math.cos(azi*D)).addScaledVector(east(n),Math.sin(a)*Math.sin(azi*D)).normalize();};
const plan=[],seen=new Set(),coast=V(Math.cos(30.87*D)*Math.cos(17.3*D),Math.sin(30.87*D),-Math.cos(30.87*D)*Math.sin(17.3*D));
function consider(n,coastal=false){
 const h=H(n); if(h>.56 || (!coastal&&h>.495))return; const eye=at(n,11000);
 vol.update(eye,eye,t,true);const cs=vol.describeCenters();if(cs.length>4&&!coastal)return;
 for(const c of cs){
 if(!['humilis','mediocris'].includes(c.species)||c.opacity<(coastal?.045:.14))continue;
 const cn=V(...c.core).normalize(),dis=n.distanceTo(cn)*R;if(dis<4500||dis>25000)continue;
 const v=cn.clone().addScaledVector(n,-cn.dot(n)),heading=(360+Math.atan2(v.dot(east(n)),v.dot(north(n)))/D)%360;
 const pitch=Math.asin(n.dot(at(cn,(c.base+c.top)/2).sub(eye).normalize()))/D;
 const sm=[];for(const d of [6,22,42,70,110,180])for(const az of [-27,0,27])sm.push(H(shift(n,d,heading+az)));sm.sort((a,b)=>a-b);
 const score=2.5*sm[8]+sm[13]+.42*sm[15]+.2*h+.04*(cs.length-1)-1.5*Math.min(.6,c.opacity)-Math.min(.05,c.verticalExtent/50000);
 plan.push({point:n.toArray(),h,heading,pitch,solar:.61,alt:11000,seconds:t,seed,regime:'sparse',targetId:c.id,target:cn.toArray(),targetHeight:(c.base+c.top)/2,score,origOpacity:c.opacity,origExtent:c.verticalExtent,coastal});
 }}
for(let k=0;k<16000;k++){const y=1-2*((k*1277%16000)+.5)/16000,a=k*2*Math.PI/1.61803398875,j=Math.sqrt(1-y*y);consider(V(j*Math.cos(a),y,j*Math.sin(a)));}
for(const km of [])for(let a=0;a<360;a+=15)consider(shift(coast,km,a),true);
plan.sort((a,b)=>a.score-b.score);const ans=[];let coastN=0;
for(const q of plan){
 const quant=q.targetId+'_'+Math.floor(q.heading/70);if(seen.has(quant))continue;
 if(q.coastal&&coastN>=9)continue;if(!q.coastal&&ans.length-coastN>=14)continue;
 seen.add(quant);if(q.coastal)coastN++;ans.push({...q,id:'scout-'+String(ans.length).padStart(2,'0')});if(ans.length===19)break;
}
fs.writeFileSync(out,JSON.stringify(ans,null,2));console.log('Candidates:',plan.length,'rendered:',ans.length);vol.dispose();
