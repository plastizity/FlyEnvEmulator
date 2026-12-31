import * as THREE from './vendor/three.module.min.js';
import { R, elevation, landMask, sampleLandAndElevation, sampleSurfaceFeatures, COAST_SPAWN, WORLD_SEED, terrainShowcaseSpawn,terrainFeatureSite } from './terrain.js';
import {TerraDisplay} from './terra-display.js';
import {HydrosphereDisplay} from './hydrosphere-display.js';
import {CryosphereDisplay} from './cryosphere-display.js';
import {PLANET_LIGHT_GLSL} from './natural-light.js';
import { Flight } from './flight.js';
import {FlightAir,windComponents} from './flight-air.js';
import { AerostatState, isAerostat } from './aerostats.js';
import { PROFILES,gameReheatMode } from './profiles.js';
import { MarineState, MARINE_PROFILES } from './marine-physics.js';
import { findOceanSpawn, findReefDive, findSeaFront, chooseMarineStart } from './ocean-floor.js';
import { localWaterDepth } from './water-optics.js';
import { MarineDisplay } from './marine-environment.js';
import { WeatherSystem } from './weather.js';
import {WeatherPresentation,isCloudWeatherBinding} from './weather-presentation.js';
import { WorldContext } from './world-context.js';
import { estuaryReplay } from './estuary.js';
import { PARTICULATE_OPTICAL_SOURCE,createParticulateSample,particulateVisibilityM } from './particulate.js';
import {ParticulateDisplay} from './particulate-display.js';
import { createAtmosphereSubsystem } from './aera-environment.js';
import {GlobalCloudDisplay,beginCloudFields} from './global-cloud-display.js';
import {RadiationDisplay} from './radiation-display.js';
import {SolarCycle} from './solar-state.js';
import {VehiclePresentation} from './vehicle-presentation.js';
import {VehicleView} from './vehicle-view.js';
import {EffectsDisplay} from './effects-display.js';
import { HUD,readWeatherSeed } from './hud.js';
import {selectDeparture,urlForTerrainSite} from './departure.js';
import { RenderPipeline,RenderUnavailable } from './render-pipeline.js';
import { createRenderDemand } from './render-demand.js';
import { AeraRuntime,readTerraBootOptions,ENVIRONMENT_DOMAIN_ORDER } from './aera-runtime.js';
import { CloudVolumes } from './cloud-volumes.js';
import {beginCloudBake} from './cloud-atlas.js';
import { mountStaticExhibit } from './museum-exhibit.js';
import { createObservationJourney } from './observation-journey.js';
import {ObservationPresentation} from './observation-style.js';
import {ScenicPresentation} from './scenic-presentation.js';
import { createCruiserView, CRUISER_ID } from './cruiser-view.js';
import { MotionControls } from './motion-controls.js';
import { detectDevice, capabilityQueries, wantsMotion, fallbackInput } from './device-adaptation.js';
import { atmosphereLabel,setDeckSides } from './atmosphere.js';
import { CameraFeel, wheelPixels } from './camera-feel.js';

const canvas = document.querySelector('#flight-view');
const warmStatus=document.querySelector('#warmup');
function progress(text){if(warmStatus)warmStatus.textContent=text;}
const showError = reason => {
  canvas.removeAttribute?.('aria-busy');
  document.querySelector('#unsupported-reason').textContent = reason;
  document.querySelector('#unsupported').style.display = 'grid';
};
let primaryDisplay=null;
// App-level lifetime closes borrowers before their environmental owners.
// Independent owner cleanup is idempotent. No frame retry after shutdown.
const environmentLifetime={closed:false};
function closeEnvironmentLifetime(){
  if(environmentLifetime.closed)return;
  environmentLifetime.closed=true;
  const failures=[];
  try{primaryDisplay?.restoreSurfaceMedium();}catch(error){failures.push('medium: '+String(error));}
  for(const key of ['atlasWork','fieldWork','journeyController','cruiserController','observationPresentation','scenicPresentation','effects','marineDisplay','vehiclePresentation','cryosphere','hydrosphere','particulateDisplay','radiation','cloudVolumes','weatherDisplay','globalCloudDisplay','terrain']){
    try{if(key==='journeyController')environmentLifetime[key]?.dispose({notifyExit:false});else environmentLifetime[key]?.dispose();}catch(error){failures.push(key+': '+String(error));}
    environmentLifetime[key]=null;
  }
  if(failures.length)console.error('Environmental resource cleanup failed',failures);
}
try{
  const href=globalThis.window?.location?.href;
  const params=href?new URL(href).searchParams:null;
  const audit=params?.get('renderAudit')==='1';
  const cloudAcceleration=params?.get('cloudAccel')==='column2'?'column2':'native';
  // Let optical detail build in parallel with WebGL context creation.
  if(cloudAcceleration==='native')
    environmentLifetime.fieldWork=beginCloudFields();
  const mobileAtBoot=detectDevice(globalThis.window,globalThis.document,false).mobile;
  primaryDisplay=new RenderPipeline(canvas,{aspect:(globalThis.innerWidth||1)/(globalThis.innerHeight||1),audit,mobileAtBoot});
  boot(primaryDisplay,audit,params??new URL('about:blank').searchParams,cloudAcceleration);
}catch(error){
  primaryDisplay?.abort('boot',error,0);
  closeEnvironmentLifetime();
  primaryDisplay?.dispose();
  if(error instanceof RenderUnavailable)showError('此浏览器未提供 WebGL 2。请尝试桌面 Chrome / Edge / Firefox，开启图形加速后重新打开本页。');
  else {showError('渲染初始化未能安全完成，请刷新本页恢复。');console.error('MERIDIAN boot stopped',error);}
}

function dir(lat,lon) {
  const a=lat*Math.PI/180, b=lon*Math.PI/180;
  return new THREE.Vector3(Math.cos(a)*Math.cos(b),Math.sin(a),-Math.cos(a)*Math.sin(b));
}
function boot(renderPipeline,renderAudit,bootParams,cloudAcceleration) {
  const scene=renderPipeline.borrowScene(),camera=renderPipeline.borrowCamera();
  const fieldWork=environmentLifetime.fieldWork;
  const packed=document.getElementById?.('cloud-atlas');
  const atlasWork=environmentLifetime.atlasWork=cloudAcceleration==='native'?beginCloudBake(globalThis.Worker,packed?.textContent):null;
  packed?.remove();
  progress('正在生成地形和云场…');
  const replay=estuaryReplay(bootParams),trial=bootParams.get('estuaryTrial');
  const estuaryTrial=trial==='all'?'all':trial==='1';
  const spawn=replay??selectDeparture(window.location?.href,terrainShowcaseSpawn);
  // Remove only a menu selection, keeping explicit photo links reproducible.
  if(bootParams.get('pickOnce')==='1'){
    try{window.history?.replaceState(null,'',urlForTerrainSite(window.location.href,'random'));}catch{}
  }
  const coastDir=dir(COAST_SPAWN.lat,COAST_SPAWN.lon),spawnDir=dir(spawn.lat,spawn.lon);
  const west=new THREE.Vector3(-spawnDir.z,0,spawnDir.x).normalize();
  const sunDir=spawnDir.clone().multiplyScalar(.55).addScaledVector(west,.835).normalize();
  let worldSeconds=0,subsolarLon=Math.atan2(-sunDir.z,sunDir.x)*180/Math.PI;
  if(replay)worldSeconds=replay.seconds;
  const solarCycle=new SolarCycle(sunDir,R);
  const radiation=environmentLifetime.radiation=new RadiationDisplay(scene,solarCycle.direction,R);
  // One independently owned regional chart is attached at boot. The immutable
  // predecessor is the rollback, not a second current owner switch.
  const hydrosphere=environmentLifetime.hydrosphere=new HydrosphereDisplay();
  const terrain=environmentLifetime.terrain=new TerraDisplay(scene,sunDir,hydrosphere.uniforms,estuaryTrial);
  hydrosphere.attach(terrain.material);
  const cryosphere=environmentLifetime.cryosphere=new CryosphereDisplay({parent:terrain.group,site:terrainFeatureSite(7),R,seed:WORLD_SEED,waterMask:landMask,elevation,terrainUniforms:terrain.material.uniforms,lightGLSL:PLANET_LIGHT_GLSL});
  // The aircraft solver and marine solver never share an integration state.
  const requestedAircraft=bootParams.get('aircraft');
  const initialAircraft=Object.hasOwn(PROFILES,requestedAircraft)||Object.hasOwn(MARINE_PROFILES,requestedAircraft)?
    requestedAircraft:'business';
  const airframe=new Flight('business');
  const seaRoute=['front','storm'].includes(bootParams.get('sea'))?bootParams.get('sea'):null;
  const openDive=!!replay||!!seaRoute||bootParams.get('dive')==='open';
  let flight=airframe, vessel=null, seaSpawn=null, reefDive=null, marineDisplay=null;
  const globalCloudDisplay=environmentLifetime.globalCloudDisplay=new GlobalCloudDisplay(fieldWork);
  radiation.attachSky(globalCloudDisplay.texture);
  const cloudBindings=globalCloudDisplay.attach(scene,radiation.displaySun,radiation.moonUniform);
  renderPipeline.bindMediumOwners([terrain,radiation,globalCloudDisplay]);
  const hullLight={uReefX:{value:new THREE.Vector4()},uReefZ:{value:new THREE.Vector4()},uDive:{value:new THREE.Vector4()},
    uCausticA:{value:new THREE.Vector4()},uCausticB:{value:new THREE.Vector4()}};
  const vehiclePresentation=environmentLifetime.vehiclePresentation=new VehiclePresentation(scene,radiation.radialUniform,undefined,terrain.material.uniforms.uGroundLobe,hullLight,initialAircraft);
  const vehicleView=new VehicleView(camera,elevation);
  const scenicPresentation=environmentLifetime.scenicPresentation=new ScenicPresentation(THREE,scene,undefined,radiation.displaySun);
  const cruiser=environmentLifetime.cruiserController=createCruiserView(THREE,{siteDirection:spawnDir.clone(),readView:()=>vehicleView.rig.view});
  let presentation=vehiclePresentation.model;
  const effectsDisplay=environmentLifetime.effects=new EffectsDisplay(scene,{wakeBindings:hydrosphere.wakeBindings,elevation,worldSeed:WORLD_SEED,renderAudit});
  const weatherSeed=readWeatherSeed(window.location?.href)??(replay?893:(Math.random()*0x100000000)>>>0);
  const weather=new WeatherSystem(weatherSeed);
  const weatherDisplay=environmentLifetime.weatherDisplay=new WeatherPresentation(scene,weather,
    ()=>renderPipeline.borrowGlassBackground());
  weather.setSurfaceSampler(elevation);
  const worldContext=new WorldContext({weather,solarDirection:sunDir,terrainSeed:WORLD_SEED,weatherSeed,time:worldSeconds,estuaryTrial});
  if(!weatherDisplay.bindCloudMaterial(cloudBindings)||!isCloudWeatherBinding(cloudBindings,weather))throw Error('Cloud weather bindings unavailable');
  terrain.world=worldContext;
  const renderDemand=renderPipeline.bindDemand(createRenderDemand(worldContext,{globalCloud:{display:globalCloudDisplay,scene,terrain,sky:radiation.sky}}));
  const cloudDisplayDemand=renderDemand.cloud;
  // Explicit research opt-in; ordinary startup keeps the exact native
  // volume shader. Never infer GPU speed from hardware/vendor strings.
  const cloudVolumes=environmentLifetime.cloudVolumes=new CloudVolumes(scene,radiation.displaySun,weather,{cloudTile:globalCloudDisplay.texture,deckFog:cloudBindings.root.uniforms.uDeckFog,billows:globalCloudDisplay.billows,atlasWork,acceleration:cloudAcceleration,...(cloudAcceleration==='column2'?{renderer:renderPipeline.borrowRendererForPreflight(),camera}:{})});
  renderPipeline.bindFlightLayers(terrain.group,radiation.sky,globalCloudDisplay.middle,cloudVolumes.group,terrain.material.uniforms);
  radiation.attachReceivers(terrain.material,cloudBindings,cloudVolumes,terrain);
  const cloudShadow=radiation.cloudShadow;
  const particulateOptics=environmentLifetime.particulateDisplay=new ParticulateDisplay(PARTICULATE_OPTICAL_SOURCE);
  particulateOptics.attachReceivers(terrain.material,radiation.sky.material);
  const particleSample=createParticulateSample();
  const inspectAir={},inspectSurface={},inspectSea={};
  const atmosphericDomains=createAtmosphereSubsystem({weather,weatherDisplay,volumes:cloudVolumes,world:worldContext,sky:radiation.sky.material,particulateOptics,particleSample,renderDemand});
  effectsDisplay.attachLate();
  let environmentQuality='standard',atmosphereLook=null;
  const zeroWind=new THREE.Vector3();
  let activeWeather=null;
  const flightAir=new FlightAir(weather,elevation);
  function sampleVehicleAir(position,time,out){
    if(!weatherEnabled)return null;
    return flight===airframe&&airframe.civilAero?
      flightAir.sample(position,time,out):weather.sample(position,time,out);
  }
  let started=false, paused=false, boost=false, descend=false, mode=0, timeScale=1, airflowEnabled=true, weatherEnabled=true, afterburner=false, aircraftId=initialAircraft, layout='qwerty';
  let fps=0, fpsFrames=0, fpsTime=0, fpsDisplayAverage=0, accumulator=0;
  const origin=new THREE.Vector3(), cameraWorld=new THREE.Vector3();
  const orbit={azimuth:0,elevation:.38,distance:60,followScale:1,cinema:null};
  const cameraFeel=new CameraFeel();
  let cameraHUDReady=false;
  const reducedMotionQuery=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  function publishCameraZoom(){if(cameraHUDReady)hud.setCameraZoom?.(cameraFeel.zoom(mode),mode);}
  function setCameraZoom(value){if(cameraFeel.setZoom(mode,value)){publishCameraZoom();return true;}return false;}
  const keys=new Set();
  // Optional browser game input. Only normalized commands enter the existing solver.
  const motion=new MotionControls({now:()=>performance.now()});
  let touchSeen=false,device=detectDevice(window,document,false);
  const isMobile=()=>device.mobile;
  const viewport={fullscreenRequest:'idle',landscapeLock:'idle',width:0,height:0,visualWidth:null,visualHeight:null,left:0,top:0};
  const preferenceKey='meridian.inputPreference.v23.3';
  const validPrefs=['auto','motion','touch','keyboard'];
  let inputPreference='auto',resizeQueued=false,autoAttempted=false;
  try{const saved=window.sessionStorage?.getItem(preferenceKey);if(validPrefs.includes(saved))inputPreference=saved;}catch{}
  const motionWanted=()=>wantsMotion(inputPreference,device);
  const baseInput=()=>fallbackInput(inputPreference,device);
  function refreshDevice(){
    device=detectDevice(window,document,touchSeen);
    const shell=document.querySelector('#fh-shell');
    if(shell?.dataset)shell.dataset.touchDevice=String(device.mobile||inputPreference==='touch'||(inputPreference==='motion'&&device.touch));
  }
  function observePointer(event){
    if(event?.isTrusted===true&&event.pointerType==='touch'&&!touchSeen){touchSeen=true;refreshDevice();queueViewportResize();}
  }
  function activeInput(){
    if(started&&(paused||hud.help||flight.crashed))return 'paused';
    if(stick.active)return 'touch';
    if(flight.marine||!motionWanted()||boost||descend)return baseInput();
    return motion.state==='active'&&motion.calibrated?'motion':baseInput();
  }
  const sensorPermissions={accelerometer:'未查询',gyroscope:'未查询',magnetometer:'未查询'};
  let permGeneration=0;
  function querySensorPermissions(){
    const generation=++permGeneration,api=window.navigator?.permissions;
    if(typeof api?.query!=='function'){for(const k of Object.keys(sensorPermissions))sensorPermissions[k]='浏览器不可查询';return;}
    for(const name of Object.keys(sensorPermissions)){
      sensorPermissions[name]='查询中';
      try{Promise.resolve(api.query({name})).then(p=>{
        if(generation!==permGeneration)return;
        const label={granted:'允许',denied:'拒绝',prompt:'待授权'};
        sensorPermissions[name]=label[p?.state]||'未知';
      },()=>{if(generation===permGeneration)sensorPermissions[name]='浏览器不可查询';});}
      catch{sensorPermissions[name]='浏览器不可查询';}
    }
  }
  const fullscreenActive=()=>!!(document.fullscreenElement||document.webkitFullscreenElement);
  // Orientation permissions must be requested in the real tap call stack before
  // requesting fullscreen, which may consume transient user activation.
  function requestMobilePresentation(){if(renderPipeline.stopped)return;
    if(viewport.fullscreenRequest==='requesting'||viewport.landscapeLock==='requesting')return;
    const root=document.documentElement||document.body, request=root?.requestFullscreen||root?.webkitRequestFullscreen;
    const lockLandscape=()=>{
      const orientation=window.screen?.orientation;
      if(typeof orientation?.lock!=='function'){viewport.landscapeLock='unsupported';queueViewportResize();return;}
      viewport.landscapeLock='requesting';
      try{Promise.resolve(orientation.lock('landscape')).then(()=>{viewport.landscapeLock='locked';queueViewportResize();},()=>{viewport.landscapeLock='rejected';queueViewportResize();});}
      catch{viewport.landscapeLock='rejected';queueViewportResize();}
    };
    if(fullscreenActive()){viewport.fullscreenRequest='active';lockLandscape();return;}
    if(typeof request!=='function'||document.fullscreenEnabled===false){viewport.fullscreenRequest='unsupported';lockLandscape();return;}
    viewport.fullscreenRequest='requesting';
    try{Promise.resolve(request.call(root)).then(()=>{viewport.fullscreenRequest=fullscreenActive()?'active':'completed';queueViewportResize();lockLandscape();},()=>{viewport.fullscreenRequest='rejected';queueViewportResize();lockLandscape();});}
    catch{viewport.fullscreenRequest='rejected';queueViewportResize();lockLandscape();}
  }
  function motionStatus(){
    const status=motion.status(),d=status.diagnostics;
    const labels={idle:'未请求',requesting:'请求中',active:'成功',completed:'请求完成',locked:'已锁定横屏',unsupported:'不支持',rejected:'请求被拒绝/不可用'};
    d.deviceClassification=({desktop:'桌面',mobile:'移动触屏',hybrid:'混合设备'})[device.classification]+' · '+(device.mobile?'移动交互':'桌面交互');
    d.deviceCapabilities='触点 '+device.maxTouchPoints+'；主指针 '+(device.primaryCoarse?'粗略':device.primaryFine?'精细':'未知')+'；悬停 '+(device.hover?'有':'无')+'；全屏 '+(device.fullscreenSupported?'有':'无')+'；方向 API '+(device.orientationAPISupported?'有':'无')+'；横屏锁定 '+(device.orientationLockSupported?'有':'无');
    d.inputPreference=({auto:'自动',motion:'手动体感',touch:'手动触控',keyboard:'手动键盘'})[inputPreference];
    const eventCount=Object.values(status.streams||{}).reduce((total,v)=>total+(v.events||0),0),validCount=Object.values(status.streams||{}).reduce((total,v)=>total+(v.valid||0),0);
    d.sensorStage=status.active?'校准完成 · 控制就绪':status.calibrated?'已校准 · 等待新数据':status.hasFreshData?'有效数据 · 待校准':validCount?'曾收到有效数据':eventCount?'收到事件 · 无有效值':status.state==='off'?(device.orientationSensor||device.motionSensor?'API 可用 · 未请求':'API 不支持'):status.permissionState==='granted'?'权限已授予 · 等待事件':status.message;
    d.orientationAdvice=device.mobile&&!device.landscape?'建议旋转手机至横屏；仍可使用触控':'';
    d.orientation+=' · 锁定：'+(labels[viewport.landscapeLock]||viewport.landscapeLock);
    d.fullscreen=(fullscreenActive()?'已全屏':'非全屏')+' · '+(labels[viewport.fullscreenRequest]||viewport.fullscreenRequest);
    d.viewport=viewport.width+' × '+viewport.height+' CSS px；画布 '+(canvas.width||'—')+' × '+(canvas.height||'—')+' px';
    d.visualViewport=viewport.visualWidth==null?'不支持；使用页面视口':viewport.visualWidth.toFixed(1)+' × '+viewport.visualHeight.toFixed(1)+'；偏移 '+viewport.left.toFixed(1)+', '+viewport.top.toFixed(1);
    d.secureContext+=' · '+(window.location?.protocol||'协议未知');
    d.permissionsQuery=Object.entries(sensorPermissions).map(([name,v])=>name+': '+v).join(' / ');
    d.touchLayout=viewport.touchLayout||'未测量（非触屏或无可见布局）';
    d.browser=window.navigator?.userAgent||'浏览器未报告';
    d.calibration=d.calibration||(status.calibrated?'已校准':status.monitoring&&!status.enabled?'仅检测，未接入':'未校准');
    d.lastValid=Object.entries(status.streams||{}).map(([key,v])=>key+': '+(Number.isFinite(v.lastValidMs)?v.lastValidMs.toFixed(0)+' ms（页面时钟）':'—')).join(' / ');
    d.motionCommand=motionCommand.pitch.toFixed(3)+' / '+motionCommand.roll.toFixed(3)+(status.monitoring&&!status.enabled?'（仅检测）':'');
    const actual=controls();d.flightInput=paused||!started?'未运行；P/R 0 / 0':Number(actual.pitch||0).toFixed(3)+' / '+Number(actual.roll||0).toFixed(3);

    const modeNow=activeInput();
    d.controlMode=({motion:'体感',touch:'触控',keyboard:'键盘',paused:'暂停'})[modeNow];
    if(status.monitoring&&!status.enabled){d.controlMode='独立传感器测试';d.fallbackReason='仅诊断；飞控使用触控或键盘';}
    else if(!started){d.fallbackReason='等待起飞';}
    else if(modeNow==='paused'){d.fallbackReason='游戏暂停 / 等待恢复';}
    else if(stick.active){d.fallbackReason='摇杆优先';}
    else if(flight.marine){d.fallbackReason='当前载具使用航海控制';}
    else if(!motionWanted()){d.fallbackReason=inputPreference==='auto'?'桌面自动键盘':'已保留手动偏好';}
    else if(boost||descend){d.fallbackReason='当前自动游戏状态暂停体感';}
    else if(modeNow==='motion'){d.fallbackReason='无';}
    else if(status.active){d.fallbackReason='等待体感控制';}
    if(modeNow==='motion'&&(keys.has('ArrowUp')||keys.has('ArrowDown')||keys.has('ArrowLeft')||keys.has('ArrowRight')||keys.has('KeyW')||keys.has('KeyZ')||keys.has('KeyS')||keys.has('KeyD')||keys.has(layout==='azerty'?'KeyQ':'KeyA'))){d.controlMode='方向键优先 / 体感';d.fallbackReason='按键方向优先；其他轴仍可使用体感';}
    status.inputPreference=inputPreference;status.activeInput=modeNow;
    status.adaptationLabel=(device.mobile&&!device.landscape?'建议横屏 · ':'')+({motion:'体感',touch:'触控',keyboard:'键盘',paused:'暂停'})[modeNow];
    return status;
  }
  function publishMotion(){hud.setMotionStatus?.(motionStatus());}
  function enableMotion(event,retryDenied=false){
    const requested=motion.enableFromGesture(event,{retryDenied});
    if(event?.isTrusted===true)querySensorPermissions();
    publishMotion();Promise.resolve(requested).then(publishMotion,publishMotion);
  }
  function autoEnable(event){
    if(!flight.marine&&motionWanted()&&event?.isTrusted===true&&!autoAttempted){
      autoAttempted=true;enableMotion(event);
    }
  }
  function selectInput(preference,event,persist=true){
    if(!validPrefs.includes(preference))return;
    inputPreference=preference;autoAttempted=false;clearStick();hud.liftAll?.();
    if(persist)try{window.sessionStorage?.setItem(preferenceKey,preference);}catch{}
    observePointer(event);refreshDevice();queueViewportResize();
    if(motionWanted()&&!flight.marine){
      if(preference==='motion'){autoAttempted=true;enableMotion(event,true);}
      else autoEnable(event);
    }else motion.disable();
    publishMotion();
  }
  function diagnosticMotion(event){
    selectInput('touch',event,false);
    const requested=motion.startDiagnosticsFromGesture(event);
    if(event?.isTrusted===true)querySensorPermissions();publishMotion();Promise.resolve(requested).then(publishMotion,publishMotion);
  }
  const stick={pitch:0,roll:0,active:false},motionCommand={pitch:0,roll:0},weatherForHud={};
  const clearStick=()=>{stick.pitch=stick.roll=0;stick.active=false;motionCommand.pitch=motionCommand.roll=0;};
  const axisInput=(v)=>THREE.MathUtils.clamp(Number.isFinite(v)?v:0,-1,1);
  function setJoystick(pitch,roll,active=true){stick.pitch=axisInput(pitch);stick.roll=axisInput(roll);stick.active=!!active;if(!active){stick.pitch=stick.roll=0;}}
  let lastMotionStatus=-Infinity;
  const budget=renderPipeline.budget;
  budget.configure(device.width,device.height,window.devicePixelRatio,isMobile());
  let renderScale=budget.profile.scale,scaleMode='auto',panelLast=-1e9;
  const terrainBoot=readTerraBootOptions(window.location?.href);
  // Reproducible lighting for the same weather and route, without advancing time.
  const startHour=bootParams.get('sunHour')??(replay?'16.02':null);
  if(startHour?.trim()&&Number(startHour)>=0&&Number(startHour)<24)
    solarCycle.setLocalHour(Number(startHour),spawnDir,worldSeconds);
  if(!bootParams.has('terra'))terrainBoot.terrainMode='cooperative';
  if(!bootParams.has('terraBudget')&&!device.mobile)terrainBoot.terrainBudget='balanced';
  const aera=new AeraRuntime({world:worldContext,terrain,renderPipeline,hydrosphere,cryosphere,
    onDisplayLoss:()=>showError('图形上下文已丢失，请刷新本页恢复。'),
    authority:{elevation,sampleLandAndElevation,sampleSurfaceFeatures,seed:WORLD_SEED,radiusM:R},getDpr:()=>window.devicePixelRatio,...terrainBoot});
  const workerSetting=bootParams.get('terraWorker');
  const capableDesktop=!device.mobile&&(globalThis.navigator?.hardwareConcurrency??4)>=4;
  if(typeof Worker==='function'&&(workerSetting==='1'||workerSetting!=='0'&&capableDesktop))
    terrain.enableWorker();
  const checkGlobalReceipt=(ef,receipt)=>{
    if(!receipt||receipt.frameId!==ef.frameId||receipt.generation!==cloudBindings.generation||receipt.clockS!==ef.view.simulationTimeS%300000||
       !receipt.clockPublished||cloudBindings.clockUniform.value!==receipt.clockS||!isCloudWeatherBinding(cloudBindings,weather)||!cloudShadow.isCurrent())
      throw Error('Global cloud frame binding lost before consumer');
  };
  renderPipeline.bindSceneWork(ENVIRONMENT_DOMAIN_ORDER,{
    marinePresentation(c){return c.ef.renderRequest.workPlan.marinePresentation?marineDisplay.present(c.ef,c.marineReceipt,origin,cameraWorld,worldContext):null;},
    globalCloud(c){
      globalCloudDisplay.setDetail(c.ef.renderRequest.workPlan.graphics.detail);
      if(!isCloudWeatherBinding(cloudBindings,weather))throw Error('Global cloud weather binding is stale');
      return c.globalReceipt=cloudDisplayDemand.prepare(c.ef,c.cloudViewEye,cameraWorld,origin);
    },
    weather(c){
      checkGlobalReceipt(c.ef,aera.readDomain(c.ef,'globalCloud'));
      return atmosphericDomains.Weather.update(c.ef,c.journeyOn?journeyObserver:flight,origin,c.journeyOn?(c.activeJourney.playing?c.elapsed:0):(paused?0:c.elapsed),mode,camera,activeWeather);
    },
    clouds(c){return atmosphericDomains.Clouds.update(c.ef,cameraWorld,origin,camera,!c.journeyOn&&started&&!flight.marine&&!flight.crashed?flight.pos:null);},
    atmosphere(c){
      const p=atmosphericDomains.Optics.update(c.ef,cameraWorld,paused?0:c.elapsed,aera.readDomain(c.ef,'clouds'));
      atmosphereLook=p.look;return p;
    },
    particulates(c){return atmosphericDomains.Particulates.update(c.ef,cameraWorld,aera.readDomain(c.ef,'atmosphere').air);},
    lighting(c){return radiation.Lighting.update(c.ef,aera.readDomain(c.ef,'atmosphere').look,c.solar,aera.readDomain(c.ef,'clouds'));},
    shadows(c){
      const result=radiation.Shadows.update(c.ef,cameraWorld);
      if(c.ef.marineActive)marineDisplay.light(c.ef,c.marineReceipt,c.solar,atmosphereLook,weather,
        globalCloudDisplay.texture.image,terrain.material.uniforms,radiation);
      return result;
    },
    decorations(c){
      // Existing generic decorative show feedback, independent of dynamics.
      const visualReheat=!!(!c.journeyOn&&gameReheatMode(aircraftId)==='show'&&effectsDisplay.hasDecorativePorts&&afterburner&&flight.throttle>=.85&&flight.thrustN>0&&flight.assist==='off'&&!flight.crashed&&!c.ef.underwater);
      c.visualReheat=visualReheat;
      const plan=c.ef.renderRequest.workPlan.lateEffects;
      return renderPipeline.acceptLateEffects(c.ef.renderRequest,effectsDisplay.prepareLate(plan,{frameId:c.ef.frameId,state:flight,origin,eye:cameraWorld,sun:sunDir,time:worldSeconds,look:atmosphereLook,camera,dt:paused?0:c.elapsed,mode,direct:c.solar.direct,decorativeCue:visualReheat?1:0}));
    }
  },(c,request)=>{
    checkGlobalReceipt(c.ef,c.globalReceipt);
    return request.workPlan.vehicle.generation===vehiclePresentation.generation&&c.solar.isCurrent()&&(!c.ef.environmentEnabled||weather._initializedAt===c.ef.simulationTimeS);
  });
  let drag=null;
  function cinema(enable=!orbit.cinema){
    if(enable){
      if(orbit.cinema||!started||(flight!==airframe&&!flight.marine)||flight.crashed||hud.mapOpen||hud.help)return;
      hud.liftAll();clearStick();
      // Show the observation dome from ahead. Surface craft start just
      // high enough to see the deck and both arms of the wake.
      const sub=MARINE_PROFILES[aircraftId]?.kind==='submersible';
      const azimuth=flight.marine?(sub?2.15:1.08):flight.profile.length>flight.profile.span?1.11:.82;
      const elevation=flight.marine?(sub ? .205 : .245):.155;
      orbit.cinema={returnMode:mode,align:true,azimuth,elevation,zoom:.5,
        target:{azimuth,elevation,zoom:.5}};
      mode=0;canvas.focus({preventScroll:true});
    }else{
      if(!orbit.cinema)return;
      mode=orbit.cinema.returnMode;orbit.cinema=null;
    }
    drag=null;hud.setCinema(enable);publishCameraZoom();
  }
  const controlCodes=new Set(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','KeyZ','ShiftLeft','ShiftRight','ControlLeft','ControlRight','KeyB','KeyC','KeyK','KeyR','KeyX','KeyV','KeyP','KeyT','KeyF','KeyG','KeyH','KeyO']);
  const start=event=>{if(renderPipeline.stopped)return;
    if(started)return;
    started=true;paused=false;
    if(bootParams.get('cinema')==='1')cinema(true);
    else if(bootParams.get('view')==='cockpit')switchMode(1);
    if(cruiser.active)cruiser.setPlaying(true);clearStick();observePointer(event);refreshDevice();
    autoEnable(event);
    if(isMobile()&&event?.isTrusted===true)requestMobilePresentation();
    if(!motion.recenter())motion.resetCalibration();
    canvas.focus({preventScroll:true});queueViewportResize();publishMotion();
  };
  function reset(keepIntro=false) {if(renderPipeline.stopped)return;
    cinema(false);
    weatherDisplay.windshield?.reset();
    // Restore the outgoing scene before selecting the new material/model. R and
    // ship swaps keep the global ocean phase and solar clock continuous.
    marineDisplay?.reset();renderPipeline.restoreSurfaceMedium();
    const marine=Object.hasOwn(MARINE_PROFILES,aircraftId),scenic=aircraftId===CRUISER_ID;
    if(!scenic){cruiser.exit();scenicPresentation.deactivate();}
    const model=presentation=scenic?cruiser:vehiclePresentation.select(aircraftId);
    if(!scenic)effectsDisplay.selectAsset(aircraftId,model);
    if(scenic){
      scenicPresentation.activate();cruiser.reset(!keepIntro);flight=cruiser.displayState;
      activeWeather=weatherEnabled?weather.sample(flight.pos,worldSeconds):null;
    }else if(marine){
      // Compute the deep-water berth only when first entering water. Choose a
      // point near the scenic coastal start, never on a shoreline or a land tile.
      const front=seaRoute?findSeaFront(weather,worldSeconds,seaRoute==='storm'):null;
      if(replay)seaSpawn=spawnDir;
      else if(front)seaSpawn=front.unit;
      else seaSpawn??=findOceanSpawn(coastDir);
      vessel??=new MarineState(aircraftId,undefined,seaSpawn);vessel.setProfile(aircraftId);
      const dive=MARINE_PROFILES[aircraftId]?.kind==='submersible'&&!openDive?(reefDive??=findReefDive(seaSpawn)):null;
      const route=dive??{unit:seaSpawn,heading:front?.heading??replay?.heading??COAST_SPAWN.heading};
      const launch=front||replay||openDive||!spawn.randomized?route:
        chooseMarineStart(route.unit,route.heading,MARINE_PROFILES[aircraftId],weatherEnabled?weather:null,worldSeconds,seaSpawn);
      vessel.reset(launch.unit.clone(),launch.heading,
        replay&&aircraftId==='sub'?-17:MARINE_PROFILES[aircraftId].spawnAltitude);
      vessel.setOceanEnvironment(weather,weatherEnabled,worldSeconds);
      flight=vessel;
      if(renderPipeline.localWaterDepth){
        localWaterDepth(model.plane,true);
        localWaterDepth(model.cockpit,true);
      }
      marineDisplay??=environmentLifetime.marineDisplay=new MarineDisplay(scene,hydrosphere,sunDir,hullLight,terrain.material.uniforms,renderPipeline.localWaterDepth);
      activeWeather=weatherEnabled?weather.sample(flight.pos,worldSeconds):null;
      effectsDisplay.hideAirflow(flight,flight.pos,mode);
    }else{
      const lighter=isAerostat(aircraftId);
      flight=lighter?new AerostatState(aircraftId):airframe;
      if(!lighter)flight.setProfile(aircraftId);
      const altitude=spawn.altitudeMSL;
      activeWeather=sampleVehicleAir(spawnDir.clone().multiplyScalar(R+altitude),worldSeconds);
      flight.reset(spawnDir.clone(),spawn.heading,altitude,activeWeather?.wind||zeroWind,activeWeather);
      effectsDisplay.bindAirflow(model.airflowAnchors,flight.airspeed||flight.vel.length());
    }
    effectsDisplay.resetWakes();
    keys.clear();clearStick();motion.resetCalibration(); accumulator=0; boost=false; descend=false; afterburner=false; paused=false; timeScale=1;
    cameraFeel.resetMotion();orbit.distance=model.camera.orbitDistance; orbit.azimuth=0; orbit.elevation=.38; started=!keepIntro;
    publishCameraZoom();
    if(started)canvas.focus({preventScroll:true});
  }
  function changeAircraft(id,event) {if(renderPipeline.stopped)return;
    if(id!==CRUISER_ID&&!Object.hasOwn(PROFILES,id)&&!Object.hasOwn(MARINE_PROFILES,id)&&!isAerostat(id))return;
    if(id===aircraftId)return;
    const intro=!started; aircraftId=id; reset(intro);
    if(started&&!flight.marine)autoEnable(event);
  }
  reset(true);
  function switchMode(next) {if(renderPipeline.stopped)return;
    cinema(false);drag=null;
    mode=Number.isInteger(next)?((next%3)+3)%3:(mode+1)%3;
    if(mode===2){orbit.azimuth=0;orbit.elevation=.38;}
    publishCameraZoom();
  }
  function toggleBoost(next) { if(cruiser.active||flight.marine||flight.aerostat)return;boost=typeof next==='boolean'?next:!boost;if(boost){descend=false;afterburner=false;} }
  function toggleDescend(next) { if(cruiser.active||flight.marine||flight.aerostat)return;descend=typeof next==='boolean'?next:!descend;if(descend){boost=false;afterburner=false;} }
  function setTimeScale(next) { if(cruiser.active)return;timeScale=[1,10,100].includes(next)?next:({1:10,10:100,100:1}[timeScale]);accumulator=0; }
  function togglePause(next) { const wasPaused=paused;if(started)paused=typeof next==='boolean'?next:!paused;if(cruiser.active)cruiser.setPlaying(started&&!paused);keys.clear();clearStick();motion.read(0,false);if(wasPaused&&!paused)motion.resetCalibration(); }
  function toggleAirflow(next) { if(cruiser.active||flight.marine||flight.aerostat)return;airflowEnabled=typeof next==='boolean'?next:!airflowEnabled; }
  function toggleWeather(next){
    weatherEnabled=typeof next==='boolean'?next:!weatherEnabled;
    if(!weatherEnabled&&flight===airframe)airframe.clearIcing();
    activeWeather=sampleVehicleAir(flight.pos,worldSeconds);
  }
  function togglePerf(next){if(renderPipeline.stopped)return;const before=renderPipeline.profileEnabled;renderPipeline.setProfile(typeof next==='boolean'?next:!before);if(before!==renderPipeline.profileEnabled)aera.resetEnvironmentTiming();panelLast=-1e9;hud.showPerf(renderPipeline.profileEnabled);}
  // Freezing preserves the current on-screen quality; 1x is a canonical fixed
  // setting for comparable A/B runs on mixed-DPR devices.
  function changeScale(next){if(renderPipeline.stopped)return;
    scaleMode=['auto','locked','1x'].includes(next)?next:({auto:'locked',locked:'1x','1x':'auto'}[scaleMode]);
    if(scaleMode==='1x')renderScale=1;
    if(scaleMode==='auto')renderScale=budget.profile.scale;
    budget.reset();resize();panelLast=-1e9;
    if(renderPipeline.profileEnabled&&renderPipeline.resetTiming())aera.resetEnvironmentTiming();
    hud.setScaleMode(scaleMode,renderScale);
  }
  function toggleAfterburner(next){if(gameReheatMode(aircraftId)!=='off'&&!boost&&!descend)afterburner=typeof next==='boolean'?next:!afterburner;}
  function syncBudget(){
    const p=budget.profile;
    environmentQuality=p.quality;
    cloudVolumes.setQuality(p.clouds);
    effectsDisplay.setQuality(p.quality);
    if(scaleMode==='auto')renderScale=p.scale;
    panelLast=-1e9;
  }
  function setEnvironmentQuality(level){
    if(renderPipeline.stopped||!budget.select(level))return;
    syncBudget();hud.setEnvironmentQuality(level);
    if(renderPipeline.profileEnabled&&renderPipeline.resetTiming())aera.resetEnvironmentTiming();
  }
  syncBudget();
  const setSolarHour=h=>!renderPipeline.stopped&&solarCycle.setLocalHour(h,flight.pos,worldSeconds);
  const hud=new HUD({weatherSeed,openDive,seaRoute,estuaryTrial,estuaryReplay:!!replay,onSolarHour:setSolarHour,terrainSite:spawn.id,departure:spawn,
    onMobilePresentation:event=>{if(event?.isTrusted===true){requestMobilePresentation();publishMotion();}},
    onMotionEnable:event=>selectInput('motion',event),
    onMotionAuto:event=>selectInput('auto',event),
    onMotionKeyboard:event=>selectInput('keyboard',event),
    onMotionDiagnostic:diagnosticMotion,
    onMotionDisable:event=>selectInput('touch',event),
    onMotionRecenter:()=>{motion.recenter();clearStick();publishMotion();},
    onMotionSensitivity:v=>{motion.setSensitivity(v);publishMotion();},
    onCameraZoom:setCameraZoom,onTouchLayout:queueViewportResize,onJoystick:setJoystick,onEnvironmentQuality:setEnvironmentQuality,onStart:start,onReset:reset,onPerf:togglePerf,onScale:changeScale,onMode:switchMode,onCinema:cinema,onBoost:toggleBoost,onDescend:toggleDescend,onTimeScale:setTimeScale,onPause:togglePause,onAirflow:toggleAirflow,onFlowTrigger:v=>effectsDisplay.setAirflowTrigger(v),onFlowWidth:v=>effectsDisplay.setAirflowWidth(v),onAircraft:changeAircraft,onWeather:toggleWeather,onAfterburner:toggleAfterburner,onLayout:v=>{layout=v==='azerty'?'azerty':'qwerty';keys.clear();}});
  mountStaticExhibit();
  // A separate authored *camera* experience. Never calls Flight.step or
  // replaces the selected airframe. The gameplay world clock is restored on exit.
  let journeyWorldStart=worldSeconds;
  const journeyObserver={pos:new THREE.Vector3(),vel:new THREE.Vector3(),time:0};
  const observationPresentation=environmentLifetime.observationPresentation=new ObservationPresentation(THREE,scene);
  const journey=environmentLifetime.journeyController=createObservationJourney(THREE,{
    siteDirection:spawnDir.clone(),elevation,
    onStart(){journeyWorldStart=worldSeconds;keys.clear();clearStick();accumulator=0;hud.root.style.display='none';marineDisplay?.reset();renderPipeline.restoreSurfaceMedium();effectsDisplay.resetWakes();},
    onExit(){worldSeconds=journeyWorldStart;solarCycle.invalidate();keys.clear();clearStick();accumulator=0;hud.root.style.display='';cameraFeel.resetMotion();activeWeather=sampleVehicleAir(flight.pos,worldSeconds);}
  });
  journey.mount(document.getElementById?.('fh-intro-page-1'));
  hud.pickAircraft(initialAircraft);
  cameraHUDReady=true;publishCameraZoom();
  const down=(a,b,c)=>keys.has(a)||(b!==undefined&&keys.has(b))||(c!==undefined&&keys.has(c));
  const keyCode=event=>/^[a-z]$/i.test(event.key||'')?'Key'+event.key.toUpperCase():event.code;
  window.addEventListener('keydown',event=>{if(renderPipeline.stopped)return;
    const code=keyCode(event);
    if(orbit.cinema&&code==='Escape'){event.preventDefault();cinema(false);return;}
    if (journey.active || !started || !controlCodes.has(code) || /^(INPUT|SELECT|TEXTAREA)$/.test(event.target?.tagName||'')) return;
    event.preventDefault();
    if(code==='KeyR'&&!event.repeat){reset();return;}
    if(code==='KeyK'){if(!event.repeat)cinema();return;}
    if(code==='KeyC'&&!event.repeat){switchMode();return;}
    if(code==='KeyX'&&!event.repeat){toggleBoost();return;}
    if(code==='KeyV'&&!event.repeat){toggleDescend();return;}
    if(code==='KeyP'&&!event.repeat){togglePause();return;}
    if(code==='KeyT'&&!event.repeat){setTimeScale();return;}
    if(code==='KeyF'&&!event.repeat){toggleAirflow();return;}
    if(code==='KeyG'&&!event.repeat){toggleAfterburner();return;}
    if(code==='KeyH'&&!event.repeat){toggleWeather();return;}
    if(code==='KeyO'&&!event.repeat){togglePerf();return;}
    keys.add(code);
  });
  window.addEventListener('keyup',event=>{const code=keyCode(event);keys.delete(code);if(controlCodes.has(code))event.preventDefault();});
  window.addEventListener('blur',()=>{keys.clear();clearStick();motion.read(0,false);});
  document.addEventListener('visibilitychange',()=>{if(renderPipeline.stopped)return;keys.clear();clearStick();motion.read(0,false);queueViewportResize();if(!document.hidden&&isMobile())querySensorPermissions();accumulator=0;last=performance.now();fpsFrames=0;fpsTime=0;budget.reset();if(renderPipeline.profileEnabled&&renderPipeline.resetTiming())aera.resetEnvironmentTiming();panelLast=-1e9;});
  function controls() {
    const az=layout==='azerty';
    if(flight.marine){
      const right=down('ArrowRight','KeyD'),left=down('ArrowLeft',az?'KeyQ':'KeyA');const steer=right||left?Number(right)-Number(left):stick.active?stick.roll:0;
      return {roll:steer,yaw:0,pitch:MARINE_PROFILES[aircraftId]?.kind==='submersible'?(Number(down('ArrowUp','KeyW','KeyZ'))-Number(down('ArrowDown','KeyS'))):0,
        throttleUp:down('ShiftLeft','ShiftRight'),throttleDown:down('ControlLeft','ControlRight'),brake:down('KeyB')};
    }
    const up=down('ArrowUp','KeyW','KeyZ'),downward=down('ArrowDown','KeyS'),right=down('ArrowRight','KeyD'),left=down('ArrowLeft',az?'KeyQ':'KeyA');
    // Explicit keys win even when both directions cancel; a held stick is
    // authoritative (including center). Only then use optional motion input.
    return {pitch:up||downward?Number(up)-Number(downward):stick.active?stick.pitch:motionCommand.pitch,
      roll:right||left?Number(right)-Number(left):stick.active?stick.roll:motionCommand.roll,
      yaw:Number(down('KeyE'))-Number(down(az?'KeyA':'KeyQ')),
      throttleUp:down('ShiftLeft','ShiftRight'),throttleDown:down('ControlLeft','ControlRight'),
      brake:down('KeyB'),boost,descend,afterburner:gameReheatMode(aircraftId)==='game'&&afterburner,wind:activeWeather?.wind||zeroWind,
      air:flight===airframe&&airframe.civilAero?activeWeather:null,
      // The generic fixed-wing solver uses the weather for ice only. It
      // retains its original density and sound-speed model.
      icingAir:flight===airframe&&!airframe.civilAero?activeWeather:null};
  }
  canvas.addEventListener('pointerdown',e=>{
    if((mode!==2&&!orbit.cinema)||drag)return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove',e=>{
    if(!drag||e.pointerId!==drag.id)return;
    const target=orbit.cinema?.target??orbit,dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(orbit.cinema&&!drag.moved&&dx*dx+dy*dy<25)return;
    drag.moved=true;target.azimuth-=dx*.007;
    target.elevation=THREE.MathUtils.clamp(target.elevation+dy*.007,orbit.cinema?-.78:-1.45,1.45);
    drag.x=e.clientX;drag.y=e.clientY;
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,e=>{
    if(drag?.id!==e.pointerId)return;
    if(name==='pointerup'&&orbit.cinema&&!drag.moved)cinema(false);
    drag=null;
  });
  canvas.addEventListener('wheel',e=>{
    if(renderPipeline.stopped||!started||hud.help||hud.mapOpen||e.ctrlKey)return;
    if(orbit.cinema){
      e.preventDefault();
      orbit.cinema.target.zoom=THREE.MathUtils.clamp(orbit.cinema.target.zoom+wheelPixels(e.deltaY,e.deltaMode)*.00065,0,1);
    }else if(cameraFeel.wheel(mode,e,presentation.camera.orbitDistance)){e.preventDefault();publishCameraZoom();}
  },{passive:false});
  function resize(){if(renderPipeline.stopped)return;
    // visualViewport is the actual visible rectangle, including browser chrome
    // and pinch/scroll offsets. Keep the WebGL canvas, projection and all HUD
    // controls in exactly this rectangle rather than using a stale layout viewport.
    const vv=window.visualViewport;
    const valid=Number.isFinite(vv?.width)&&vv.width>0&&Number.isFinite(vv?.height)&&vv.height>0;
    const width=Math.max(1,Math.floor(valid?vv.width:(window.innerWidth||innerWidth)));
    const height=Math.max(1,Math.floor(valid?vv.height:(window.innerHeight||innerHeight)));
    const left=valid&&Number.isFinite(vv.offsetLeft)?Math.max(0,vv.offsetLeft):0;
    const top=valid&&Number.isFinite(vv.offsetTop)?Math.max(0,vv.offsetTop):0;
    viewport.width=width;viewport.height=height;viewport.visualWidth=valid?vv.width:null;viewport.visualHeight=valid?vv.height:null;viewport.left=left;viewport.top=top;
    const root=document.documentElement;
    for(const [key,value] of [['left',left],['top',top],['width',width],['height',height]])root?.style?.setProperty?.('--vv-'+key,value+'px');
    if(root?.dataset){root.dataset.vvLayout=width>height?'landscape':'portrait';root.dataset.vvHeight=height<330?'short':'normal';}

    refreshDevice();
    if(budget.configure(width,height,window.devicePixelRatio,isMobile()))syncBudget();
    const target=renderPipeline.resize(width,height,renderScale);
    // Count the visual footprint in display pixels. A busy sky must not
    // retriangulate a stationary player vehicle or its animated parts.
    vehiclePresentation.setViewportHeight(target.modelPixels??height);
    if(isMobile()||inputPreference==='touch'||(inputPreference==='motion'&&device.touch)){
      const shell=document.querySelector('#fh-shell');const targets=[...(shell?.querySelectorAll?.('button[data-key]')||[]),shell?.querySelector?.('#fh-joystick'),shell?.querySelector?.('[data-touchcmd="afterburner"]'),shell?.querySelector?.('#fh-camera-zoom')].filter(Boolean);
      const rects=[];for(const target of targets){
        const r=target.getBoundingClientRect?.();if(!r||!Number.isFinite(r.width)||!Number.isFinite(r.height)||r.width<1||r.height<1||target.hidden)continue;
        const name=target.dataset?.key||target.dataset?.touchcmd||target.id||'touch';
        rects.push({name,x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height),outside:r.left<left-2||r.top<top-2||r.right>left+width+2||r.bottom>top+height+2});
      }
      const outside=rects.filter(r=>r.outside);
      const panels=['.fh-pfd','.fh-nav'].map(sel=>shell?.querySelector?.(sel)?.getBoundingClientRect?.()).filter(r=>r&&r.width>0&&r.height>0);
      const overlaps=rects.filter(r=>panels.some(h=>Math.min(r.x+r.w,h.right)-Math.max(r.x,h.left)>2&&Math.min(r.y+r.h,h.bottom)-Math.max(r.y,h.top)>2));
      const minW=rects.length?Math.min(...rects.map(r=>r.w)):0,minH=rects.length?Math.min(...rects.map(r=>r.h)):0;
      viewport.touchBounds=rects;viewport.touchLayout=rects.length?rects.length+' 个布局控件，'+outside.length+' 个超出可见视口'+(outside.length?'：'+outside.map(r=>r.name).join(', '):'')+'；最小 '+minW+'×'+minH+' px；HUD 重叠 '+overlaps.length:'无可测量触控矩形';
    }
  }
  function queueViewportResize(){if(renderPipeline.stopped)return;resizeQueued=true;}
  function orientationChanged(){if(renderPipeline.stopped)return;
    hud.liftAll?.();keys.clear();clearStick();motion.resetCalibration();queueViewportResize();publishMotion();
  }
  function fullscreenChanged(){if(renderPipeline.stopped)return;
    viewport.fullscreenRequest=fullscreenActive()?'active':'idle';
    if(!fullscreenActive()&&viewport.landscapeLock==='locked')viewport.landscapeLock='idle';
    orientationChanged();
  }
  for(const query of capabilityQueries){
    try{const m=window.matchMedia?.(query);const changed=()=>{if(renderPipeline.stopped)return;refreshDevice();queueViewportResize();publishMotion();};if(m?.addEventListener)m.addEventListener('change',changed);else m?.addListener?.(changed);}catch{}
  }
  window.addEventListener('pointerdown',event=>{if(renderPipeline.stopped)return;
    observePointer(event);
    if(started&&device.mobile&&event?.isTrusted===true)autoEnable(event);
  },true);
  refreshDevice();if(device.mobile)querySensorPermissions();
  resize();window.addEventListener('resize',queueViewportResize);
  window.visualViewport?.addEventListener?.('resize',queueViewportResize);
  window.visualViewport?.addEventListener?.('scroll',queueViewportResize);
  window.addEventListener('orientationchange',orientationChanged);
  window.addEventListener('pagehide',event=>{if(event.persisted)return;closeEnvironmentLifetime();renderPipeline.dispose();});
  window.screen?.orientation?.addEventListener?.('change',orientationChanged);
  document.addEventListener('fullscreenchange',fullscreenChanged);
  document.addEventListener('webkitfullscreenchange',fullscreenChanged);
  const diagnostics={departure:spawn,setSolarHour,get qualityBudget(){return budget.snapshot();},aera:Object.freeze({snapshot:()=>aera.snapshot(),trace:()=>aera.trace(),setTrace:on=>aera.setTrace(on)}),observationJourney:journey,cruiserView:cruiser,observationPresentation,scenicPresentation,get cameraZoom(){return cameraFeel.zoom(mode);},setCameraZoom,get device(){return device;},get inputPreference(){return inputPreference;},get activeInput(){return activeInput();},worldContext,particulateOptics,particleSample,globalCloudDisplay,radiation,hydrosphere,cryosphere,cloudDisplayDemand,renderPipeline:Object.freeze({snapshot:()=>renderPipeline.snapshot(),readRenderInfo:()=>renderPipeline.getRenderInfo(),perfSnapshot:()=>renderPipeline.perfSnapshot(),extent:()=>renderPipeline.extent()}),togglePerf,changeScale,setEnvironmentQuality,cloudVolumes,cloudShadow,effectsDisplay:Object.freeze({snapshot:()=>effectsDisplay.snapshot(),readAirflow:()=>effectsDisplay.readAirflow()}),motion,viewport,setJoystick,get environmentQuality(){return environmentQuality;},get atmosphereLook(){return atmosphereLook;},get worldSeconds(){return worldSeconds;},get subsolarLongitude(){return subsolarLon;},get vehicleLODStats(){return cruiser.active?scenicPresentation.lodStats:vehiclePresentation.vehicleLODStats??null;},get scaleMode(){return scaleMode;},get flight(){return flight;},get isMarine(){return !!flight.marine;},get marineDisplay(){return marineDisplay;},terrain,camera,scene,vehiclePresentation,vehicleView,weather,weatherDisplay,weatherSeed,origin,get mode(){return mode;},get cinema(){return !!orbit.cinema;},get boost(){return boost;},get descend(){return descend;},get started(){return started;},get paused(){return paused;},get timeScale(){return timeScale;},get airflowEnabled(){return airflowEnabled;},get aircraftId(){return aircraftId;},get weatherEnabled(){return weatherEnabled;},get afterburner(){return afterburner;},changeAircraft,reset,controls,get fps(){return fps;},get renderScale(){return renderScale;}};
  // Explicit forensic access is not a second normal display path. Immutable
  // diagnostics remain available without the query option.
  if(renderAudit){Object.defineProperty(diagnostics,'renderer',{get:()=>renderPipeline.borrowRendererForAudit()});Object.defineProperty(diagnostics,'effectAudit',{get:()=>effectsDisplay.borrowForAudit()});}
  let last=performance.now();
  function frame(now) {
    if(renderPipeline.stopped||aera.stopped)return;
    requestAnimationFrame(frame);
    const attempt=aera.frameId+1;
    try{
      drawFrame(now);
      if(attempt===1)canvas.removeAttribute?.('aria-busy');
    }catch(error){if(renderPipeline.lost)return;aera.stop('frame',error,attempt);showError('本帧未能安全完成，请刷新本页恢复。');console.error('MERIDIAN frame stopped',error);}
  }
  function drawFrame(now){
    const prepareStart=performance.now(),rawMs=Math.max(0,now-last);last=now;
    const elapsed=Math.min(.12,rawMs/1000),inspecting=renderPipeline.profileEnabled;
    if(!renderPipeline.beginAttempt(aera.frameId+1,rawMs,inspecting))return;
    fpsFrames++;fpsTime+=rawMs/1000;
    if(fpsTime>.5){fpsDisplayAverage=fpsDisplayAverage?fpsDisplayAverage*.55+fpsFrames/fpsTime*.45:fpsFrames/fpsTime;fps=Math.round(fpsDisplayAverage);fpsTime=0;fpsFrames=0;}
    const viewChanged=budget.setView(!!flight.marine&&!journey.active,!!marineDisplay?.underwater&&!!flight.marine&&!journey.active,mode===1);
    if((!document.hidden&&budget.sample(rawMs,scaleMode==='auto'))||viewChanged){
      const prev=renderScale;
      syncBudget();
      if(prev!==renderScale)resizeQueued=true;
    }
    if(resizeQueued){resizeQueued=false;resize();}
    const scenicOn=cruiser.active&&!journey.active;
    const activeJourney=scenicOn?cruiser:journey;
    const journeyOn=activeJourney.active;
    const mc=motion.read(elapsed,!journey.active&&motionWanted()&&started&&!paused&&!flight.crashed&&!flight.marine&&!boost&&!descend&&!hud.help&&!stick.active);
    motionCommand.pitch=axisInput(mc.pitch);motionCommand.roll=axisInput(mc.roll);
    if(now-lastMotionStatus>=250){lastMotionStatus=now;publishMotion();}
    if(scenicOn){
      cruiser.setPlaying(started&&!paused&&!hud.help&&!document.hidden);
      const previousVisual=cruiser.visualTime;cruiser.advance(elapsed,controls());
      worldSeconds+=cruiser.visualTime-previousVisual;
      journeyObserver.pos.copy(cruiser.displayState.pos);journeyObserver.time=worldSeconds;
      activeWeather=weatherEnabled?weather.sample(journeyObserver.pos,worldSeconds,activeWeather||undefined):null;
      accumulator=0;
    }else if(journeyOn){
      journey.advance(elapsed);
      // The chapter timeline is a visual camera dolly, not flight time, speed
      // or a ballistic state. Use the same world sampler and celestial clock.
      worldSeconds=journeyWorldStart+activeJourney.visualTime;
      journeyObserver.pos.copy(activeJourney.view.position);journeyObserver.time=worldSeconds;
      activeWeather=weatherEnabled?weather.sample(journeyObserver.pos,worldSeconds,activeWeather||undefined):null;
      accumulator=0;
    }else if(started&&!paused&&!flight.crashed){
      const h=timeScale===100?1/20:timeScale===10?1/60:1/120;
      accumulator+=Math.min(.12,elapsed)*timeScale;
      activeWeather=sampleVehicleAir(flight.pos,worldSeconds,activeWeather||undefined);
      if(flight.marine)flight.setOceanEnvironment?.(weather,weatherEnabled,worldSeconds);
      const input=controls(),stepStart=flight.time;let steps=0;
      // At accelerated time refresh wind along the trajectory. The sample
      // owns a stable wind vector, so the control packet sees the update.
      const sampleEvery=Math.max(1,Math.round(.1/h));
      while(accumulator>=h&&steps<260&&!flight.crashed){
        if(steps&&steps%sampleEvery===0){
          const t=worldSeconds+(flight.time-stepStart);
          if(input.air)flightAir.sample(flight.pos,t,input.air);
          else if(input.icingAir)weather.sample(flight.pos,t,input.icingAir);
        }
        flight.step(h,input,elevation);accumulator-=h;steps++;
      }
      if(steps>=260)accumulator=Math.min(accumulator,h);
      // Use time the solver really accepted, including acceleration and final
      // partial crash steps; background-tab elapsed time is not simulated.
      worldSeconds+=Math.max(0,flight.time-stepStart);
      if(steps&&weatherEnabled)activeWeather=sampleVehicleAir(flight.pos,worldSeconds,activeWeather);
    }else accumulator=0;
    if(inspecting)renderPipeline.mark(0);
    origin.copy(journey.active?journey.view.position:flight.pos);
    const solar=solarCycle.advance(worldSeconds,origin);
    subsolarLon=solar.subsolarLon;
    const {direct,sunDot,radial}=solar;
    worldContext.setFrame(worldSeconds,sunDir,weatherEnabled);
    // Only current display state drives perceptual camera feedback. The view
    // target and lens are resolved before LOD, sky, weather and other consumers.
    const cloudViewEye=renderPipeline.preparePrimaryView(()=>{
      radiation.prepareSolar(solar,origin);
      effectsDisplay.setSolarDirection(sunDir);if(marineDisplay)marineDisplay.setSolarDirection(sunDir);
      const observation=journey.active,external=!observation&&presentation!==vehiclePresentation.model;
      const plan=renderPipeline.planVehicle({generation:vehiclePresentation.generation,mode,observation,external,observationView:!!vehiclePresentation.model.observationView});
      let C;if(!plan.externalDecor)scenicPresentation.hide();
      if(observation){
        C=vehicleView.prepareObservation(journey.view,origin);
        renderPipeline.acceptVehiclePresentation(vehiclePresentation.prepareFrame(plan,{frameId:plan.frameId,mode,observation,state:flight,origin,camera,dt:0}));
        radiation.prepareView(camera,C);
      }else{
        cameraFeel.update(mode,presentation.camera.orbitDistance,elapsed,flight.speed??flight.presentationSpeedMps,flight.time,started&&!paused&&!flight.crashed,!!flight.marine,device.mobile,!!reducedMotionQuery?.matches);
        orbit.distance=cameraFeel.orbitDistance;orbit.followScale=cameraFeel.followScale;
        const shot=orbit.cinema;
        if(shot){
          // Wait for the current solar packet, including a local-hour
          // selection made just before pressing Start.
          if(shot.align){
            let az=shot.azimuth;
            if(flight.marine){
              // Pick the lit side once. A turn during a take must never
              // switch sides, and the deck roll is independent of heading.
              const bow=new THREE.Vector3(0,0,-1).applyQuaternion(flight.q).projectOnPlane(origin).normalize();
              if(flight.profile?.kind!=='submersible'&&sunDir.dot(bow)>.25)az=Math.PI-az;
              if(sunDir.dot(bow.cross(origin))<0)az=-az;
            }else if(sunDir.dot(new THREE.Vector3(1,0,0).applyQuaternion(flight.q))>.5)az=-az;
            shot.target.azimuth+=az-shot.azimuth;shot.azimuth=az;
            shot.align=false;
          }
          // Smooth input impulses during a take, but allow precise still
          // framing while paused, including the reduced-motion preference.
          const k=paused||reducedMotionQuery?.matches?1:1-Math.exp(-elapsed/(flight.marine ? .21 : .114));
          shot.azimuth+=k*(shot.target.azimuth-shot.azimuth);
          shot.elevation+=k*(shot.target.elevation-shot.elevation);
          shot.zoom+=k*(shot.target.zoom-shot.zoom);
        }
        const lens=shot?33:cameraFeel.fov;
        if(Math.abs(camera.fov-lens)>.012){camera.fov=lens;camera.updateProjectionMatrix();}
        C=vehicleView.prepareVehicle(flight,origin,paused?0:elapsed,mode,orbit,presentation.camera,vehiclePresentation.generation);
        renderPipeline.acceptVehiclePresentation(vehiclePresentation.prepareFrame(plan,{frameId:plan.frameId,mode,observation,state:flight,origin,camera,dt:paused?0:elapsed,external:external?scenicPresentation:null}));
        if(plan.externalDecor)cruiser.setCamera(mode);
        radiation.prepareView(camera,C);
      }
      renderPipeline.acceptObservationPresentation(observationPresentation.prepare(plan,camera,journey.readDecor()));
      return C;
    });
    // Aircraft cues are entirely silent in marine mode; wakes/underwater views
    // come from the dedicated sea environment, never from flight aerodynamics.
    renderPipeline.prepareNearEffects({generation:effectsDisplay.generation,selectionRevision:effectsDisplay.selectionRevision,marine:!!flight.marine,journeyOn:!!journeyOn,started,crashed:!!flight.crashed,aerostat:!!flight.aerostat,airflowEnabled},
      plan=>effectsDisplay.prepareNear(plan,{frameId:plan.frameId,state:flight,origin,dt:paused?0:elapsed,mode,humidity:activeWeather?.humidity}));
    cameraWorld.copy(camera.position).add(origin);
    // Wave physics and shading share a continuous world clock; fixed-step
    // marine integration uses the corresponding local time offset.
    const marineActive=!!(!journeyOn&&flight.marine);
    const marineReceipt=marineActive?marineDisplay.prepareMedium(flight,origin,cameraWorld,started&&!paused?elapsed:0):null;
    const underwater=marineActive?renderPipeline.selectMedium(marineReceipt,marineDisplay):(renderPipeline.restoreSurfaceMedium(),false);
    // All environmental rendering now runs under the same frozen, view-ready
    // AERA context. The native domain owners keep their algorithms and objects.
    const envEnabled=weatherEnabled&&!underwater;
    const viewStamp=aera.capture(cameraWorld,origin);
    const ef=aera.beginEnvironment(viewStamp,{underwater,marineActive,quality:environmentQuality,environmentEnabled:envEnabled,profile:inspecting});
    const renderContext={ef,cloudViewEye,marineReceipt,journeyOn,activeJourney,elapsed,solar,globalReceipt:null,visualReheat:false};
    renderPipeline.executeSceneWork(ef.renderRequest,renderContext,(key,producer)=>aera.runDomain(ef,key,producer));
    const {visualReheat,globalReceipt}=renderContext;
    if(inspecting)renderPipeline.mark(1);
    // Reuse the sampled air. The lowland veil is a rendering effect only.
    const mist=terrain.material.uniforms.uMist;
    if(mist){
      const humid=THREE.MathUtils.smoothstep(activeWeather?.humidity??0,.16,.62);
      const windy=THREE.MathUtils.smoothstep(activeWeather?.wind?.length()??0,5,16);
      mist.value=envEnabled&&!journeyOn?humid*(1.-.86*windy)*(1.-(atmosphereLook?.haze??0)):0;
    }
    const exterior=started&&!journeyOn&&!flight.crashed&&mode!==1&&
      (flight===airframe||(flight.marine&&orbit.cinema&&!underwater));
    const airframeShadow=exterior&&(orbit.cinema||(!device.mobile&&budget.profile.quality!=='low'&&direct>.015));
    renderPipeline.setCinemaLight?.(radiation.daylight,airframeShadow?Math.max(flight.profile.span,flight.profile.length):0,
      device.mobile,!!orbit.cinema,vehiclePresentation.model.plane,vehiclePresentation.vehicleLODStats?.level,worldSeconds);
    terrain.aircraftShadow.update(started&&!journeyOn?flight:null,cameraWorld,sunDir);
    terrain.setViewPolicy(camera,budget.profile,journey.active?0:(flight.vel?.length?.()??flight.speed??flight.presentationSpeedMps??0),!!orbit.cinema,budget.height*renderScale,
      vehiclePresentation.cockpit,vehiclePresentation.cockpit?.visible?renderPipeline.extent():null,underwater);
    aera.updateTerrain(viewStamp,cameraWorld,origin,underwater,environmentQuality);
    if(inspecting)renderPipeline.mark(2);
    checkGlobalReceipt(ef,globalReceipt);
    budget.notePreparation(performance.now()-prepareStart);
    if(!aera.present(viewStamp))return;
    if(inspecting)renderPipeline.mark(3);
    Object.assign(weatherForHud,atmosphereLook||{});weatherForHud.windSpeed=activeWeather?.wind?.length?.();weatherForHud.weatherSeed=weatherSeed;
    // Wind/rain metrics refer to the vehicle position, not a detached orbit camera.
    for(const k of ['gust','rainRate','verticalWind','terrainWind','extreme'])weatherForHud[k]=activeWeather?.[k];weatherForHud.altitudeM=origin.length()-R;weatherForHud.band=atmosphereLabel(weatherForHud.altitudeM,origin.y/Math.max(1,origin.length()));
    weatherForHud.density=flight.civilAero?flight.density:undefined;
    weatherForHud.groundEffect=flight.civilAero?flight.groundEffect:undefined;
    // Scan only currently rendered game cloud proxies, at the HUD cadence.
    // This is a local weather aid, not a real-world forecast or radar.
    const wxMenu=journey.active?null:!started?'intro':hud.help?'help':null;
    if(wxMenu&&hud.pages[wxMenu]===2&&now-hud.wxUpdated>=240){
      weatherForHud.stormRangeKm=weatherForHud.stormBearing=weatherForHud.stormTopM=weatherForHud.windDirection=undefined;
      weatherForHud.headwind=weatherForHud.crosswind=undefined;
      weatherForHud.inspectorSubmerged=!!underwater;weatherForHud.cloudRecords=[];weatherForHud.regionSamples=[];weatherForHud.cloudRenderer=null;weatherForHud.sunlight=undefined;weatherForHud.ambientLight=undefined;weatherForHud.shadowGain=undefined;weatherForHud.cloudCount=0;weatherForHud.cloudDetails='无局部体积云';weatherForHud.regionGrid='—';
      for(const key of ['temperatureK','liquidMmHr','solidMmHr','surfaceType','snowCoverage','iceCoverage','particleType','particleConcentration','combinedVisibility','seaState','seaHsM'])weatherForHud[key]=undefined;
      if(weatherEnabled&&!underwater){
        const a=flight.pos,A=Math.hypot(a.x,a.y,a.z),lat=Math.asin(a.y/A),lon=Math.atan2(-a.z,a.x);let nearest=Infinity;
        worldContext.sampleAir(a,worldSeconds,inspectAir);worldContext.sampleSurface(a,inspectSurface);
        for(const key of ['temperatureK','liquidMmHr','solidMmHr'])weatherForHud[key]=inspectAir[key];
        const names={land:'陆地',ocean:'开阔海水','sea-ice':'海冰','mixed-ice-water':'冰水过渡','inland-water':'内陆静水','frozen-inland-water':'内陆冰面'};
        weatherForHud.surfaceType=names[inspectSurface.surfaceType]||inspectSurface.surfaceType;weatherForHud.snowCoverage=inspectSurface.snowCoverage;weatherForHud.iceCoverage=inspectSurface.iceCoverage;
        const particles={clear:'无',dust:'沙尘',blowingSnow:'吹雪',ash:'火山灰',marineAerosol:'海盐/飞沫',surfaceDust:'地表浮尘'};weatherForHud.particleType=particles[particleSample.dominantType]||particleSample.dominantType;weatherForHud.particleConcentration=particleSample.concentration;weatherForHud.combinedVisibility=particulateVisibilityM(atmosphereLook.visibility,particleSample);
        if(inspectSurface.isOcean){worldContext.sampleSea(a,worldSeconds,inspectSea);weatherForHud.seaState=inspectSea.regionalSeaState;weatherForHud.seaHsM=inspectSea.waveParameters?.significantHeight;}
        const visible=cloudVolumes.describeCenters();weatherForHud.cloudCount=visible.length;weatherForHud.cloudRecords=visible;weatherForHud.cloudRenderer={...cloudVolumes.stats,passage:{...cloudVolumes.passage?.stats}};weatherForHud.sunlight=radiation.daylight.intensity;weatherForHud.ambientLight=radiation.ambient.intensity;weatherForHud.shadowGain=terrain.material.uniforms.uShadowGain?.value;
        const cn={humilis:'淡积云',mediocris:'中积云',congestus:'浓积云',cumulonimbus:'积雨云',cumulus:'积云'};
        if(visible.length)weatherForHud.cloudDetails=visible.map(c=>{const axes=c.axes||[],span=c.horizontalSpans||[axes[0],axes[2]],dims=span.map(v=>Number.isFinite(v)?(v/1000).toFixed(1):'—').join('×');return (cn[c.species]||cn[c.kind]||c.kind)+' '+dims+' km | '+(c.base/1000).toFixed(2)+'–'+(c.top/1000).toFixed(2)+' km | '+Math.round(c.opacity*100)+'%';}).join('\n');
        const north=new THREE.Vector3(-Math.sin(lat)*Math.cos(lon),Math.cos(lat),Math.sin(lat)*Math.sin(lon)),east=new THREE.Vector3(-Math.sin(lon),0,-Math.cos(lon));
        if(activeWeather?.wind){
          const w=activeWeather.wind,wx=w.dot(east),wn=w.dot(north);
          if(Math.hypot(wx,wn)>.01)weatherForHud.windDirection=(Math.atan2(-wx,-wn)*180/Math.PI+360)%360;
          if(flight.civilAero)windComponents(wx,wn,flight.heading,weatherForHud);
        }
        const radial=a.clone().normalize(),position=new THREE.Vector3(),labels=[];const altitude=1450,stamp=worldSeconds;
        for(let row=1;row>=-1;row--){const cells=[];for(let col=-1;col<=1;col++){position.copy(radial).addScaledVector(north,row*30000/R).addScaledVector(east,col*30000/R).normalize().multiplyScalar(R+altitude);const cell=weather.sample(position,stamp);weatherForHud.regionSamples.push(cell.cloudiness);cells.push(cell.extreme>.55?'极端':cell.storm>.36?'雷暴':cell.precipitation>.16?'阵雨':cell.cloudiness>.82?'密云':cell.cloudiness>.45?'碎云':cell.cloudiness>.08?'少云':'晴空');}labels.push(cells.join('  |  '));}weatherForHud.regionGrid=labels.join('\n');
        for(const cloud of visible){
          if(cloud.genus ? cloud.genus!=='Cb' : cloud.kind!=='cumulonimbus')continue;
          const [x,y,z]=cloud.xyz,n=Math.hypot(x,y,z),bLat=Math.asin(y/n),dl=Math.atan2(-z,x)-lon;
          const arc=Math.acos(Math.max(-1,Math.min(1,Math.sin(lat)*Math.sin(bLat)+Math.cos(lat)*Math.cos(bLat)*Math.cos(dl)))),d=R*arc/1000;
          if(d>=nearest)continue;nearest=d;
          weatherForHud.stormRangeKm=d;weatherForHud.stormBearing=(Math.atan2(Math.sin(dl)*Math.cos(bLat),Math.cos(lat)*Math.sin(bLat)-Math.sin(lat)*Math.cos(bLat)*Math.cos(dl))*180/Math.PI+360)%360;weatherForHud.stormTopM=cloud.top;
        }
      }
    }
    if(orbit.cinema&&flight.crashed)cinema(false);
    if(!journey.active)hud.update(flight,{weatherInfo:weatherForHud,fps,mode,subsolarLon,sunDot,altitudeAGL:scenicOn?flight.pos.length()-R-elevation(flight.pos.clone().normalize()):flight.marine?flight.bottomClearance:(flight.time>0?flight.agl:radial-R-spawn.groundM),boost,descend,timeScale,paused,started,airflowEnabled,airflow:scenicOn?null:effectsDisplay.readAirflow(),aircraftId,afterburner,visualReheat,weatherEnabled,weatherLabel:underwater?'水下 · 海面天气不可见':weatherEnabled?(atmosphereLook?.label||activeWeather?.label||'晴朗'):'已关闭'});
    if(inspecting)renderPipeline.mark(4);
    renderPipeline.finishAttempt();
    if(inspecting){
      if(now-panelLast>=500){panelLast=now;const extent=renderPipeline.extent();hud.perfRead(renderPipeline.perfSnapshot(),renderPipeline.getRenderInfo(),extent.widthPx||canvas.width,extent.heightPx||canvas.height,renderScale,scaleMode,underwater?{tiles:0}:terrain.stats,scenicOn?scenicPresentation.lodStats:vehiclePresentation.vehicleLODStats,aera.snapshot().environment,cloudVolumes.acceleration,underwater?null:extent);}
    }
  }
  let warmTimer;
  function launch(){
    if(renderPipeline.stopped)return;
    progress('正在绘制首帧…');
    Object.defineProperty(window,'__flightSim',{value:diagnostics});
    last=performance.now();
    // GPU startup may delay the first animation callback. Keep populating
    // the bounded CPU terrain cache until the real view takes ownership.
    requestAnimationFrame(now=>{
      if(warmTimer!==undefined)clearTimeout(warmTimer);
      frame(now);
    });
  }
  setDeckSides(globalCloudDisplay.low,globalCloudDisplay.middle,globalCloudDisplay.high,spawn.altitudeMSL);
  const warm=hydrosphere.primeSurface(flight.pos,marineDisplay?.surfaceWaveUniforms,()=>renderPipeline.primeMaterials([
    terrain.material,radiation.sky.material,
    globalCloudDisplay.low.material,globalCloudDisplay.middle.material,globalCloudDisplay.high.material,
    cloudVolumes.group.children[0].material]));
  const cloudReady=cloudVolumes.ready||globalCloudDisplay.ready?
    Promise.all([cloudVolumes.ready,globalCloudDisplay.ready]):null;
  if(!warm&&!cloudReady){launch();return;}
  canvas.setAttribute('aria-busy','true');
  progress('正在准备云场和光照…');
  const initialEye=flight.pos.clone(),initialForward=new THREE.Vector3(0,0,-1).applyQuaternion(flight.q);
  const primeGround=()=>{
    if(renderPipeline.stopped||environmentLifetime.closed||!initialEye.equals(flight.pos))return;
    if(terrain.primeDeparture(initialEye,initialForward))
      warmTimer=setTimeout(primeGround,device.mobile?16:5);
  };
  warmTimer=setTimeout(primeGround,0);
  let pendingLight=!!warm,pendingCloud=!!cloudReady;
  const shaderReady=warm?.catch(error=>console.warn('Shader warm-up deferred to first frame',error)).then(()=>{
    pendingLight=false;
    if(pendingCloud)progress('正在生成体积云…');
  });
  const atlasReady=cloudReady?.then(()=>{
    pendingCloud=false;
    if(pendingLight)progress('正在编译光照材质…');
  });
  Promise.all([shaderReady,atlasReady]).then(launch).catch(error=>{
    if(renderPipeline.stopped)return;
    renderPipeline.abort('boot',error,0);closeEnvironmentLifetime();renderPipeline.dispose();
    showError('环境数据初始化失败，请刷新本页恢复。');console.error('MERIDIAN startup failed',error);
  });
}
