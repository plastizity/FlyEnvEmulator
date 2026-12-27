import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MotionControls } from '../motion-controls.js';

// Physical hardware is deliberately not claimed here. This checks the game input contract by
// delivering controlled sensor events through mock browser APIs, not by writing rotation state.
class Target {
  constructor(){this.events=new Map();}
  addEventListener(k,fn){if(!this.events.has(k))this.events.set(k,new Set());this.events.get(k).add(fn);}
  removeEventListener(k,fn){this.events.get(k)?.delete(fn);}
  fire(k,e={}){for(const fn of this.events.get(k)||[])fn(e);}
  count(k){return this.events.get(k)?.size||0;}
}
const user={type:'click',isTrusted:true};
function rig(opts={}){
  let t=10000, calls=0;
  const w=new Target(), doc=new Target(), screen=new Target();
  screen.angle=opts.angle ?? 90; screen.type=opts.type ?? 'landscape-primary';
  w.screen={orientation:screen}; w.innerWidth=850; w.innerHeight=400; w.document=doc;
  w.navigator={userActivation:{isActive:true}}; w.isSecureContext=opts.secure ?? true;
  if(opts.api!==false) {
    w.DeviceOrientationEvent=class {};
    if('permission' in opts) w.DeviceOrientationEvent.requestPermission=()=>{
      calls++; return typeof opts.permission==='function'?opts.permission():Promise.resolve(opts.permission);
    };
  }
  const m=new MotionControls({window:w,document:doc,now:()=>t});
  const advance=ms=>{t+=ms;};
  const pulse=(beta=0,gamma=0,alpha=0,ms=16)=>{advance(ms);w.fire('deviceorientation',{beta,gamma,alpha});return m.read(ms/1000);};
  const hold=(beta=0,gamma=0,n=64,ms=16)=>{let v;for(let i=0;i<n;i++)v=pulse(beta,gamma,(i*21)%360,ms);return {...v};};
  const arm=async(beta=0,gamma=0)=>{assert.equal(await m.enableFromGesture(user),true); hold(beta,gamma,12);assert.equal(m.status().state,'active');};
  return {w,doc,screen,m,arm,hold,pulse,advance,get calls(){return calls;}};
}
const zero=(v)=>assert.deepEqual({...v},{pitch:0,roll:0});
const near=(a,b,tol=1e-4)=>assert.ok(Math.abs(a-b)<tol,`${a} not within ${tol} of ${b}`);

test('no permission, sensor listener or command before a real gesture; permission starts synchronously',async()=>{
  let resolve; const h=rig({permission:()=>new Promise(r=>resolve=r)});
  assert.equal(h.m.status().state,'off');zero(h.m.read(.016));assert.equal(h.m.recenter(),false);
  assert.equal(h.calls,0);assert.equal(h.w.count('deviceorientation'),0);
  for(const bad of [undefined,{type:'click',isTrusted:false},{type:'load',isTrusted:true}]){
    assert.equal(await h.m.enableFromGesture(bad),false);assert.equal(h.calls,0);
  }
  h.w.navigator.userActivation.isActive=false;assert.equal(await h.m.enableFromGesture(user),false);
  h.w.navigator.userActivation.isActive=true;
  const p=h.m.enableFromGesture(user);assert.equal(h.calls,1);assert.equal(h.m.status().state,'requesting');
  assert.equal(h.w.count('deviceorientation'),0); resolve('granted');assert.equal(await p,true);
  assert.equal(h.w.count('deviceorientation'),1); assert.equal(h.m.recenter(),false);zero(h.m.read(.016));
  await h.m.enableFromGesture(user);assert.equal(h.calls,1); assert.equal(h.w.count('deviceorientation'),1);
});

test('denial, browser rejection, unsupported hardware and HTTP are neutral; no second sensors requested',async()=>{
  for(const [options,state] of [
    [{permission:'denied'},'denied'],
    [{permission:()=>{const e=new Error('Not allowed');e.name='NotAllowedError';throw e;}},'denied'],
    [{permission:()=>{throw new Error('policy');}},'blocked'],
    [{api:false},'unsupported'],[{secure:false,permission:'granted'},'insecure']
  ]){const h=rig(options);assert.equal(await h.m.enableFromGesture(user),false);assert.equal(h.m.status().state,state);
    zero(h.m.read(.03));assert.equal(h.w.count('deviceorientation'),0);
    if(state==='insecure'||state==='unsupported')assert.equal(h.calls,0);
  }
  const h=rig();h.w.DeviceMotionEvent={requestPermission:()=>{throw new Error('unneeded sensor');}};
  await h.arm();assert.equal(h.w.count('devicemotion'),0);
  const m=new MotionControls({window:null});zero(m.read(.02));assert.equal(m.recenter(),false);m.dispose();
});

test('no delivery / null sensors do not center; late valid data does recover',async()=>{
  const h=rig();await h.m.enableFromGesture(user);
  for(let i=0;i<20;i++){h.pulse(null,NaN,0,100);h.pulse(Infinity,1,0,100);}
  assert.equal(h.m.status().state,'nodata');zero(h.m.read(.02));
  h.hold();assert.equal(h.m.status().state,'active');
});

for(const [name,ang,sign] of [['landscape-primary',90,1],['landscape-secondary',270,-1]]){
  test(`${name}: right edge down rolls positive; raising far edge pitches positive; yaw independent`,async()=>{
    const h=rig({angle:ang,type:name});await h.arm();
    const r=h.hold(15*sign,0); assert.ok(r.roll>.47&&r.roll<.51);near(r.pitch,0);
    const p=h.hold(0,-15*sign);assert.ok(p.pitch>.47&&p.pitch<.51);near(p.roll,0);
    const l=h.hold(-15*sign,0);assert.ok(l.roll<-.47);near(l.pitch,0);
    const q=h.hold(0,15*sign);assert.ok(q.pitch<-.47);near(q.roll,0);
    assert.ok(h.m.calibrated);
  });
}

test('legacy orientation, native-landscape angle 0, and unknown orientation handling',async()=>{
  const h=rig();h.w.screen={};h.w.orientation=-90;await h.arm();
  assert.ok(h.hold(-14,0).roll>.4);
  const wide=rig({angle:0,type:'landscape-primary'});await wide.arm();assert.ok(wide.hold(0,14).roll>.4);
  assert.ok(wide.hold(14,0).pitch>.4);
  const noaxes=rig();noaxes.w.screen={};delete noaxes.w.orientation;await noaxes.m.enableFromGesture(user);
  noaxes.hold(20,0);assert.equal(noaxes.m.status().state,'axes');zero(noaxes.m.read(.02));
});

test('calibrated nonlevel grip, noise rejection, clamp, smoothing and sensitivity',async()=>{
  const h=rig();await h.arm(0,-35);zero(h.m.read(.016));
  for(let i=0;i<50;i++)zero(h.pulse(i%2?1:-1,-35));
  const half=h.hold(0,-50);assert.ok(half.pitch>.47&&half.pitch<.51);near(half.roll,0);
  assert.equal(h.m.setSensitivity(99),2);const high=h.hold(0,-50);assert.ok(high.pitch>.94);
  assert.equal(h.m.setSensitivity(-4),.5);assert.equal(h.m.setSensitivity(''),.5);
  const low=h.hold(0,-50);assert.ok(low.pitch>.23&&low.pitch<.26);
  h.m.setSensitivity(1);const sat=h.hold(0,-80,100);near(sat.pitch,1);
  h.hold(0,-35);const first={...h.pulse(0,-75)};assert.ok(first.pitch>0&&first.pitch<.15);
  assert.equal(h.m.recenter(),true);zero(h.m.read(.016));
  h.hold(0,-75);assert.equal(h.m.recenter(),true);zero(h.hold(0,-75));
});

test('quiet calibration can use one stationary event; data gap neutralizes and preserves same-session grip',async()=>{
  const h=rig();await h.m.enableFromGesture(user);
  h.pulse(0,0);h.advance(120);assert.equal(h.m.status().state,'active');
  h.hold(17,0);h.advance(4500);zero(h.m.read(.016));assert.equal(h.m.status().state,'stale');
  assert.equal(h.m.recenter(),false);
  const first={...h.pulse(17,0)};assert.ok(first.roll>0&&first.roll<.2);
  const resume=h.hold(17,0);assert.ok(resume.roll>.5);
});

test('touch takeover gates immediately, motion returns smoothed; listeners are removed on disable',async()=>{
  const h=rig();await h.arm();assert.ok(h.hold(20,0).roll>.6);zero(h.m.read(.016,false));
  assert.ok(h.m.read(.016,true).roll<.2);h.m.disable();h.hold(-20,0);zero(h.m.read(.016));
  assert.equal(h.m.status().state,'off');assert.equal(h.w.count('deviceorientation'),0);
  assert.equal(h.screen.count('change'),0);assert.equal(h.doc.count('visibilitychange'),0);
  await h.arm();h.m.dispose();assert.equal(await h.m.enableFromGesture(user),false);
});

test('portrait, screen rotation, hidden/visible, BFCache and blur/focus flush old grip & commands',async()=>{
  const h=rig();await h.arm();assert.ok(h.hold(20,0).roll>.6);
  h.screen.type='portrait-primary';h.screen.angle=0;h.screen.fire('change');
  assert.equal(h.m.status().state,'portrait');zero(h.m.read(.016));assert.equal(h.m.recenter(),false);
  h.screen.type='landscape-secondary';h.screen.angle=270;h.screen.fire('change');
  h.hold(-15,0,24);zero(h.m.read(.016));assert.ok(h.hold(-30,0).roll>.4);
  for(const [target,off,on] of [[h.w,'blur','focus'],[h.w,'pagehide','pageshow']]){
    target.fire(off);h.hold(15,0);assert.equal(h.m.status().state,'paused');zero(h.m.read(.016));
    target.fire(on);assert.equal(h.m.status().state,'waiting');h.hold(15,0,24);zero(h.m.read(.016));
  }
  h.doc.hidden=true;h.doc.fire('visibilitychange');zero(h.m.read(.02));assert.equal(h.m.status().state,'paused');
  h.doc.hidden=false;h.doc.fire('visibilitychange');h.hold(-20,0,24);zero(h.m.read(.016));
});

test('pending permission cannot re-enable sensors following disable or disposal',async()=>{
  let done;const h=rig({permission:()=>new Promise(r=>done=r)});
  const promise=h.m.enableFromGesture(user);h.m.disable();done('granted');
  assert.equal(await promise,false);assert.equal(h.m.status().state,'off');assert.equal(h.w.count('deviceorientation'),0);
});

test('right-angle postures and angle-boundary representations do not emit NaN/leak old commands',async()=>{
  const h=rig();await h.arm();
  for(let b=-180;b<=180;b+=18)for(let g=-90;g<=90;g+=15){
    const v=h.pulse(b,g);for(const x of [v.roll,v.pitch])assert.ok(Number.isFinite(x)&&Math.abs(x)<=1);
  }
  // A sideways grip that gives no usable roll reference must not leave the previous command active.
  h.hold(90,0,100);assert.equal(h.m.recenter(),false);zero(h.m.read(.016));
  h.hold(0,0,40);assert.equal(h.m.recenter(),true);zero(h.m.read(.016));
});

test('stationary neutral stream interruption falls back; next event keeps same grip',async()=>{const h=rig({permission:'granted'});await h.arm();h.advance(8000);zero(h.m.read(.016));assert.equal(h.m.status().state,'stale');assert.equal(h.m.status().hasFreshData,false);assert.equal(h.m.status().diagnostics.sensorData,'数据已中断');assert.equal(h.m.status().permissionState,'granted');h.pulse(0,0);assert.equal(h.m.status().state,'active');});
test('continuous invalid samples cannot retain non-neutral roll or mislabel fresh data',async()=>{const h=rig({permission:'granted'});await h.arm();assert.ok(h.hold(20).roll>.6);for(let i=0;i<50;i++)h.pulse(null,NaN,0,100);zero(h.m.read(.016));assert.equal(h.m.status().state,'stale');assert.equal(h.m.status().hasFreshData,false);});
test('permission granted does not imply sensor availability; retry no duplicate listener or permission',async()=>{const h=rig({permission:'granted'});await h.m.enableFromGesture(user);h.advance(3000);assert.equal(h.m.status().state,'nodata');assert.equal(h.m.status().retryable,true);assert.equal(h.m.status().permissionState,'granted');assert.equal(h.m.status().hasFreshData,false);assert.equal(await h.m.enableFromGesture(user),true);assert.equal(h.calls,1);assert.equal(h.w.count('deviceorientation'),1);h.hold();assert.equal(h.m.status().active,true);assert.equal(h.m.status().hasFreshData,true);});
test('manual calibration reset on gameplay resume neutralizes existing command',async()=>{const h=rig();await h.arm();assert.ok(h.hold(20).roll>.6);h.m.resetCalibration();zero(h.m.read(.016));h.hold(20);zero(h.m.read(.016));assert.ok(h.hold(35).roll>.4);});
test('portrait readings are diagnostic only; cannot calibrate until landscape',async()=>{const h=rig({angle:0,type:'portrait-primary'});await h.m.enableFromGesture(user);h.hold(0,0,24);assert.equal(h.m.status().hasFreshData,true);assert.equal(h.m.status().canCalibrate,false);assert.equal(h.m.status().state,'portrait');zero(h.m.read(.016));assert.equal(h.m.recenter(),false);h.screen.angle=90;h.screen.type='landscape-primary';h.screen.fire('change');h.hold();assert.equal(h.m.status().state,'active');assert.equal(h.m.status().canCalibrate,true);});
