// Wing contamination in the game's force model. One state per aircraft,
// advanced in simulation seconds. No camera, renderer, textures or RNG inputs.
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
const band=(a,b,c,d,x)=>smooth(a,b,x)*(1-smooth(c,d,x));

// Estimated supercooled liquid in g/m³. The falling snow phase is separate
// from suspended droplets in a mixed-phase cloud. Use the existing low and
// middle deck envelopes and allow a storm to bridge them. Visibility, dry
// snow and temperature alone cannot supply any liquid.
export function supercooledWater(air,altitude){
 const c=air?.temperatureK-273.15;
 if(!(c<0&&c>-32&&altitude<8000))return 0;
 const humidity=clamp(air.humidity||0),cloud=clamp(air.cloudiness||0);
 const deck=Math.max(
   band(820,1260,1780,2500,altitude),
   band(4180,4770,5230,6000,altitude),
   clamp(air.storm||0)*band(650,1450,5350,7720,altitude));
 const suspended=deck*cloud*smooth(.50,.87,humidity)*(.46+.39*clamp(air.rainBand||0));
 // Treat only the liquid part of mixed precipitation as falling droplets.
 const rain=Number.isFinite(air.liquidMmHr)?Math.max(0,air.liquidMmHr):0;
 return smooth(-32,-13,c)*(suspended+.30*rain/(rain+4));
}

export class WingIcing {
 constructor(profile){
  this.clean=profile;
  this.iced={...profile};
  // Game equipment classes. A cyclic shedding aid on light aircraft keeps
  // all fixed-wing vehicles playable, including the motor glider.
  this.cyclic=profile.kind!=='jet';
  this.reset();
 }
 reset(){
  this.level=0;this.water=0;this.active=false;this.power=0;this.clearTime=0;
  this.roll=this.pitch=this.yaw=1;
  this.polar=this.clean;
 }
 step(dt,air,altitude,speed){
  if(!(dt>0))return;
  if(!Number.isFinite(air?.temperatureK)){
   if(this.polar!==this.clean||this.active||this.water||this.power)this.reset();
   return;
  }
  const water=this.water=supercooledWater(air,altitude);
  if(!water&&!this.level&&!this.active&&!this.power)return;
  // Partial recovery of kinetic energy at the leading edge. Use TAS, never
  // ground speed. The accretion time scale is accelerated for short flights.
  const surface=air.temperatureK-273.15+.00032*speed*speed;
  const collection=water*Math.min(145,speed)*.00125*(1-smooth(-2,1.8,surface));
  const melt=.002+.22*smooth(-.5,9,surface);
  this.clearTime=collection<.001?this.clearTime+dt:0;
  if(this.active){
   if(this.level<.024&&(this.cyclic||this.clearTime>=4))this.active=false;
  }else if(this.level>=(this.cyclic?.15:.07)||(this.level>=.024&&this.clearTime>=4)){
   this.active=true;this.clearTime=0;
  }
  // Lag before a boot sheds ice or a heated leading edge reaches power.
  // Heat also suppresses renewed deposition while flying through the cloud.
  const response=this.cyclic?3:1/1.8;
  this.power+=(Number(this.active)-this.power)*(-Math.expm1(-response*dt));
  if(!this.active&&this.power<.0001)this.power=0;
  const deposit=collection*(1-(this.cyclic?.67:.96)*this.power);
  const removal=melt+(this.cyclic?1.85:.64)*this.power;
  const rate=deposit+removal;
  // Exact bounded update of dI/dt = deposit*(1-I) - removal*I at this step.
  this.level+=(deposit/rate-this.level)*(-Math.expm1(-rate*dt));
  if(!collection&&this.level<.0001)this.level=0;
  this.applyPolar();
 }
 applyPolar(){
  const ice=this.level;
  this.roll=1-.42*ice;
  this.pitch=1-.25*ice;
  this.yaw=1-.12*ice;
  if(!ice){this.polar=this.clean;return;}
  // Preserve continuity of the attached slope and both rounded stall
  // shoulders, including the model's negative peak at -0.83 CLmax.
  const p=this.clean,q=this.polar=this.iced;
  q.cl0=p.cl0*(1-.17*ice);
  q.clAlpha=p.clAlpha*(1-.17*ice);
  q.positiveStall=p.positiveStall*(1-.23*ice);
  q.clMax=q.cl0+q.clAlpha*q.positiveStall;
  q.negativeStall=(.83*q.clMax+q.cl0)/q.clAlpha;
  q.stallKts=p.stallKts*Math.sqrt(p.clMax/q.clMax);
  q.cd0=p.cd0+(.016+.55*p.cd0)*ice;
  q.cdInd=p.cdInd*(1+.62*ice);
 }
}
