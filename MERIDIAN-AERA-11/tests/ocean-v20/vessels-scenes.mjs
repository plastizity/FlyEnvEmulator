// Tail of vessels.mjs diagnostic EGL exporter (not loaded by the game).
const {MarineState}=await imp('marine-physics.js'),{MarineDisplay}=await imp('marine-environment.js'),{findOceanSpawn,oceanDepth}=await imp('ocean-floor.js');
const {VehiclePresentation}=await imp('vehicle-presentation.js');const vehiclePresentation=new VehiclePresentation(sc,radiation.radialUniform);
const n=home.clone().addScaledVector(north,71000/R).addScaledVector(east,8500/R).normalize(),s=new MarineState('speedboat',oceanDepth,n),env=new MarineDisplay(sc,surface.hydrosphere,radiation.displaySun);
s.reset(n,100,0);vehiclePresentation.select('speedboat');
const T0=750,origin=V(),eye=V(),dir=V(),right1=V(),up=V(),worldEye=V(),look=V();const screenshots={};
function shipOb(o,k,attrs,u){const g=o.geometry,rec={key:k,attrs:{},idx:save(seq+'-index.bin',g.index.array),indext:g.index.array.BYTES_PER_ELEMENT,count:g.index.count,instances:g.isInstancedBufferGeometry?g.instanceCount:0,mode:'triangles',order:o.renderOrder,double:o.material.side===T.DoubleSide,side:o.material.side,world:o.matrixWorld.toArray(),mvp:new T.Matrix4().multiplyMatrices(cam.matrixWorldInverse,o.matrixWorld).toArray(),u};
 for(const key of attrs){const a=g.attributes[key];rec.attrs[key]={file:save(seq+'-'+key+'.bin',a.array),size:a.itemSize,instance:!!a.isInstancedBufferAttribute};}seq++;return rec;}
function packBoat(){const output=[],vu=radiation.displaySun.clone().transformDirection(cam.matrixWorldInverse),uu=up.clone().transformDirection(cam.matrixWorldInverse);
 vehiclePresentation.plane.traverseVisible(o=>{if(!o.isMesh)return;const m=o.material,k=m.isMeshBasicMaterial?'basic':'standard',key='boat-'+k,sh={vertexShader:T.ShaderLib[k].vertexShader,fragmentShader:T.ShaderLib[k].fragmentShader,uniforms:{}};
  m.onBeforeCompile(sh);for(const [prop,end,pfx]of[['vertexShader','vert',sv],['fragmentShader','frag',sf]])if(!programs.has(key+end)){programs.add(key+end);fs.writeFileSync(key+'.'+end,vesselPrefix+pfx+body(sh[prop]));}
  const mv=new T.Matrix4().multiplyMatrices(cam.matrixWorldInverse,o.matrixWorld),u1={normalMatrix:new T.Matrix3().getNormalMatrix(mv).toArray(),viewMatrix:cam.matrixWorldInverse.toArray(),
   'hemisphereLights[0].direction':uu.toArray(),'hemisphereLights[0].skyColor':[.47,.64,.81],'hemisphereLights[0].groundColor':[.060,.077,.072],'directionalLights[0].direction':vu.toArray(),'directionalLights[0].color':[2.24,2.00,1.81],diffuse:m.color.toArray(),roughness:m.roughness||0,metalness:m.metalness||0,emissive:m.emissive?.toArray?.()||[0,0,0],ambientLightColor:[0,0,0],opacity:1};for(const [k,p]of Object.entries(sh.uniforms))u1[k]=p.value?.toArray?.()||p.value;
  output.push(shipOb(o,key,['position','normal','color'],u1));});return output;}
function presentMarine(dt){
 const receipt=env.prepareMedium(s,origin,worldEye,dt),stamp=surface.stamp(worldEye,origin,T0+s.time,true,quality);
 const ef=Object.freeze({...stamp,underwater:receipt.underwater,environmentEnabled:!receipt.underwater,renderRequest:Object.freeze({...stamp.renderRequest,underwater:receipt.underwater,environmentEnabled:!receipt.underwater})});
 env.present(ef,receipt,origin,worldEye);return ef;
}
function capture(name){origin.copy(s.pos);up.copy(s.pos).normalize();dir.copy(s.vel).addScaledVector(up,-s.vel.dot(up)).normalize();right1.crossVectors(dir,up).normalize();
 // Elevated chase sees the 6 s stored trail and the actual hull; the loose turn
 // changes the trail direction rather than rotating a pre-painted V at the ship.
 cam.position.copy(up).multiplyScalar(31).addScaledVector(dir,-27).addScaledVector(right1,13);cam.up.copy(up);look.copy(dir).multiplyScalar(-16);cam.lookAt(look);cam.updateMatrixWorld(true);worldEye.copy(origin).add(cam.position);
 const seconds=T0+s.time,sun=up.clone().multiplyScalar(.45).addScaledVector(right1,.85).normalize();radiation.displaySun.copy(sun);terrain.material.uniforms.uSun.value.copy(sun);env.sun.copy(sun);
 const su=sky.uniforms,t=Math.tan(cam.fov*D/2);su.uRadial.value.copy(up);su.uAlt.value=(worldEye.length()-R)/R;su.uRight.value.copy(V(1)).applyQuaternion(cam.quaternion).multiplyScalar(t*cam.aspect);su.uUp.value.copy(V(0,1)).applyQuaternion(cam.quaternion).multiplyScalar(t);su.uForward.value.copy(V(0,0,-1)).applyQuaternion(cam.quaternion);
 const w=weather.sample(worldEye,seconds),lookwx=weatherDisplay.visualState(worldEye,seconds,1,true,0);weatherDisplay.bindSkyOptics(sky,lookwx,quality);terrain.material.uniforms.uWeatherHaze.value=lookwx.haze;terrain.material.uniforms.uWeatherVisibility.value=lookwx.visibility;
 const ef=presentMarine(0);surface.hydrosphere.prepare(ef,worldEye,origin,surface.source,()=>{});terrain.prepareView(worldEye,origin,ef.view);surface.cryosphere.update(worldEye,true);for(let i=0;i<1600;i++){surface.prepareTerrainOnly(worldEye,origin);if(!terrain.stats.pending)break;}
 vehiclePresentation.plane.position.set(0,0,0);vehiclePresentation.plane.quaternion.copy(s.q);vehiclePresentation.plane.visible=true;sc.updateMatrixWorld(true);program('vessel-wake',env.wake.material);
 const sheet={name,quality,projection:cam.projectionMatrix.toArray(),camera:cam.position.toArray(),sky:object('sky',radiation.sky),terrain:mergedTerrain(),cloud:{...object('cloud',globalCloud.middle),count:0},solids:packBoat(),rain:[shipOb(env.wake,'vessel-wake',['position','mCenter','mSide','mForward','mShape'],unis(env.wake.material))],tiles:terrain.stats.tiles,triangles:terrain.stats.triangles};
 fs.writeFileSync(name+'.json',JSON.stringify(sheet));const noWake={...sheet,name:name+'-no-wake',rain:[]};fs.writeFileSync(noWake.name+'.json',JSON.stringify(noWake));
 screenshots[name]={speedKts:s.vel.clone().addScaledVector(up,-s.vel.dot(up)).length()*3600/1852,worldSeconds:seconds,wakeMarks:env.stats.wakeMarks,triangleBatches:sheet.solids.length,waveModes:env.stats.waveModes,surfaceClass:s.seaEnvironment.name,significantHeight:s.seaEnvironment.significantHeight};}
for(let i=0;i<1020;i++){const dt=1/30,turn=i>=900;s.setOceanEnvironment(weather,true,T0+s.time);s.step(dt,{roll:turn?.82:0,throttleUp:true});origin.copy(s.pos);up.copy(s.pos).normalize();worldEye.copy(origin).addScaledVector(up,28);presentMarine(dt);if(i===899)capture('fast-boat');else if(i===1019)capture('turning-wake');}
fs.writeFileSync('textures.json',JSON.stringify(textures));fs.writeFileSync('boat-metadata.json',JSON.stringify(screenshots,null,2));console.log(screenshots);
