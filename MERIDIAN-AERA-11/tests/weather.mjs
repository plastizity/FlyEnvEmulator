import {WeatherPresentation} from '../weather-presentation.js';
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {WeatherSystem} from '../weather.js';
const R=6371000,D=Math.PI/180,TAU=2*Math.PI;
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const pos=(lat,lon,alt=250)=>V(Math.cos(lat*D)*Math.cos(lon*D),Math.sin(lat*D),-Math.cos(lat*D)*Math.sin(lon*D)).multiplyScalar(R+alt);
const coast=pos(30.87,17.30,0).normalize(),east=V(-Math.sin(17.30*D),0,-Math.cos(17.30*D)),north=V().crossVectors(coast,east);
const route=north.clone().multiplyScalar(Math.cos(135*D)).addScaledVector(east,Math.sin(135*D)),across=east.clone().multiplyScalar(Math.cos(135*D)).addScaledVector(north,-Math.sin(135*D));
const coastAt=(f,r=0,h=3500)=>coast.clone().multiplyScalar(R).addScaledVector(route,f*1000).addScaledVector(across,r*1000).normalize().multiplyScalar(R+h);
let n=0;const test=(label,fn)=>{fn();n++;console.log('✓',label);};
const sc=new T.Scene(),wx=new WeatherSystem(0x0c0ff33),wxDisplay=new WeatherPresentation(sc,wx),same=new WeatherSystem(0x0c0ff33),other=new WeatherSystem(123);
const rounded=(x,n=3)=>+x.toFixed(n);
test('seed replay is repeatable; no sample mutation across independent calls',()=>{
 const posn=pos(62.17,-84,2450),a=wx.sample(posn,173.3),b=same.sample(posn,173.3);
 assert.deepEqual(a,b);assert.deepEqual(a,wx.sample(posn,173.3));assert.notDeepEqual(a,other.sample(posn,173.3));
 const o={wind:V()},w=o.wind;assert.equal(wx.sample(posn,512,o),o);assert.equal(o.wind,w);assert.deepEqual(a,b);
});
test('all weather regimes have significant planetary coverage; values and wind stay bounded',()=>{
 const g={},dirs=6000;let maxWind=0;
 for(let i=0;i<dirs;i++){const y=(i+.5)*2/dirs-1,a=2.399963229728653*i,p=V(Math.cos(a)*Math.sqrt(1-y*y),y,Math.sin(a)*Math.sqrt(1-y*y)).multiplyScalar(R+1800);
  const v=wx.sample(p,921,wx.current);g[v.label]=(g[v.label]||0)+1;
  for(const key of ['cloudiness','precipitation','haze','storm','humidity'])assert.ok(v[key]>=0&&v[key]<=1,key);
  assert.ok(v.visibility>=1350-1e-8&&v.visibility<=140000+1e-8);assert.ok(v.wind.length()<=26);
  maxWind=Math.max(maxWind,v.wind.length());assert.ok(Math.abs(v.wind.dot(p)/p.length())<=1.051);
 }
 assert.ok((g['晴朗']||0)>dirs*.07);assert.ok((g['阴天']||0)>dirs*.04);assert.ok((g['阵雨']||0)>dirs*.06);assert.ok((g['风暴']||0)>dirs*.02);
 console.log('  coverage',g,'wind max',rounded(maxWind),'m/s');
});
test('same physical point is continuous on dateline and poles; finite at surface and in orbit',()=>{
 for(const [a,b] of [[pos(30,-180),pos(30,180)],[pos(90,0),pos(90,175)],[pos(-90,42),pos(-90,-144)],[pos(-34,179.999999999),pos(-34,-179.999999999)]]){
   for(const t of [0,3300,90000]){const x=wx.sample(a,t),y=wx.sample(b,t);assert.ok(x.wind.distanceTo(y.wind)<1e-6);assert.ok(Math.abs(x.cloudiness-y.cloudiness)<1e-7);}
 }
});
test('every tested seed has an initially dry coastline and reachable rain; optional storm nearby',()=>{
 let nearest=[Infinity,-Infinity];
 for(let seed=0;seed<64;seed++){
   const a=new WeatherSystem(seed),clear=a.sample(coastAt(0),0);
   assert.ok(clear.precipitation<.01&&clear.haze<.06,seed+' dry departure');
   let first=Infinity,storm=false;
   for(let f=0;f<=36;f+=.5){const v=a.sample(coastAt(f),0,a.current);if(v.precipitation>.4)first=Math.min(first,f);
     for(const r of [-5,0,5]){if(a.sample(coastAt(f,r),0,a.current).storm>.7)storm=true;}}
   assert.ok(first>=4&&first<=17,'first rain '+first);assert.ok(storm);nearest=[Math.min(nearest[0],first),Math.max(nearest[1],first)];
 }
 console.log('  first substantial rain on departure-track km',nearest);
});
test('cells drift continuously in simulation time; orbital and upper-deck wind/precip/haze gates',()=>{
 let change=0;for(const hr of [0,1,8,32])for(let f=0;f<54;f+=.23){
    const p=coastAt(f),a=wx.sample(p,hr*3600),b=wx.sample(p,hr*3600+.01),c=wx.sample(p,hr*3600+240);
    assert.ok(Math.abs(a.humidity-b.humidity)<.00004);assert.ok(a.wind.distanceTo(b.wind)<.02);change=Math.max(change,Math.abs(a.humidity-c.humidity));
 }assert.ok(change>.035);
 const [f,r]=[wx.cells[1].x,wx.cells[1].y];const low=wx.sample(coastAt(f,r,1500),0);
 const above=wx.sample(coastAt(f,r,10000),0),orbit=wx.sample(coastAt(f,r,4e5),0);
 assert.ok(low.storm>.9&&low.precipitation>.9&&low.visibility<1800&&low.haze>.80);
 assert.equal(above.precipitation,0);assert.equal(above.haze,0);assert.equal(above.storm,0);assert.equal(above.visibility,140000);
 assert.equal(orbit.wind.length(),0);assert.equal(orbit.label,'太空');
});
test('warm rain and cold snow rebase near camera, two bounded phase draws, reuse geometry, honor pause/toggle',()=>{
 const warm=coastAt(wx.cells[1].x,wx.cells[1].y,650),cold=coastAt(wx.cells[1].x,wx.cells[1].y,3500),cam=new T.PerspectiveCamera(65,1,.18,1e8);
 const s=wx.sample(warm,0),f={pos:warm,vel:route.clone().multiplyScalar(121),time:0};
 const g=wxDisplay.rain.geometry,sg=wxDisplay.snow.geometry;assert.equal(sc.children.length,1);assert.ok(g.getAttribute('position').count<=850);
 assert.ok(s.liquidFraction>.99&&s.precipitation>.9);assert.equal(wxDisplay.update(f,warm,.016,1,cam,true,s),s);assert.ok(wxDisplay.rain.visible&&!wxDisplay.snow.visible);assert.ok(wxDisplay.rain.position.length()<15);
 assert.ok(g.drawRange.count<=840&&g.drawRange.count>600);
 f.time=1;wxDisplay.update(f,warm,1,1,cam,true,s);
 const phase=wxDisplay.rain.material.uniforms.uPhase.value.clone();wxDisplay.update(f,warm,0,1,cam,true,s);assert.ok(phase.distanceTo(wxDisplay.rain.material.uniforms.uPhase.value)<1e-12);
 const snow=wx.sample(cold,2);f.pos=cold;f.time=2;assert.ok(snow.solidFraction>.99&&snow.precipitation>.9);
 assert.equal(wxDisplay.update(f,cold,.016,1,cam,true,snow),snow);assert.ok(!wxDisplay.rain.visible&&wxDisplay.snow.visible);assert.ok(wxDisplay.snow.position.length()<15);
 assert.ok(Math.abs(snow.liquidMmHr+snow.solidMmHr-snow.precipitationMmHr)<1e-9);
 const snowphase=wxDisplay.snow.material.uniforms.uPhase.value.clone();wxDisplay.update(f,cold,0,1,cam,true,snow);assert.ok(snowphase.distanceTo(wxDisplay.snow.material.uniforms.uPhase.value)<1e-12);
 wxDisplay.update(f,cold,.016,1,cam,false,null);assert.equal(wxDisplay.rain.visible,false);assert.equal(wxDisplay.snow.visible,false);assert.equal(wxDisplay.rain.geometry,g);assert.equal(wxDisplay.snow.geometry,sg);
});
test('cloud shader hook honors H off, no extra pass and restores the previous material',()=>{
 const m=new T.ShaderMaterial({vertexShader:'void main(){vNormal=normalize(position);}',fragmentShader:'void main(){float alpha=cov*1.;gl_FragColor=vec4(color,alpha);}'});
 const v=m.vertexShader,f=m.fragmentShader;
 const descriptor=Object.freeze({generation:1,root:m,secondary:Object.freeze([]),tile:null,isCurrent:()=>true});assert.ok(wxDisplay.bindCloudMaterial(descriptor));assert.ok(wxDisplay.bindCloudMaterial(descriptor));assert.equal((m.vertexShader.match(/float wxGlobal/g)||[]).length,1);
 assert.ok(m.vertexShader.includes('vWxFront=wxGlobal'));assert.ok(m.fragmentShader.includes('wxHumidity(n)'));assert.ok(!m.fragmentShader.includes('sampler2D'));
 wxDisplay.update({pos:coastAt(0),time:2},coastAt(0),0,0,new T.PerspectiveCamera(),true,wx.current);assert.equal(m.uniforms.wxOn.value,1);
 wxDisplay.update(null,null,0,0,null,false,null);assert.equal(m.uniforms.wxOn.value,0);
 wxDisplay.dispose();assert.equal(m.vertexShader,v);assert.equal(m.fragmentShader,f);assert.equal(sc.children.length,0);assert.equal(m.uniforms.wxOn,undefined);
 m.dispose();
});
console.log(n+'/7 weather test groups passed.');
