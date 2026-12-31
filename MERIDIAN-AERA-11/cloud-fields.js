// These deterministic texture producers run both in the dedicated browser
// worker and in the local fallback. Keep this module free of imports so
// the same URL works as a module worker in the single-file distribution.
export const FIELD_URL=import.meta.url,FIELD_WORKER='meridian-cloud-fields';
export const TILE_SIZE=256,DETAIL_SIZE=512,BILLOW_SIZE=64;

function seeded(s){return ()=>{s=(s+0x6D2B79F5)>>>0;let a=Math.imul(s^s>>>15,1|s);a^=a+Math.imul(a^a>>>7,61|a);return ((a^a>>>14)>>>0)/4294967296;};}
function bakeTile(){
  const N=TILE_SIZE, out=new Uint8Array(N*N*4), rnd=seeded(0x711e8);
  const lattice=new Float32Array(N*N);for(let i=0;i<lattice.length;i++) lattice[i]=rnd();
  const sample=(x,y,n,dx,dy)=>{
    x+=dx;y+=dy;const ix=x|0,iy=y|0;let f=x-ix,g=y-iy;f=f*f*(3-2*f);g=g*g*(3-2*g);
    const k=n-1, a=lattice[((iy&k)<<8)+(ix&k)], b=lattice[((iy&k)<<8)+((ix+1)&k)];
    const c=lattice[(((iy+1)&k)<<8)+(ix&k)], d=lattice[(((iy+1)&k)<<8)+((ix+1)&k)];
    return (a+(b-a)*f)*(1-g)+(c+(d-c)*f)*g;
  };
  for(let y=0,i=0;y<N;y++)for(let x=0;x<N;x++,i+=4){let v=0,w=.54,tot=0;
    for(let o=0,n=4;o<6;o++,n*=2,w*=.51){v+=w*sample(x*n/N,y*n/N,n,17+31*o,8+11*o);tot+=w;}
    out[i]=Math.round(255*v/tot);out[i+1]=Math.round(255*sample(x*8/N,y*8/N,8,201,95));out[i+2]=Math.round(255*sample(x*32/N,y*32/N,32,167,21));// Anisotropic, seamless cirrus optical mask in the formerly unused alpha channel.
    // Integer tile frequencies preserve both wrap seams. Clouds never use alpha as opacity implicitly.
    const bend=sample(x*4/N,y*4/N,4,41,57),broad=sample(x*4/N,y*12/N,4,33,72);
    // Bend short, separated fibres inside a longer swath. Both the warp
    // and all the lattice periods close on the atlas seam. No sine comb.
    const u=x/N+.044*(broad-.5),vWarp=y/N+.112*(bend-.5)+.033*(v/tot-.5);
    const filament=sample(8*u,32*vWarp,8,55,101),tip=sample(16*u,64*vWarp,16,19,71);
    const strand=.27*v/tot+.18*broad+.37*filament+.18*tip;
    out[i+3]=Math.round(255*Math.max(0,Math.min(1,.5+1.65*(strand-.5))));
  }
  return out;
}

export function bakeDetail(){
  const N=DETAIL_SIZE,mask=N-1,len=N*N;
  let seed=0x9473ed2;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const path=new Float32Array(len),turbulence=new Float32Array(len),ice=new Float32Array(len);
  const index=(x,y)=>(y&mask)*N+(x&mask);
  // Periodic noise displaces the liquid boundary. No special border pixels.
  for(const [freq,gain] of [[4,.22],[8,.21],[16,.22],[32,.17],[64,.119],[128,.074],[256,.043]]){
    const f=Float32Array.from({length:freq*freq},()=>rand()*2-1),m=freq-1;
    for(let y=0;y<N;y++){
      const v=y*freq/N,j=v|0,j1=(j+1)&m,b=(v-j)**2*(3-2*(v-j));
      for(let x=0;x<N;x++){
        const u=x*freq/N,i=u|0,i1=(i+1)&m,a=(u-i)**2*(3-2*(u-i));
        turbulence[y*N+x]+=gain*((1-b)*((1-a)*f[j*freq+i]+a*f[j*freq+i1])+b*((1-a)*f[j1*freq+i]+a*f[j1*freq+i1]));
      }
    }
  }
  function lobe(x,y,rx,ry,h){
    for(let j=Math.floor(y-ry);j<=y+ry;j++)for(let i=Math.floor(x-rx);i<=x+rx;i++){
      const d=1-((i-x)/rx)**2-((j-y)/ry)**2;
      if(d<=0)continue;
      const k=index(i,j),q=h*Math.sqrt(d)*(.52+.48*d);
      path[k]=Math.max(path[k],q)+.22*Math.min(path[k],q);
    }
  }
  for(let t=0;t<218;t++){
    const x=N*rand(),y=N*rand(),r=10+16*rand(),h=.39+.50*rand();
    lobe(x,y,1.18*r,.93*r,h);
    for(let k=0;k<11;k++){
      const a=rand()*6.2832,dx=Math.cos(a)*r,dy=Math.sin(a)*r,rad=r*(.16+.5*rand());
      lobe(x+dx,y+.78*dy,rad,.94*rad,h*(.38+.47*rand()));
    }
  }
  // Let neighbouring streamers share a head and a wind bend. Attenuate
  // along the tail to avoid uniform slashes, even at grazing incidence.
  for(let group=0;group<36;group++){
    const x=rand()*N,y=rand()*N,bend=rand()*39-17,slant=rand()*.21-.085;
    const width=5+rand()*15,run=44+rand()*132,gain=.38+rand()*.55;
    for(let j=0;j<20;j++){
      const l=run*(.53+.61*rand()),dy=(rand()-.5)*width*1.56,dx=16*rand(),
            thick=.9+rand()**3*6,h=gain*(.23+rand()*.56);
      for(let t=0;t<l;t++){
        const u=t/l,a=Math.sin(Math.PI*u**.63),r=thick*(.39+.68*a);
        const z=y+dy*(.65+u*1.34)+t*slant+bend*(1-Math.exp(-14*u))+.032*t*Math.sin(.047*t+dy*.135);
        for(let i=Math.floor(z-r);i<z+r;i++){
          const k=index(Math.floor(x+t+dx),i);
          ice[k]+=h*a*(1-.69*u)*Math.max(0,1-((i-z)/r)**2);
        }
      }
    }
  }
  const data=new Uint8Array(len*4),byte=v=>Math.round(255*Math.min(1,Math.max(0,v)));
  const liquid=new Float32Array(len);
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const i=y*N+x,q=turbulence[i],p=turbulence[index(x+173,y+235)];
    const u=x+q*9,v=y+p*10,a=Math.floor(u),b=Math.floor(v),s=u-a,t=v-b;
    const l=(1-t)*((1-s)*path[index(a,b)]+s*path[index(a+1,b)])+t*((1-s)*path[index(a,b+1)]+s*path[index(a+1,b+1)]);
    liquid[i]=.11+.81*l+.37*q+.12*p;
    data[4*i]=byte(liquid[i]);
    data[4*i+3]=byte(1-Math.exp(-ice[i]*(.95+.55*p)));
  }
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const i=4*(y*N+x);
    data[i+1]=byte(.5+.96*(liquid[index(x-2,y)]-liquid[index(x+2,y)]));
    data[i+2]=byte(.5+.96*(liquid[index(x,y-2)]-liquid[index(x,y+2)]));
  }
  return data;
}

export function bakeBillows(){
 const N=BILLOW_SIZE,mask=N-1,vox=N**3,data=new Uint8Array(4*vox),height=new Float32Array(vox);
 let seed=0xe6c019f;
 const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 const index=(x,y,z)=>(x&mask)+N*((y&mask)+N*(z&mask));
 for(const [count,minR,maxR,gain] of [[480,4,9,.73],[1800,2,5,.42],[5200,1,3,.23]]){
   const band=new Float32Array(vox);
   for(let i=0;i<count;i++){
     const x=random()*N,y=random()*N,z=random()*N,r=minR+random()*(maxR-minR),a=gain*(.46+.54*random());
     for(let k=Math.floor(z-r);k<=z+r;k++)for(let j=Math.floor(y-r);j<=y+r;j++){
       const q=1-(((k-z)**2+(j-y)**2)/(r*r));if(q<=0)continue;
       for(let t=Math.floor(x-r);t<=x+r;t++){
         const v=q-((t-x)/r)**2;
         if(v<=0)continue;
         const id=index(t,j,k);band[id]=Math.max(band[id],a*Math.sqrt(v)*(.53+.47*v));
       }
     }
   }
   for(let j=0;j<vox;j++)height[j]+=band[j];
 }
 const byte=x=>Math.max(0,Math.min(255,Math.round(255*x)));
 for(let z=0;z<N;z++)for(let y=0;y<N;y++)for(let x=0;x<N;x++){
   const i=4*index(x,y,z);
   data[i]=byte(height[i/4]);
   data[i+1]=byte(.5+1.22*(height[index(x-1,y,z)]-height[index(x+1,y,z)]));
   data[i+2]=byte(.5+1.22*(height[index(x,y-1,z)]-height[index(x,y+1,z)]));
   data[i+3]=byte(.5+1.22*(height[index(x,y,z-1)]-height[index(x,y,z+1)]));
 }
 return data;
}

export function bakeCloudFields(){
 return {tile:bakeTile(),detail:bakeDetail(),billows:bakeBillows()};
}

if(typeof DedicatedWorkerGlobalScope!=='undefined'&&self instanceof DedicatedWorkerGlobalScope&&self.name===FIELD_WORKER){
 const result=bakeCloudFields();
 self.postMessage(result,[result.tile.buffer,result.detail.buffer,result.billows.buffer]);
}
