import fs from 'node:fs';import assert from 'node:assert/strict';import * as T from '../../vendor/three.module.min.js';import {WeatherSystem} from '../../weather.js';import {CloudVolumes} from '../../cloud-volumes.js';
const R=6371000,D=Math.PI/180,V=()=>new T.Vector3(),sun=V().set(.62,.78,.01).normalize(),normal=(lat,lon)=>V().set(Math.cos(lat*D)*Math.cos(lon*D),Math.sin(lat*D),-Math.cos(lat*D)*Math.sin(lon*D));
const at=(n,a=1900)=>n.clone().multiplyScalar(R+a),east=n=>V().set(n.z,0,-n.x).normalize();
function offset(n,d,heading=0){const a=d/R,e=east(n),f=V().crossVectors(n,e).multiplyScalar(Math.cos(heading)).addScaledVector(e,Math.sin(heading));return n.clone().multiplyScalar(Math.cos(a)).addScaledVector(f,Math.sin(a)).normalize();}
const median=a=>[...a].sort((a,b)=>a-b)[a.length>>1];const result={scope:'Weather ON; observed populated 3D boxes before frustum testing (the shell layer is separately validated). Same 2,800 uniformly spaced points at 1.9 km MSL on a seed-1234 planet, t=600s; standard quality: <=5 proxies. Local scatter/cover, not climatic statistics.',seed:1234,timeSec:600};
const scene=new T.Scene(),wx=new WeatherSystem(1234),v=new CloudVolumes(scene,sun,wx),t=600;
v.setQuality('medium');const hcount=[0,0,0,0,0,0],pairs=[],loneCases=[],dry=[];let isolatedPuffs=0,scattered=0,oneStorm=0,banks=0,probe=null,wetAnchor=null;const gp=(n,time=t)=>{const e=at(n);v.update(e,e,time,true);return v.describeCenters();};
for(let i=0;i<2800;i++){const y=1-2*(i+.5)/2800,b=i*2*Math.PI/1.618033989,q=Math.sqrt(1-y*y),n=V().set(q*Math.cos(b),y,q*Math.sin(b)),h=wx.sample(at(n),t).humidity,cs=gp(n);hcount[cs.length]++;
 for(const c of cs){if(c.species==='humilis'&&c.memberCount===7)banks++;assert(c.opacity>0);}
 if(cs.length===1&&cs[0].species==='humilis'&&cs[0].memberCount===1)isolatedPuffs++;
 if(cs.length>1&&cs.length<5)scattered++;
 if(cs.length===1&&cs[0].species==='cumulonimbus'){oneStorm++;if(cs[0].opacity>.12&&cs[0].verticalExtent>5500)loneCases.push(cs[0]);}
 if(cs.length===0&&h<.12)dry.push(n);if(cs.some(c=>c.opacity>.8)&&h>.85)wetAnchor=n;
 const neighbor=gp(offset(n,14000,.88)).length,control=gp(offset(n,2500000,.88)).length;pairs.push([Math.abs(cs.length-neighbor),Math.abs(cs.length-control)]);
 if(!probe){const k=cs.find(x=>x.anchor.startsWith('regional')&&x.opacity>.72);if(k)probe=n;}
}
assert(hcount[0]>300&&hcount[1]>10&&hcount[5]>50);assert(isolatedPuffs>0&&scattered>0&&banks>0);
result.local_proxy_count_histogram=hcount;result.true_zero_share=hcount[0]/2800;result.single_isolated_humilis_views=isolatedPuffs;result.two_to_four_visible_groups=scattered;result.only_cumulonimbus_views=oneStorm;assert(oneStorm>0,'no isolated storm views');
// Do not declare an isolated cell just because a draw cap discarded neighbours.
// Check raw candidate bounds before view budgeting, and sample an annulus beyond
// this storm's conservative bounding radius at three distinct flight levels.
const csR=[];v.setQuality('high');for(const cb of loneCases){const cn=V().fromArray(cb.xyz).normalize();const c=gp(cn).find(o=>o.id===cb.id);if(!c||c.opacity<.44)continue;
 const span=Math.min(33000,Math.hypot(c.axes[0],c.axes[2])*.5+5500);const gaps=[];let no3D=0,drySectors=0;for(let j=0;j<24;j++){
  const n=offset(cn,span,j*2*Math.PI/24);gp(n);let g=Infinity;for(const k of v._near){if(k.id===c.id||k.opacity<=.01)continue;const gap=n.distanceTo(k.up)*R-Math.hypot(k.w,k.d)*.5;g=Math.min(g,gap);}gaps.push(g);
  if([1250,4500,9000].every(h=>v.sampleDensity(at(n,h))===0))no3D++;if(wx.sample(at(n),t).humidity<=.32)drySectors++;
 }
 const minGap=Math.min(...gaps);if(no3D===24&&minGap>3200)csR.push({id:c.id,centre_unit_ecef:cn.toArray(),depth_m:c.verticalExtent,width_m:c.horizontalSpans[0],coast_or_regional:c.anchor,core_opacity:c.opacity,clear_ring_radius_m:span,bearings:24,test_altitudes_m:[1250,4500,9000],all_72_local_density_samples_zero:true,other_local_proxy_edge_clearance_m_at_all_bearings_at_least:Math.round(Math.min(64000,minGap)),strictly_dry_base_humidity_sectors:drySectors});
}
v.setQuality('medium');assert(csR.length>0,'no physically clear annulus around isolated Cb');result.isolated_cb_ring_example=csR[0];
const md=pairs.reduce((a,x)=>[a[0]+x[0],a[1]+x[1]],[0,0]).map(x=>x/pairs.length);assert(md[0]<md[1]*.68);result.mean_absolute_count_difference_neighbours_14km_vs_control_2500km=md;
let verifiedDry=null;for(const n of dry){const all=[];for(const r of [0,30000,65000,100000])for(let j=0;j<(r?12:1);j++){const x=offset(n,r,j*2*Math.PI/12);all.push([gp(x).length,wx.sample(at(x),t).humidity]);}if(all.every(q=>q[0]===0&&q[1]<=.32)){verifiedDry=n;result.dry_disk_probe={radius_m:100000,count:all.length,centre_unit_ecef:n.toArray(),max_humidity:Math.max(...all.map(x=>x[1])),all_zero_proxies:true};break;}}
assert(verifiedDry&&wetAnchor,'no extensive verified dry or wet region');
// Trace a great circle from the certified clear core toward a wet point. Optical
// weight must appear smoothly on the zero->first-active transition.
const dot=verifiedDry.dot(wetAnchor),tangent=wetAnchor.clone().addScaledVector(verifiedDry,-dot).normalize(),ang=Math.acos(dot),m=new Map();let found=false,delta=0,dAt=0,firstOpacity=0,wasZero=true,previous=new Map();
for(let d=0;d<ang*R;d+=1000){const x=verifiedDry.clone().multiplyScalar(Math.cos(d/R)).addScaledVector(tangent,Math.sin(d/R)),cs=gp(x),now=new Map(cs.map(c=>[c.id,c.opacity]));
 if(!found&&wasZero&&cs.length){found=true;dAt=d;firstOpacity=Math.max(...cs.map(o=>o.opacity));}
 if(found){for(const key of new Set([...previous.keys(),...now.keys()]))delta=Math.max(delta,Math.abs((now.get(key)||0)-(previous.get(key)||0)));if(d-dAt>=80000)break;}
 wasZero=cs.length===0;previous=now;
}assert(found&&firstOpacity<.2&&delta<.5,JSON.stringify({found,firstOpacity,delta}));result.clear_to_active_transect={step_m:1000,first_opacity:firstOpacity,max_single_cell_delta_next_80km:delta};
// Real relative depth on two independent coast-front bodies with the camera
// moved sideways 1 km; no screen-space cloud offset is used.
const home=normal(30.87,17.30),eye=at(home,3500),cs=gp(home,60),cu=cs.find(o=>o.id==='front-0'),cb=cs.find(o=>o.id==='front-1');assert(cu&&cb);const to1=V().fromArray(cu.core).sub(eye).normalize(),to2=V().fromArray(cb.core).sub(eye).normalize(),sideways=V().crossVectors(home,to2).normalize(),newEye=eye.clone().addScaledVector(sideways,1000),angles=[cu,cb].map(c=>{const p=V().fromArray(c.core);return (180/Math.PI)*p.clone().sub(eye).angleTo(p.sub(newEye));});assert(angles[0]>angles[1]*1.3);result.sideways_parallax_degrees_at_1km={near:angles[0],far:angles[1]};
assert(probe);let adv=null;for(let j=0;j<55&&!adv;j++){const n=offset(probe,j*1400,.25),cs=gp(n,t),x=cs.find(c=>c.anchor.startsWith('regional')&&c.opacity>.65);if(!x)continue;const w0=v._live.find(o=>o.id===x.id).wind.clone(),ob=v._live.find(o=>o.id===x.id);const lean0=[ob.leanX,ob.leanZ];const b=gp(n,t+40).find(c=>c.id===x.id);if(!b)continue;const aa=V().fromArray(x.xyz).normalize(),bb=V().fromArray(b.xyz).normalize(),disp=bb.sub(aa).multiplyScalar(R);if(disp.length()<2||w0.length()<1)continue;const vob=v._live.find(o=>o.id===x.id);
 adv={time_s:40,travel_m:disp.length(),travel_parallel_cosine:disp.clone().normalize().dot(w0.normalize()),shear_amount_changed:Math.hypot(vob.leanX-lean0[0],vob.leanZ-lean0[1]),physical_extent_delta_m:Math.abs(b.verticalExtent-x.verticalExtent)};}
assert(adv&&adv.travel_parallel_cosine>.99&&adv.shear_amount_changed>0&&adv.physical_extent_delta_m>0,JSON.stringify(adv));result.wind_advection_and_morph=adv;
console.log(JSON.stringify(result,null,2));if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(result,null,2));v.dispose();
