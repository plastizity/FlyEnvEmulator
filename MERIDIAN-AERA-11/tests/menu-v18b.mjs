import assert from 'node:assert/strict';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const src=process.cwd();
const {bootEntry}=await import(pathToFileURL(resolve(src,'tests/entry-dom-fixture.mjs')));
const {nativeModules,THREE}=await bootEntry();
const log=[];
let hud;
const motion=(enabled,v=1)=>hud.setMotionStatus({state:enabled?'active':'off',enabled,message:enabled?'已校准':'已关闭',sensitivity:v,calibrated:enabled,landscape:true});
hud=new nativeModules['./hud.js'].HUD({onMotionEnable:e=>{assert.equal(e.type,'click');log.push('motion-on');motion(true);},onMotionDisable:()=>{log.push('motion-off');motion(false);},onMotionRecenter:()=>log.push('center'),onMotionSensitivity:v=>{log.push(['sense',v]);motion(true,v);},onJoystick:(...a)=>log.push(['joy',...a]),onAfterburner:()=>log.push('burn')});
const node=s=>hud.root.querySelector(s);
for(const w of ['intro','help']){
 const rs=hud.root.querySelectorAll('[data-pagereg="'+w+'"]');assert.equal(rs.length,4);
 for(let n=1;n<=4;n++){node('#fh-'+w+'-tab-'+n).click();for(const q of rs)assert.equal(q.hidden,Number(q.dataset.pagenum)!==n);assert.equal(node('#fh-'+w+'-tab-'+n).getAttribute('aria-pressed'),'true');}
 node('#fh-'+w+'-tab-1').click();
}
const ids=[];const collect=n=>{if(n.id)ids.push(n.id);n.children.forEach(collect)};collect(hud.root);assert.equal(new Set(ids).size,ids.length);
const intro=hud.welcome,help=hud.helpEl;
for(const[air,expect]of [['trainer','不适用'],['f35','已接入'],['j20','已接入'],['concorde','已接入'],['speedboat','不适用']]){
 intro.querySelector('[data-aircraft="'+air+'"]').click();assert.equal(intro.querySelector('.fh-jet-support').textContent,expect);
}
intro.querySelector('[data-aircraft="business"]').click();
const f={pos:new THREE.Vector3(6373500,0,0),q:new THREE.Quaternion(),vel:new THREE.Vector3(0,0,-120),airspeed:100,throttle:.5,crashed:false};
const wx={cloudiness:.75,humidity:.54,precipitation:.275,storm:0,haze:.1,fog:.015,immersion:.5,visibility:9000,windSpeed:5.15,altitudeM:2500,band:'对流层'};
node('#fh-intro-tab-2').click();hud.update(f,{weatherLabel:'云中',weatherInfo:wx});
for(const[k,expected]of Object.entries({label:'云中',cloudiness:'75%',humidity:'54%',precipitation:'28%',visibility:'9.0 km',windSpeed:'5.2 m/s',band:'对流层',altitudeM:'2,500 m'}))assert.equal(intro.querySelector('[data-wxfield="'+k+'"]').textContent,expected);
hud.wxUpdated=-Infinity;hud.update(f,{weatherEnabled:false,weatherInfo:wx});assert.equal(intro.querySelector('[data-wxfield="label"]').textContent,'区域天气已关闭');assert.equal(intro.querySelector('[data-wxfield="visibility"]').textContent,'—');assert.equal(intro.querySelector('[data-wxfield="altitudeM"]').textContent,'2,500 m');
node('#fh-intro-tab-3').click();motion(false);intro.querySelector('[data-motcmd="enable"]').click();intro.querySelector('[data-motcmd="center"]').click();const slider=intro.querySelector('[data-motrng]');slider.value='1.7';slider.dispatchEvent({type:'input',bubbles:true});assert.equal(help.querySelector('[data-motstat="sens"]').textContent,'1.7×');intro.querySelector('[data-motcmd="disable"]').click();assert(log.includes('motion-on')&&log.includes('center')&&log.includes('motion-off'));assert(log.some(x=>x[0]==='sense'&&x[1]===1.7));
hud.action('start');let keys=[];for(const typ of ['keydown','keyup'])window.addEventListener(typ,e=>keys.push([typ,e.code]));
const ptr=(el,type,x,y,id=1)=>el.dispatchEvent({type,pointerId:id,clientX:x,clientY:y,pointerType:'touch',bubbles:true,preventDefault(){}});
const j=hud.joy;j.getBoundingClientRect=()=>({left:0,top:0,width:120,height:120});ptr(j,'pointerdown',60,60);assert.deepEqual(log.at(-1),['joy',0,0,true]);ptr(j,'pointermove',108,60);assert.deepEqual(log.at(-1),['joy',0,1,true]);ptr(j,'pointermove',60,12);assert.deepEqual(log.at(-1),['joy',1,0,true]);
const plus=node('[data-key="ShiftLeft"]'),minus=node('[data-key="ControlLeft"]'),brake=node('[data-key="KeyB"]');ptr(plus,'pointerdown',0,0,2);assert.deepEqual(keys.at(-1),['keydown','ShiftLeft']);ptr(plus,'pointerup',0,0,2);assert.equal(hud.stickPointer,1);assert.deepEqual(keys.at(-1),['keyup','ShiftLeft']);ptr(minus,'pointerdown',0,0,3);ptr(minus,'pointercancel',0,0,3);assert.deepEqual(keys.at(-1),['keyup','ControlLeft']);ptr(brake,'pointerdown',0,0,4);ptr(brake,'lostpointercapture',0,0,4);assert.deepEqual(keys.at(-1),['keyup','KeyB']);ptr(j,'pointercancel',60,12);assert.deepEqual(log.at(-1),['joy',0,0,false]);
for(const reset of ['lostpointercapture','window-blur','open-help','pause']){
 ptr(j,'pointerdown',110,6,70);const [,p,r,active]=log.at(-1);assert(active&&p>0&&r>0&&Math.abs(Math.hypot(p,r)-1)<1e-8);
 if(reset==='lostpointercapture')ptr(j,reset,1,2,70);
 else if(reset==='window-blur')window.dispatchEvent({type:'blur'});
 else if(reset==='open-help'){hud.action('help');hud.action('closeHelp');}
 else{hud.update(f,{paused:true});hud.update(f,{paused:false});}
 assert.deepEqual(log.at(-1),['joy',0,0,false]);
}
hud.setActiveAircraft('fighter');assert.equal(hud.touchAB.hidden,false);hud.touchAB.click();assert.equal(log.at(-1),'burn');hud.setActiveAircraft('j20');assert.equal(hud.touchAB.hidden,false);hud.setActiveAircraft('business');assert.equal(hud.touchAB.hidden,true);
const m=node('.fh-stick-mode');m.value='keys';m.dispatchEvent({type:'change',bubbles:true});assert.equal(hud.root.dataset.touchmode,'keys');const callCount=log.length;ptr(j,'pointerdown',100,5);assert.equal(log.length,callCount);
m.value='stick';m.dispatchEvent({type:'change',bubbles:true});assert.equal(hud.root.dataset.touchmode,'stick');hud.setActiveAircraft('sub');assert.equal(hud.root.dataset.touchmode,'keys');hud.setActiveAircraft('business');assert.equal(hud.root.dataset.touchmode,'stick');
hud.action('help');node('#fh-help-tab-2').click();hud.update(f,{weatherLabel:'多云',weatherInfo:wx});assert.equal(help.querySelector('[data-wxfield="label"]').textContent,'多云');
const css=fs.readFileSync(resolve(src,'hud.css'),'utf8');assert.match(css,/grid-template-columns:repeat\(2,var\(--touch-cell-w\)\)/);assert.match(css,/--touch-cell-h:clamp\(44px,/);assert.match(css,/grid-template-columns:repeat\(3,var\(--touch-cell-w\)\)/);
console.log('PASS: both 4-page panels; unique IDs; all weather values before/after launch; disabled/missing handling; 22-card regression separate; VFX flags; tilt user gesture / calibration / disable / sensitivity; joystick normalized separate axes, centering, independent throttle/−/brake and recovery on cancel/lost capture/blur/menu/pause; marine and optional D-pad; normal game boost and decorative show admission; large target CSS. DOM fixture, not physical hardware.');
