// A vessel can be the first scene after launch. In this case the last
// aircraft optics probe has never sampled a position. Transport the wind
// chart independently from that cache, including across floating origins.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {R} from '../terrain.js';
import {WeatherSystem} from '../weather.js';
import {findSeaFront} from '../ocean-floor.js';
import {sampleSeaEnvironment} from '../ocean-waves.js';
import {makeOceanWaveUniforms} from '../hydrosphere-display.js';
import {FlightLayers} from '../flight-layers.js';
import {surfaceFixture} from './environment-owner-fixture.mjs';

const weather=new WeatherSystem(35),up=findSeaFront(weather,0,true).unit;
const boat=up.clone().multiplyScalar(R),env=sampleSeaEnvironment(weather,true,boat,0);
const fixture=surfaceFixture(new T.Scene(),up,weather),h=fixture.hydrosphere;
const wu={...makeOceanWaveUniforms(),uSeaWash:{value:new T.Vector2()},uSeaLight:{value:new T.Vector4(.1,.13,.12,.66)},
 uSeaBreeze:{value:new T.Vector4(...env.instantaneousWind.toArray(),1)}};
const air={uWeatherHaze:{value:.9},uWeatherOptics:{value:new T.Vector4(0,0,1,1)},uAlt:{value:3/R},
 uRadial:{value:up},uSun:{value:up},uOptCloud:{value:new T.Texture()},
 uRight:{value:new T.Vector3(1,0,0)},uUp:{value:new T.Vector3(0,1,0)},uForward:{value:new T.Vector3(0,0,-1)}};
const scene=new T.Scene(),sky=new T.Mesh(new T.BufferGeometry(),new T.ShaderMaterial({uniforms:air}));
const layers=new FlightLayers(scene,fixture.terra.group,sky,null,null,fixture.terra.material.uniforms);
const rain=layers.quad.material.uniforms,camera=new T.PerspectiveCamera(65,1,.18,1e8);
function curtain(eye,origin){
 camera.position.subVectors(eye,origin);
 layers.prepareShower(camera);
 return [rain.uRainX.value.clone(),rain.uRainZ.value.clone()];
}
const {uSeaRun:run,uSeaReach:reach,uSeaOffset:skin}=h.uniforms.surface;
const shift=(t,eye,origin,enabled=true)=>{
 h.prepare(fixture.stamp(eye,origin,t,enabled),eye,origin,fixture.source,()=>{});
 const local=boat.clone().sub(origin);
 const at=new T.Vector2(local.dot(run.value),local.dot(reach.value));
 return [skin.value.clone().add(at),wu.uSeaWash.value.clone().add(at)];
};
function same(a,b,why){for(let i=0;i<2;i++)assert(a[i].clone().sub(b[i]).length()<1e-8,why);}
try{
 h.setVesselDisplay(env,boat,wu);
 const observer=boat.clone().addScaledVector(up,3);
 const start=shift(0,observer,boat),axis=run.value.clone(),normal=reach.value.clone();
 const offset=boat.clone().addScaledVector(axis,37).addScaledVector(normal,-29);
 const rain0=curtain(observer,boat);
 assert(rain.uRainPath.value.x>.9&&rain.uRainPath.value.z<rain.uRainPath.value.w);
 assert.equal(rain.uRainNoise.value,air.uOptCloud.value);
 shift(0,observer,offset);
 same(rain0,curtain(observer,offset),'a rebase shifted the falling rain');
 const otherEye=observer.clone().addScaledVector(axis,-11).addScaledVector(normal,3);
 same(start,shift(0,otherEye,offset),'moving the eye or rebasing dragged the wind chart');
 const wind=env.instantaneousWind;
 const active=shift(1,otherEye,offset);
 const drift=new T.Vector2(wind.dot(axis),wind.dot(normal));
 assert(drift.length()>10);
 const rain1=curtain(otherEye,offset);
 // Drop a parcel through 3 m at the same horizontal speed as the
 // surface skin. The camera offset cancels from the world projection.
 assert(Math.abs(3600*rain1[0].w-(-11-.76*drift.x+.095*drift.x*3))<1e-6);
 assert(Math.abs(3600*rain1[1].w-(3-.76*drift.y+.095*drift.y*3))<1e-6);
 air.uWeatherHaze.value=0;curtain(otherEye,offset);
 assert.equal(rain.uRainPath.value.x,0);assert.equal(rain.uRainNoise.value,null);
 air.uWeatherHaze.value=.9;
 same(active,[start[0].clone().addScaledVector(drift,-.76),start[1].clone().addScaledVector(drift,-.0304)],'stalled wind transport');
 same(active,shift(1,observer,boat,false),'weather off moved the surface at pause');
 same(active,shift(1,otherEye,boat,true),'weather on moved the surface at pause');
 // A veer changes the incremental drift, not the existing texture frame.
 wind.copy(normal).multiplyScalar(7);
 const turned=shift(3,observer,boat);
 same(turned,[active[0].clone().add(new T.Vector2(0,-10.64)),
  active[1].clone().add(new T.Vector2(0,-.4256))],'wind veer');
 assert(run.value.distanceTo(axis)<1e-12&&reach.value.distanceTo(normal)<1e-12);
 same(start,shift(0,observer,boat),'clock rewind');
 h.clearVesselDisplay(wu);
 assert(!fixture.terra.material.uniforms.uSeaWash);
 curtain(observer,boat);assert.equal(rain.uRainPath.value.x,0);
 console.log('PASS first-scene vessel, eye, rebase, gust, surface film, veer, pause, weather and rewind');
}finally{layers.dispose(false);sky.geometry.dispose();sky.material.dispose();air.uOptCloud.value.dispose();fixture.dispose();}
