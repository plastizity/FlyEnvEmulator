import {workshop,ring,fair,lerp,sp,tau,seq} from './core.js';
export const materials={
 Ripstop:['#ffffff',.84,0],HeatSkirt:['#ffffff',.92,0],
 Willow:['#ffffff',.79,0],Hide:['#ffffff',.67,.01],Cable:['#49433e',.46,.42],
 BurnerSteel:['#ffffff',.31,.76],Rubber:['#242933',.86,0]
};
export function createVehicle(THREE){
 const w=workshop(THREE,'HotAirBalloon',materials);
 const {group,axial,rod,shell,hoop}=w;
 const bag=group(w.fixed,'Envelope'),crown=group(w.fixed,'Crown');
 const gores=24,N=gores*10;
 const profile=fair([[-9.98,1.325],[-9.42,1.443],[-8.68,1.69],[-7.5,2.24],[-5.8,3.385],[-3.92,4.98],[-2.05,6.58],[-.49,7.60],[1.21,8.395],[2.78,8.844],[4.18,8.998],[5.37,8.921],[6.84,8.57],[8.11,7.967],[9.34,7.015],[10.45,5.668],[11.16,4.37],[11.62,3.02],[11.79,2.13],[11.84,1.61]],4);
 const cream='#fff1c7',dark='#103248',blue='#146071',mint='#36a5a0',yellow='#ffc455',orange='#f07a33',red='#ca412e';
 // Tailored gores with inset longitudinal load tapes and circumferential seams.
 const skirt=(h,r,j)=>{
  const f=(j%10)/10;
  const a=tau*j/N,swelling=(1-Math.pow(Math.abs(2*f-1),2.65));
  const R=r*(.978+.022*swelling);
  return [R*Math.cos(a),h,R*Math.sin(a)];
 };
 const cloth=profile.map(([h,r],i)=>ring(N,(_,j)=>skirt(h,r*(i%4===0?.9985:1),j)));
 // The dark return inside the throat is a shallow liner. The basket remains visible from below.
 cloth.unshift(...[[-8.57,1.44],[-9.45,1.352],[-9.98,1.263]].map(([h,r])=>ring(N,(_,j)=>skirt(h,r,j))));
 const scheme=(k,j)=>{
  const t=k-3,g=Math.floor(j/10),f=j%10;
  if(t<0)return '#352933';
  if(f===0)return t<13||t>68?'#1a3942':'#793a2a';
  if(t<9)return dark;
  if(t<12)return yellow;
  if(t<17)return red;
  if(t<22)return g%2?orange:red;
  if(t<25)return cream;
  if(t<30)return blue;
  if(t<32)return dark;
  if(t<50){
    const tile=Math.abs((j%40)-20)/20+Math.abs(t-40.5)/9.5;
    if(tile<.34)return red;
    if(tile<.59)return yellow;
    if(tile<.86)return cream;
    return g%2?blue:dark;
  }
  if(t<53)return cream;
  if(t<67)return [red,orange,yellow,orange][g%4];
  if(t<70)return cream;
  return g%2?mint:blue;
 };
 shell(bag,'TailoredGores','Ripstop',cloth,scheme);
 axial(crown,'CrownValve','Ripstop',[[11.827,1.624],[11.874,1.56],[11.902,1.2],[11.929,.16]],72,(k,j)=>k===0?dark:j%3===0?orange:red,'y');
 hoop(crown,'CrownBinding','HeatSkirt','y',11.866,1.57,.035,cream,72);
 const payload=w.pivot('Suspension', [0,-9.98,0],'z',.09);
 const throat=group(payload,'Throat');
 // Wind scoop drops lower at the back. Two concentric loops form a real rim.
 shell(throat,'NomexScoop','HeatSkirt',[[1.327,-.254],[1.305,0],[1.233,.48],[1.106,1],[1.073,1],[1.2,.48],[1.274,0],[1.286,-.254]].map(([r,u])=>ring(72,a=>[r*Math.cos(a),-u*(.72+.41*Math.sin(a)),r*Math.sin(a)])),(k,j)=>k===3?yellow:k>3?'#201f28':j%3===0?'#243644':dark,true);
 const cabin=group(payload,'Basket',[0,-4.104,0]),rig=group(payload,'Rigging'),burn=group(payload,'BurnerFrame',[0,-1.76,0]);
 const straw=['#9c542c','#c98547','#bf7635','#d49c53','#ad612d'];
 const basketRow=(y,a,b,k)=>ring(64,(v,j)=>{
  const r=k>=0?1+.008*Math.sin(16*v+k*Math.PI):1;
  return [a*sp(Math.cos(v),.435)*r,y,b*sp(Math.sin(v),.435)*r];
 });
 const braid=seq(32,(t,k)=>basketRow(.09+t*.978,.794+.055*t,.592+.049*t,k));
 braid.push(basketRow(1.081,.78,.57,-1),basketRow(.21,.716,.506,-1));
 shell(cabin,'WovenBasket','Willow',braid,(k,j)=>k>31?'#794021':straw[(k+Math.floor(j/2)%2*2)%5]);
 const rim=(name,y,a,b,r,mat,c)=>shell(cabin,name,mat,ring(10,q=>basketRow(y+r*Math.sin(q),a+r*Math.cos(q),b+r*Math.cos(q),-1)),c,true);
 rim('LeatherRail',1.075,.824,.612,.064,'Hide','#582f23');
 rim('LowerBinding',.132,.779,.581,.043,'Hide','#502b21');
 for(const s of [-1,1]){
  rod(cabin,'Runner_'+s,'Rubber',[s*.49,.055,-.57],[s*.49,.055,.57],.055);
  for(const d of [-1,1]){
   const label=(s>0?'R':'L')+(d>0?'Aft':'Fore');
   const a=[s*.69,-3.03,d*.512],b=[s*.535,-1.745,d*.392];
   rod(rig,'Post_'+label,'Hide',a,b,.049,'#663424',10);
   rod(rig,'Sleeve_'+label,'BurnerSteel',a,[s*.678,-2.912,d*.5],.062,'#e0b685');
   for(let n=0;n<3;n++){
    const q=.39+n*.261;
    rod(rig,label+'_Wire_'+n,'Cable',b,[s*1.28*Math.cos(q),-.008,d*1.28*Math.sin(q)],.011);
   }
   if(s>0)rod(burn,'Rail_'+label,'BurnerSteel',[s*.535,0,d*.392],[-s*.535,0,d*.392],.027,'#c4ced3');
   rod(cabin,'Upright_'+label,'Hide',[s*.665,.12,d*.53],[s*.71,1.07,d*.577],.039,'#75402a');
  }
  rod(burn,'FrameEnd_'+s,'BurnerSteel',[s*.535,0,-.398],[s*.535,0,.398],.029,'#c4ced3');
  const unit=group(burn,s>0?'RightBurner':'LeftBurner',[s*.226,0,0]);
  axial(unit,'Housing_'+s,'BurnerSteel',[[-.188,.114],[-.087,.154],[.186,.165],[.234,.151],[.234,.126],[.123,.123]],24,'#677585','y');
  for(let j=0;j<5;j++)hoop(unit,'Coil_'+s+'_'+j,'BurnerSteel','y',-.035+j*.048,.162,.015,'#d49850',20);
  rod(burn,'Mount_'+s,'BurnerSteel',[s*.225,-.04,-.39],[s*.225,-.04,.39],.023,'#9d9790');
  w.socket('BurnerGlow_'+s,[0,.237,0],[0,1,0],unit);
 }
 return w.finish({label:'Hot Air Balloon',origin:'Envelope centreline, midway along the main inflated body',referenceCenter:[0,0,0]});
}
