import {WATER_STARTS} from './watershed.js';
// Launch policy has no camera, HUD, flight state or persistence. Normal
// openings draw a fresh position; explicitly addressed routes are reproducible.
export const TERRAIN_SITES=Object.freeze({coast:'原始海岸',dunes:'风积沙海',saltlake:'沙漠盐湖',archipelago:'火山群岛',snowpeaks:'冰川雪峰',alpine:'高山冰斗',fjord:'冰川峡湾',volcano:'火山地形',canyon:'河流峡谷',...WATER_STARTS,redwood:'红杉林'});
const routes=Object.keys(TERRAIN_SITES);
export function readTerrainSite(href){
 try{const id=new URL(href).searchParams.get('terrainSite');return Object.hasOwn(TERRAIN_SITES,id)?id:null;}catch{return null;}
}
export function urlForTerrainSite(href,id){
 try{
  const u=new URL(href);
  if(!['http:','https:','file:'].includes(u.protocol))return null;
  if(id==='random'){u.searchParams.delete('terrainSite');u.searchParams.delete('pickOnce');}
  else if(Object.hasOwn(TERRAIN_SITES,id)){u.searchParams.set('terrainSite',id);u.searchParams.set('pickOnce','1');}
  else return null;
  return u.href;
 }catch{return null;}
}
export function selectDeparture(href,project,rng=Math.random){
 const id=readTerrainSite(href);
 if(id)return Object.freeze({...project(id),randomized:false});
 // One draw, no rejection or reroll. Distinct coordinates even on the
 // same landform. Offset both the observer and the subject in the chart.
 const site=routes[Math.floor(rng()*routes.length)];
 return Object.freeze({...project(site,(rng()-.5)*9,(rng()-.5)*5,(rng()-.5)*42),randomized:true});
}
export const PEAK_RADIUS_M=6000;
// One local height survey at load. The grid spacing is 240 m, with
// finer searches around the leading candidates and along the circular rim.
export function localPeak(start,east,north,radius,height,headingDeg){
 const p=start.clone(),r=PEAK_RADIUS_M,cells=25,step=r/cells,leaders=[];
 function survey(x,y){
  const d=x*x+y*y;
  if(d>r*r+.01)return;
  p.copy(start).multiplyScalar(Math.sqrt(1-d/(radius*radius))).addScaledVector(east,x/radius).addScaledVector(north,y/radius);
  const h=height(p);
  if(leaders.length===5&&h<=leaders[4].h)return;
  let i=0;while(i<leaders.length&&leaders[i].h>=h)i++;
  leaders.splice(i,0,{x,y,h});if(leaders.length>5)leaders.pop();
 }
 for(let i=-cells;i<=cells;i++)for(let j=-cells;j<=cells;j++)survey(i*step,j*step);
 for(let i=0;i<200;i++)survey(r*Math.cos(i*Math.PI/100),r*Math.sin(i*Math.PI/100));
 // A narrow spur may fall between the regular 240 m grid samples. Densify
 // just the departure corridor before refining the five highest candidates.
 if(Number.isFinite(headingDeg)){
  const a=headingDeg*Math.PI/180,s=Math.sin(a),c=Math.cos(a);
  for(let d=60;d<=r;d+=60)for(let wing=-48;wing<=48;wing+=48)
   survey(d*s+wing*c,d*c-wing*s);
 }
 for(let s=step/2;s>=2;s/=3)for(const a of leaders.slice())
  for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)if(i||j)survey(a.x+s*i,a.y+s*j);
 return leaders[0].h;
}
