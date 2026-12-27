// Fictional civilian arcade flight. Coordinates are ECEF metres, local +X
// right, +Y up, -Z forward. M40–60 is a game dial, never a local Mach reading.
// Only this controller owns speed, path and attitude. Presentation and the
// primary camera borrow the resolved state, just as they do for other vehicles.
const R=6371000;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const command=x=>Number.isFinite(x)?clamp(x,-1,1):0;
const approach=(a,b,t)=>a+(b-a)*(1-Math.exp(-t));
export const CRUISER_ID='hypersonic-cruiser';
export const CRUISER_SPEED_RANGE=Object.freeze({min:40,max:60});
export const CRUISER_VIEW_HEIGHTS=Object.freeze({min:12,max:102});
export const CRUISER_ORBIT_BASE=118;
export const CRUISER_GAME=Object.freeze({nominalKmhMin:48960,nominalKmhMax:72000,initialPace:40,initialViewKm:20,paceRamp:8});
export const cruiserGameKmh=pace=>Number.isFinite(pace)?CRUISER_GAME.nominalKmhMin+
 (CRUISER_GAME.nominalKmhMax-CRUISER_GAME.nominalKmhMin)*clamp((pace-40)/20,0,1):NaN;

export function createCruiserView(T,opts={}){
 if(typeof opts.readView!=='function')throw TypeError('Cruiser controller requires a borrowed primary view reader');
 const radial=new T.Vector3(),forward=new T.Vector3(),axis=new T.Vector3(),right=new T.Vector3(),
       center=new T.Vector3(),neg=new T.Vector3(),mat=new T.Matrix4();
 const posePitch=new T.Quaternion(),poseBank=new T.Quaternion(),localX=new T.Vector3(1,0,0),localZ=new T.Vector3(0,0,1);
 const mount={seat:[0,2,-16.3],chase:[0,20,78],look:[0,3,-6],orbitDistance:CRUISER_ORBIT_BASE};
 const display={scenic:true,marine:false,crashed:false,grounded:false,stalled:false,
   pos:center,vel:new T.Vector3(),q:new T.Quaternion(),chaseAttitude:new T.Quaternion(),
   visualPace:40,throttle:0,time:0,bank:0,climbMps:0,speed:0,travelKm:0,
   pitchInput:0,rollInput:0,drive:0,airGlow:0,flightPhase:'巡航'};
 let active=false,playing=false,time=0,pace=40,power=0,height=20,targetHeight=20,
     angle=0,disposed=false,bank=0,pitch=0,yaw=0,travelKm=0;
 function anchor(){
   radial.copy(opts.siteDirection||new T.Vector3(.817,.515,-.257)).normalize();
   forward.set(-radial.z,0,radial.x);if(forward.lengthSq()<1e-10)forward.set(1,0,0);
   forward.normalize();axis.crossVectors(radial,forward).normalize();
 }
 function resolve(){
   center.copy(radial).multiplyScalar(R+height*1000);
   right.crossVectors(forward,radial).normalize();neg.copy(forward).negate();
   mat.makeBasis(right,radial,neg);display.q.setFromRotationMatrix(mat).normalize();
   // Show actual bank on the craft and in first person. Follow only part of
   // the roll in chase view to keep the horizon readable on a narrow phone.
   posePitch.setFromAxisAngle(localX,pitch);
   display.q.multiply(posePitch);
   poseBank.setFromAxisAngle(localZ,-bank*.30);
   display.chaseAttitude.copy(display.q).multiply(poseBank);
   display.q.multiply(poseBank.setFromAxisAngle(localZ,-bank)).normalize();
   display.visualPace=pace;display.throttle=power;display.time=time;
   const speed=display.speed=display.presentationSpeedMps=cruiserGameKmh(pace)/3.6;
   display.climbMps=speed*Math.sin(pitch);
   display.vel.copy(forward).multiplyScalar(speed*Math.cos(pitch)).addScaledVector(radial,display.climbMps);
   display.bank=bank;display.travelKm=travelKm;
   const level=(pace-40)/20;
   display.drive=clamp(.19+.46*power+.35*level,0,1);
   display.airGlow=(1-clamp((height-14)/46,0,1))*(.16+.84*level);
   display.flightPhase=display.climbMps>75?'爬升':display.climbMps< -75?'下降':
      Math.abs(bank)>.14?'盘旋':power-level>.055?'加速':level-power>.055?'减速':height>=80?'近空间巡航':'巡航';
   mount.chase[1]=20+3*level;mount.chase[2]=78+7*level;
   mount.look[0]=bank*3.3;
 }
 // A bounded step keeps turning, levelling and spool-up consistent across
 // different display rates. Heights and control response are game parameters.
 function integrate(dt,input){
   const roll=command(input.roll),vertical=command(input.pitch);
   const delta=Number(!!input.throttleUp)-Number(!!input.throttleDown);
   power=clamp(power+dt*(input.brake?-.88:.4*delta),0,1);
   const targetPace=40+20*power;
   pace=approach(pace,targetPace,dt*(input.brake?3.3:1.65));
   if(Math.abs(pace-targetPace)<.015)pace=targetPace;
   const speed=cruiserGameKmh(pace)/3600;
   bank=approach(bank,roll*.91,dt*3.6);
   yaw=approach(yaw,command(input.yaw),dt*3.1);
   // Stop climbing before the soft ceiling and descend into a level hold.
   // Releasing the stick levels at the altitude reached after easing out.
   const room=vertical>0?102-height:height-12;
   const requested=.31*vertical*clamp(room/5,0,1);
   pitch=approach(pitch,requested,dt*2.9);
   if(Math.abs(pitch)<1e-5)pitch=0;
   const rise=dt*speed*Math.sin(pitch);
   const next=clamp(height+rise,12,102);
   const turn=(Math.sin(bank)*.31+.12*yaw)*(15/speed);
   if(turn)forward.applyAxisAngle(radial,-turn*dt);
   // Transport the tangent frame over the sphere without accumulating drift.
   axis.crossVectors(radial,forward).normalize();
   radial.applyAxisAngle(axis,dt*speed*Math.cos(pitch)/(R/1000+.5*(next+height))).normalize();
   forward.crossVectors(axis,radial).normalize();
   if(next===12||next===102)pitch=0;
   height=next;targetHeight=clamp(height+speed*Math.sin(pitch)/2.9,12,102);
   time+=dt;travelKm+=dt*speed;
   display.pitchInput=approach(display.pitchInput,vertical,dt*6);
   display.rollInput=approach(display.rollInput,roll,dt*6);
 }
 function travel(dt,input={}){
   if(!active||!playing||!Number.isFinite(dt)||dt<=0)return opts.readView();
   dt=Math.min(.12,dt);
   const n=Math.ceil(dt*120);
   for(let i=0;i<n;i++)integrate(dt/n,input);
   resolve();return opts.readView();
 }
 function exit(){if(!active)return false;active=playing=false;return true;}
 const api={get active(){return active;},get playing(){return playing;},get visualTime(){return time;},
   get view(){return opts.readView();},get camera(){return mount;},get displayState(){return display;},get nominalPace(){return pace;},
   get displayAltitudeKm(){return height;},get targetAltitudeKm(){return targetHeight;},get viewMode(){return angle;},
   reset(play=false){
     if(disposed)return false;
     active=true;anchor();pace=CRUISER_GAME.initialPace;height=CRUISER_GAME.initialViewKm;targetHeight=height;
     power=bank=pitch=yaw=time=travelKm=angle=display.pitchInput=display.rollInput=0;
     playing=!!play;resolve();return true;
   },
   setPlaying(value){playing=active&&!!value;return playing;},
   advance:travel,
   setCamera(mode){if(active)angle=Number.isInteger(mode)&&mode>=0&&mode<3?mode:0;},
   exit,
   dispose(){if(disposed)return;exit();disposed=true;}
 };
 anchor();resolve();return api;
}

