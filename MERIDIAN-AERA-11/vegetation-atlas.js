// Procedural coverage and lighting for sixteen vegetation cards. UV y=0
// sits on the root. Channels are linear data, premultiplied for filtering.
import * as T from './vendor/three.module.min.js';

const clamp=x=>Math.max(0,Math.min(1,x));
function random(x){
 x=Math.imul(x^(x>>>16),0x7feb352d);
 x=Math.imul(x^(x>>>15),0x846ca68b);
 return ((x^(x>>>16))>>>0)/4294967296;
}
// A small shaded impostor atlas. Each lobed crown is rasterized from a
// branching set of ellipsoids. R/G store normal x/y and B stores sky access.
export const CROWN_TYPES=Object.freeze(['冷杉','云杉','阔叶乔木','圆冠乔木','灌丛','草丛','椰子树','扇叶棕榈','芦苇','红树林','盐生灌丛','旱生丛草','平顶金合欢','桦树','垂柳','高山矮桧']);
export function crowns(){
 const size=128,w=size*CROWN_TYPES.length,data=new Uint8Array(w*size*4);
 let state=73;const rand=()=>random(state++);
 for(let k=0;k<CROWN_TYPES.length;k++){
  const zBuf=new Float32Array(size*size);
  function lobe(cx,cy,cz,rx,ry,tone){
   // Keep the original 64-unit crown coordinates at twice the resolution.
   cx*=2;cy*=2;rx*=2;ry*=2;
   for(let y=Math.max(0,Math.floor(cy-ry));y<=Math.min(size-3,cy+ry);y++)
    for(let x=Math.max(2,Math.floor(cx-rx));x<=Math.min(size-3,cx+rx);x++){
     const a=(x-cx)/rx,b=(y-cy)/ry,rr=1-a*a-b*b;
     if(rr<.12*rand())continue;
     const z=cz+Math.sqrt(rr)*rx*.5,m=y*size+x;
     if(z<=zBuf[m])continue;
     zBuf[m]=z;
     const t=4*(k*size+y*w+x);
     data[t]=255*clamp(.5+.23*a+.012*(.5*x-32));
     data[t+1]=255*clamp(.5+.26*b+.007*(.5*y-34));
     data[t+2]=255*clamp(tone*(.73+.27*rand())*(.56+.44*y/124));
     data[t+3]=255;
    }
  }
  if(k<4){
   strokeRoot();
   function strokeRoot(){
    for(let y=0;y<4;y++)for(let x=62;x<=66;x++){
     const m=4*(k*size+y*w+x);
     data[m]=128+22*(x-64);data[m+1]=85;data[m+2]=53;data[m+3]=255;
    }
   }
   lobe(32,16,3,1.27,16,.43);
   if(k<2){
    for(let i=0;i<10;i++){
     const y=14+i*4.81,span=(k===0?17:22)*(1-.092*i);
     lobe(32,y,4,span*.56,6,.84);
     for(let j=0;j<15;j++){
      const x=(rand()*2-1)*span,r=2+rand()*3.1;
      lobe(32+x,y-4*Math.abs(x)/span+2*rand(),3+rand()*8,r,r*.91,.7+.37*rand());
     }
    }
    // Keep outer low branches attached to a common trunk.
    if(k===1)for(const side of [-1,1])for(let j=1;j<=9;j++)lobe(32+side*j*2,15-j*.45,1,2.37,1.73,.56);
    lobe(32,58,5,1.9,4,1.08);
   }else{
    const wide=k===2;
    for(let i=0;i<36;i++){
     const theta=i*2.4,a=Math.sqrt(rand()),x=32+Math.cos(theta)*a*(wide?21:16);
     const y=37+Math.sin(theta)*a*(wide?14:18),z=9+rand()*9;
     lobe(x,y,z,8,7,.85);
     for(let j=0;j<10;j++)lobe(x+10*rand()-5,y+10*rand()-5,z+4,2+3.6*rand(),2+3.4*rand(),.78+.37*rand());
    }
   }
   continue;
  }
  // Paint a tapering quadratic in texel space. Depth is assigned per
  // branch so repeated subpixel samples cannot darken their neighbours.
  function stroke(x0,y0,cx,cy,x1,y1,r0,r1,tone,depth){
   const n=Math.ceil(1.6*(Math.hypot(cx-x0,cy-y0)+Math.hypot(x1-cx,y1-cy)))+1;
   for(let j=0;j<=n;j++){
    const t=j/n,u=1-t,r=r0*u+r1*t;
    const x=u*u*x0+2*u*t*cx+t*t*x1,y=u*u*y0+2*u*t*cy+t*t*y1;
    for(let b=Math.max(0,Math.floor(y-r));b<=Math.min(size-3,y+r+.6);b++)
     for(let a=Math.max(2,Math.floor(x-r));a<=Math.min(size-3,x+r+.6);a++){
      const dx=a-x,dy=b-y,d=Math.sqrt(dx*dx+dy*dy),f=clamp(r+.56-d);
      const cell=b*size+a,z=depth-.03*d;
      if(f<=0||z<=zBuf[cell])continue;
      zBuf[cell]=z;
      const m=4*(k*size+b*w+a),a0=data[m+3],a1=255*f;
      const side=.25*dx/(r+.2)+.0025*(a-64);
      data[m]=a1*clamp(.5+side)+(1-f)*data[m];
      data[m+1]=a1*clamp(.5+.24*dy/(r+.2)+.002*(b-44))+(1-f)*data[m+1];
      data[m+2]=a1*clamp(tone*(.71+.29*t))+data[m+2]*(1-f);
      data[m+3]=a1+a0*(1-f);
     }
   }
  }
  // Additional silhouettes use the same normal, skylight and alpha packing.
  if(k>=8){
   const tuft=(x,y,z,w,h,t,n)=>{
    lobe(x*.5,y*.5,z,.39*w,.34*h,t);
    for(let j=0;j<n;j++){
     const a=j*2.39996,b=Math.sqrt(rand());
     lobe((x+Math.cos(a)*b*w*.85)*.5,(y+Math.sin(a)*b*h*.81)*.5,z+3*rand(),
       w*(.07+.105*rand()),h*(.09+.13*rand()),t*(.71+.44*rand()));
    }
   };
   if(k===8||k===11){
    // Straight hollow reed stems and panicles versus arched dry bunchgrass.
    const reed=k===8;
    for(let j=0;j<(reed?44:74);j++){
     const u=2*rand()-1,x=64+(reed?48:22)*u;
     const y=(reed?78+35*rand():75+43*rand())*(1-(reed?.28:.69)*u*u);
     const tip=x+(reed?10:35)*u,z=1+j*.35;
     stroke(x,0,x+3*u,y*(reed?.52:1.3),tip,y,reed?1.48:1.9,.29,.7+.29*rand(),z);
     if(reed){
      for(let a=0;a<3;a++){
       const sy=y*(.21+a*.19),dir=(a%2?1:-1)*(.45+.55*rand());
       stroke(x+u*3,sy,x+dir*16,sy+23,x+dir*21,sy+29,1.9,.14,.93,z+.01);
      }
      if(j%3===0)stroke(tip,y,tip+u*3,y+6,tip+u*7,y+12,2.66,.24,1,z+1);
     }
    }
   }else if(k===10||k===15){
    // Saltbush clumps and prostrate juniper, low and spreading on rock.
    const alpine=k===15;
    for(let j=0;j<22;j++){
     const u=2*rand()-1,x=64+u*49,y=22+(alpine?65:72)*(1-.55*u*u)*(.61+.39*rand());
     stroke(64+u*21,0,64+u*42,y*.3,x,y,2.2,.8,.6,j);
     tuft(x-u*6,y*(.34+.39*rand()),j+21,10+7*rand(),alpine?12:16,.76,15);
     tuft(x,y,3+j,9+9*rand(),alpine?12:18,.95,20);
    }
   }else{
    const mangrove=k===9,acacia=k===12,birch=k===13,willow=k===14;
    const base=mangrove?29:0,fork=acacia?57:birch?84:54;
    const bend=acacia?12:birch?-5:4;
    stroke(64,base,64-bend,base+32,65+bend,fork,4,1.3,birch?.99:.5,1);
    if(mangrove)for(let j=-5;j<=5;j++){
     const foot=64+j*7+rand()*13-6;
     const forkY=23+22*rand(),bend=foot+15*rand()-7;
     stroke(foot,0,bend,forkY*.86,64+j*1.16,34+12*rand(),1.2+rand(),2.4,.57,1.4);
     stroke(foot+19*rand()-10,0,foot+4*rand(),12,bend*.6+26,forkY*.65,.62,1.43,.52,1.5);
    }
    for(let j=0;j<18;j++){
     const u=j/8.5-1,x=64+(birch?32:46)*u;
     const y=acacia?101-13*u*u:birch?102-53*u*u:92-25*u*u;
     const top=y+15*(rand()-.5);
     const joint=base+(fork-base)*(.43+.53*rand());
     const split=joint+(top-joint)*(.38+.3*rand());
     const elbow=64+u*32+12*rand()-6;
     stroke(64+bend*.21,joint,elbow-9*u,joint+6,elbow,split,2.15,.83,.58,j*.08+2);
     stroke(elbow,split,elbow+18*u,top-11,x,top,1.24,.44,.68,3.6);
     if(mangrove||birch||j%3===2)tuft(elbow,split+(mangrove?4:12),17+j,12,acacia?8:13,.76,15);
     tuft(x,top,6+j,14,acacia?10:18,.96,20);
     if(willow)for(let i=0;i<8;i++){
      const X=x+rand()*18-9;
      stroke(X,top,X+u*8,top-12,X+u*6,top-(22+34*rand()),2.64,.21,.88,23+rand());
     }
    }
   }
   continue;
  }
  if(k===4){
   // Multi-stem brush. Leave gaps under the spreading outer boughs.
   for(let i=0;i<21;i++){
    const spread=2*rand()-1,x=32+22*spread;
    const y=16+(17+20*rand())*(1-.64*spread*spread);
    stroke(64+9*spread,0,65+13*spread,y,2*x,2*y,1.9,.75,.43,1);
    const z=5+rand()*10;
    lobe(x,y,z,7,9,.87);
    for(let j=0;j<16;j++)
      lobe(x+12*rand()-6,y+16*rand()-8,z+3*rand(),1.2+3.4*rand(),1.6+4.7*rand(),.77+.38*rand());
   }
   for(let j=0;j<16;j++)lobe(19+rand()*26,11+rand()*9,17,3+3*rand(),3+4*rand(),.81);
  }else if(k===5){
   // The outer leaves bend back toward the ground, the inner stems
   // carry a few taller seed heads above the tangled leaf canopy.
   for(let j=0;j<88;j++){
    const s=2*rand()-1,h=41+rand()*62,seed=j<6;
    const x=65+s*(seed?32:59),y=seed?99+11*rand():h*(1-.72*s*s);
    const z=1+j*.25;
    stroke(63+19*s+10*rand()-5,0,64+s*24+11*rand(),seed?75:h*.89,
           x,y,seed?1.05:1.55+1.9*rand(),seed?.65:.07,.54+.42*rand(),z);
    if(seed){
     const lean=(x-64)*.19+3;
     stroke(x,y,x+lean*.57,y+8,x+lean,y+15,1.85,.48,1,z+.1);
     for(let m=0;m<7;m++){
      const a=x+lean*m/9,b=y+m*1.56;
      stroke(a,b,a+lean*.2,b+2,a+(m%2?4:-3),b+4,.85,.15,.97,z+.15);
     }
    }
   }
  }else{
   // Arching coconut palm and a broader, lower palm. A curved rachis
   // supports tapered, drooping leaflets on both sides of each frond.
   const tall=k===6,topX=tall?70:59,topY=tall?97:89;
   stroke(64,0,tall?42:79,topY*.57,topX,topY,tall?3:4.8,1.9,.64,1);
   for(let i=0;i<8;i++)lobe(topX/2+rand()*4-2,topY/2+rand()*3-2,4,1.6,1.9,.61);
   // End position followed by the control point height in texels.
   const fan=tall?[[42,122,123],[89,121,121],[15,101,132],[118,96,133],
    [104,76,110],[26,80,104],[81,68,89],[50,68,95],[66,124,121]]:
    [[30,115,127],[99,114,125],[6,89,124],[122,91,122],[15,72,101],
    [110,73,106],[47,67,93],[86,66,95],[55,124,120],[78,119,121]];
   for(let i=0;i<fan.length;i++){
    const [ex,ey,cy]=fan[i],dx=ex-topX,cx=topX+dx*(.38+.19*rand());
    const shade=.64+.24*rand()+.08*(ey>topY),z=8+2*i;
    stroke(topX,topY,cx,cy,ex,ey,1.95,.33,shade,z+1);
    const count=Math.ceil(Math.hypot(dx,ey-topY)/2);
    for(let j=0;j<count;j++){
     const t=.09+.88*j/count,u=1-t;
     const x=u*u*topX+2*u*t*cx+t*t*ex,y=u*u*topY+2*u*t*cy+t*t*ey;
     const vx=u*(cx-topX)+t*(ex-cx),vy=u*(cy-topY)+t*(ey-cy);
     const a=1/Math.max(1,Math.hypot(vx,vy)),tx=vx*a,ty=vy*a;
     for(const s of [-1,1]){
      if(rand()<.08)continue;
      const r=(tall?8:8.9)*(.69+.31*rand())*Math.pow(Math.sin(Math.PI*t),.66);
      const sx=r*(.59*tx-s*.69*ty),sy=r*(.46*ty+s*.74*tx);
      stroke(x,y,x+sx*.64,y+sy*.89,x+sx,Math.max(64,y+sy-r*.65),
             1.06,.15,shade*(.86+.27*rand()),z+.1);
     }
    }
   }
  }
 }
 const t=new T.DataTexture(data,w,size,T.RGBAFormat);
 t.name='AERA vegetation · normal, sky access and coverage';
 t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;
 t.generateMipmaps=true;t.needsUpdate=true;
 return t;
}
