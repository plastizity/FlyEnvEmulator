// Civilian dive craft. Dimensions and control rates are fictional game
// values in metres, seconds and knots. Lamp positions are local to each
// hull, in the same frame as the geometry, with a downward aim tangent.
function dive(spec){
 return Object.freeze({...spec,marine:true,kind:'submersible',spawnAltitude:-12,
  speedKts:spec.maxSpeedKts,throttleLabel:'动力',ref:null,
  refMetric:'虚构民用游戏设定，非实船性能或潜水参数',
  lamp:Object.freeze(spec.lamp),feel:Object.freeze({trim:0,accelTrim:0,...spec.feel})});
}

export const UNDERWATER_PROFILES=Object.freeze({
 reefpod:dive({
  id:'reefpod',name:'海萤 · 单人微潜艇',description:'单座透明舱，低速也能灵活掉头，适合沿礁壁慢游',
  engineLabel:'双涵道电推',length:3.36,span:2.24,clearance:1.18,
  cruiseKts:2.8,maxSpeedKts:5.6,maxDepth:52,turn:.79,respond:.68,coast:.53,tilt:3,
  climbRate:1.65,climbResponse:4.4,diveTrim:7,depthResponse:1,
  wakeBeam:.91,wakeLag:1.52,lamp:{x:.777,y:-.331,z:-1.163,pitch:.39},
  feel:{gasRate:.43,rise:4.7,fall:5.3,driveLow:1.47,coastLow:.94,brake:3.1,
   pivot:.88,fastSteerLoss:.26,yawResponse:4.8,cornerLoss:.092,attitudeResponse:3.5}
 }),
 bathyscaphe:dive({
  id:'bathyscaphe',name:'静渊 · 深潜作业舱',description:'压载升降、独立垂推和前伸取样臂，缓慢转向时保持平稳',
  engineLabel:'压载舱及多向电推',length:6.08,span:3.74,clearance:1.78,
  cruiseKts:2.1,maxSpeedKts:4.1,maxDepth:320,turn:.21,respond:.16,coast:.13,tilt:0,
  climbRate:2.95,climbResponse:1.03,diveTrim:2.4,depthResponse:1,
  wakeBeam:1.64,wakeLag:2.66,lamp:{x:1.155,y:.216,z:-2.12,pitch:.47},
  feel:{gasRate:.14,rise:1.12,fall:1.38,driveLow:1.07,coastLow:.85,brake:1.26,
   pivot:.69,fastSteerLoss:.12,yawResponse:1.06,cornerLoss:.083,attitudeResponse:.96}
 }),
 mantis:dive({
  id:'mantis',name:'飞鳐 · 翼形观光潜艇',description:'低矮串列舱与后掠水翼，巡航速度高，转弯时随艇身倾斜',
  engineLabel:'双泵喷推进',length:7.64,span:5.92,clearance:1.65,
  cruiseKts:7.6,maxSpeedKts:16.4,maxDepth:96,turn:.46,respond:.37,coast:.12,tilt:10,
  climbRate:2.48,climbResponse:2.15,diveTrim:12,depthResponse:1,
  wakeBeam:1.12,wakeLag:3.51,lamp:{x:.63,y:-.163,z:-3.338,pitch:.235},
  feel:{gasRate:.28,rise:2.4,fall:1.78,driveLow:.78,coastLow:.61,brake:1.42,
   pivot:.17,fastSteerLoss:.58,yawResponse:1.83,cornerLoss:.28,attitudeResponse:2.28}
 })
});
