// Concorde in cruise, nose raised. Dimensions in display metres. Exterior only.
// The angular visor, narrow passenger tube, ogee and paired fairings are
// independent sections. The drawing is interpreted from public photographs.
import * as T from './vendor/three.module.min.js';
const mix=(a,b,t)=>a+(b-a)*t;
const sp=(a,k)=>Math.sign(a)*Math.abs(a)**k;
const tau=2*Math.PI,ink='#233147',white='#edece5',lip='#b5bbbe',navy='#314670';
const hull=[
 [-31,.013,.014,-.59],[-30.62,.077,.059,-.562],[-29.3,.287,.208,-.469],
 [-27.1,.57,.424,-.339],[-25,.778,.602,-.224],[-24.1,.85,.735,-.115],
 [-23.05,.993,.948,.029],[-21.92,1.141,1.162,.152],[-21.17,1.224,1.263,.19],
 [-19.83,1.349,1.417,.123],[-18,1.432,1.534,.028],[-15.8,1.445,1.59,0],
 [-11,1.445,1.59,0],[-4,1.445,1.59,0],[4,1.445,1.59,0],[9.88,1.445,1.59,0],
 [13.21,1.419,1.553,.03],[15.67,1.352,1.439,.115],[17.92,1.19,1.231,.236],
 [20.45,.963,.966,.432],[23.48,.68,.676,.63],[26.3,.473,.463,.769],
 [29.97,.174,.164,.934],[30.66,.074,.085,.952]];
// span, leading edge, trailing edge, local thickness radius, base, lip drop
const ogee=[
 [0,-15.54,17.91,.748,-.756,.017],[1.29,-15.07,17.8,.705,-.76,.03],
 [1.61,-13.6,17.61,.658,-.774,.044],[2.22,-10.51,17.26,.554,-.806,.099],
 [3.02,-7.24,16.95,.477,-.83,.169],[4.18,-3.79,16.55,.43,-.821,.26],
 [5.48,-.94,16.21,.382,-.796,.368],[6.93,1.37,15.93,.33,-.769,.445],
 [8.48,3.49,15.61,.281,-.769,.497],[9.96,5.26,15.33,.224,-.808,.526],
 [11.17,6.87,15.09,.164,-.912,.497],[12.02,8.34,14.94,.123,-1.048,.371],
 [12.51,9.67,14.85,.088,-1.18,.238],[12.72,10.86,14.81,.054,-1.281,.15],
 [12.75,11.54,14.73,.041,-1.31,.11]];
const sail=[[.83,9.81,23.5,.31],[1.57,11.96,23.57,.293],[1.86,13.84,23.57,.271],
 [2.21,14.91,23.54,.247],[3.04,15.92,23.56,.223],[5.3,18.4,23.89,.159],
 [7.48,20.71,24.21,.1],[7.66,20.99,24.20,.067]];
// Monotone interpolation for each coordinate, retaining the drawn stations.
function at(rows,t){
 let j=0;while(j+2<rows.length&&t>rows[j+1][0])j++;
 const a=rows[j],b=rows[j+1],h=b[0]-a[0],u=Math.max(0,Math.min(1,(t-a[0])/h));
 return a.map((x,k)=>{
   if(!k)return t;
   const slope=i=>(rows[i+1][k]-rows[i][k])/(rows[i+1][0]-rows[i][0]);
   function grad(i){if(!i)return slope(0);if(i===rows.length-1)return slope(i-1);
    const l=slope(i-1),r=slope(i);return l*r<=0?0:2*l*r/(l+r);}
   return mix(x,b[k],u*u*(3-2*u))+h*u*(1-u)*((1-u)*grad(j)-u*grad(j+1));
 });
}
function slices(rows,n){
 const out=[];for(let i=0;i<rows.length-1;i++)for(let j=0;j<n;j++)out.push(at(rows,mix(rows[i][0],rows[i+1][0],j/n)));
 out.push(rows.at(-1));return out;
}
const tube=([z,w,h,y],a,d=0)=>[(w+d)*Math.cos(a),y+(h+d)*Math.sin(a),z];
function onBody(s,z,a,d=.015){const v=tube(at(hull,z),a,d);v[0]*=s;return v;}
function panel(s,[x,f,b,t,h,d],u,q=1,offset=0){
 const arch=Math.sqrt(Math.max(0,4*u*(1-u)));
 return [s*x,h-d*(1-u)**4+.16*arch**2+q*(offset+t*arch*(1.26-.6*u)),mix(f,b,u)];
}
const top=(x,u)=>panel(1,at(ogee,x),u);
function batch(material){
 const p=[],i=[],c=[],rgb=new T.Color();
 function vertex(v,col){p.push(...v);rgb.set(col);c.push(rgb.r,rgb.g,rgb.b);}
 function quad(l,r,a,b,flip){if(flip)i.push(l,a,r,r,a,b);else i.push(l,r,a,r,b,a);}
 function loft(rows,n,fn,tint,flip=false){
   const base=p.length/3;
   rows.forEach((r,j)=>{for(let k=0;k<n;k++){
    const a=k*tau/n,l=base+j*n+k,h=base+j*n+(k+1)%n;
    vertex(fn(r,a),typeof tint==='function'?tint(r,a):tint);
    if(j)quad(l-n,h-n,l,h,flip);
   }});
   for(const j of [0,rows.length-1]){
    const o=p.length/3;
    for(let k=0;k<n;k++){const ix=3*(base+j*n+k);p.push(...p.slice(ix,ix+3));c.push(...c.slice(ix,ix+3));}
    for(let k=1;k<n-1;k++)if((j===0)!==flip)i.push(o,o+k+1,o+k);else i.push(o,o+k,o+k+1);
   }
 }
 function patch(w,h,fn,tint,flip=false){
  for(let y=0;y<=h;y++)for(let x=0;x<=w;x++){
   const u=x/w,v=y/h,l=p.length/3;vertex(fn(u,v),tint);
   if(x&&y)quad(l-w-2,l-w-1,l-1,l,flip);
  }
 }
 function oval(s,z,a,half,angle,d,col){
   const o=p.length/3;vertex(onBody(s,z,a,d+.002),col);
   for(let k=0;k<16;k++){
    const t=tau*k/16;vertex(onBody(s,z+half*sp(Math.cos(t),.71),a+angle*sp(Math.sin(t),.72),d),col);
    const j=o+1+k,l=o+1+(k+1)%16;if(s>0)i.push(o,l,j);else i.push(o,j,l);
   }
 }
 return {loft,patch,oval,finish(){
  const g=new T.BufferGeometry();
  for(const [key,arr] of [['position',p],['color',c]])g.setAttribute(key,new T.Float32BufferAttribute(arr,3));
  g.setIndex(i);g.computeVertexNormals();g.computeBoundingSphere();return new T.Mesh(g,material);
 }};
}
function cabin(s,paint,glass){
 // A thin visor gasket and separate wraparound droop-nose joint. These follow
 // the nose loft through its changing centre height and oval cross section.
 for(const [z,rise,c] of [[-25.02,.65,'#6f7881'],[-20.08,-.61,'#999da1']]){
   paint.patch(20,1,(u,v)=>{
     const a=Math.PI*(u-.5);
     return onBody(s,z+rise*Math.cos(a)+.065*v,a,.026);
   },c,s<0);
 }
 // Glazing projects onto the same loft as the nose, with a thin raised rim.
 for(const q of [
  [[-24.84,1.533],[-22.79,1.532],[-22.47,.601],[-23.79,.495]],
  [[-22.61,1.5],[-21.59,1.5],[-21.53,.634],[-22.31,.609]],
  [[-22.22,.552],[-21.33,.579],[-21.04,.119],[-21.92,.136]],
  [[-21.22,.58],[-20.45,.51],[-20.38,.121],[-20.93,.116]]
 ]){
  for(const [layer,d,tint,scale] of [[paint,.02,lip,1.052],[glass,.037,ink,1]]){
   layer.patch(6,5,(u,v)=>{
    const k=(u-.5)*scale+.5,h=(v-.5)*scale+.5;
    const uv=q[0].map((a,j)=>mix(mix(a,q[1][j],k),mix(q[3][j],q[2][j],k),h));
    return onBody(s,...uv,d);
   },tint,s<0);
  }
 }
 for(const [first,last,n] of [[-16.8,-4.55,33],[-2.39,11.28,37]]){
  for(let j=0;j<n;j++){
   const z=mix(first,last,j/(n-1));
   paint.oval(s,z,.103,.094,.094,.017,lip);
   glass.oval(s,z,.103,.078,.078,.028,'#324559');
  }
 }
 for(const z of [-17.74,-3.50,12.34]){
   const door=(u,v)=>{const a=tau*u,r=.443+.025*v;return onBody(s,z+r*sp(Math.cos(a),.29),-.067+r*1.39*sp(Math.sin(a),.29),.024);};
   paint.patch(40,1,door,'#8f9597',s>0);
   glass.oval(s,z,.103,.084,.087,.026,ink);
 }
 paint.patch(40,1,(u,v)=>onBody(s,mix(-19,15.5,u),-.363+.026*v,.019),'#ac3d42',s>0);
}
function fairing(s,paint,metal){
 const x=4.48;
 // A closed paired fairing and recessed decorative end faces.
 const fair=[[3.36,1.59,.748,-1.894,.194],[3.63,1.638,.772,-1.881,.21],
  [6.31,1.661,.84,-1.855,.28],[10.27,1.63,.87,-1.853,.34],
  [13.57,1.58,.815,-1.793,.416],[15.89,1.514,.766,-1.73,.55],[17.21,1.437,.652,-1.69,.648]];
 const shell=([z,w,h,y,e],a)=>[s*(x+w*sp(Math.cos(a),e)),y+h*sp(Math.sin(a),e),z];
 paint.loft(slices(fair,2),32,shell,([z],a)=>z>15?'#828989':Math.sin(a)<-.56?'#b7bfbf':white,s<0);
 for(const j of [-1,1]){
   metal.loft([[3.48,.793,.755,-1.891,.2],[3.22,.794,.763,-1.89,.2],[3.17,.74,.684,-1.89,.2],
    [3.26,.691,.626,-1.89,.2],[3.331,.674,.599,-1.89,.2]],24,
    (r,a)=>{const p=shell(r,a);p[0]+=s*.81*j;return p;},([z])=>z>3.25?'#222931':lip,s>0);
   metal.loft([[15.52,.748],[16.77,.768],[17.86,.737],[18.48,.654],[18.56,.627],[18.56,.538],[18.18,.474],[17.73,.401]],28,
    ([z,r],a)=>[s*(x+.79*j+r*Math.cos(a)),-1.735+r*Math.sin(a),z],
    ([z,r])=>r<.5?'#21272c':z>18.5?'#889297':'#434c51',s<0);
 }
}
export function concorde(){
 const plane=new T.Group();plane.name='Concorde';plane.userData.aircraftId='concorde';
 const mat=(name,roughness,metalness)=>batch(new T.MeshStandardMaterial({name,roughness,metalness,side:T.DoubleSide,vertexColors:true}));
 const paint=mat('Concorde enamel',.41,.06),glass=mat('Concorde glazing',.21,.24),metal=mat('Concorde trim',.47,.46);
 paint.loft(slices(hull,3),40,tube,([z],a)=>Math.sin(a)<-.52&&z>-21&&z<20?navy:white);
 const wing=slices(ogee,3);
 for(const s of [-1,1]){
   paint.loft(wing,36,(r,a)=>panel(s,r,.5-.5*Math.cos(a),a<=Math.PI?1:-1),
    (r,a)=>Math.cos(a)>.99?lip:a>Math.PI?'#c4cccd':white,s<0);
   for(const [x0,x1] of [[1.72,2.77],[6.31,9.09],[9.24,12.49]]){
    paint.patch(18,1,(u,v)=>panel(s,at(ogee,mix(x0,x1,u)),.867+.004*v,1,.011),'#a4afaf',s>0);
   }
   // Edge flashing, outer elevon splits, and polished tips. Use the same
   // tessellation as the wing to avoid floating trim on the ogee.
   metal.patch(wing.length-1,2,(u,v)=>{
     const r=wing[Math.round(u*(wing.length-1))];
     return panel(s,r,.001+.012*v,1,.012);
   },'#aab1b7',s>0);
   for(const x of [2.77,6.28,9.15,11.22]){
     paint.patch(6,1,(u,v)=>panel(s,at(ogee,x+.062*v),.869+.126*u,1,.019),'#77818b',s<0);
   }
   for(const x of [6.29,9.17,11.19]){
     metal.loft([[.762,.015],[.844,.07],[.914,.064],[.997,.009]],8,
       ([u,r],a)=>{const p=panel(s,at(ogee,x),u,1,.017);p[0]+=r*Math.cos(a);p[1]+=r*Math.sin(a);return p;},'#c4c9ca');
   }
   fairing(s,paint,metal);cabin(s,paint,glass);
 }
 const blade=([y,f,b,w],u,s,d=0)=>[s*(w*Math.sqrt(4*u*(1-u))*(1.14-.43*u)+d),y,mix(f,b,u)];
 paint.loft(slices(sail,3),32,(r,a)=>blade(r,.5-.5*Math.cos(a),a<=Math.PI?1:-1),navy,true);
 for(const s of [-1,1]){
   paint.patch(21,1,(u,v)=>blade(at(sail,1.87+u*5.61),.789+.013*v,s,.031),'#1a2948',s<0);
   paint.patch(9,1,(u,v)=>blade(at(sail,4.78+.057*v),.799+.187*u,s,.022),'#1a2948',s>0);
 }
 for(const s of [-1,1])for(const [f,w,c] of [[.16,.31,white],[.22,.19,'#b43545']])
   paint.patch(24,5,(u,v)=>blade(at(sail,2.05+u*5.42),f+.372*u+w*v,s,.012+v*.002+(c===white?0:.012)),c,s>0);
 plane.add(paint.finish(),glass.finish(),metal.finish());
 const airflowAnchors={tip:top(12.71,.975),innerTip:top(11.29,.935),overWing:top(6.37,.43),nose:onBody(1,-24.96,1.537,0)};
 plane.userData.airflowAnchors={wingtipRight:airflowAnchors.tip.slice(),wingtipLeft:airflowAnchors.tip.map((x,j)=>j?x:-x)};
 return {plane,airflowAnchors,camera:{seat:[-.432,.881,-21.59],chase:[2.91,12.21,63.7],look:[0,.84,-7.81],orbitDistance:92}};
}
