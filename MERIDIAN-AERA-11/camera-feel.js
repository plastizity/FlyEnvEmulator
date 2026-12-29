// Presentation only. Inputs are current generic game display state; the module never
// reads model geometry, changes a vehicle, or feeds controls back into a solver.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const finite=(v,f)=>Number.isFinite(v)?v:f;
const unit=v=>clamp(finite(v,.5),0,1);
const mix=(a,b,t)=>a+(b-a)*t;
// Ease marine tracking through the clearance limit. This rounded maximum
// keeps both straight segments exact outside an 80 cm band on each side.
function marineFloor(value,floor){
  const band=.8,blend=Math.max(0,band-Math.abs(value-floor));
  return Math.max(value,floor)+blend*blend/(4*band);
}
const defaultOrbit=base=>clamp(finite(base,60),6,15000000);
const ORBIT_MAX=30000000;
function rangeValue(z,lo,mid,hi){
  z=unit(z);
  return z<=.5?mid*Math.pow(lo/mid,1-2*z):mid*Math.pow(hi/mid,2*z-1);
}
function rangePosition(v,lo,mid,hi){
  v=clamp(finite(v,mid),lo,hi);
  return v<=mid?.5*(1-Math.log(v/mid)/Math.log(lo/mid)):.5*(1+Math.log(v/mid)/Math.log(hi/mid));
}
const orbitMin=base=>Math.min(defaultOrbit(base)*.90,Math.max(5,defaultOrbit(base)*.60));
export function orbitDistance(z,base){
  base=defaultOrbit(base);
  return rangeValue(z,orbitMin(base),base,ORBIT_MAX);
}
export function orbitZoom(distance,base){
  base=defaultOrbit(base);
  return unit(rangePosition(distance,orbitMin(base),base,ORBIT_MAX));
}
export function followDistanceScale(z){return rangeValue(z,.75,1,2.8);}
export function cockpitFov(z){z=unit(z);return z<.5?mix(38,65,z*2):mix(65,88,z*2-1);}
// WheelEvent.deltaMode is pixels, lines, or pages. Normalize without relying on
// screen size; never affect game throttle or input.
export function wheelPixels(delta,deltaMode=0){
  if(!Number.isFinite(delta))return 0;
  return clamp(delta*(deltaMode===1?16:deltaMode===2?440:1),-1200,1200);
}
export class CameraFeel {
  constructor(){
    // Separate memory prevents switching to orbit from changing cockpit zoom.
    this.targets=[.5,.5,.5];
    this.rendered=[.5,.5,.5];
    this.lastMode=-1;
    this.speedCue=0;this.accelCue=0;this.lastSpeed=null;this.lastSimTime=null;
    this.followScale=1;this.orbitDistance=60;this.fov=65;
  }
  zoom(mode){return this.targets[mode]??.5;}
  setZoom(mode,value){
    if(!Number.isInteger(mode)||mode<0||mode>2||!Number.isFinite(value))return false;
    this.targets[mode]=unit(value);return true;
  }
  wheel(mode,event,base){
    const dy=wheelPixels(event?.deltaY,event?.deltaMode);
    if(!dy)return false;
    const old=this.zoom(mode);
    // Preserve the familiar exponential distance change of the old orbit wheel
    // including the planet-scale far end. Slider shares the exact inverse map.
    if(mode===2)return this.setZoom(mode,orbitZoom(orbitDistance(old,base)*Math.exp(dy*.0015),base));
    return this.setZoom(mode,old+dy*.00065);
  }
  resetMotion(){
    this.lastMode=-1;this.speedCue=0;this.accelCue=0;this.lastSpeed=null;this.lastSimTime=null;
    for(let i=0;i<3;i++)this.rendered[i]=this.targets[i];
  }
  update(mode,base,dt,speed,simTime,running,marine,mobile,reducedMotion){
    mode=Number.isInteger(mode)&&mode>=0&&mode<=2?mode:0;
    dt=clamp(finite(dt,0),0,.15);
    speed=clamp(finite(speed,0),0,1e6);
    const changed=this.lastMode!==mode;
    this.lastMode=mode;
    const k=1-Math.exp(-dt/.105);
    const zoom=this.rendered[mode]=changed?this.targets[mode]:mix(this.rendered[mode],this.targets[mode],k);
    // Never manufacture motion in world space. Actual world translation drives
    // optical flow; this subtle, low-pass lens/dolly response conveys speed
    // only in the close views. No forced shake, no fake scenery, no blur.
    if(running){
      const reference=marine?13:140;
      const target=speed/(speed+reference);
      const elapsed=Number.isFinite(simTime)&&Number.isFinite(this.lastSimTime)?simTime-this.lastSimTime:0;
      const accel=Number.isFinite(this.lastSpeed)&&elapsed>1e-4&&elapsed<15?clamp((speed-this.lastSpeed)/elapsed,-15,15):0;
      this.speedCue=mix(this.speedCue,target,1-Math.exp(-dt/.65));
      this.accelCue=mix(this.accelCue,accel/(marine?5:9),1-Math.exp(-dt/.32));
      this.accelCue=clamp(this.accelCue,-1,1);
      this.lastSpeed=speed;this.lastSimTime=simTime;
    }else{
      // Freeze perceptual state while paused; avoid an acceleration pulse on restart.
      this.lastSpeed=null;this.lastSimTime=null;this.accelCue=mix(this.accelCue,0,1-Math.exp(-dt/.2));
    }
    const strength=reducedMotion?0:mobile?.40:1;
    const lens=strength*(5.2*this.speedCue+1.4*this.accelCue);
    this.fov=mode===2?65:mode===1?clamp(cockpitFov(zoom)+lens,36,94):clamp(65+lens,61,72);
    this.followScale=followDistanceScale(mode===0?zoom:this.targets[0])*(1+strength*(.035*this.speedCue+.045*this.accelCue));
    this.orbitDistance=orbitDistance(mode===2?zoom:this.targets[2],base);
    return this;
  }
}


// One camera rig for every selectable vehicle. Only the seat, framing anchors
// and default orbit radius come from the asset. Positions are in metres;
// body axes are +X right, +Y up, -Z forward.
export class VehicleCameraRig {
  constructor(T,camera,elevation=null,oceanDepth=null){
    this.camera=camera;this.R=6371000;this.elevation=elevation;this.oceanDepth=oceanDepth;
    this.X=new T.Vector3(1,0,0);this.Y=new T.Vector3(0,1,0);
    this._dir=new T.Vector3();this._camWorld=new T.Vector3();this._north=new T.Vector3();this._east=this.X.clone();
    this._up=this.Y.clone();this._upLook=this.Y.clone();this._look=new T.Vector3();this._m=new T.Matrix4();
    this._sight=new T.Quaternion();this.viewQ=new T.Quaternion();this.chaseQ=new T.Quaternion();this.lastMode=-1;this.lastMount=null;this.lastShot=null;this._trackAft=new T.Vector3();this._heave=0;
    this.view={position:this._camWorld,target:this._look,up:this._upLook,fov:camera.fov};
  }
  update(flight,origin,dt,mode,orbit,mount,reset=false){
    const pos=flight.pos,q=flight.q,camera=this.camera;
    const shot=mode===0?orbit.cinema??null:null;
    const change=reset||mode!==this.lastMode||mount!==this.lastMount||shot!==this.lastShot;
    this.lastShot=shot;
    this.lastMode=mode;this.lastMount=mount;
    const elapsed=clamp(Number.isFinite(dt)?dt:0,0,.15);
    const U=this._up.copy(pos).normalize(),C=this._camWorld,look=this._look,upLook=this._upLook;
    if(mode===1){
      C.fromArray(mount.seat).applyQuaternion(q).add(pos);
      // The piloting sightline can look down through an observation
      // bubble or over a bow. Keep the eye on the physical seat and
      // retain the full attitude of the craft, including heel and trim.
      this.viewQ.copy(q);
      if(mount.sightPitch)this.viewQ.multiply(this._sight.setFromAxisAngle(this.X,mount.sightPitch));
      camera.quaternion.copy(this.viewQ);
    } else if(mode===2){
      // Orbit with geodetic north rather than the airframe: even an inverted
      // aeroplane will not rotate the observer's horizon.
      const north=this._north.copy(this.Y).addScaledVector(U,-U.y);
      if(north.lengthSq()<1.e-8)north.crossVectors(U,this._east);
      if(north.lengthSq()<1.e-12)north.copy(this.X);
      north.normalize();
      const east=this._east.crossVectors(north,U).normalize();
      const az=Number.isFinite(orbit.azimuth)?orbit.azimuth:0,
        dist=clamp(Number.isFinite(orbit.distance)?orbit.distance:mount.orbitDistance,5,6.e7);
      const agl=Number.isFinite(flight.agl)?flight.agl:Math.max(0,pos.length()-this.R);
      const minE=-Math.asin(clamp((agl-2)/dist,0,1));
      const el=clamp(Number.isFinite(orbit.elevation)?orbit.elevation:.27,Math.max(-1.535,minE),1.552);
      C.copy(pos).addScaledVector(north,dist*Math.cos(el)*Math.cos(az))
        .addScaledVector(east,dist*Math.cos(el)*Math.sin(az)).addScaledVector(U,dist*Math.sin(el));
      const u=clamp((Math.log10(dist)-6.0)/1.17,0,1);
      look.copy(pos).multiplyScalar(1-u*u*(3-2*u));
      // Only use exact radial up near the aircraft. At planet view geodetic
      // north is an intuitive stable up and the target can be the planet centre.
      upLook.copy(U).lerp(north,u*.78).normalize();
      this._boundCamera(flight,C);
      this._lookQ(C,look,upLook,north);
    } else if(shot){
      // Stabilised tracking. Allow the hull or airframe to pitch and bank
      // independently of the observer.
      const marine=!!flight.marine,sub=marine&&flight.profile?.kind==='submersible';
      if(change)this.chaseQ.copy(q);
      else if(elapsed>0)this.chaseQ.slerp(q,1-Math.exp(-elapsed/(marine ? .53 : .32)));
      const aft=this._north.set(0,0,1).applyQuaternion(this.chaseQ);
      aft.addScaledVector(U,-aft.dot(U));
      if(aft.lengthSq()<1.e-6)aft.crossVectors(this._east.copy(this.X).applyQuaternion(this.chaseQ),U);
      aft.normalize();
      // Near a vertical climb the projected heading can reverse in a
      // single frame. Parallel-transport the last bearing and limit a pan
      // around local up to avoid a 180-degree jump at the top of a loop.
      const heading=this._trackAft;
      if(!change){
        heading.addScaledVector(U,-heading.dot(U));
        if(heading.lengthSq()>1.e-6){
          heading.normalize();
          const angle=Math.atan2(this._east.crossVectors(heading,aft).dot(U),heading.dot(aft));
          const turn=(marine ? .95 : 2.15)*elapsed;
          aft.copy(heading).applyAxisAngle(U,clamp(angle,-turn,turn));
        }
      }
      heading.copy(aft);
      const right=this._east.crossVectors(U,aft).normalize();
      const span=finite(flight.profile?.span,mount.orbitDistance*.6);
      const length=finite(flight.profile?.length,span),size=Math.max(length,span);
      const az=shot.azimuth,el=shot.elevation;
      // Fit a similar fraction of the frame on phones and wide displays.
      const halfWidth=Math.tan(camera.fov*Math.PI/360)*Math.min(2.2,Math.max(.35,camera.aspect));
      // High wheelhouses and tall masts need extra headroom. A mount
      // override preserves the original distance and aim of low hulls.
      const fit=marine?Math.max(1.27+.27*span/size,.79/halfWidth,finite(mount.filmDistance,0)):Math.max(1.49,.94/halfWidth);
      const d=size*followDistanceScale(shot.zoom)*fit;
      let rise=d*Math.sin(el),reach=d*Math.cos(el);
      if(marine){
        // Filter wave motion alone. Depth commands and the Lun's lift-off
        // still move the focus immediately, even under time acceleration.
        const heave=finite(flight.heave,0);
        this._heave=change?heave:mix(this._heave,heave,1-Math.exp(-elapsed/.78));
        const trim=this._heave-heave;
        const waves=finite(flight.seaEnvironment?.maxHeight,.595)*unit(finite(flight.waveStrength,1));
        const altitude=pos.length()-this.R;
        rise+=trim;
        if(sub){
          // A larger wave envelope takes the lens farther on surfacing.
          // Ease over a little more of the climb to avoid a sudden tilt.
          const t=clamp(finite(flight.depth,-altitude)/(1.9+.1*waves),0,1);
          const above=marineFloor(rise,marineFloor(waves+.55,1.6)-altitude);
          const below=-marineFloor(-rise,waves+.4+altitude);
          rise=mix(above,below,t*t*(3-2*t));
        }else rise=marineFloor(rise,waves+.55-altitude);
        // At steep angles, swing out along the waterline to clear the dome.
        reach=Math.max(reach,Math.sqrt(Math.max(0,d*d-rise*rise)));
        look.copy(pos).addScaledVector(aft,-(sub ? .045 : .088)*length)
          .addScaledVector(U,trim+finite(mount.filmFocusY,(sub ? .004 : .079)*size));
        upLook.copy(U);
      }else{
        // Leave space ahead of the nose, independent of zoom or world origin.
        look.copy(pos).addScaledVector(aft,-.19*length).addScaledVector(U,.042*size);
        upLook.copy(this.Y).applyQuaternion(this.chaseQ).lerp(U,.89).normalize();
      }
      C.copy(pos).addScaledVector(aft,reach*Math.cos(az))
        .addScaledVector(right,reach*Math.sin(az)).addScaledVector(U,rise);
      this._boundCamera(flight,C);this._lookQ(C,look,upLook,U);
    } else{
      const follow=flight.chaseAttitude??q;
      if(change||elapsed===0)this.chaseQ.copy(follow);
      else this.chaseQ.slerp(follow,1-Math.exp(-elapsed/.092));
      const widthRatio=clamp(1.06/Math.max(.35,camera.aspect),1,2.22);
      C.fromArray(mount.chase).multiplyScalar(clamp(Number.isFinite(orbit.followScale)?orbit.followScale:1,.70,3.1));C.y*=widthRatio;C.z*=widthRatio;C.applyQuaternion(this.chaseQ).add(pos);
      look.fromArray(mount.look).applyQuaternion(this.chaseQ).add(pos);upLook.copy(this.Y).applyQuaternion(this.chaseQ);
      this._boundCamera(flight,C);this._lookQ(C,look,upLook,U);
    }
    camera.position.copy(C).sub(origin);camera.updateMatrixWorld(true);
    // Diagnostics expose the actual rendered pose, never an alternate camera.
    if(mode===1){look.set(0,0,-1).applyQuaternion(this.viewQ).add(C);upLook.copy(this.Y).applyQuaternion(this.viewQ);}
    this.view.fov=camera.fov;
    return C;
  }
  _lookQ(C,t,up,backup){
    const dir=this._dir.copy(t).sub(C).normalize();
    if(Math.abs(dir.dot(up))>.99995){
      up.copy(backup);if(Math.abs(dir.dot(up))>.99995)up.copy(Math.abs(dir.y)<.9?this.Y:this.X);
    }
    this._m.lookAt(C,t,up);this.camera.quaternion.setFromRotationMatrix(this._m).normalize();
  }
  _boundCamera(f,C){
    const R=this.R,radius=C.length();if(radius>R+12000)return;
    const U=this._dir.copy(C).multiplyScalar(1/radius);
    const depth=f.marine&&f.profile?.kind==='submersible'?this.oceanDepth?.(U):0;
    let height=0;
    if(depth>0)height=-depth;
    else if(typeof this.elevation==='function')height=Math.max(0,finite(this.elevation(U),0));
    else if(Number.isFinite(f.altitude)&&Number.isFinite(f.agl))height=Math.max(0,f.altitude-f.agl);
    const floor=R+height+1.6;
    const safe=f.marine&&this.lastMode===0?marineFloor(radius,floor):floor;
    if(radius<safe)C.multiplyScalar(safe/radius);
  }
}
