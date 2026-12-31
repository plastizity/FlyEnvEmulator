// Paired game flights at fixed air properties. Change the cloud water only.
// Optional first argument writes a CSV. Compare drag at trim and M 0.18.
import {Flight} from '../flight.js';
import {PROFILES,liftCoefficient,dragCoefficient} from '../profiles.js';
import {airProperties} from '../flight-air.js';
import {Vector3} from '../vendor/three.module.min.js';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
const alt=1700,temp=262,seconds=30;
const dry=airProperties(alt,temp,.94,{temperatureK:temp,humidity:.94,cloudiness:0});
const cloud={...dry,cloudiness:1,rainBand:.75,liquidMmHr:0};
const start=new Vector3(1,0,0),rows=[];
for(const p of Object.values(PROFILES)){
 const wet=new Flight(p.id).reset(start,90,alt,null,cloud),clean=new Flight(p.id).reset(start,90,alt,null,dry);
 const row={model:p.id,protection:wet.icing.cyclic?'cyclic':'thermal',startTAS_kmh:wet.airspeed*3.6,peakIce_pct:0,firstProtection_s:0,cyclesStarted:0};
 for(let i=0;i<seconds*120;i++){
  const active=wet.icing.active;
  wet.step(1/120,{air:cloud});clean.step(1/120,{air:dry});
  if(!active&&wet.icing.active){
   row.cyclesStarted++;
   if(!row.firstProtection_s)row.firstProtection_s=wet.time;
  }
  const ice=wet.icing,q=ice.polar;
  if(ice.level*100>row.peakIce_pct){
   row.peakIce_pct=ice.level*100;
   row.peakTime_s=wet.time;row.maxLiftLoss_pct=100*(1-q.clMax/p.clMax);
   const trimCl=profile=>liftCoefficient(profile,p.trim);
   const trimCd=profile=>dragCoefficient(profile,p.trim,0,false,trimCl(profile),.18);
   row.trimDragRise_pct=100*(trimCd(q)/trimCd(p)-1);
   row.rollCommandLoss_pct=100*(1-ice.roll);
   row.cleanStallEAS_kmh=p.stallKts*1.852;row.peakStallEAS_kmh=q.stallKts*1.852;
  }
  assert(!wet.crashed&&!clean.crashed&&wet.altitude>1200&&wet.altitude<2000);
  assert.equal(clean.icing.level,0);
  assert.equal(clean.throttle,wet.throttle);
 }
 row.finalTAS_cloud_kmh=wet.airspeed*3.6;row.finalTAS_dry_kmh=clean.airspeed*3.6;
 row.deltaTAS_kmh=3.6*(wet.airspeed-clean.airspeed);
 assert(row.cyclesStarted>0&&row.maxLiftLoss_pct>0&&row.trimDragRise_pct>0&&row.peakStallEAS_kmh>row.cleanStallEAS_kmh&&row.deltaTAS_kmh<0,p.id);
 rows.push(row);
}
const keys=Object.keys(rows[0]);
if(process.argv[2])writeFileSync(process.argv[2],[keys,...rows.map(row=>keys.map(k=>typeof row[k]==='number'?+row[k].toFixed(4):row[k]))].map(line=>line.join(',')).join('\n')+'\n');
console.log(rows.length,'fixed-wing pairs, 30 s at 120 Hz, initial altitude 1700 m, air 262 K, no wind, only cloud water changes');
console.table(rows.map(r=>({id:r.model,cycles:r.cyclesStarted,peakPct:r.peakIce_pct.toFixed(1),deltaTAS_kmh:r.deltaTAS_kmh.toFixed(2)})));
