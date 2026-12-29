/* MERIDIAN flight deck. Fixed-weight game airframes; civilian envelopes are approximations.
   Metres, kilograms, seconds, watts and newtons in the solver. Only display
   fields ending in Kts are in knots. Spec-sheet benchmarks are comparisons,
   not manufacturer-polars, certification data, or speeds at every altitude. */
export const KNOT = 1852 / 3600;
const RAD = Math.PI / 180;
const RHO = 1.225, G0 = 9.80665;
const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
const smooth = (a,b,x) => {const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
export const densityAt = h => RHO * Math.exp(-Math.max(-500,h)/8500);
// Troposphere + isothermal approximation; Mach is not meaningful in vacuum.
export const soundSpeedAt = h => Math.sqrt(1.4*287.05*(288.15-.0065*clamp(h,-500,11000)));

// Independent arcade input feel. All values intentionally <= 1: they soften
// normalized player commands. No real-aircraft angular rates or envelopes are
// inferred for decorative skins; their underlying physics is unchanged.
const GAME_INPUT_FEEL=Object.freeze({
 trainer:[.78,.83,.78],turboprop:[.74,.72,.72],business:[.89,.90,.84],airliner:[.63,.61,.68],
 concorde:[.70,.67,.65],fighter:[.90,.92,.85],
 bush:[.82,.78,.93],sailplane:[.70,.64,.69],aerobat:[.97,1,.94],
 j20:[.86,.84,.76],f35:[.81,.88,.83],b2:[.72,.70,.72],b21:[.68,.76,.74],
 swan:[.76,.79,.70],sr71:[.74,.68,.78],xb70:[.69,.73,.80],yf23:[.85,.80,.88],su47:[.79,.86,.82]
});
const inputFeel=id=>Object.freeze([...(GAME_INPUT_FEEL[id]||[1,1,1])]);

// Core deck: stallKts (1 g clean reference EAS), cruiseKts (TAS at
// cruiseAltitude), critMach (start of modeled drag rise), maxMach (second,
// soft overspeed-drag knee), maxG (positive pull-command reference) and
// flightAssist (0..1 game stability/coordination aid). Not structural limits,
// actual FBW laws or measured real-world turn performance.
function profile(spec) {
 const p={...spec,inputFeel:inputFeel(spec.id)};
 p.trim=p.trimDeg*RAD;
 // Nominal clean/effective stall EAS at our fixed simulation weight; not an
 // in-cockpit KIAS guarantee, flap table or certified stall warning schedule.
 p.clMax=2*p.mass*G0/(RHO*p.wingArea*(p.stallKts*KNOT)**2);
 p.positiveStall=(p.clMax-p.cl0)/p.clAlpha;
 p.negativeStall=(.83*p.clMax+p.cl0)/p.clAlpha;
 return Object.freeze(p);
}
const BASE_PROFILES=Object.freeze({
 trainer:profile({id:'trainer',name:'岸雀 · 高翼教练机',description:'单发活塞 · 高翼 · 慢速巡游',kind:'piston',mass:1157,wingArea:16.17,span:11,length:8.3,
   engineLabel:'1 × 180 hp 活塞',cruiseKts:124,cruiseAltitude:2000,referenceCeilingM:4267,referenceCeilingKind:"service",stallKts:53,maxMach:.25,maxG:3.4,flightAssist:.90,spawnAltitude:1800,throttleLabel:'功率',
   ref:'https://cessna.txtav.com/en/piston/cessna-skyhawk',refMetric:'Skyhawk 最大巡航 124 KTAS、180 hp；NTSB 档案 172S POH：2550 lb、无坡度、收油、收襟翼 53 KCAS；本作近似为 53 KEAS。',
   shaftW:180*745.7,staticN:2550,eff:.80,lapse:1,flatRatio:1,
   cl0:.32,clAlpha:5.7,trimDeg:2.7,cd0:.0328,cdInd:.05,critMach:.24,wave:.055,
   pitchRate:.63,rollRate:1.03,yawRate:.36,response:3.3,spool:2.4,clearance:1.15,touchdown:40,groundBrake:3.5}),
 turboprop:profile({id:'turboprop',name:'海燕 · 支线涡桨',description:'双发涡桨 · 短程支线',kind:'turboprop',mass:20500,wingArea:61,span:27.05,length:27.17,
   engineLabel:'双发涡桨 · 游戏峰值 2 × 2750 shp',cruiseKts:275,cruiseAltitude:5500,referenceCeilingM:7620,referenceCeilingKind:"operating",stallKts:101,maxMach:.51,maxG:2.4,flightAssist:.79,spawnAltitude:3200,throttleLabel:'功率',
   ref:'https://www.atr-aircraft.com/wp-content/uploads/2020/07/Factsheets_-_ATR_72-600.pdf',refMetric:'ATR 72-600 旧版规格表：最大巡航 275 KTAS；正常起飞 2475 shp，2750 shp 为单发失效功率档。本作双发峰值功率为游戏设定。',
   shaftW:2*2750*745.7,staticN:59000,eff:.83,lapse:.70,flatRatio:.83,
   cl0:.26,clAlpha:5.70,trimDeg:3.0,cd0:.0308,cdInd:.042,critMach:.49,wave:.14,
   pitchRate:.40,rollRate:.72,yawRate:.25,response:2.4,spool:1.05,clearance:2.15,touchdown:76,groundBrake:3.8}),
 business:profile({id:'business',name:'MR-07 · 子午线公务机',description:'双发公务喷气机 · 均衡操控',kind:'jet',mass:8000,wingArea:58,span:19.04,length:17.30,
   engineLabel:'2 × 15.5 kN 涡扇',cruiseKts:464,cruiseAltitude:9000,stallKts:80,maxMach:.80,maxG:2.8,flightAssist:.81,spawnAltitude:3500,throttleLabel:'油门',
   ref:'https://www.embraer.com/media/prehi32t/114-2025-brochure-phenom-300e-18-fb-eletronic.pdf',refMetric:'Phenom 300E 高速巡航 464 KTAS、每发 3478 lbf；模型保留原创 MR-07 的尺寸与操控',
   staticN:2*3478*4.44822,lapse:.69,ramLoss:.17,flatRatio:1,
   cl0:.177,clAlpha:5.2,trimDeg:2.1,cd0:.0158,cdInd:.047,critMach:.73,wave:.27,
   pitchRate:.76,rollRate:1.58,yawRate:.34,response:4.2,spool:1.35,clearance:1.65,touchdown:76,groundBrake:4.8}),
 airliner:profile({id:'airliner',name:'云桥 · 窄体客机',description:'双发干线客机 · 惯量大、响应沉稳',kind:'jet',mass:68000,wingArea:122.6,span:35.80,length:37.57,
   engineLabel:'2 × 120 kN 高涵道涡扇',cruiseKts:447,cruiseAltitude:11000,referenceCeilingM:11918,referenceCeilingKind:"operating_reference",stallKts:141,maxMach:.82,maxG:2.3,flightAssist:.96,spawnAltitude:5200,throttleLabel:'油门',
   ref:'https://www.aircraft.airbus.com/en/aircraft/a320-family/a320neo',refMetric:'A320neo 量级尺寸与 M0.82；M0.78 典型巡航、双发合计 240 kN 为本作设定',
   staticN:240000,lapse:.93,ramLoss:.19,flatRatio:1,
   cl0:.265,clAlpha:5.55,trimDeg:3.05,cd0:.021,cdInd:.05,critMach:.73,wave:.85,overspeedDrag:.42,
   pitchRate:.28,rollRate:.50,yawRate:.17,response:1.40,spool:.64,clearance:3.50,touchdown:96,groundBrake:3.45}),
 fighter:profile({id:'fighter',name:'F-22',description:'无武装游戏模型 · 高速翻滚与加力',kind:'jet',mass:6500,wingArea:31,span:10,length:15,
   engineLabel:'单发喷气 · 游戏加力',cruiseKts:528,cruiseAltitude:9000,stallKts:100,maxMach:1.45,spawnAltitude:4500,throttleLabel:'油门',
   ref:null,refMetric:'游戏参数不代表实机性能',
   staticN:36500,abFactor:1.70,lapse:.61,ramLoss:.09,flatRatio:1,
   cl0:.115,clAlpha:4.65,trimDeg:1.9,cd0:.0185,cdInd:.064,critMach:.84,wave:.036,
   pitchRate:.96,rollRate:2.42,yawRate:.43,response:4.7,spool:1.6,clearance:1.35,touchdown:84,groundBrake:4.5})
});

// Decorative skins share existing generic civilian force model exactly.
// Only dimensionless player-input feel differs; no prototype flight data.
// No real-world military flight model or performance values are encoded.
const artSkin=(id,name,base)=>{
 // The civil-only command envelope must not leak through object spread to
 // decorative physics templates. Their original parameters remain unchanged.
 const {maxG,flightAssist,...template}=BASE_PROFILES[base];
 return Object.freeze({...template,id,name,
 description:'外观版 · 无武装 · 独立游戏操控手感',ref:null,inputFeel:inputFeel(id),referenceCeilingM:null,referenceCeilingKind:null,
 refMetric:'仅为游戏艺术外观，采用通用游戏飞行模型与独立输入灵敏度，不代表实机性能',
 engineLabel:'通用游戏动力',skinOnly:true,baseProfile:base});};
export const PROFILES=Object.freeze({...BASE_PROFILES,
 j20:artSkin('j20','J-20','business'),
 f35:artSkin('f35','F-35','business'),
 b2:artSkin('b2','B-2','airliner'),
 b21:artSkin('b21','B-21','airliner'),
 swan:artSkin('swan','图-160（白天鹅）','airliner'),
 sr71:artSkin('sr71','SR-71','business'),
 xb70:artSkin('xb70','XB-70','airliner'),
 yf23:artSkin('yf23','YF-23','business'),
 su47:artSkin('su47','Su-47','business'),
 // Civil supersonic passenger aircraft, not a repaint of the subsonic airliner.
 // Public operator numbers anchor the label and external size, not the polar,
 // effective dry installed thrust, fixed weight or game envelope used below.
 concorde:profile({id:'concorde',name:'Concorde',description:'协和式民航客机 · 低空阻力大，高空可作超音速巡航；游戏近似，并非训练模型。',kind:'jet',
   mass:134000,wingArea:358,span:25.5,length:62.1,engineLabel:'四发民用涡喷 · 游戏加力',
   cruiseKts:1147,cruiseAltitude:16500,referenceCeilingM:18288,referenceCeilingKind:"cruise_reference",stallKts:143,maxMach:2.04,maxG:2.15,flightAssist:.82,spawnAltitude:6800,throttleLabel:'油门',
   ref:'https://www.britishairways.com/content/information/about-ba/history-and-heritage/celebrating-concorde',
   refMetric:'英航：约 Mach 2、最高巡航高度约 60,000 ft、长 62.1 m、翼展 25.5 m。升力、阻力与推力曲线均为游戏近似。',
   staticN:405000,abFactor:1.15,lapse:.31,ramLoss:.065,flatRatio:1,
   cl0:.09,clAlpha:3.7,trimDeg:3.4,cd0:.0132,cdInd:.105,critMach:.92,wave:.0018,overspeedDrag:.58,
   pitchRate:.33,rollRate:.65,yawRate:.18,response:1.65,spool:.72,clearance:3.50,touchdown:104,groundBrake:3.45}),
 // Original light aircraft. Fixed operating mass includes the electric
 // sailplane's batteries. Power is a game control with no range simulation.
 bush:profile({id:'bush',name:'岩鹨 · 短距丛林机',description:'高翼活塞 · 低速进场 · 强方向舵和短距制动',kind:'piston',
   mass:802,wingArea:18.8,span:11.8,length:7.7,engineLabel:'1 × 152 hp 活塞',
   cruiseKts:92,cruiseAltitude:1400,stallKts:38,maxMach:.22,maxG:3.6,flightAssist:.91,spawnAltitude:1300,throttleLabel:'功率',
   ref:null,refMetric:'原创轻型飞机，参数为游戏设定',
   shaftW:152*745.7,staticN:2560,eff:.76,lapse:1,flatRatio:1,
   cl0:.29,clAlpha:5.92,trimDeg:4.15,cd0:.042,cdInd:.051,critMach:.19,wave:.08,
   pitchRate:.78,rollRate:.90,yawRate:.53,response:3.55,spool:2.9,clearance:1.48,touchdown:32,groundBrake:4.9}),
 sailplane:profile({id:'sailplane',name:'长弧 · 电动滑翔机',description:'自航电动 · 大展弦比 · 收功率折桨滑翔',kind:'electric',
   mass:470,wingArea:14.4,span:18,length:7.8,engineLabel:'1 × 32 kW 电动',
   cruiseKts:77,cruiseAltitude:1800,stallKts:37,maxMach:.24,maxG:2.8,flightAssist:.84,spawnAltitude:2450,throttleLabel:'功率',
   ref:null,refMetric:'原创电动滑翔机，游戏中不模拟电量消耗',
   shaftW:32000,staticN:950,eff:.86,lapse:.60,flatRatio:1,
   cl0:.20,clAlpha:5.95,trimDeg:3.7,cd0:.0104,cdInd:.0178,critMach:.20,wave:.10,
   pitchRate:.44,rollRate:.59,yawRate:.24,response:2.25,spool:5.8,clearance:.73,touchdown:33,groundBrake:2.0}),
 aerobat:profile({id:'aerobat',name:'绯燕 · 特技双翼机',description:'活塞双翼 · 高滚转率 · 敏捷俯仰',kind:'piston',
   mass:680,wingArea:11.9,span:6.7,length:5.8,engineLabel:'1 × 272 hp 活塞',
   cruiseKts:132,cruiseAltitude:1700,stallKts:50,maxMach:.30,maxG:6.25,flightAssist:.80,spawnAltitude:1800,throttleLabel:'功率',
   ref:null,refMetric:'原创双翼飞机，参数为游戏设定',
   shaftW:272*745.7,staticN:3570,eff:.805,lapse:1,flatRatio:1,
   cl0:.07,clAlpha:4.45,trimDeg:2.20,cd0:.039,cdInd:.080,critMach:.28,wave:.05,
   pitchRate:1.48,rollRate:3.55,yawRate:.61,response:6,spool:3.8,clearance:1.27,touchdown:44,groundBrake:4.3})
});

// Game-only switch admission; no inferred real-world military capability.
// The existing display-jet solver remains untouched. Other compatible visual
// skins use *only* the shared cosmetic effect, not a new thrust profile.
const REHEAT_SHOW_SKINS=new Set(['j20','f35','sr71','su47','xb70','swan']);
export function gameReheatMode(id){return id==='concorde'||id==='fighter'?'game':REHEAT_SHOW_SKINS.has(id)?'show':'off';}

export function resolveProfile(id='business') {
 const p=Object.hasOwn(PROFILES,id)?PROFILES[id]:null;
 if(!p) throw new RangeError('Unknown aircraft: '+id);
 return p;
}
// The playground's separated-flow model is opt-in by exact civilian ID.
// Art skins never inherit it through baseProfile. Not a measured aircraft polar.
export const civilAeroID = id => id==='trainer'||id==='turboprop'||id==='business'||id==='airliner'||id==='concorde'||
  id==='bush'||id==='sailplane'||id==='aerobat';
// Civil-only arcade handling: independent dimensionless input shaping and
// effective rate-relaxation inertia, lever slew (fraction/s), and separated
// flow response. These are authored game parameters, NOT measured moments
// of inertia, real control laws, or certified operating limitations.
// Separate lookup; decorative skins do not inherit this table.
export const CIVIL_HANDLING=Object.freeze({
 trainer:Object.freeze({curve:.86,inertia:Object.freeze([1.18,1.02,1.18]),lever:.25,stallWidthDeg:14,stallDrag:.30,recovery:1.22}),
 turboprop:Object.freeze({curve:1.08,inertia:Object.freeze([.9,.90,.90]),lever:.19,stallWidthDeg:16,stallDrag:.34,recovery:1.05}),
 business:Object.freeze({curve:1.00,inertia:Object.freeze([1.03,1.00,1.05]),lever:.26,stallWidthDeg:17,stallDrag:.35,recovery:1.02}),
 airliner:Object.freeze({curve:1.20,inertia:Object.freeze([.77,.76,.72]),lever:.17,stallWidthDeg:18,stallDrag:.37,recovery:.96}),
 concorde:Object.freeze({curve:1.14,inertia:Object.freeze([.76,.78,.82]),lever:.21,stallWidthDeg:19,stallDrag:.33,recovery:.94}),
 bush:Object.freeze({curve:.93,inertia:Object.freeze([1.10,1.07,.96]),lever:.31,stallWidthDeg:16,stallDrag:.33,recovery:1.23}),
 sailplane:Object.freeze({curve:1.19,inertia:Object.freeze([.97,.87,.73]),lever:.41,stallWidthDeg:15,stallDrag:.25,recovery:1.05}),
 aerobat:Object.freeze({curve:.77,inertia:Object.freeze([1.14,1.22,1.29]),lever:.49,stallWidthDeg:12,stallDrag:.28,recovery:1.06})
});
export const civilHandling=id=>Object.hasOwn(CIVIL_HANDLING,id)?CIVIL_HANDLING[id]:null;
export function flowSeparation(p,alpha) {
 const crit=alpha<0?p.negativeStall:p.positiveStall;
 return smooth(crit,crit+(civilHandling(p.id)?.stallWidthDeg??16)*RAD,Math.abs(alpha));
}
export function liftCoefficient(p,alpha,separation) {
 if(civilAeroID(p.id)){
   const a=Math.abs(alpha),sgn=alpha<0?-1:1,crit=alpha<0?p.negativeStall:p.positiveStall;
   const w=.18*crit;
   if(a<=crit-w)return p.cl0+p.clAlpha*alpha; // attached cruise/trim unchanged
   const peak=alpha<0?-.83*p.clMax:p.clMax;
   if(a<crit){
     // Rounded shoulder: original value and slope outside the shoulder;
     // continuous value and zero slope at the peak on each side.
     const u=(crit-a)/w;
     return peak-sgn*p.clAlpha*w*u*u*(2-u);
   }
   const s=separation??flowSeparation(p,alpha);
   return peak+s*(.72*Math.sin(2*alpha)-peak);
 }
 const onset=alpha<0?p.negativeStall:p.positiveStall,stall=smooth(onset,onset+.25,Math.abs(alpha));
 const linear=clamp(p.cl0+p.clAlpha*alpha,-.83*p.clMax,p.clMax);
 return linear+(.87*Math.sin(2*alpha)-linear)*stall;
}
export function dragCoefficient(p,alpha,beta,brake,cl,mach,separation) {
 const wave=Math.max(0,mach-p.critMach),excess=Math.max(0,mach-p.maxMach);
 // Rising parasite/transonic drag, not a velocity clip. A dive may overspeed.
 // Separate, stronger barrier outside the operating/game envelope.
 const civil=civilAeroID(p.id);
 // Keep the high-speed branch unchanged once 0.025 M above its knee.
 // y=x²(2w−x)/w² joins zero and y=x with matching tangents (C¹).
 const w=.025,softExcess=civil&&excess<w?excess*(excess/w)*(2-excess/w):excess;
 const original=p.cd0+p.cdInd*cl*cl+.78*Math.sin(alpha)**2+.42*Math.sin(beta)**2+
   p.wave*Math.min(wave,1.5)**2+.24*Math.min(excess,2.5)**2+(p.overspeedDrag??.12)*Math.min(softExcess,2.5)+(brake?.125:0);
 // Separated-flow drag acts on AIR-relative speed, dissipating energy; it
 // never changes engine throttle, spool, thrust availability, or velocity directly.
 return civil?original+civilHandling(p.id).stallDrag*(separation??flowSeparation(p,alpha)):original;
}
// At high speed, prop thrust tends to eta*shaftPower / TAS; regularized at
// standstill by a static-thrust bound. Jets instead take installed static
// thrust, an approximate density lapse, inlet-speed correction and spool.
// Game-specific excess-power falloff for high-altitude civil jets. Other
// props and the narrowbody already have a usable soft ceiling from their own
// power, drag and density curves: do not count that effect twice. Key by
// explicit civil ID, not inheritance, so decorative/game skins stay unchanged.
// Use density from the existing flight step and precomputed band edges. No
// position or velocity clamp: a zoom climb can coast above the sustained limit.
const denseRatio = h => densityAt(h)/RHO;
const highJetBands=Object.freeze({
  business:Object.freeze([denseRatio(9500),denseRatio(14800),.43]),
  concorde:Object.freeze([denseRatio(17600),denseRatio(20100),.31])
});
export function availableThrust(p,rho,airspeed,mach,boost=0) {
 const sigma=clamp(rho/RHO,0,1.1);
 if(sigma<.003)return 0; // no air-breathing thrust in space
 const lapse=Math.min(1,Math.pow(sigma/p.flatRatio,p.lapse));
 if(p.shaftW){
   const trainerLapse=p.id==='trainer'?1-.13*(1-smooth(Math.exp(-4500/8500),Math.exp(-3000/8500),sigma)):1;
   const propPower=p.eff*p.shaftW*lapse*trainerLapse;
   const stat=p.staticN*Math.cbrt(sigma*lapse*lapse);
   const vk=propPower/stat, v=Math.max(0,airspeed), v2=v*v, k2=vk*vk;
   return propPower/Math.sqrt(Math.sqrt(v2*v2+k2*k2));
 }
 const t=p.staticN*lapse*(1-p.ramLoss*Math.min(Math.max(0,mach),1.8))*(1+(p.abFactor? p.abFactor-1:0)*clamp(boost,0,1));
 const band=highJetBands[p.id];
 return band&&sigma<band[0]?t*(band[2]+(1-band[2])*smooth(band[1],band[0],sigma)):t;
}
