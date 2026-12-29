// node tests/marine-front-11.mjs
// Follow the film links through the departure and vessel APIs without a renderer.
import assert from 'node:assert/strict';
import {filmDeparture,HUD,readTerrainSite,readWeatherSeed} from '../hud.js';
import {R} from '../terrain.js';
import {WeatherSystem} from '../weather.js';
import {MarineState} from '../marine-physics.js';
import {findOceanSpawn,findReefDive,findSeaFront,oceanDepth} from '../ocean-floor.js';
import {sampleSeaEnvironment} from '../ocean-waves.js';

const source='file:///sky.html?sea=storm&dive=open&pickOnce=1&terrainSite=dunes&renderAudit=1#viewer';
const shots=[
 ['front','yacht',35,16.4,'雨带前缘'],
 ['storm','earthrace',35,13.4,'风暴海域'],
 ['reef','sub',893,13.4,'珊瑚礁']
];
const near=(a,b,e)=>assert(Math.abs(a-b)<e,`${a} / ${b}`);
const h=1/30,report={};
function launch(wx,site,id,enabled=true){
 const {unit,heading}=site;
 const s=new MarineState(id,oceanDepth,unit).reset(unit,heading);
 s.setOceanEnvironment(wx,enabled,0);
 assert(s.pos.clone().normalize().distanceTo(unit)<1e-12);
 near(s.heading,heading,1e-8);
 assert.equal(s.depth,id==='sub'?12:0);
 return s;
}
function sail(s,wx,enabled,seconds){
 const start=s.pos.clone().normalize(),speed=s.horizontalSpeed;
 for(let i=0;i<seconds*30;i++){
  s.setOceanEnvironment(wx,enabled,s.time);s.step(h);
  assert(!s.blockedBy&&!s.crashed&&!s.nearShore);
  assert(s.bottomClearance>=s.profile.clearance);
  near(s.q.length(),1,1e-9);
 }
 near(start.distanceTo(s.pos.clone().normalize())*R,seconds*speed,.01);
}

for(const [shot,id,seed,hour,label] of shots){
 const url=new URL(filmDeparture(source,shot)),p=url.searchParams,sea=p.get('sea');
 assert.equal(url.pathname,'/sky.html');assert.equal(url.hash,'#viewer');
 assert.equal(p.get('renderAudit'),'1');assert.equal(p.get('cinema'),'1');
 assert(!p.has('pickOnce')&&!p.has('dive'));
 assert.equal(readTerrainSite(url.href),'coast');assert.equal(p.get('seed'),'893');
 assert.equal(sea,shot==='reef'?null:shot);
 assert.equal(readWeatherSeed(url.href),seed);assert.equal(+p.get('sunHour'),hour);
 assert.equal(p.get('aircraft'),id);
 const wx=new WeatherSystem(seed);
 const site=sea?findSeaFront(wx,0,sea==='storm'):findReefDive(findOceanSpawn());
 const s=launch(wx,site,id),env=s.seaEnvironment;
 // Exercise the same berth formatter used before and after the spawn resolves.
 const text={},hud=Object.assign(Object.create(HUD.prototype),{
  cb:{seaRoute:sea},openDive:!!sea,set(k,v){text[k]=v;}
 });
 hud.showBerth(id);assert.equal(text.berth,label);
 hud.showBerth(id,s);
 assert.equal(text.berth,label+' · 水深 '+Math.round(s.waterDepth)+' 米');
 assert(text['start-note'].includes(label));
 assert(sea?s.waterDepth>45:s.waterDepth>=18&&s.waterDepth<=23);
 report[shot]={depthM:s.waterDepth,hsM:env.significantHeight,windMps:env.windSpeed,rainMmH:env.rainRate};
 sail(s,wx,true,5);
 // Disabling weather on the water blends to the same fallback as a cold
 // weather-off launch and never changes propulsion or the selected route.
 const fresh=launch(wx,site,id,false),rain=env.rainRate;
 assert.equal(s.setOceanEnvironment(wx,false,s.time).rainRate,rain);
 sail(s,wx,false,10);sail(fresh,wx,false,3);
 assert.deepEqual(env.amplitudes,fresh.seaEnvironment.amplitudes);
 assert(!env.instantaneousWind.lengthSq()&&!env.seaWind.lengthSq()&&!env.rainRate&&!env.cloudiness);
}
assert(report.storm.windMps>report.front.windMps&&report.front.rainMmH>0);
for(const flight of ['coast','archipelago','redwood']){
 const url=new URL(filmDeparture(filmDeparture(source,'front'),flight));
 assert(!url.searchParams.has('sea'));
 assert.equal(readTerrainSite(url.href),flight);
}

// The edge points at the moving weather cell. The deep-water core berth
// may be offset from its centre, so compare weather at the actual berths.
for(const seed of [35,0,893,42]){
 const wx=new WeatherSystem(seed),edge=findSeaFront(wx),core=findSeaFront(wx,0,true);
 const a=sampleSeaEnvironment(wx,true,edge.unit,0),b=sampleSeaEnvironment(wx,true,core.unit,0);
 assert(b.rainRate>a.rainRate+30&&b.significantHeight>a.significantHeight+1&&b.storm>a.storm);
 const centre=wx.frontDirection(1,0),distance=edge.unit.distanceTo(centre)*R;
 const s=launch(wx,edge,'speedboat');
 sail(s,wx,true,4);
 near(distance-s.pos.clone().normalize().distanceTo(centre)*R,s.horizontalSpeed*4,.01);
 sail(launch(wx,core,'sub'),wx,true,4);
 assert(findSeaFront(wx,120).unit.distanceTo(edge.unit)*R>50);
 assert.deepEqual(findSeaFront(wx,0),edge);
 assert.deepEqual(findSeaFront(wx,0,true),core);
}
console.log('PASS marine film links, navigability and weather fronts',report);
