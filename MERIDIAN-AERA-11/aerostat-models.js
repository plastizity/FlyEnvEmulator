// Runtime adapter only. The supplied model constructors, meshes, metre scale,
// materials and -Z forward coordinate frame are preserved in models/.
import * as T from './vendor/three.module.min.js';
import {createVehicle as createBalloon} from './models/hot-air-balloon.js';
import {createVehicle as createAirship} from './models/lz-127.js';
export function createAerostatModel(id){
 const balloon=id==='hot-air-balloon';if(!balloon&&id!=='lz-127')throw new RangeError('Unknown aerostat model');
 const plane=balloon?createBalloon(T):createAirship(T),cockpit=new T.Group();cockpit.name='Open observation viewpoint';
 const camera=balloon?{seat:[0,-12.50,0],chase:[11,6.8,45],look:[0,-.6,0],orbitDistance:62}:
 {seat:[0,-11.93,-101.72],chase:[113,54,225],look:[0,-2,-12],orbitDistance:335};
 const joints=plane.userData.joints.map(j=>plane.getObjectByName(j.name));
 const props=joints.filter(j=>j.name.endsWith('Propeller'));
 const rudders=joints.filter(j=>j.name.endsWith('Rudder'));
 const elevators=joints.filter(j=>j.name.endsWith('Elevator'));
 let phase=0,lastT=null;
 return {plane,cockpit,camera,observationView:true,airflowAnchors:null,
 update(f){
   const dt=lastT==null?0:Math.max(0,Math.min(.3,f.time-lastT));lastT=f.time;
   if(balloon)return;
   phase=(phase+dt*34*(f.enginePower||0))%(Math.PI*2);
   for(const g of props)g.rotation.z=phase;
   for(const g of rudders)g.rotation.y=(g.name.startsWith('Ventral')?-1:1)*.18*(f._smoothedSteer||0);
   for(const g of elevators)g.rotation.y=(g.name.startsWith('Port')?1:-1)*.16*(f._smoothedElev||0);
 }};
}
