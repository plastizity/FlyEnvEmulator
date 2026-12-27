import {workshop,ring,fair,sample,seq,tau} from './core.js';
// Static exhibit. Only exterior surfaces, with decorative panel breaks.
export const materials={
 Composite:['#ffffff',.60,.14],Enamel:['#ffffff',.42,.32],
 BrushedMetal:['#ffffff',.36,.69],ExhaustLiner:['#ffffff',.75,.32]
};
export function createVehicle(THREE){
 const w=workshop(THREE,'RT_2PM_Topol',materials);
 const {group,axial,shell}=w;
 const nose=group(w.fixed,'NoseFairing'),body=group(w.fixed,'OuterCasing'),trim=group(w.fixed,'JointCovers'),aft=group(w.fixed,'ExhaustExterior');
 // Local z is the exhibit centreline. Stations approximate a museum silhouette.
 const tip=fair([[-10.25,.014],[-10.196,.047],[-9.956,.102],[-9.32,.238],[-8.41,.428],[-7.62,.579],[-7.23,.636],[-7.12,.642]],4);
 axial(nose,'GraphiteRadome','Composite',tip,64,(k,j)=>k<3?'#adb0a3':k===22?'#454945':j%16===0?'#272f2b':'#313b36');
 const sections=[
  [-7.12,.642],[-7.06,.659],[-6.974,.664],[-6.945,.672],[-6.81,.674],[-6.76,.667],
  [-5.34,.669],[-5.265,.674],[-5.25,.666],[-4.71,.666],[-4.65,.676],[-4.57,.677],
  [-4.41,.685],[-3.91,.759],[-3.774,.772],[-3.66,.775],[-2.37,.775],[-2.36,.769],
  [-2.335,.769],[-2.32,.775],[.18,.775],[.19,.769],[.217,.769],[.234,.775],
  [1.205,.775],[1.31,.781],[1.377,.791],[1.52,.8],[2.31,.8],[2.324,.79],[2.352,.79],[2.37,.8],
  [5.832,.8],[5.848,.794],[5.87,.794],[5.886,.8],[8.77,.8],[8.8,.793],[8.863,.793],[8.88,.8],[9.73,.8],[9.815,.785],[9.839,.774]];
 const table=fair(sections,2);
 const rad=z=>sample(table,z)[1];
 const stencils={P:[30,17,17,30,16,16,16],T:[31,4,4,4,4,4,4],'-':[0,0,0,31,0,0,0],
  '2':[14,17,1,2,4,8,31],N:[31,17,17,17,17,17,17],M:[17,27,21,21,17,17,17]};
 const mark='PT-2NM',first=2.78,px=.044;
 const z=table.map(row=>row[0]).concat(seq(36,(_,i)=>first+i*px),
 [7.39,7.416,7.559,7.594,8.34,8.372,-2.92,-2.81,-2.757,-2.716,-6.487,-6.471]).sort((a,b)=>a-b);
 const seg=112;
 shell(body,'Monocoque','Enamel',z.map(u=>ring(seg,a=>[Math.cos(a)*rad(u),Math.sin(a)*rad(u),u])),(k,j)=>{
   const u=.5*(z[k]+z[k+1]),near=Math.cos(tau*j/seg)>0;
   let x=Math.floor((u-first)/px);if(near)x=mark.length*6-2-x;
   const y=near?(3-j+seg)%seg:(j-seg/2+3+seg)%seg;
   if(y<7&&x>=0&&x<mark.length*6&&x%6<5&&stencils[mark[Math.floor(x/6)]][y]&(16>>(x%6)))return '#e3e1c9';
   if((u>7.39&&u<7.416)||(u>7.559&&u<7.594)||(u>-2.92&&u<-2.81)||(u>8.34&&u<8.372))return '#ebe5c6';
   if((u>7.416&&u<7.559)||(u>-2.757&&u<-2.716))return '#a84930';
   if((u>-2.36&&u<-2.335)||(u>.19&&u<.217)||(u>2.324&&u<2.352)||(u>5.848&&u<5.87)||(u>8.8&&u<8.863))return '#2b332d';
   if(u<-6.76||u>8.88)return j%14===0?'#454835':'#66694e';
   if(u<-4.55)return j%28===0?'#49543e':'#7e8665';
   if(u<-3.77)return '#4b513d';
   return j%28===0?'#525a46':u<1.43?'#767d5e':'#687356';
 });
 for(const [i,[u,b,r]] of [[-7.092,.105,.672],[-6.833,.062,.684],[-5.308,.074,.692],[-4.64,.114,.705],[-3.705,.189,.795],[1.329,.22,.812],[8.85,.12,.821],[9.68,.157,.837]].entries()){
  const t=b*.5;
  axial(trim,'Band_'+i,'BrushedMetal',[[u-t,r-.008],[u-t+.012,r],[u-.008,r],[u,r-.004],[u+.009,r],[u+t-.012,r],[u+t,r-.008],[u+t,r-.048],[u-t,r-.048]],64,
   (k,j)=>k>5?'#333832':k===2||k===3?'#4b4c42':j%8===0?'#bbb79d':'#898b77','z',1,true);
 }
 for(const side of [-1,1]){
  for(const [k,[a,b]] of [[-6.603,-4.852],[-3.34,1.02],[1.79,8.694]].entries()){
   const profile=[[a,.011],[a+.14,.047],[a+.29,.058],[b-.252,.058],[b-.14,.048],[b,.012]];
   shell(trim,'RaisedStrip_'+side+'_'+k,'Enamel',profile.map(([u,r])=>ring(12,q=>{
    const t=side*.87+.015*Math.sin(k);
    const x=rad(u)-.004+.7*r*Math.cos(q),y=r*1.53*Math.sin(q);
    return [x*Math.cos(t)-y*Math.sin(t),x*Math.sin(t)+y*Math.cos(t),u];
   })),(i,j)=>i===0||i===4?'#535b48':j<3?'#979a77':'#687156');
  }
 }
 // Shallow dark recess and fluted metal flange. No internal mechanism.
 axial(aft,'TailShroud','ExhaustLiner',[[9.839,.774],[9.91,.77],[10.18,.729],[10.25,.713],[10.25,.551],[10.18,.529],[9.971,.482],[9.97,.418]],64,
  (i,j)=>i>=4?'#1f2223':i===3?'#938b73':j%4===0?'#48473e':'#5c5c52');
 axial(aft,'RecessTrim','BrushedMetal',[[10.09,.526],[10.219,.556],[10.249,.543],[10.249,.496],[10.191,.476],[10.084,.468]],56,'#666558','z',1,true);
 w.socket('AftVisual',[0,0,10.26],[0,0,1]);
 return w.finish({label:'RT-2PM Topol',origin:'Midpoint of the long axis',referenceCenter:[0,0,0],staticExhibit:true});
}
