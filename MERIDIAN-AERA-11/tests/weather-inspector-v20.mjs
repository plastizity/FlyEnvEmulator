// Real MERIDIAN entry/renderer-state + DOM fixture; no emulated pixel or FPS claims.
import assert from 'node:assert/strict';
import {bootEntry} from './entry-dom-fixture.mjs';
const WX_PHASE={forming:'形成',growing:'发展',mature:'成熟',eroding:'侵蚀',dissipating:'消散',anchored:'固定天气锚点'};
const grab=(root,k)=>root.querySelector('[data-wxfield="'+k+'"]').textContent;
const pct=x=>Math.round(100*x)+'%';
async function snap(seed){
 const x=await bootEntry({href:'file:///tmp/MERIDIAN.html?seed=893&weatherSeed='+seed});
 const {sim,hudRoot,frame,THREE}=x,intro=hudRoot.querySelector('#fh-intro-page-2');
 hudRoot.querySelector('#fh-intro-tab-2').click();frame();const cells=intro.querySelectorAll('[data-wxcell]');assert.equal(cells.length,9);
 // Independent tangent basis geometry; no reads from HUD caches.
 const pos=sim.flight.pos.clone(),rad=pos.clone().normalize(),north=new THREE.Vector3(0,1,0).addScaledVector(rad,-rad.y).normalize(),east=new THREE.Vector3().crossVectors(north,rad).normalize();
 const calc=[];for(let i=1;i>=-1;i--)for(let j=-1;j<=1;j++){const w=sim.weather.sample(rad.clone().addScaledVector(north,i*30000/6371000).addScaledVector(east,j*30000/6371000).normalize().multiplyScalar(6372450),sim.worldSeconds);calc.push(w.cloudiness);}
 for(let i=0;i<cells.length;i++){assert.equal(cells[i].children[1].textContent,pct(calc[i]));assert.notEqual(cells[i].children[2].textContent,'—');}
 assert.equal(grab(intro,'regionalCoverage'),pct(calc.reduce((a,b)=>a+b,0)/9)+' · 9 点均值');
 const nav=k=>intro.querySelector('[data-wxmode="'+k+'"]').click();nav('profile');frame();
 const rows=sim.cloudVolumes.describeCenters(),bars=intro.querySelectorAll('[data-wxbar]').filter(n=>!n.hidden),detail=grab(intro,'cloudDetails');
 assert.equal(bars.length,Math.min(12,rows.length));
 rows.forEach((r,i)=>{assert(Object.hasOwn(WX_PHASE,r.lifecycleStage));assert(Number.isFinite(r.coreDensity));assert(detail.includes(WX_PHASE[r.lifecycleStage]));assert(detail.includes('核点相对密度 '+pct(r.coreDensity)));if(r.lifecycleStage==='anchored')assert.equal(r.lifecyclePhase,null);else assert(detail.includes('周期 '+pct(r.lifecyclePhase)));
 const unit=Number.parseFloat(grab(intro,'profileScale').split('–')[1])*1000,h=bars[i].children[0].style;
 assert(Math.abs(parseFloat(h.bottom)-100*r.base/unit)<.01);assert(Math.abs(parseFloat(h.height)-100*(r.top-r.base)/unit)<.01);});
 assert.equal(grab(intro,'altitudeM'),Math.round(pos.length()-6371000).toLocaleString('en-US')+' m');assert(grab(intro,'band')!=='—');
 nav('render');frame();const st=sim.cloudVolumes.stats;assert.equal(grab(intro,'renderSubmitted'),String(st.visibleCells));assert.equal(grab(intro,'renderCandidates'),String(st.candidates));assert.equal(grab(intro,'renderCap'),String(st.maxCells));assert.equal(grab(intro,'renderSteps'),String(st.steps));
 const lights=sim.scene.children.filter(n=>n.isLight),sun=lights.find(l=>l.isDirectionalLight),ambient=lights.find(l=>l.isHemisphereLight);assert(sun&&ambient);assert.equal(grab(intro,'measuredDirect'),sun.intensity.toFixed(2));assert.equal(grab(intro,'measuredAmbient'),ambient.intensity.toFixed(2));assert.equal(grab(intro,'shadowGain'),sim.terrain.material.uniforms.uShadowGain.value.toFixed(2));
 return {x,intro,nav,calc,seed,stages:rows.map(r=>r.lifecycleStage),core:rows.map(r=>r.coreDensity.toFixed(3)),submitted:st.visibleCells,candidates:st.candidates,mean:grab(intro,'regionalCoverage'),directional:grab(intro,'measuredDirect')};
}
const a=await snap(0),b=await snap(42),c=await snap(0);assert.deepEqual(a.calc,c.calc);assert.deepEqual(a.stages,c.stages);assert.notDeepEqual(a.calc,b.calc);
// Inspect real, non-anchored regional cells at 10 km; no synthetic stage or timing.
const remote=await bootEntry({href:'file:///tmp/MERIDIAN.html?seed=893&weatherSeed=42'}),remotePage=remote.hudRoot.querySelector('#fh-intro-page-2');remote.hudRoot.querySelector('#fh-intro-tab-2').click();const stagesSeen=new Set();let remoteChecks=0;
outer:for(let lat=-70;lat<=70;lat+=21)for(let lon=-177;lon<175;lon+=32){const y=lat*Math.PI/180,a=lon*Math.PI/180;remote.sim.flight.pos.set(Math.cos(y)*Math.cos(a),Math.sin(y),-Math.cos(y)*Math.sin(a)).multiplyScalar(6381000);remotePage.querySelector('[data-wxmode="profile"]').click();remote.frame();
 const active=remote.sim.cloudVolumes.describeCenters().filter(q=>q.lifecycleStage!=='anchored'),detail=grab(remotePage,'cloudDetails');
 for(const r of active){assert(detail.includes(WX_PHASE[r.lifecycleStage]+' · 周期 '+pct(r.lifecyclePhase)));assert(detail.includes('核点相对密度 '+pct(r.coreDensity)));stagesSeen.add(r.lifecycleStage);remoteChecks++;}
 if(stagesSeen.size===5)break outer;
}
assert.equal(stagesSeen.size,5,'formation, growth, mature, erosion, dissipation must derive from real world cells');
const {sim,hudRoot,frame,nativeModules,THREE}=c.x;hudRoot.querySelector('[data-preaction="weather"]').click();for(let i=0;i<18;i++)frame();
assert.equal(grab(c.intro,'regionalCoverage'),'—');assert.equal(grab(c.intro,'weatherSeed'),'0');assert.equal(grab(c.intro,'measuredDirect'),'—');assert.equal(grab(c.intro,'cloudDetails'),'—');
for(const bar of c.intro.querySelectorAll('[data-wxbar]'))assert(bar.hidden);
hudRoot.querySelector('[data-preaction="weather"]').click();hudRoot.querySelector('#fh-start').click();frame();hudRoot.querySelector('[data-do="help"]').click();hudRoot.querySelector('#fh-help-tab-2').click();frame();const help=hudRoot.querySelector('#fh-help-page-2');
assert.match(grab(help,'regionalCoverage'),/^\d+%/);assert.equal(help.querySelector('[data-wxdiag="region"]').hidden,false);assert.equal(c.intro.querySelector('[data-wxdiag="render"]').hidden,false);
help.querySelector('[data-wxmode="profile"]').click();frame();assert.equal(help.querySelector('[data-wxdiag="profile"]').hidden,false);
const hud=new nativeModules['./hud.js'].HUD({}),w=hud.welcome;hud.selectPage('intro',2);
const f={q:new THREE.Quaternion(),pos:new THREE.Vector3(1,0,0).multiplyScalar(6771000),vel:new THREE.Vector3(0,0,0)};
function tick(data,on=true){hud.wxUpdated=-Infinity;hud.update(f,{weatherInfo:data,weatherEnabled:on});}
tick({altitudeM:400000,regionSamples:[],cloudRecords:[],cloudRenderer:{candidates:0,visibleCells:0,steps:8,maxCells:5}});
assert.equal(grab(w,'regionalCoverage'),'—');assert.match(grab(w,'renderSummary'),/没有局部候选/);assert.match(grab(w,'profileNote'),/高于图表上限/);assert(w.querySelector('[data-wxline]').hidden);
tick({altitudeM:1240,cloudRecords:[{id:'future',species:'cirrus',base:1000,top:2000,opacity:.45}],regionSamples:[0,0,0,0,0,0,0,0,0]});
assert.equal(grab(w,'regionalCoverage'),'0% · 9 点均值');assert.match(grab(w,'cloudDetails'),/阶段未提供/);assert.match(grab(w,'cloudDetails'),/核点相对密度 —/);assert.equal(grab(w,'renderSubmitted'),'—');assert(!w.querySelector('[data-wxline]').hidden);
tick({altitudeM:-20,inspectorSubmerged:true,regionSamples:[],cloudRecords:[]});assert.match(grab(w,'profileNote'),/水下不采样/);assert.equal(grab(w,'regionalCoverage'),'—');
console.log(JSON.stringify({status:'PASS',scope:'real main entry, Three scene state, CPU weather / local densities, DOM with traversal renderer (not pixels)',seeds:[a,b].map(({seed,stages,core,submitted,candidates,mean,directional})=>({seed,stages,core,submitted,candidates,mean,directional})),regionalReality:{stages:Array.from(stagesSeen).sort(),records:remoteChecks},independent9pointResampling:true,sameSeedReplay:true,differentSeeds:true,introAndPausedMenu:true,disabledMissingClearSubmergedAndAboveChart:true}));
