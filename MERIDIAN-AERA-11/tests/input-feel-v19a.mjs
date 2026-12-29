// Current civil command curves: node --experimental-vm-modules tests/input-feel-v19a.mjs
// A supplied V19 baseline still requests the strict historical linear-gain
// audit, including original roster, file identity and paired trajectory checks.
// Full paired audit: node --experimental-vm-modules tests/input-feel-v19a.mjs --baseline /path/to/MERIDIAN-V19 [--report review-v19a/input-feel.json]
// Without a baseline, the functional checks still run; the historic asset comparison is marked UNRESOLVED.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir,access} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {Flight} from '../flight.js';
import {PROFILES,KNOT} from '../profiles.js';
import {Vector3} from '../vendor/three.module.min.js';
import {bootEntry} from './entry-dom-fixture.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const opt=k=>{let i=process.argv.indexOf(k);return i<0?null:process.argv[i+1];};
const requestedBase=opt('--baseline');
let base=requestedBase?resolve(requestedBase):resolve(root,'../../v19-base/MERIDIAN-V19');
try{await access(join(base,'flight.js'));}catch(err){assert(!requestedBase,'--baseline must contain the original V19 flight.js');base=null;}
const notes=[];
const R={schema:1,description:'Browser game input feel. No military performance, hardware or real mobile flight validation. Test synthetic inputs/neutral paths at finite sampled states, not the physical truth of a real vehicle.',profiles:{},assets:{},entry:{},civilian:{},notes};
const hash=x=>createHash('sha256').update(x).digest('hex');
const ids=Object.keys(PROFILES),all=new Set(),values=[];
for(const id of ids){
  const p=PROFILES[id],t=p.inputFeel;
  assert(Array.isArray(t)&&t.length===3&&Object.isFrozen(t),id+' frozen three-axis control weights');
  assert(t.every(x=>Number.isFinite(x)&&x>0&&x<=1),id+' weights strictly positive and <= 1');
  values.push(...t);
  assert(!all.has(t.join(',')),id+' duplicates an entire three-axis control tuple');all.add(t.join(','));
  if(p.skinOnly){assert.equal(p.ref,null,id+' decorative profile has no claimed source for game feel');assert.equal(p.referenceCeilingM,null);assert.equal(p.referenceCeilingKind,null);}
}
R.profiles={outcome:'PASS',registeredAirOptions:ids.length,distinctThreeAxisTuples:all.size,scalarCount:values.length,min:Math.min(...values),max:Math.max(...values),
  notes:'Each pitch/roll/yaw tuple is unique; individual scalar values may repeat. These are dimensionless multipliers on normalized player inputs, not angular rates or real aircraft specifications.'};
const guarded=['airflow.js','jet-effects.js','visuals.js','prop-models.js','jet-models.js','stealth-fighters.js','slate-art-form.js','flying-wing.js','swan-art.js','high-pair.js','delta-pair.js','concorde.js','marine-models.js','faceted-ships.js','earthrace.js','lun.js','vehicle-lod.js','vehicle-materials.js','sea-wake.js','marine-physics.js','motion-controls.js','vendor/three.module.min.js'];
let oldFlight,oldProfiles;
if(base){
  oldFlight=(await import(pathToFileURL(join(base,'flight.js')).href)).Flight;
  oldProfiles=(await import(pathToFileURL(join(base,'profiles.js')).href)).PROFILES;
  assert.deepEqual(ids,Object.keys(oldProfiles),'roster order/identity');
  for(const p of Object.values(PROFILES)){
    if(!p.skinOnly&&p.id!=='fighter') continue;
    // Audit immutable table data only; no military-specific trajectory or functional test.
    const old=oldProfiles[p.id];
    for(const [key,value] of Object.entries(old)){
      if(['description','refMetric','inputFeel','referenceCeilingM','referenceCeilingKind'].includes(key))continue;
      assert.deepEqual(p[key],value,p.id+': baseline descriptive/physics value changed: '+key);
    }
    const add=Object.keys(p).filter(k=>!(k in old));
    assert(add.every(k=>['inputFeel','referenceCeilingM','referenceCeilingKind'].includes(k)),p.id+' unexpected metadata');
  }
  const files={};
  for(const f of guarded){
    const before=hash(await readFile(join(base,f))),after=hash(await readFile(join(root,f)));
    assert.equal(after,before,'Unexpected asset change: '+f);files[f]=after;
  }
  R.assets={outcome:'PASS',comparedWith:'original MERIDIAN V19',sameSourceFileCount:guarded.length,sha256:files,
    includes:'Aircraft and marine model sources, model LOD/materials, airflow / jet effects / marine wake, marine dynamics, phone adapter, Three.js.'};
}else R.assets={outcome:'UNRESOLVED',reason:'Original V19 directory not supplied.'};

const historical=['trainer','turboprop','business','airliner','concorde'];
const civil=base?historical:[...historical,'bush','sailplane','aerobat'];
const make=(Ctor,id,metres)=>new Ctor(id).reset(new Vector3(1,0,0),90,metres);
const flat=()=>0,dt=1/120,n=600;
const vector=f=>[...f.pos.toArray(),...f.vel.toArray(),...f.q.toArray(),...f.rates.toArray(),f.throttle,f.enginePower,f.thrustN,f.altitude,f.speed,Number(f.crashed)];
const equal=(a,b,label)=>assert.deepEqual(vector(a),vector(b),label);
const unit=f=>{f.profile=Object.freeze({...f.profile,inputFeel:Object.freeze([1,1,1])});return f;};
const limit=x=>Math.max(-1,Math.min(1,x));
const wrap=(cmd,t)=>({pitch:limit(cmd.pitch)*t[0],roll:limit(cmd.roll)*t[1],yaw:limit(cmd.yaw)*t[2]});
// Replay the civil stick curve independently into a linear controller.
// Full positive pitch travel is also a parameter of the load envelope, so its
// endpoint must stay unchanged for the full trajectory. The low-speed pulses
// below exercise all three gains separately with unit endpoints.
function linear(f,pitch=1){
 f.profile=Object.freeze({...f.profile,inputFeel:Object.freeze([pitch,1,1])});
 f.handling=Object.freeze({...f.handling,curve:1});
 return f;
}
function scaled(cmd,t,curve,pitch=1){
 const axis=(x,g)=>{const u=limit(x);return g*u*(1+(1-curve)*(1-u*u));};
 return {pitch:axis(cmd.pitch,t[0])/pitch,roll:axis(cmd.roll,t[1]),yaw:axis(cmd.yaw,t[2])};
}
function axisPulses(id,h){
 for(const axis of ['pitch','roll','yaw'])for(const sign of [-1,1]){
   const f=make(Flight,id,h),reference=linear(make(Flight,id,h)),unfiltered=linear(make(Flight,id,h));
   // Below trim capture the positive-load remapping is inactive. Keep enough
   // dynamic pressure to observe every axis without provoking separated flow.
   for(const v of [f,reference,unfiltered])v.vel.multiplyScalar(.80*v.profile.stallKts*KNOT/v.indicatedSpeed);
   const c={pitch:0,roll:0,yaw:0,[axis]:sign*.13};
   f.step(dt,c,flat);
   reference.step(dt,scaled(c,f.profile.inputFeel,f.handling.curve),flat);
   unfiltered.step(dt,c,flat);
   equal(f,reference,id+' '+axis+' signed physical gain and curve');
   assert(f.rates.distanceTo(unfiltered.rates)>1e-7,id+' '+axis+' had no measurable effect');
 }
}
const qdistance=(a,b)=>Math.min(Math.hypot(...a.q.toArray().map((x,i)=>x-b.q.toArray()[i])),Math.hypot(...a.q.toArray().map((x,i)=>x+b.q.toArray()[i])));
const metric=(a,b)=>({posM:a.pos.distanceTo(b.pos),velMS:a.vel.distanceTo(b.vel),quaternionComponentDistance:qdistance(a,b)});
const qs=Object.create(null);
for(const id of civil){
  const metres=id==='trainer'?1800:PROFILES[id].spawnAltitude;
  const n1=make(Flight,id,metres),n2=unit(make(Flight,id,metres));
  const user=make(Flight,id,metres),raw=unit(make(Flight,id,metres)),t=PROFILES[id].inputFeel;
  const handScaled=base?unit(make(Flight,id,metres)):linear(make(Flight,id,metres),t[0]);
  if(!base)axisPulses(id,metres);
  const noActOld=base?make(oldFlight,id,metres):null,oldScaled=base?make(oldFlight,id,metres):null;
  let maxQ=0;
  for(let i=0;i<n;i++){
    n1.step(dt,{},flat);n2.step(dt,{pitch:0,roll:0,yaw:0},flat);
    equal(n1,n2,id+' isolated game gain changed passive dynamics at step '+i);
    if(noActOld){noActOld.step(dt,{},flat);equal(n1,noActOld,id+' V19 neutral low-altitude trainer / other civic sample');}
    // Pulse each axis separately, mix and reverse sign. Include one above-range input to check pre-clamp.
    // Modern half travel gives an exact binary fraction for the positive
    // pitch endpoint. Preserve the historical 0.44 pulse for paired replay.
    const c=i<90?{pitch:base?.44:.5,roll:0,yaw:0}:i<180?{pitch:0,roll:-.53,yaw:0}:i<270?{pitch:0,roll:0,yaw:.5}:i<390?{pitch:-.33,roll:.41,yaw:-.37}:i<410?{pitch:0,roll:2,yaw:0}:{pitch:0,roll:0,yaw:0};
    const reference=base?wrap(c,t):scaled(c,t,user.handling.curve,t[0]);
    user.step(dt,c,flat);handScaled.step(dt,reference,flat);raw.step(dt,c,flat);
    equal(user,handScaled,id+' actual commands do not equal softening before solver');
    if(oldScaled){oldScaled.step(dt,wrap(c,t),flat);equal(user,oldScaled,id+' hand-scaled V19 replay diverged');}
    maxQ=Math.max(maxQ,qdistance(user,raw));
  }
  assert(maxQ>.002,id+' input gains had no measurable effect on the civilian game attitude');
  assert(user.pos.distanceTo(raw.pos)>.03,id+' gains had no measurable civilian game trajectory effect');
  assert(!user.crashed&&!handScaled.crashed&&vector(user).every(Number.isFinite));
  qs[id]={heightMSLAtStart:metres,steps:n,identicalPassiveWhenGainsReplacedWith1:true,
    versusSameVersionWithHandScaledCommands:'identical at every sample',
    versusLegacyNeutralAndHandScaledV19:base?'identical at every sample':'baseline unavailable',rawVsFilteredAtEnd:metric(user,raw)};
}
// At high altitude the trainer's independent engine correction may change V19→V19a neutral
// flight. Isolate input feel within each V19a state instead of hiding the separate change.
{
 const h=5200,a=make(Flight,'trainer',h),b=unit(make(Flight,'trainer',h)),old=base?make(oldFlight,'trainer',h):null;
 for(let i=0;i<n;i++){a.step(dt,{},flat);b.step(dt,{},flat);equal(a,b,'high-altitude trainer neutral input feel isolation');if(old)old.step(dt,{},flat);}
 qs.trainerHighAltitudeIsolation={initialAltitudeM:h,gainEffect:'identical at every sample',effectOfOtherV19aChangesVsV19:old?metric(a,old):null};
}
R.civilian={outcome:'PASS',testStepSeconds:dt,profiles:qs,commandPath:base?'historical linear gain':'civil stick curves, signed unit-endpoint pulses and protected pitch travel',
  scope:'Only listed civil profiles were flown. No skin-specific flight or performance validation.'};

// Through the actual game entry and HUD: native shared controller, mocked secure browser, RAF and sensor EVs.
const {sim,hudRoot,trigger,frame}=await bootEntry();
assert.equal(sim.aircraftId,'business');sim.changeAircraft('trainer');
window.isSecureContext=true;window.DeviceOrientationEvent=class{};
window.screen={orientation:{angle:90,type:'landscape-primary'}};window.innerHeight=400;window.innerWidth=840;
let ms=0;sim.motion.now=()=>ms;
const sensor=(beta=0,gamma=0)=>{ms+=1000/60;window.dispatchEvent({type:'deviceorientation',beta,gamma,alpha:0});frame();};
const hold=(b,g,n)=>{for(let i=0;i<n;i++)sensor(b,g);};
const up=code=>window.dispatchEvent({type:'keyup',code,key:code,target:window,preventDefault(){}});
hudRoot.querySelector('[data-motcmd="enable"]').dispatchEvent({type:'click',isTrusted:true,bubbles:true});
await Promise.resolve();assert.equal(sim.motion.status().enabled,true);
hold(0,0,10);assert.equal(sim.motion.status().state,'active');
hudRoot.querySelector('[data-do="start"]').click();hold(11,-13,22);
const motion=sim.controls();
assert(motion.pitch>.27 && motion.roll>.24,'real main input packet receives verified sensor command signs');
sim.setJoystick(.7,-.4,true);sensor(11,-13);
assert.equal(sim.controls().pitch,.7);assert.equal(sim.controls().roll,-.4);
sim.setJoystick(0,0,true);sensor(11,-13);assert.equal(sim.controls().pitch,0);assert.equal(sim.controls().roll,0);
sim.setJoystick(.7,-.4,true);trigger('ArrowUp');assert.equal(sim.controls().pitch,1);assert.equal(sim.controls().roll,-.4);
trigger('ArrowDown');assert.equal(sim.controls().pitch,0,'opposed keyboard keys must override touch');
up('ArrowUp');up('ArrowDown');sim.setJoystick(0,0,false);hold(11,-13,20);
trigger('ArrowLeft');assert.equal(sim.controls().roll,-1);assert(sim.controls().pitch>.2,'other axis still controlled by sensor');
up('ArrowLeft');hudRoot.querySelector('[data-motcmd="disable"]').dispatchEvent({type:'click',isTrusted:true,bubbles:true});
sensor(11,-13);assert.equal(sim.controls().pitch,0);assert.equal(sim.controls().roll,0);assert.equal(sim.motion.status().enabled,false);
R.entry={outcome:'PASS',path:'Real main.js controls -> civil game input; real HUD & DeviceOrientationEvent adapter, simulated DOM/sensors/RAF.',
  positiveSensorInput:{pitch:motion.pitch,roll:motion.roll},order:'keys have priority per axis, then held joystick (including center), then fresh tilt; disabling tilt neutralizes both axes.'};
notes.push('Geometry/effect hashes prove asset byte identity, not visual quality or frame rate. No physical iOS/Android hardware was available to this test. The game profile tuples are arbitrary input tuning.');
notes.push('Input gain cannot change neutral dynamics in isolation. Independent high-altitude trainer propulsion tuning can change a neutral V19-vs-V19a path; it is deliberately not attributed to player sensitivity.');
const report=opt('--report');if(report){await mkdir(dirname(report),{recursive:true});await writeFile(report,JSON.stringify(R,null,2)+'\n');}
console.log(JSON.stringify({profiles:R.profiles,hashes:R.assets.sameSourceFileCount??null,civilianSampleCount:civil.length,civilianStepCountPerCase:n,entry:R.entry,trainerHigh:qs.trainerHighAltitudeIsolation},null,2));
