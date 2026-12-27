import {workshop,ring,fair,sample,seq,tau,lerp,sp} from './core.js';
export const materials={
 DopedFabric:['#ffffff',.52,.31],Aluminium:['#ffffff',.36,.67],
 Struts:['#4c5660',.39,.67],VarnishedWood:['#ffffff',.42,.07],
 WindowGlass:['#244257',.12,.32,{transparent:true,opacity:.90,depthWrite:false}],
 Graphite:['#283339',.6,.22],Rubber:['#252d34',.86,0]
};
// Lettering is coloured into the curved envelope itself, no texture or font dependency.
const marks={
 ' ':[0,0,0,0,0,0,0],'-':[0,0,0,31,0,0,0],
 A:[14,17,17,31,17,17,17],D:[30,17,17,17,17,17,30],E:[31,16,16,30,16,16,31],
 F:[31,16,16,30,16,16,16],G:[14,17,16,23,17,17,14],I:[14,4,4,4,4,4,14],
 L:[16,16,16,16,16,16,31],N:[17,25,25,21,19,19,17],P:[30,17,17,30,16,16,16],
 R:[30,17,17,30,20,18,17],Z:[31,1,2,4,8,16,31],
 1:[4,12,4,4,4,4,14],2:[14,17,1,2,4,8,31],7:[31,1,2,4,8,8,8]
};
function letter(text,x,y){
 const c=Math.floor(x/6);return c>=0&&c<text.length&&x%6<5&&y>=0&&y<7&&(marks[text[c]][y]&(16>>(x%6)));
}
export function createVehicle(THREE){
 const w=workshop(THREE,'LZ_127_Graf_Zeppelin',materials);
 const {group,axial,shell,rod,pivot}=w;
 const bag=group(w.fixed,'RigidEnvelope'),bridge=group(w.fixed,'PassengerGondola'),tail=group(w.fixed,'Empennage'),motor=group(w.fixed,'EngineCars');
 const pr=fair([[-118.3,.11],[-117.94,1.63],[-116.9,3.58],[-114.6,5.76],[-111.2,7.66],[-105,9.88],[-98,11.42],[-86,13.13],[-71,14.37],[-53,15.005],[-32,15.25],[-9,15.232],[19,14.83],[44,13.94],[68,11.95],[85,9.74],[98,7.39],[109,4.68],[115,2.27],[118.15,.23],[118.3,.066]],4);
 const rad=z=>sample(pr,z)[1];
 const texts=[[-105,.282,'GRAF ZEPPELIN'],[-22,.521,'D-LZ127']];
 const cuts=pr.map(q=>q[0]);
 for(const [a,step,name] of texts)for(let k=0;k<=name.length*6;k++)cuts.push(a+step*k);
 for(let z=-106;z<=107;z+=5)cuts.push(z,z+.078);
 const stations=cuts.sort((a,b)=>a-b).filter((x,j,a)=>!j||x-a[j-1]>.012);
 // 28 long, gently crowned panels with a shallow crease at each frame.
 const count=168;
 shell(bag,'SilverEnvelope','DopedFabric',stations.map(z=>ring(count,(a,j)=>{
   const phase=tau*(z+106)/5;
   const R=rad(z)*(1-.0027*Math.pow(Math.cos(a*14),8))*(1-.00082*Math.cos(phase));
   return [R*Math.cos(a),R*Math.sin(a),z];
 })),(k,j)=>{
   const z=(stations[k]+stations[k+1])/2,a=tau*(j+.5)/count;
   const near=Math.cos(a)>0;
   const y=near?(j>count/2?count-1-j:-1):j-count/2;
   if(y>=0)for(const [start,step,text] of texts){
    let x=Math.floor((z-start)/step);if(near)x=text.length*6-2-x;
    if(letter(text,x,y-6))return '#243139';
   }
   if(z>=-106&&z<105&&((z+106)%5)<.081)return '#999e9f';
   if(j%6===0)return '#b4bbbe';
   return ['#c1c7c8','#cdd2d2','#c7cdce','#c5cacb'][Math.floor(j/6)%4];
 });
 axial(bag,'MooringCap','Aluminium',[[-118.32,.117],[-118.2,.79],[-117.78,1.924]],32,'#abb3b6');
 // Swept ventral gondola, nearly vertical cabin sides, stepped observation deck.
 const car=fair([[-101.6,.14,.21,-10.79],[-100.72,.987,1.198,-11.074],[-99.16,1.443,1.992,-11.928],[-96.21,1.75,2.12,-12.425],[-92.1,1.833,1.935,-12.91],[-84.63,1.788,1.682,-13.434],[-77.84,1.441,1.166,-13.965],[-71.7,.61,.7,-14.15],[-69.97,.047,.105,-14.16]],4);
 axial(bridge,'CabinShell','DopedFabric',car.map(([z,x,h,y])=>[z,x,h,0,y]),32,(i,j)=>j>18&&j<30?'#889195':'#b8c0c1','z',.47);
 for(const s of [-1,1]){
  const side=group(bridge,s===1?'Starboard':'Port');
  for(let j=0;j<17;j++){
   const z=j<4?-99.17+j*.89:-94.55+(j-4)*1.029;
   const end=z+(j<4?.76:.824);
   // Sample directly on the sloping fuselage so the windows sit flush.
   const panes=(inset,expand)=>[z-expand,end+expand].map(zz=>{
     const [,width,height,cy]=sample(car,zz);
     return ring(12,a=>{
       const y=(j<4?-.116:-.27)+(.435+expand)*sp(Math.sin(a),.34);
       const x=width-.012+.018*y+inset+.052*sp(Math.cos(a),.45);
       return [s*x,cy+y,zz];
     });
   });
   shell(side,'Frame_'+s+'_'+j,'Graphite',panes(-.016,.046));
   shell(side,'Glazing_'+s+'_'+j,'WindowGlass',panes(.017,0));
  }
 }
 axial(bridge,'LandingBuffer','Rubber',[[-98.8,.099,.081,0,-13.84],[-95.1,.344,.265,0,-14.781],[-90.4,.24,.176,0,-14.984],[-86,.035,.021,0,-15.026]],12);
 // Each fixed fin carries a separate hinged trailing surface.
 for(const [label,az] of [['Dorsal',0],['Ventral',Math.PI],['Port',Math.PI/2],['Starboard',-Math.PI/2]]){
  const g=group(tail,label+'Fin');g.rotation.z=az;
  const anchor=group(w.dynamic,label+'Hinge',[0,0,96.7]);anchor.rotation.z=az;
  const flap=pivot(label+(label==='Port'||label==='Starboard'?'Elevator':'Rudder'),[0,0,0],'y',.27,anchor);
  const stations=fair([[3.87,82.3,1.21,101.9],[7.2,79.3,1.36,101.9],[9.7,77.32,1.27,102.05],[11.9,79.8,1.035,102.27],[13.78,83.46,.849,102.53],[14.82,87.91,.529,102.62],[15.19,92.35,.307,102.64],[15.24,95.66,.187,102.66]],3);
  shell(g,label+'Surface','DopedFabric',stations.map(([y,lead,h])=>ring(24,a=>{
    const u=(1-Math.cos(a))*.5;
    return [h*sp(Math.sin(a),.58)*(1.2-.55*u),y,lerp(lead,96.56,u)];
  })),(k,j)=>j===11||j===12?'#83898d':k%3===2?'#b7bfc1':'#c4caca');
  shell(flap,label+'TrailingEdge','DopedFabric',stations.map(([y,,h,trail])=>ring(24,a=>{
   const u=.5-.5*Math.cos(a);
   return [.65*h*sp(Math.sin(a),.62)*(1.38-1.13*u),y,lerp(.062,trail-96.7,u)];
  })),(k,j)=>j===0||j===23?'#606872':k%3===2?'#aab4b6':'#bdc7ca');
 }
 // The five engine pods have their own local shafts. Static bearing supports
 // stop at the propeller plane, independent of the mesh used for the blades.
 for(const [key,x,y,z] of [['ForwardPort',-13.95,-11.71,-28],['ForwardStarboard',13.95,-11.71,-28],['RearPort',-12.55,-12.42,3],['RearStarboard',12.55,-12.42,3],['Centre',0,-17.32,48.3]]){
  const p=group(motor,key+'Nacelle',[x,y,z]);
  axial(p,key+'Cowling','Aluminium',fair([[-3.18,.044,.096],[-2.82,.512,.61],[-2.1,.845,.957],[-1.01,.96,1.113],[1.27,.91,1.057],[2,.747,.892],[2.64,.33,.51],[2.976,.194,.21]],3),20,
   (i,j)=>i>=7&&i<=15&&j%10<2?'#27333a':i%7===2?'#737c80':'#afb7b6');
  for(const s of [-1,1])for(const t of [-1,1]){
   const f=rad(z+2.64*t)-.15,dx=x===0?s*2.42:Math.sign(x)*(Math.abs(x)-2.31)+s*1.54;
   const dy=-Math.sqrt(f*f-dx*dx);
   rod(p,key+'_Brace_'+s+'_'+t,'Struts',[s*.46,.47,1.58*t],[dx-x,dy-y,2.64*t],.082);
  }
  const hub=pivot(key+'Propeller',[x,y,z+3.282],'z');
  axial(hub,key+'Hub','Aluminium',[[-.417,.136],[-.233,.239],[.245,.25],[.464,.072]],16,'#676f70');
  for(let j=0;j<4;j++){
   const blade=group(hub,key+'Blade'+j);blade.rotation.z=j*tau/4;
   const shape=fair([[.164,.096,.054,.74],[.495,.163,.064,.51],[1.36,.244,.047,.28],[2.116,.173,.037,.17],[2.464,.089,.022,.094],[2.51,.019,.012,.065]],3);
   shell(blade,key+'Paddle'+j,'VarnishedWood',shape.map(([d,w,h,a])=>ring(12,t=>{
    const u=w*Math.cos(t),v=h*Math.sin(t);
    return [u*Math.cos(a)-v*Math.sin(a)+.064*d,d,v*Math.cos(a)+u*Math.sin(a)];
   })),(k,j)=>k>11?'#dbac60':j%6===1?'#815237':'#513326');
  }
  w.socket(key+'Wake',[x,y,z+3.84],[0,0,1]);
 }
 w.socket('MooringPoint',[0,0,-118.32]);
 w.socket('NavigationAft',[0,0,118.3],[0,0,1]);
 return w.finish({label:'LZ 127 Graf Zeppelin',origin:'Midpoint of the 236.6 m envelope axis',referenceCenter:[0,0,0]});
}
