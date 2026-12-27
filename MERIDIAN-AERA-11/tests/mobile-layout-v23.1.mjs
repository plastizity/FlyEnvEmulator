import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bootEntry} from './entry-dom-fixture.mjs';
const {nativeModules}=await bootEntry();
let started=null;const hud=new nativeModules['./hud.js'].HUD({onStart:e=>{started=e}});
const panels=[hud.welcome,hud.helpEl];
const keys=['orientation','fullscreen','viewport','visualViewport','secureContext','sensorAPI','permission','permissionsQuery','browser','touchLayout','permissionOrientation','permissionMotion','policy','listenerState','orientationEvents','orientationRaw','absoluteEvents','absoluteRaw','motionEvents','motionRaw','sensorData','source','calibration','pitchRoll','motionCommand','flightInput','controlMode','fallbackReason'];
const states=[['off',false,false,false,true,false],['requesting',false,true,false,false,false],['waiting',true,true,false,false,false],['active',true,true,true,false,true],['stale',true,true,false,true,false],['nodata',true,true,false,true,false],['denied',false,false,false,true,false],['unsupported',false,false,false,true,false]];
let values=0;
for(const [state,enabled,requested,active,retryable,hasFreshData] of states){
 const diagnostics=Object.fromEntries(keys.map(k=>[k,state+'/'+k]));
 hud.setMotionStatus({state,enabled,requested,active,retryable,hasFreshData,sensitivity:1,diagnostics});
 for(const p of panels){for(const[k,v]of Object.entries(diagnostics)){assert.equal(p.querySelector('[data-motdiag="'+k+'"]').textContent,v);++values;}
 assert.equal(p.querySelector('[data-motcmd="enable"]').disabled,state==='requesting'||state==='permission');assert.equal(p.querySelector('[data-motcmd="center"]').disabled,!(enabled&&hasFreshData));assert.equal(p.querySelector('[data-motcmd="disable"]').disabled,false);}
 hud.setMotionStatus({state,enabled,requested,active,retryable,hasFreshData,sensitivity:1,diagnostics:{...diagnostics,pitchRoll:'1.0° / 2.0°'}});
 for(const p of panels)assert.equal(p.querySelector('[data-motdiag="pitchRoll"]').textContent,'1.0° / 2.0°');
}
hud.root.querySelector('#fh-start').click();assert.equal(started.type,'click');assert.equal(hud.root.dataset.state,'flying');assert.equal(hud.welcome.hidden,true);
const css=readFileSync('hud.css','utf8'),html=readFileSync('index.html','utf8');
assert.match(html,/viewport-fit=cover/);assert.match(html,/#flight-view\{[^}]*--vv-width[^}]*--vv-height/);assert.match(css,/#fh-shell\{[^}]*--vv-width[^}]*--vv-height/);
const mobile=css.slice(css.indexOf('/* Mobile compatibility:'));
for(const x of ['safe-area-inset-left','safe-area-inset-right','safe-area-inset-top','safe-area-inset-bottom','[data-vv-layout="landscape"]','[data-vv-height="short"]','overflow-y:auto','grid-template-columns:repeat(3,var(--touch-cell-w))','grid-template-columns:repeat(2,var(--touch-cell-w))','--touch-cell-h:clamp(44px','--touch-w:calc(var(--vv-width','--touch-h:calc(var(--vv-height'])assert.ok(mobile.includes(x),x);
assert.doesNotMatch(mobile,/transform\s*:\s*rotate/);assert.match(css,/#fh-shell \.fh-touch\{display:none\}/);
const clamp=(a,x,b)=>Math.min(b,Math.max(a,x));
const cases=[{w:568,h:320,l:44,r:0},{w:568,h:320,l:0,r:44},{w:667,h:280,l:44,r:44},{w:844,h:390,l:47,r:47},{w:320,h:568,l:0,r:0},{w:390,h:844,l:0,r:0},{w:640,h:239,l:38,r:38,t:6,b:16},{w:680,h:288,l:12,r:12,t:5,b:12}];
for(const c of cases){const{w,h,l,r,t=0,b=0}=c,land=w>h,aw=w-Math.max(6,l)-Math.max(6,r),ah=h-Math.max(6,t)-Math.max(6,b);const cw=Math.min(88,(aw-(land?32:24))/(land?5:4)),ch=clamp(44,land?(ah-150)/2:ah*.105,62),gap=4;const power=(land?3:2)*cw+(land?2:1)*gap,dpad=2*cw+gap,stick=land?Math.min(148,2*ch+gap,2*cw+gap):Math.min(148,2*cw+gap,ah*.29);const dockH=Math.max(stick,(land?2:3)*ch+(land?1:2)*gap);assert.ok(power+Math.max(dpad,stick)+8<=aw,JSON.stringify(c));assert.ok(dockH<=ah,JSON.stringify(c));}
console.log(`PASS: ${values} diagnostic values across 8 states and 2 panels, button gating, same-state diagnostic refresh, original start click, eight conservative bounded dock arithmetic checks with safe-area and viewport-height cases, CSS declarations; DOM fixture and source/width arithmetic, not browser/device layout.`);
