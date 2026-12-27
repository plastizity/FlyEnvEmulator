// Still-air deterministic replay against a recoverable V19b. No military aircraft are flown.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
const [base,src,out]=process.argv.slice(2).map(x=>path.resolve(x));
const imp=(p,n)=>import(pathToFileURL(path.join(p,n)).href);
const {Flight:F0}=await imp(base,'flight.js'),{Flight:F1}=await imp(src,'flight.js'),{Vector3}=await imp(src,'vendor/three.module.min.js');
const protectedFiles=['prop-models.js','jet-models.js','stealth-fighters.js','slate-art-form.js','flying-wing.js','swan-art.js','high-pair.js','delta-pair.js','concorde.js','marine-models.js','faceted-ships.js','earthrace.js','lun.js','vehicle-materials.js','vehicle-lod.js','airflow.js','jet-effects.js','motion-controls.js','flight.js','profiles.js','vendor/three.module.min.js'];
const hashes={};for(const f of protectedFiles){const a=fs.readFileSync(path.join(base,f)),b=fs.readFileSync(path.join(src,f));assert(a.equals(b),'protected source changed: '+f);hashes[f]=createHash('sha256').update(a).digest('hex');}
const snapshot=f=>[...f.pos.toArray(),...f.q.toArray(),...f.vel.toArray(),...f.rates.toArray(),f.altitude,f.thrustN,f.speed,f.pitchAngle,f.bank,f.throttle,f.stalled,f.crashed];
// Marine's environment sampling changed in the previously requested sea coupling, hence it
// is NOT reported as an identical file. Visuals includes the upgraded cloud draw path.
const mixed={};for (const f of ['visuals.js','marine-physics.js','main.js']) {
 const before=fs.readFileSync(path.join(base,f)),after=fs.readFileSync(path.join(src,f));
 mixed[f]={identical:before.equals(after),baselineSha256:createHash('sha256').update(before).digest('hex'),currentSha256:createHash('sha256').update(after).digest('hex')};
}
const totals={};for(const id of ['trainer','turboprop','business','airliner','concorde']){
 const a=new F0(id),b=new F1(id),up=new Vector3(1,0,0),h=b.profile.spawnAltitude;a.reset(up,92,h);b.reset(up,92,h);let samples=0;
 for(let i=0;i<1080;i++){const c=i<260?{}:i<380?{roll:.33,pitch:.07}:i<530?{pitch:.22,yaw:.06}:i<630?{roll:-.35,pitch:-.18}:{};a.step(1/120,c,()=>0);b.step(1/120,c,()=>0);assert.deepEqual(snapshot(a),snapshot(b),id+' at '+i);assert(!b.crashed);samples++;}
 totals[id]=samples;
}
fs.writeFileSync(out,JSON.stringify({outcome:'PASS',comparedTo:'original V19b',nProtectedSame:protectedFiles.length,sha256:hashes,integrationFilesReportedSeparately:mixed,stepSec:1/120,samples:totals,scope:'Civilian only; positions, velocities, orientations, rates, throttle, thrust, altitude, stall and crash identical at every still-air step for paired neutral and active input. Atmospheric changes may alter intentional wind/visual conditions. Not game-FPS or hardware proof.'},null,2)); console.log('PASS',protectedFiles.length,'protected; same still-air 5 x 1080 civilian steps');
