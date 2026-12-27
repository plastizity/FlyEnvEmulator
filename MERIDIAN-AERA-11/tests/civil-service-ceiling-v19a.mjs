// Civilian game-only service-ceiling check; not a real-aircraft certification model.
import assert from 'node:assert/strict';
import {PROFILES,availableThrust,densityAt,soundSpeedAt,dragCoefficient,liftCoefficient} from '../profiles.js';
const p=PROFILES.trainer,R=6371000,MU=3.986004418e14;
function best(h){const rho=densityAt(h),snd=soundSpeedAt(h),r=R+h,g=MU/r**2,qs=.5*rho*p.wingArea;let best=-Infinity;for(let i=0;i<=384;i++){const a=-.08+(p.positiveStall+.08)*i/384,cl=liftCoefficient(p,a);if(cl<=.04)continue;let v=Math.sqrt(g/(qs*cl/p.mass+1/r));for(let j=0;j<5;j++){const cd=dragCoefficient(p,a,0,false,cl,v/snd);v=Math.sqrt(g/(qs*(cl+cd*Math.tan(a))/p.mass+1/r));}if(v>1.3*p.maxMach*snd)continue;const drag=qs*v*v*dragCoefficient(p,a,0,false,cl,v/snd),t=availableThrust(p,rho,v,v/snd);best=Math.max(best,(t*Math.cos(a)-drag)*v/(p.mass*g));}return best;}
let lo=2000,hi=7000;for(let i=0;i<30;i++){const m=(lo+hi)*.5;if(best(m)>.508)lo=m;else hi=m;}const service=(lo+hi)/2;
assert(Math.abs(service-4267)<100);assert(best(4200)>0);assert(best(7000)<0);
console.log(JSON.stringify({gameEstimatedServiceCeilingM:service,manufacturerReferenceM:p.referenceCeilingM,excessAtReferenceMps:best(p.referenceCeilingM),criterion:'100 ft/min specific excess power estimate at fixed game weight, not flight certification',sources:['https://cessna.txtav.com/en/piston/cessna-skyhawk','https://www.faa.gov/sites/faa.gov/files/13_phak_ch11.pdf']},null,2));
