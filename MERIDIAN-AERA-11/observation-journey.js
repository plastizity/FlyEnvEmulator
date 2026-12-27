// A five-chapter planetary CINEMA CAMERA. It owns no vehicle, engine, physical
// state, navigation, force, guidance or solver. All views use one fixed radial
// world column; only editorial camera height/framing and a decorative window
// change. Sun, weather, sky, terrain and renderer remain the production ones.
const LIMIT=72,R0=6371000,D=Math.PI/180;
export const OBSERVATION_DURATION=LIMIT;
export const OBSERVATION_CHAPTERS=Object.freeze([
 Object.freeze({at:0,  title:'岸上微光',eyebrow:'01 / COAST',text:'从窗沿望出去，地面与天空在同一条远线上相遇。'}),
 Object.freeze({at:13, title:'云层之间',eyebrow:'02 / CLOUDS',text:'近处的云缓缓让开；回望远方，是另一层天色。'}),
 Object.freeze({at:29, title:'蓝色薄边',eyebrow:'03 / BLUE LIMB',text:'地平线开始弯曲，蓝色的大气收成一条窄边。'}),
 Object.freeze({at:45, title:'星下静观',eyebrow:'04 / STILLNESS',text:'在地球弧面与深色天空之间，停留片刻。'}),
 Object.freeze({at:59, title:'归来余晖',eyebrow:'05 / HOMECOMING',text:'视线回到海岸。窗边的一线琥珀色，替这段旅程收尾。'})
]);
// time(s), metres ABOVE THE SELECTED TERRAIN, pitch FROM local horizon (deg),
// geographic viewing azimuth (deg), vertical FOV (deg), warm cabin-light grade.
// These are film keyframes, not a simulated path or published vehicle data.
const K=[
 [0, 360,  3.0,126,62,.13],[6,850,1.6,127,60,.19],[13,2800,-2.8,126,58,.31],
 [18,5000,-3.5,125,57,.22],[24,8600,-2.0,125,58,.12],
 [29,15800,-3.4,126,61,.075],[36,39700,-6.0,128,64,.045],
 [45,82500,-9.6,131,66,.06],[51,102000,-11.4,134,65,.045],
 [56,102000,-11.4,137,65,.055],[59,70000,-9.0,138,64,.11],
 [64,28500,-5.8,136,62,.28],[69,4200,-2.0,131,59,.42],[72,880,1.1,128,59,.23]
];
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),finite=n=>typeof n==='number'&&Number.isFinite(n),ok3=v=>v&&finite(v.x)&&finite(v.y)&&finite(v.z);
const chapterAt=t=>{for(let i=4;i>0;i--)if(t>=OBSERVATION_CHAPTERS[i].at)return i;return 0;};
// Local monotone Hermite tangents: continuous slopes, no ringing at the
// editorial observation hold or at extrema. Do NOT ease every segment to rest.
const slopes=K.map((p,i)=>p.map((_,k)=>{if(!k||i===0||i===K.length-1)return 0;const q=K[i-1],r=K[i+1],a=(p[k]-q[k])/(p[0]-q[0]),b=(r[k]-p[k])/(r[0]-p[0]);if(a*b<=0)return 0;
 const h0=p[0]-q[0],h1=r[0]-p[0],w0=2*h1+h0,w1=h1+2*h0;return(w0+w1)/(w0/a+w1/b);}));
export function sampleObservationTime(seconds,out={}){
 const t=clamp(finite(seconds)?seconds:0,0,LIMIT);let i=0;while(i<K.length-2&&t>K[i+1][0])i++;
 const a=K[i],b=K[i+1],dt=b[0]-a[0],u=(t-a[0])/dt,v=u*u,p=v*u;
 const at=k=>(2*p-3*v+1)*a[k]+(p-2*v+u)*dt*slopes[i][k]+(-2*p+3*v)*b[k]+(p-v)*dt*slopes[i+1][k];
 out.time=t;out.heightAboveSite=at(1);out.viewPitchDeg=at(2);out.viewAzimuthDeg=at(3);out.fov=at(4);out.lamp=at(5);out.chapter=chapterAt(t);return out;
}
const RATES=Object.freeze([.5,1,1.5,2]);
const VIEWS=Object.freeze(['director','free','earth']);
const UI_STYLE=`
.mer-obs-launch{display:inline-flex;gap:.6em;align-items:center;border:1px solid #82ada5;border-radius:8px;padding:10px 14px;background:#142d35;color:#e8f8ee;font:600 13px/1.35 system-ui,"Microsoft YaHei",sans-serif;cursor:pointer;touch-action:manipulation}.mer-obs-launch:focus-visible,.mer-obs-screen button:focus-visible,.mer-obs-screen input:focus-visible{outline:2px solid #ffe5ae;outline-offset:3px}.mer-obs-launch small{font:600 9px/1 monospace;letter-spacing:.14em;color:#a7c0ad}
.mer-obs-screen{--obs-glow:.12;position:fixed;inset:0;z-index:450;pointer-events:none;overflow:hidden;font-family:system-ui,-apple-system,"Microsoft YaHei",sans-serif;color:#f2f1e8;background:linear-gradient(180deg,rgba(7,14,27,.35) 0,transparent 17%,transparent 82%,rgba(7,14,27,.35));box-sizing:border-box}.mer-obs-screen[hidden]{display:none!important}.mer-obs-screen *{box-sizing:border-box}.mer-obs-screen::before{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at 0% 68%,rgb(245 169 92 / var(--obs-glow)) 0%,transparent 18%),radial-gradient(ellipse at 100% 73%,rgb(245 167 79 / var(--obs-glow)) 0%,transparent 15%)}.mer-obs-screen .mer-obs-head{position:absolute;top:max(13px,env(safe-area-inset-top));left:max(17px,env(safe-area-inset-left));right:max(17px,env(safe-area-inset-right));display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.mer-obs-screen .mer-obs-mark{color:#d6e9e3;text-shadow:0 1px 6px #071623;font:600 10px/1.4 ui-monospace,monospace;letter-spacing:.19em}.mer-obs-mark span{display:block;margin-top:2px;letter-spacing:.08em;font-weight:400;font-size:10px}.mer-obs-screen button{pointer-events:auto;color:inherit;background:#10232ad9;border:1px solid #a2b4af99;border-radius:6px;min-height:40px;padding:5px 11px;font:600 13px system-ui;touch-action:manipulation;cursor:pointer}.mer-obs-screen button:hover{background:#294148f2}.mer-obs-screen .mer-obs-card{pointer-events:auto;position:absolute;bottom:max(12px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);width:min(530px,calc(100% - 32px - env(safe-area-inset-left) - env(safe-area-inset-right)));padding:10px 14px 8px;border:1px solid #b6beb359;background:linear-gradient(115deg,#0a1c25e8,#10282eda);border-radius:10px;box-shadow:0 3px 24px #08152142}.mer-obs-line{display:flex;align-items:baseline;justify-content:space-between;gap:8px}.mer-obs-title{font-family:Georgia,"Songti SC","STSong",serif;font-size:clamp(17px,2.7vw,23px);letter-spacing:.08em}.mer-obs-eyebrow,.mer-obs-clock{color:#e7c8a6;font:10px/1.5 ui-monospace,monospace;letter-spacing:.11em}.mer-obs-sub{display:block;margin-top:2px;font-size:12px;color:#bfcfca;line-height:1.4}.mer-obs-controls{display:flex;align-items:center;gap:9px;margin-top:4px}.mer-obs-controls input{flex:1;min-width:60px;min-height:35px;width:100%;cursor:pointer;accent-color:#ecc398;touch-action:pan-x}.mer-obs-controls button{min-width:53px;min-height:35px}.mer-obs-line [aria-live]{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap}.mer-obs-clock{white-space:nowrap}
.mer-obs-lens-controls{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:2px}.mer-obs-lens-controls label{display:inline-flex;gap:5px;align-items:center;color:#acc4bf;font-size:11px}.mer-obs-lens-controls select{pointer-events:auto;min-height:30px;color:#e8ebdf;background:#183239;border:1px solid #78918d;border-radius:4px;font:12px system-ui;padding:2px 4px}.mer-obs-lens-controls select:focus-visible{outline:2px solid #ffe5ae}.mer-obs-lens-controls small{font:11px system-ui;color:#d3c8ad}.mer-obs-drag{position:absolute;inset:0;pointer-events:none}.mer-obs-screen[data-free="yes"] .mer-obs-drag{pointer-events:auto;touch-action:none;cursor:grab}.mer-obs-screen[data-free="yes"] .mer-obs-drag:active{cursor:grabbing}@media(max-height:480px){.mer-obs-lens-controls{margin-top:0;flex-wrap:nowrap}.mer-obs-lens-controls select{min-height:25px}.mer-obs-lens-controls small{display:none}}
@media(max-height:480px){.mer-obs-screen .mer-obs-card{width:min(530px,70vw);bottom:max(5px,env(safe-area-inset-bottom));padding:5px 11px 3px}.mer-obs-sub{display:none}.mer-obs-controls{margin-top:0}.mer-obs-controls button{min-height:31px}.mer-obs-controls input{min-height:31px}.mer-obs-title{font-size:16px}.mer-obs-screen .mer-obs-head{top:max(6px,env(safe-area-inset-top))}}
`;
// Thin stylised observation-window periphery, not a vehicle hull or dashboard.
// Normalized window coordinates keep the glass open on narrow and wide screens.
export function createObservationJourney(T,opts={}){
 if(!T?.Vector3)throw TypeError('Observation controller requires THREE vector math');
 const rad=finite(opts.planetRadius)&&opts.planetRadius>0?opts.planetRadius:R0,up=new T.Vector3(),east=new T.Vector3(),north=new T.Vector3(),look=new T.Vector3();
 const view={position:new T.Vector3(),target:new T.Vector3(),up:new T.Vector3(),fov:62},samp={};
 let on=false,play=false,time=0,ground=0,stage=0,viewMode='director',rate=1,lookYaw=0,lookPitch=0,ui=null,releaseFocus=null,disposed=false,lastLabel='',lastTime=-1;
 const mode=t=>{time=clamp(t,0,LIMIT);sampleObservationTime(time,samp);stage=samp.chapter;// Optional lens offsets rotate the viewpoint only, without moving this site.
  // Earth-facing preset keeps >17 degrees to the radial singularity, so camera
  // up never becomes parallel to the sightline, including above a pole.
  const yaw=(samp.viewAzimuthDeg+(viewMode==='free'?lookYaw:0))*D,
    pitch=(viewMode==='earth'?-68:samp.viewPitchDeg)*D+(viewMode==='free'?lookPitch*D:0),pitchClamped=clamp(pitch,-78*D,78*D);
  view.position.copy(up).multiplyScalar(rad+ground+samp.heightAboveSite);
  look.copy(north).multiplyScalar(Math.cos(yaw)*Math.cos(pitchClamped)).addScaledVector(east,Math.sin(yaw)*Math.cos(pitchClamped)).addScaledVector(up,Math.sin(pitchClamped)).normalize();
  view.target.copy(view.position).addScaledVector(look,1000);view.up.copy(up);view.fov=viewMode==='earth'?Math.min(76,samp.fov+7):samp.fov;};
 const anchor=(live=true)=>{const u=live?(typeof opts.siteDirection==='function'?opts.siteDirection():opts.siteDirection):null;
  if(ok3(u)&&Math.hypot(u.x,u.y,u.z)>1e-9)up.copy(u).normalize();else up.set(.817,.515,-.257).normalize();
  east.set(up.z,0,-up.x);if(east.lengthSq()<1e-10)east.set(1,0,0).addScaledVector(up,-up.x);east.normalize();north.crossVectors(up,east).normalize();
  const h=live?(typeof opts.elevation==='function'?opts.elevation(up.clone()):opts.elevation):0;ground=finite(h)?Math.max(0,h):0;};
 anchor(false);mode(0);
 const format=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+String(Math.floor(t%60)).padStart(2,'0');
 const renderPanel=(force=false)=>{if(!ui)return;if(!on){ui.screen.hidden=true;return;}ui.screen.hidden=false;const chapter=OBSERVATION_CHAPTERS[stage];
  if(force||lastLabel!==chapter.title){lastLabel=chapter.title;ui.title.textContent=chapter.title;ui.eyebrow.textContent=chapter.eyebrow;ui.sub.textContent=chapter.text;}
  if(force||lastTime!==Math.floor(time)){ui.clock.textContent=format(time)+' / '+format(LIMIT);lastTime=Math.floor(time);}
  const prog=time/LIMIT;ui.range.value=String(Math.round(prog*1000));ui.range.setAttribute('aria-valuetext',format(time)+'，'+chapter.title);
  ui.screen.dataset.free=viewMode==='free'?'yes':'no';ui.drag.tabIndex=viewMode==='free'?0:-1;if(ui.angle.value!==viewMode)ui.angle.value=viewMode;if(ui.speed.value!==String(rate))ui.speed.value=String(rate);ui.hint.hidden=viewMode!=='free';
  const label=time>=LIMIT?'重播':play?'暂停':'继续';if(ui.play.textContent!==label)ui.play.textContent=label;ui.play.setAttribute('aria-label',label+'观景');ui.screen.style.setProperty('--obs-glow',String(.018+.13*samp.lamp));};
 const api={get active(){return on;},get playing(){return play;},get progress(){return time/LIMIT;},get visualTime(){return time;},get stage(){return stage;},get viewMode(){return viewMode;},get playbackRate(){return rate;},get chapter(){return OBSERVATION_CHAPTERS[stage];},get view(){return view;},get duration(){return LIMIT;},
  start(){if(disposed||on)return false;anchor();viewMode='director';rate=1;lookYaw=0;lookPitch=0;mode(0);on=true;play=true;lastLabel='';lastTime=-1;
   if(ui)releaseFocus=ui.doc.activeElement;try{opts.onStart?.(api);}catch(error){on=false;play=false;renderPanel(true);throw error;}
   renderPanel(true);ui?.exit.focus?.({preventScroll:true});return true;},
  advance(dt){if(!on||!play||!finite(dt)||dt<=0)return view;mode(Math.min(LIMIT,time+dt*rate));if(time>=LIMIT)play=false;renderPanel();return view;},
  seekNormalized(u){if(!on||!finite(u))return false;mode(clamp(u,0,1)*LIMIT);if(time>=LIMIT)play=false;renderPanel(true);return true;},
  setViewMode(name){if(!on||!VIEWS.includes(name))return false;if(name!=='free')ui?.cancelDrag?.();viewMode=name;mode(time);renderPanel(true);return true;},
  setPlaybackRate(value){if(!on||!RATES.includes(value))return false;rate=value;renderPanel(true);return true;},
  nudgeLook(yawDeg,pitchDeg){if(!on||viewMode!=='free'||!finite(yawDeg)||!finite(pitchDeg))return false;lookYaw=(((lookYaw+yawDeg+180)%360)+360)%360-180;lookPitch=clamp(lookPitch+pitchDeg,-74,74);mode(time);return true;},
  resetLook(){if(!on||viewMode!=='free')return false;lookYaw=0;lookPitch=0;mode(time);return true;},
  togglePause(){if(!on)return false;if(!play&&time>=LIMIT)mode(0);play=!play;renderPanel(true);return true;},
  exit(){if(!on)return false;ui?.cancelDrag?.();on=false;play=false;renderPanel(true);try{opts.onExit?.(api);}finally{if(releaseFocus?.isConnected)releaseFocus.focus?.({preventScroll:true});releaseFocus=null;}return true;},
  readDecor(){return Object.freeze({active:on,lamp:on?samp.lamp:0,program:time});},
  mount(host){if(disposed)return null;if(ui)return ui.launch;const doc=host?.ownerDocument||globalThis.document;if(!doc?.body)return null;const base=host||doc.body,el=(tag,cls,txt)=>{const x=doc.createElement(tag);if(cls)x.className=cls;if(txt)x.textContent=txt;return x;},attach=(parent,...children)=>{for(const child of children)parent.appendChild(child);};
   const sheet=el('style');sheet.textContent=UI_STYLE;(doc.head||doc.body).appendChild(sheet);const launch=el('button','mer-obs-launch','天际观景舱');launch.type='button';launch.setAttribute('aria-label','进入天际观景舱，播放五幕观景短片');const mini=el('small','','OBS / 05');launch.appendChild(mini);base.appendChild(launch);
   const screen=el('section','mer-obs-screen');screen.hidden=true;screen.setAttribute('role','region');screen.setAttribute('aria-label','MERIDIAN 天际观景');
   const drag=el('div','mer-obs-drag');drag.tabIndex=-1;drag.setAttribute('role','region');drag.setAttribute('aria-label','自由环视画面：方向键或 W A S D，R 回正');screen.appendChild(drag);
   const head=el('div','mer-obs-head'),mark=el('div','mer-obs-mark','MERIDIAN  /  OBSERVATORY');mark.appendChild(el('span','','天际观景舱 · 固定地理视点'));const quit=el('button','','退出观景');quit.type='button';attach(head,mark,quit);
   const card=el('div','mer-obs-card'),row=el('div','mer-obs-line'),live=el('div');live.setAttribute('aria-live','polite');live.setAttribute('aria-atomic','true');const title=el('strong','mer-obs-title'),eyebrow=el('span','mer-obs-eyebrow'),clock=el('span','mer-obs-clock');attach(live,title,eyebrow);attach(row,live,clock);
   const sub=el('span','mer-obs-sub'),bar=el('div','mer-obs-controls'),pause=el('button','','暂停');pause.type='button';const slider=el('input');slider.type='range';slider.min='0';slider.max='1000';slider.step='1';slider.setAttribute('aria-label','观景短片进度');attach(bar,pause,slider);const lenses=el('div','mer-obs-lens-controls'),opt=(sel,value,label)=>{const o=el('option','',label);o.value=value;sel.appendChild(o);};
   const al=el('label','','镜头'),angle=el('select');angle.setAttribute('aria-label','观景镜头');opt(angle,'director','导演视角');opt(angle,'free','自由环视');opt(angle,'earth','俯瞰地球');al.appendChild(angle);
   const sl=el('label','','播放'),speed=el('select');speed.setAttribute('aria-label','观景播放速度');for(const v of RATES)opt(speed,String(v),v+'×');sl.appendChild(speed);
   const hint=el('small','','拖动画面或按方向键环视，R 回正');hint.hidden=true;attach(lenses,al,sl,hint);attach(card,row,sub,bar,lenses);attach(screen,head,card);doc.body.appendChild(screen);
   const listeners=[];const bind=(target,name,fn,capture=false)=>{target.addEventListener(name,fn,capture);listeners.push(()=>target.removeEventListener(name,fn,capture));};
   bind(launch,'click',()=>api.start());bind(quit,'click',()=>api.exit());bind(pause,'click',()=>api.togglePause());bind(slider,'input',()=>api.seekNormalized(Number(slider.value)/1000));
   bind(angle,'change',()=>{api.setViewMode(angle.value);if(angle.value==='free')drag.focus?.({preventScroll:true});});bind(speed,'change',()=>api.setPlaybackRate(Number(speed.value)));
   let pid=null,px=0,py=0;
   bind(drag,'pointerdown',e=>{if(!on||viewMode!=='free'||pid!==null||(e.button!==0&&e.pointerType!=='touch'))return;pid=e.pointerId;px=e.clientX;py=e.clientY;try{drag.setPointerCapture?.(pid);}catch{}e.preventDefault();});
   bind(drag,'pointermove',e=>{if(e.pointerId!==pid||!on||viewMode!=='free')return;const dx=e.clientX-px,dy=e.clientY-py;px=e.clientX;py=e.clientY;api.nudgeLook(-dx*.17,dy*.135);});
   const endDrag=e=>{if(e.pointerId===pid)pid=null;};bind(drag,'pointerup',endDrag);bind(drag,'pointercancel',endDrag);bind(drag,'lostpointercapture',endDrag);
   bind(doc,'visibilitychange',()=>{if(on&&play&&doc.visibilityState==='hidden'){play=false;renderPanel(true);}});
   bind(doc,'keydown',e=>{if(!on||e.ctrlKey||e.metaKey||e.altKey)return;if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();api.exit();return;}
    const key=e.key.toLowerCase();
    if((e.target===slider||e.target===angle||e.target===speed)&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End',' '].includes(e.key)){e.stopPropagation();return;}
    if(viewMode==='free'){const dx=key==='a'||key==='arrowleft'?-2.5:key==='d'||key==='arrowright'?2.5:0,dy=key==='w'||key==='arrowup'?2.5:key==='s'||key==='arrowdown'?-2.5:0;
     if(dx||dy||key==='r'){e.preventDefault();e.stopImmediatePropagation();if(key==='r')api.resetLook();else api.nudgeLook(dx,dy);return;}}
    if((e.key===' '||e.code==='Space')&&e.target!==pause&&e.target!==quit){e.preventDefault();e.stopImmediatePropagation();api.togglePause();}
   },true);
   const cancelDrag=()=>{const p=pid;pid=null;if(p!==null)try{drag.releasePointerCapture?.(p);}catch{}};
   ui={doc,screen,drag,cancelDrag,sheet,launch,title,eyebrow,clock,sub,play:pause,exit:quit,range:slider,angle,speed,hint,listeners};renderPanel(true);return launch;},
  dispose({notifyExit=true}={}){
   if(disposed)return;disposed=true;const failures=[],attempt=fn=>{try{fn();}catch(error){failures.push(error);}};
   if(notifyExit)attempt(()=>api.exit());else{attempt(()=>ui?.cancelDrag?.());on=false;play=false;releaseFocus=null;}
   if(ui){const retiring=ui;ui=null;for(const f of retiring.listeners)attempt(f);for(const el of [retiring.launch,retiring.screen,retiring.sheet])attempt(()=>el.remove());}
   if(failures.length)throw new AggregateError(failures,'Observation controller cleanup failed');
  }};
 return api;
}
