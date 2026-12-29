// Procedural coverage and lighting for vegetation cards. UV y=0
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
// Stable atlas IDs are also stored in the terrain scatter cache. Each entry
// contains lower and upper linear RGB plus the transition along the plant.
// A negative lower bound selects a linear gradient (-2 for reed seed heads).
const flora=[
 ['冷杉',    [.052,.083,.048],[.052,.083,.048]],
 ['云杉',    [.052,.083,.048],[.052,.083,.048]],
 ['阔叶乔木',[.064,.126,.041],[.064,.126,.041]],
 ['圆冠乔木',[.064,.126,.041],[.064,.126,.041]],
 ['灌丛',    [.045,.062,.030],[.114,.157,.063]],
 ['草丛',    [.056,.078,.031],[.248,.268,.102]],
 ['椰子树',  [.200,.127,.064],[.092,.174,.068],.48,.76],
 ['扇叶棕榈',[.200,.127,.064],[.092,.174,.068],.48,.76],
 ['芦苇',    [.076,.112,.032],[.370,.326,.109],-2],
 ['红树林',  [.092,.063,.030],[.040,.134,.071],.24,.49],
 ['盐生灌丛',[.097,.094,.045],[.235,.225,.111]],
 ['旱生丛草',[.194,.124,.048],[.560,.393,.158]],
 ['平顶金合欢',[.147,.088,.046],[.148,.164,.055],.42,.63],
 ['桦树',    [.390,.350,.264],[.138,.201,.061],.22,.40],
 ['垂柳',    [.066,.102,.046],[.134,.211,.067]],
 ['高山矮桧',[.058,.110,.078],[.058,.110,.078]],
 ['落叶松',  [.084,.071,.038],[.132,.207,.062],.15,.46],
 ['柱形杨',  [.248,.201,.149],[.107,.192,.057],.13,.27],
 ['榕树',    [.119,.075,.045],[.035,.122,.045],.26,.48],
 ['伞松',    [.149,.081,.045],[.052,.110,.057],.48,.67],
 ['竹丛',    [.098,.142,.041],[.165,.251,.055]],
 ['蕨类',    [.034,.083,.026],[.109,.218,.054]],
 ['龙舌兰',  [.047,.105,.075],[.184,.287,.235]],
 ['香蒲',    [.047,.123,.040],[.214,.102,.039],.74,.86],
 ['海岸红杉',[.097,.048,.027],[.039,.087,.048],.222,.302],
 ['巨杉',    [.142,.065,.037],[.055,.105,.055],.292,.41]
];
export const CROWN_TYPES=Object.freeze(flora.map(([name])=>name));
// Each giant has two side silhouettes and a separate plan view. Store
// these four extra cells in the same row to keep sampling in one draw.
export const REDWOOD=24,SEQUOIA=25,PLAN_VIEWS=2,SIDE_VARIANTS=2;
// Last two cells are individual boughs seen on near trees. The 2K sheet
// fits the WebGL2 minimum, including the two overhead crown silhouettes.
export const BOUGH_START=flora.length+PLAN_VIEWS+SIDE_VARIANTS;
export const ATLAS_COLUMNS=16,ATLAS_ROWS=Math.ceil((BOUGH_START+2)/ATLAS_COLUMNS),CROWN_SIZE=128;
export function crownPalette(){
 return {
  uCrownBase:{value:new Float32Array(flora.flatMap(([,base,,start=-1])=>[...base,start]))},
  uCrownTop:{value:new Float32Array(flora.flatMap(([,,top,,end=1])=>[...top,end]))}
 };
}
export function crowns(){
 const size=CROWN_SIZE,w=size*ATLAS_COLUMNS,h=size*ATLAS_ROWS,data=new Uint8Array(w*h*4);
 let state=73;const rand=()=>random(state++);
 for(let k=0;k<BOUGH_START+2;k++){
  const offset=(k%ATLAS_COLUMNS+Math.floor(k/ATLAS_COLUMNS)*w)*size;
  const zBuf=new Float32Array(size*size);
  const plan=k>=CROWN_TYPES.length&&k<CROWN_TYPES.length+PLAN_VIEWS;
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
     const t=4*(offset+y*w+x);
     data[t]=255*clamp(.5+.23*a+.012*(.5*x-32));
     // Overhead crowns rise in the centre. The normal map rotates with
     // the stand, so the sky-access channel must have no northward bias.
     const access=plan?1.-.33*((x-64)**2+(y-64)**2)/4096:.56+.44*y/124;
     data[t+1]=255*clamp(.5+.26*b+(plan?.006*(y-64):.007*(.5*y-34)));
     data[t+2]=255*clamp(tone*(.73+.27*rand())*access);
     data[t+3]=255;
    }
  }
  if(k<4){
   strokeRoot();
   function strokeRoot(){
    for(let y=0;y<4;y++)for(let x=62;x<=66;x++){
     const m=4*(offset+y*w+x);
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
      const m=4*(offset+b*w+a),a0=data[m+3],a1=255*f;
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
   if(k>=BOUGH_START){
    // A small, irregular fan of secondary twigs, drooping tips and needle
    // clusters. Orient the root at the left edge so the mesh can fan out
    // from the actual trunk, viewed in plan as well as in profile.
    const drop=k===BOUGH_START?11:-6;
    stroke(2,64,43,67,118,64-drop,3.7,.65,.63,1);
    for(let j=0;j<24;j++){
     const t=(j+.45)/24,x=6+t*106,y=64+t*(3-t*(3+drop));
     const reach=(1.1-t)*(.6+.55*rand()),side=j%2?1:-1;
     const dx=Math.min(120-x,9+35*reach),dy=side*(7+32*reach);
     stroke(x,y,x+dx*.54,y+dy*.33,x+dx,y+dy,1.8,.48,.54,3+j);
     for(let m=1;m<7;m++){
      const f=m/6,b=x+dx*f,h=y+dy*f*(.68+.32*f);
      const tone=.49+.26*rand()+.29*f;
      tuft(b,h,30+j+f*3,5+3*f,3+4*rand(),tone,5);
      stroke(b,h,b+3,h-3,b+6,h-6-rand()*8,1.38,.21,tone,31+j);
     }
    }
   }else if(k===REDWOOD||k===SEQUOIA||k>=CROWN_TYPES.length+PLAN_VIEWS){
    const alternate=k>=CROWN_TYPES.length+PLAN_VIEWS;
    const coast=k===REDWOOD||k===CROWN_TYPES.length+PLAN_VIEWS;
    // Buttressed trunk, broken lower limbs and separated, drooping sprays.
    // The montane form has a blunter crown and wider, heavier branches.
    const base=coast?(alternate?53:39):(alternate?63:51);
    stroke(64,0,62,48,65,116,coast?8:13,1.7,.69,1);
    for(let i=-3;i<=3;i++){
     stroke(64+5*i,0,64+2*i,9,63+2*i,base-9,3.5,1.2,.36+.3*rand(),5+i);
    }
    const layers=coast?12:10;
    for(let i=0;i<layers;i++){
     const a=i/layers,y=base+(118-base)*a;
     const span=coast?52*(1-.84*a):47*Math.sqrt(1-(a-.25)**2);
     for(const sign of [-1,1]){
      const dx=sign*span*(.52+.48*rand()),top=y+rand()*6-1;
      if(i<5&&rand()<.26){
       stroke(64,y,64+.2*dx,y-5,64+.43*dx,y-6,1.4,.25,.44,10+i);
       continue;
      }
      stroke(64,y,64+dx*.54,y+2,64+dx,top,2.4,.6,.54,10+i);
      for(let n=0;n<7;n++){
       const t=n/6,b=top+(rand()-.5)*4-t*2;
       const depth=18+i+rand()*6,x=64+dx*t;
       tuft(x,b,depth,coast?6:9,(coast?2.6:4)+rand()*2.7,.42+.29*a+.31*rand(),9);
       for(let m=0;m<5;m++){
        const h=1+rand()*5;
        stroke(x,b,x+3*sign,b-1,x+(3+rand()*7)*sign,b-h,1.11,.12,.56+.41*rand(),depth+.3);
       }
      }
     }
    }
    tuft(64,117,37,coast?6:17,8,1,13);
   }else if(k>=CROWN_TYPES.length){
    const coast=k===CROWN_TYPES.length;
    for(let j=0;j<44;j++){
     const t=j*2.39996,r=(coast?50:46)*(.78+.22*rand())*(1-j/49);
     const x=64+Math.cos(t)*r,y=64+Math.sin(t)*r;
     tuft(x,y,1+j,coast?13:16,coast?11:15,.64+.34*j/44,20);
    }
   }else if(k===16){
    // Larch. Tiers of open, drooping side boughs with upturned shoots.
    stroke(64,0,61,69,65,124,3.4,.55,.67,1);
    for(let i=0;i<11;i++)for(const side of [-1,1]){
     const y=32+8.3*i,x=64+side*(48-3.79*i)*(.79+.21*rand());
     stroke(64,y,64+side*19,y-13,x,y-5,1.7,.43,.57,2+i);
     for(let j=0;j<7;j++){
      const t=j/6;
      tuft(64+(x-64)*t,y-16*t+11*t*t+4,14+i+rand(),9-3*t,8+6*rand(),.88,7);
     }
    }
    tuft(65,116,26,6,9,1,10);
   }else if(k===17){
    // Columnar poplar, ascending forks close to the leader.
    stroke(64,0,66,61,63,116,4,.8,.8,1);
    for(let j=0;j<33;j++){
     const t=j/33,side=j%2?-1:1;
     const y=28+85*t,x=64+side*(14+25*rand())*Math.sin(.32+2.59*t);
     stroke(64,y-24,x,y-11,x,y,1.9,.5,.7,3);
     tuft(x,y,6+rand()*15,11,14,.92,16);
     tuft(64+side*rand()*10,y,7+rand()*15,14,12,.8,15);
    }
   }else if(k===18){
    // Broad banyan with a fluted trunk and pendant aerial roots.
    for(let j=-3;j<=3;j++)stroke(64+6*j,0,64+j,20,64+4*j,65,3.3,3,.51,j+5);
    for(let j=-7;j<=7;j++){
     const x=64+j*6.6,y=96-j*j*.53+8*rand();
     stroke(64,24,x,42,x,y,4.1,1.2,.55,3);
     for(let n=0;n<3;n++){
      const b=x+rand()*9-4;
      stroke(x,y,b,y*.56,b,j%3===0?0:12+rand()*31,1.05,.52,.48,5+rand());
     }
     tuft(x,y-9,11+rand()*9,14,19,.71,15);
     tuft(x,y+5,18+rand()*9,16,17,.94,20);
    }
   }else if(k===19){
    // Stone pine, a clear bole under an irregular umbrella canopy.
    stroke(64,0,59,42,65,81,4.4,2.4,.61,1);
    for(let j=-6;j<=6;j++){
     const x=64+j*7.6,y=105-.55*j*j+8*rand();
     stroke(63,49+rand()*10,x,63,x,y,2.3,1.1,.55,2);
     tuft(x,y-7,6+rand()*6,14,14,.72,18);
     tuft(x,y,12+rand()*9,15,10,1,18);
    }
   }else if(k===20){
    // Bamboo culms diverge from one rhizome. Leaves form narrow sprays.
    for(let j=-5;j<=5;j++){
     const h=91+26*rand()-j*j*.67,z=1+2*(j+5);
     stroke(64+j*2,0,64+j*4,h*.63,64+j*8,h,1.55,.5,.86,z);
     for(let i=0;i<6;i++){
      const t=.39+.115*i,x=64+j*(2+4*t+2*t*t),y=h*(1.26*t-.26*t*t);
      const s=(i%2?-1:1)*(7+12*rand());
      stroke(x,y,x+s*.4,y+13,x+s,y+10,.88,.4,.75,z+.2);
      for(let m=0;m<11;m++){
       const d=rand(),b=x+s*d;
       stroke(b,y+10*d,b+s*.6,y+20*d,b+s*(.28+.45*rand()),y+16*d-8*rand(),
          1.7,.17,.72+.27*rand(),z+.5+.4*rand());
      }
     }
    }
   }else if(k===21){
    // Arching fern fronds, with paired leaflets on a central rachis.
    for(let j=-6;j<=6;j++){
     const u=j/6,x=64+53*u,y=111-82*u*u-14*rand(),z=14-Math.abs(j);
     stroke(64,0,64+18*u,112,x,y,2.4,.36,.96,z);
     for(let m=2;m<17;m++){
      const t=m/17,a=64+36*u*t+17*u*t*t,b=224*(1-t)*t+y*t*t;
      const width=13*Math.sin(t*3.14159);
      for(const d of [-1,1])stroke(a,b,a+d*width*.67,b+9,a+d*width+5*u,b+6-6*u*u,2.4,.21,.87,z+rand());
     }
    }
   }else if(k===22){
    // Agave. Lances in a basal rosette, progressively shorter in front.
    for(let j=0;j<27;j++){
     const u=2*rand()-1,h=(118-75*u*u)*(1-j/42),x=64+59*u;
     stroke(64+12*u,0,64+28*u,h*.43,x,h,7+4*rand(),.26,.94,j+1);
    }
   }else if(k===23){
    // Cattail blades and dense cylindrical flower spikes.
    for(let j=0;j<40;j++){
     const u=2*rand()-1,x=64+36*u,y=56+41*rand()-17*u*u;
     stroke(x,0,x+9*u,y*.8,64+56*u,y,2.3,.26,.94,j+1);
    }
    for(let j=-3;j<=3;j++){
     const x=64+14*j,h=90+13*rand()-j*j*.92;
     stroke(64+10*j,0,x-3,h*.7,x,h+19,1.25,.58,.74,45+j);
     stroke(x-1,h,x,h+8,x,h+17,2.96,2.63,.56,50+j);
    }
   }else if(k===8||k===11){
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
 const t=new T.DataTexture(data,w,h,T.RGBAFormat);
 t.name='AERA vegetation · normal, sky access and coverage';
 t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;
 t.generateMipmaps=true;t.needsUpdate=true;
 return t;
}

// Bake groups of trees from the same side views as the near canopy. The
// RGB normal/access channels stay premultiplied through the mip chain.
// Each strip represents a ~140 m stand, not a single enlarged tree.
export function groveAtlas(source){
 const {data:src,width}=source.image;
 const w=128,h=64,row=w*8,pixels=new Uint8Array(row*h*4);
 for(let tile=0;tile<8;tile++){
  const giant=tile>=4,fir=tile<2||giant;
  let seed=97813+tile*197;
  const rand=()=>random(seed++);
  // Irregular emergent crowns break the upper silhouette. Subcanopy
  // trees occlude their trunks. Saplings form a shaded, broken lower edge.
  // All three strata live in the same mip chain and the same draw.
  const phase=rand()*6.283;
  for(let i=0;i<67;i++){
   const tall=giant&&i<23,layer=i<23?0:i<49?1:2;
   const type=tall?(tile<6?REDWOOD:SEQUOIA)+(rand()<.5?4:0):
     (fir?0:2)+(rand()<.5?1:0);
   const srcBase=CROWN_SIZE*(type%ATLAS_COLUMNS+Math.floor(type/ATLAS_COLUMNS)*width);
   const x=8+rand()*(w-16);
   const high=.84+.11*Math.sin(x*.073+phase)+.08*Math.cos(x*.16+phase*2);
   const size=Math.min(62,Math.round((layer===0?62:layer===1?(giant?31:44):18)*(.55+.47*rand())*high));
   const breadth=Math.round((tall?(tile<6?15:21):fir?13:17)*(.64+.56*rand())*(layer===2?.72:1));
   const base=layer===0?3+(rand()*5|0):layer===1?1+(rand()*3|0):0;
   const light=(.82+.35*rand())*(layer===0?.98:layer===1?.78:.65);
   for(let v=0;v<size&&v+base<h-1;v++){
    const y=Math.floor((v+.5)*CROWN_SIZE/size);
    for(let u=0;u<breadth;u++){
     const col=Math.round(x+u-breadth*.5);
     if(col<3||col>=w-3)continue;
     const a=4*(srcBase+y*width+Math.floor((u+.5)*CROWN_SIZE/breadth)),alpha=src[a+3];
     if(alpha<90)continue;
     const b=4*((v+base)*row+tile*w+col);
     // Source is premultiplied. Composite fine tips over the further
     // crowns rather than punching transparent pixels into dense stands.
     const trans=1-alpha/255;
     pixels[b]=Math.min(255,src[a]+pixels[b]*trans);
     pixels[b+1]=Math.min(255,src[a+1]+pixels[b+1]*trans);
     pixels[b+2]=Math.min(255,Math.min(alpha,src[a+2]*light)+pixels[b+2]*trans);
     pixels[b+3]=Math.min(255,alpha+pixels[b+3]*trans);
    }
   }
  }
 }
 const atlas=new T.DataTexture(pixels,row,h,T.RGBAFormat);
 atlas.generateMipmaps=true;atlas.minFilter=T.LinearMipmapLinearFilter;atlas.magFilter=T.LinearFilter;
 atlas.name='Canopy / mixed distant stands';atlas.needsUpdate=true;return atlas;
}
