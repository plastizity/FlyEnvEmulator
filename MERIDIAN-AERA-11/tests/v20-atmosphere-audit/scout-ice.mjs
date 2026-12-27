// Independent naturally generated high-deck candidates; rendering/ablation, not the
// weather label, selects the witness. No component is overridden in the main test.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';
const src=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]),mod=x=>import(pathToFileURL(path.join(src,x)).href),T=await mod('vendor/three.module.min.js'),{WeatherSystem}=await mod('weather.js'),{CloudVolumes}=await mod('cloud-volumes.js'),{highCloudM}=await mod('atmosphere.js'),R=6371000,D=Math.PI/180;
const V=(...x)=>new T.Vector3(...x),sc=new T.Scene(),w=new WeatherSystem(1234),v=new CloudVolumes(sc,V(.5,.8,0).normalize(),w);v.setQuality('medium');const plan=[],ids=new Set();
for(let i=0;i<5500&&plan.length<28;i++){const y=Math.sin(18*D)*Math.sin(i*1.9982),a=i*2*Math.PI/1.61803398875,j=Math.sqrt(1-y*y),n=V(j*Math.cos(a),y,j*Math.sin(a)),p=n.clone().multiplyScalar(R+11000),wx=w.sample(p,60);if(wx.humidity<.57||wx.humidity>.98)continue;v.update(p,p,60,true);const cs=v.describeCenters();if(cs.some(c=>c.species==='cumulonimbus'&&c.opacity>.08))continue;const heading=i*193.3%360;
 let id=String(plan.length/2).padStart(2,'0');
 for(const alt of [11000,17000]){const pitch=alt<highCloudM(y)?18:-22;plan.push({id:'ice-'+id+'-'+alt,point:n.toArray(),solar:.61,alt,pitch,heading,regime:'cirrus',seconds:60,seed:1234});}
}
fs.writeFileSync(out,JSON.stringify(plan,null,2));console.log('cirrus renders',plan.length);v.dispose();
