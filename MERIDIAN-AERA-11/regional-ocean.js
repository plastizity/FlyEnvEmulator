// MERIDIAN P0 • packed regional optics clipmap. Uses the SAME sea spectrum as a hull.
// World latitude/longitude lattice (metres-scale spacing), never screen-space noise.
// A 17×68 RGBA8 texture = 4624 bytes; two resolutions × two actual model times.
// Nearest 700 m still use the unmodified physical six-mode displacement and phase.
import {DataTexture,RGBAFormat,UnsignedByteType,LinearFilter,Vector2,Vector3,Vector4} from './vendor/three.module.min.js';
import {createSeaEnvironment,sampleSeaHistory} from './ocean-waves.js';
import {hasIsolatedWeatherQueries} from './weather.js';
const N=17,H=8,PERIOD=24,PI=Math.PI,TWO=2*PI;
const BANDS=[16384,2048]; // N_lat cells per pi radians (1.22 and 9.77 km north-south)
const sat=x=>Math.max(0,Math.min(1,x)),smooth=x=>(x=sat(x),x*x*(3-2*x)),wr=x=>x-TWO*Math.floor((x+PI)/TWO);
const CH=4,texel=(y,x)=>CH*(N*y+x);
const strength=x=>Math.round(255*sat(x)),wind=x=>Math.round(255*sat(.5+.5*x));
export function regionalSeaUniforms(){
 const tex=new DataTexture(new Uint8Array(N*N*4*CH),N,N*4,RGBAFormat,UnsignedByteType);
 tex.name='Ocean/regional-world-packets';tex.minFilter=tex.magFilter=LinearFilter;tex.generateMipmaps=false;tex.needsUpdate=true;
 return {uSeaRegions:{value:tex},uSeaRegionBasis:{value:new Vector4()},uSeaRegion0:{value:new Vector2()},uSeaRegion1:{value:new Vector2()},uSeaRegionFocus:{value:new Vector2()},uSeaRegionTime:{value:new Vector2()}};
}
export class RegionalSea {
 constructor(uniforms){this.u=uniforms;this.map=uniforms.uSeaRegions.value;this.bytes=this.map.image.data;this.pos=new Vector3();this.packet=createSeaEnvironment();this.bands=BANDS.map(n=>({n,i:null,j:null,m:new Map(),activeMaps:[null,null],activeSizes:[0,0]}));this.provider=null;this.seed=null;this.slot=null;this.prefill=0;this.stats={rebuilds:0,actualSeaSamples:0,budgetedPrefetch:0,uploads:0};}
 _node(b,x,y,slot,weather){
  const n=b.n,wrap=2*n; x=((x%wrap)+wrap)%wrap;y=Math.min(n,Math.max(0,y));
  let map=b.m.get(slot);if(!map){map=new Map();b.m.set(slot,map);}const key=y*wrap+x;let data=map.get(key);
  if(data===undefined){
   const a=PI*y/n-PI*.5,o=PI*x/n-PI,c=Math.cos(a),p=this.pos.set(c*Math.cos(o),Math.sin(a),-c*Math.sin(o));
   const e=sampleSeaHistory(weather,true,p,slot*PERIOD,this.packet);
   data=(strength(e.strength)|(wind(e.seaWind.x)<<8)|(wind(e.seaWind.y)<<16)|(wind(e.seaWind.z)<<24))>>>0;map.set(key,data);this.stats.actualSeaSamples++;
  }return data;
 }
 update(weather,focus,t,gain=1,source=null){
  const u=this.u,was=this.stats.actualSeaSamples;
  if(!weather||!focus||focus.lengthSq()<.01||!(gain>0)){u.uSeaRegionTime.value.y=0;return;}
  u.uSeaRegionTime.value.y=sat(gain);
  const L=focus.length(),lat=Math.asin(Math.max(-1,Math.min(1,focus.y/Math.max(1,L)))),lon=Math.atan2(-focus.z,focus.x);
  u.uSeaRegionFocus.value.set(lon,lat);u.uSeaRegionBasis.value.set(Math.sin(lon),Math.cos(lon),Math.sin(lat),Math.cos(lat));
  const slot=Math.floor(t/PERIOD),a=t/PERIOD-slot;u.uSeaRegionTime.value.x=a;
  const changed=this.provider!==weather||this.seed!==weather.seed;
  if(changed){this.provider=weather;this.seed=weather.seed;for(const b of this.bands){b.m.clear();b.i=null;}}
  // The existing identity/cache key already reads weather.seed. Validate that
  // observed value only; no extra calls to native or accessor-backed seeds.
  if(source&&this.seed!==source.seed)throw Error('Hydrosphere source seed drift');
  let upload=false;for(let l=0;l<2;l++){const b=this.bands[l],n=b.n,i=Math.round(n*(lon+PI)/PI),j=Math.round(n*(lat+PI*.5)/PI);
   if(b.i===i&&b.j===j&&this.slot===slot)continue;
   // The same world-space node always produces the same bytes. Modulo-longitude
   // addressing also handles a date-line crossing without changing its weather.
   const prevI=b.i,prevJ=b.j,prevSlot=this.slot;
   b.i=i;b.j=j;b.lon=PI*i/n-PI;b.lat=PI*j/n-PI*.5;
   for(const [s,m] of b.m)if(s<slot||s>slot+2||m.size>N*N*5)b.m.delete(s);
   // Skip exact original cache hits only; any retired or changed map is rebuilt in original traversal order.
   const wrap=2*n,delta=i-prevI,dx=delta-Math.round(delta/wrap)*wrap,dy=j-prevJ,ds=slot-prevSlot;
   const x0=Math.max(0,-dx),x1=Math.min(N,N-dx),y0=Math.max(0,-dy),y1=Math.min(N,N-dy);
   const mayCopy=!changed&&prevI!==null&&prevSlot!==null&&Math.abs(ds)<=1&&x0<x1&&y0<y1;
   const reuse=f=>{const pf=f+ds;if(!mayCopy||pf<0||pf>1)return false;
    const m=b.m.get(slot+f);return !!m&&m===b.activeMaps[pf]&&m.size===b.activeSizes[pf];};
   const r0=reuse(0),r1=reuse(1);
   // Move both retained rectangles before sampling missing nodes. No renderer runs inside this synchronous update.
   // A shifted time slot has at most one retained old slice; at unchanged time, copyWithin handles row overlap
   // and reverse row traversal protects sources when the destination is below the source.
   // BEGIN IN_PLACE_PACKED_MOVE
   for(let f=0;f<2;f++)if(f?r1:r0){
    const step=dy<0?-1:1;
    for(let y=dy<0?y1-1:y0;y>=y0&&y<y1;y+=step){
     const src=texel((2*l+f+ds)*N+y+dy,x0+dx),dst=texel((2*l+f)*N+y,x0);
     this.bytes.copyWithin(dst,src,src+(x1-x0)*CH);
    }
   }
   // END IN_PLACE_PACKED_MOVE
   for(let f=0;f<2;f++)for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    if((f?r1:r0)&&y>=y0&&y<y1&&x===x0){x=x1-1;continue;}
    const c=this._node(b,i+x-H,j+y-H,slot+f,weather),k=texel((l*2+f)*N+y,x);
    this.bytes[k]=c&255;this.bytes[k+1]=(c>>>8)&255;this.bytes[k+2]=(c>>>16)&255;this.bytes[k+3]=c>>>24;
   }
   for(let f=0;f<2;f++){b.activeMaps[f]=b.m.get(slot+f);b.activeSizes[f]=b.activeMaps[f].size;}
   upload=true;
  }
  this.slot=slot;
  for(let l=0;l<2;l++){const b=this.bands[l];u[l?'uSeaRegion1':'uSeaRegion0'].value.set(wr(lon-b.lon)*b.n/PI,(lat-b.lat)*b.n/PI);}
  if(upload){this.map.needsUpdate=true;this.stats.rebuilds++;this.stats.uploads++;this.prefill=0;}
  // Amortize the next temporal slice over normal frames. No worker/network or
  // request to the weather service per fragment; vacant refills cost no compute.
  if(!upload&&this.prefill<2*N*N){let todo=2;while(todo-->0&&this.prefill<2*N*N){const j=this.prefill++,l=j>=N*N?1:0,b=this.bands[l],k=j%(N*N);this._node(b,b.i+k%N-H,b.j+Math.floor(k/N)-H,slot+2,weather);}this.stats.budgetedPrefetch+=this.stats.actualSeaSamples-was;}
  if(this.stats.actualSeaSamples!==was&&!hasIsolatedWeatherQueries(weather))weather._setTime?.(t); // legacy/custom provider only
 }
 // Exactly matches packed GL_LINEAR values and distance blends; used only by
 // probes, NOT in the per-frame land, weather or hydrodynamics evaluators.
 opticsAt(normal,base=.35){
  const u=this.u,t=u.uSeaRegionTime.value;if(t.y===0)return base;
  const lat=Math.asin(Math.min(1,Math.max(-1,normal.y))),lon=Math.atan2(-normal.z,normal.x),focus=u.uSeaRegionFocus.value;
  let q=.35;for(let l=1;l>=0;l--){const b=this.bands[l],n=b.n/PI,d=Math.max(Math.abs(wr(lon-focus.x)),Math.abs(lat-focus.y))*n;
   if(d>=7)continue;const x=Math.min(N-1,Math.max(0,H+wr(lon-b.lon)*n)),y=Math.min(N-1,Math.max(0,H+(lat-b.lat)*n)),i=Math.floor(x),j=Math.floor(y),f=x-i,g=y-j,sp=s=>{const v=(X,Y)=>this.bytes[texel((2*l+s)*N+Math.min(16,Y),Math.min(16,X))]/255;
   return (v(i,j)*(1-f)+v(i+1,j)*f)*(1-g)+(v(i,j+1)*(1-f)+v(i+1,j+1)*f)*g;};
   const w=1-smooth((d-5.5)/1.5);q+=((sp(0)*(1-t.x)+sp(1)*t.x)-q)*w;
  }return base+(q-base)*t.y;
 }
}
// Regional display ONLY. This owner holds one clipmap and its GPU upload handle;
// the terrain material observes the same six uniform records by reference. The
// near-surface wave frame, controllers, WorldContext and weather retain authority.
// Explicit binding generations are for producer-controlled changes; there is no
// claim to detect arbitrary edits to a mutable third-party weather object.
export class RegionalSeaDisplay {
 #chart;#sink=null;#source=null;#lastFrame=0;#lost=false;#disposed=false;#failed=false;#onDispose;
 constructor(){
  this.uniforms=Object.freeze(regionalSeaUniforms());
  this.#chart=new RegionalSea(this.uniforms);this.#onDispose=()=>this.dispose();
 }
 attach(material){
  if(this.#disposed||this.#lost||this.#sink||!material||typeof material.addEventListener!=='function')throw Error('Hydrosphere needs one live unattached surface material');
  for(const k of Object.keys(this.uniforms))if(material.uniforms?.[k]!==this.uniforms[k])throw Error('Hydrosphere material must borrow the original uniform records');
  this.#sink=material;material.addEventListener('dispose',this.#onDispose);
 }
 isAttachedTo(material){return !!material&&this.#sink===material&&!this.#disposed&&!this.#lost;}
 #clear(){
  const c=this.#chart;if(!c)return;
  for(const b of c.bands){b.m.clear();b.activeMaps.fill(null);b.activeSizes.fill(0);b.i=b.j=null;}
  c.slot=null;c.provider=c.seed=null;c.prefill=0;this.uniforms.uSeaRegionTime.value.y=0;
 }
 bindSource(provider,seed,revision){
  if(!this.#sink||this.#lost||this.#failed||this.#disposed)throw Error('Hydrosphere source requires a live attached surface');
  if(provider!=null&&(!Number.isInteger(seed)||seed<0||seed>0xffffffff))throw Error('Hydrosphere provider seed mismatch');
  // Inspect ordinary data properties without invoking a producer getter before
  // the historical sampler would call it. Accessor seeds are checked on the
  // next contributing update, using the chart's already-observed seed.
  const prop=provider==null?null:Object.getOwnPropertyDescriptor(provider,'seed');
  if(prop&&Object.hasOwn(prop,'value')&&prop.value!==seed)throw Error('Hydrosphere provider seed mismatch');
  if(!Number.isSafeInteger(revision)||revision<0)throw TypeError('Invalid regional history revision');
  const prev=this.#source;
  if(prev&&prev.provider===provider&&prev.seed===seed&&prev.revision===revision)return prev;
  this.#clear();this.#source=Object.freeze({provider,seed,revision});return this.#source;
 }
 publish(source,frameId,time,eye,gain){
  if(this.#lost||this.#failed||this.#disposed||!this.#sink||!source||source!==this.#source)throw Error('Hydrosphere publication uses a stale source or receiver');
  if(!Number.isSafeInteger(frameId)||frameId<=this.#lastFrame||!Number.isFinite(time)||!Number.isFinite(gain)||gain<0||gain>1)throw RangeError('Invalid or duplicate regional display frame');
  this.#lastFrame=frameId;
  try{this.#chart.update(source.provider,eye,time,gain,source);}catch(error){this.#failed=true;this.uniforms.uSeaRegionTime.value.y=0;throw error;}
 }
 opticsAt(normal,base=.35){if(!this.#chart)throw Error('Regional display retired');return this.#chart.opticsAt(normal,base);}
 diagnostics(){const c=this.#chart;return {kind:'regional-display',sourceRevision:this.#source?.revision??null,seed:this.#source?.seed??null,frame:this.#lastFrame,slot:c?.slot??null,attached:!!this.#sink,lost:this.#lost,failed:this.#failed,disposed:this.#disposed,packedBytes:c?.bytes.byteLength??0,counts:c?{...c.stats}:null};}
 // Do not submit GL calls on a lost context. This app requires a reload; no
 // silent resurrection. Material retirement still emits at most one dispose.
 contextLost(){if(this.#disposed||this.#lost)return;this.#lost=true;this.#clear();this.#source=null;}
 dispose(){if(this.#disposed)return;this.#disposed=true;this.#sink?.removeEventListener('dispose',this.#onDispose);this.#sink=null;this.#clear();this.#source=null;
  const tex=this.uniforms.uSeaRegions.value;this.uniforms.uSeaRegions.value=null;this.#chart=null;tex?.dispose();}
}

export const REGIONAL_OCEAN_GLSL=`
 uniform highp sampler2D uSeaRegions; uniform vec4 uSeaRegionBasis;
 uniform vec2 uSeaRegion0,uSeaRegion1,uSeaRegionFocus,uSeaRegionTime;
 vec4 regionalBand(vec2 delta,vec2 frac,float cellsPerRad,float layer){
  // Fractional cell origin set in JS doubles. Small-angle deltas are formed
  // in the local tangent basis, avoiding an absolute GPU asin error measured
  // in hundreds of metres on some GLES implementations.
  vec2 px=clamp(vec2(8.)+frac+delta*cellsPerRad,vec2(0.),vec2(16.));
  vec2 uv=(px+vec2(.5,layer*17.+.5))/vec2(17.,68.);
  vec4 f=mix(texture2D(uSeaRegions,uv),texture2D(uSeaRegions,uv+vec2(0.,.25)),uSeaRegionTime.x);
  return vec4(f.r,f.gba*2.-1.);
 }
 vec4 regionalOcean(vec3 n,vec4 local){
  if(uSeaRegionTime.y<.0001)return local;
  vec4 t=uSeaRegionBasis;float co=length(n.xz);
  float denominator=-n.z*t.x+n.x*t.y,cosLatD=n.y*t.z+co*t.w;
  if(denominator<=.01||cosLatD<.96)return mix(local,vec4(.35,0.,0.,0.),uSeaRegionTime.y);
  vec2 v=vec2((-n.x*t.x-n.z*t.y)/denominator,(n.y*t.w-co*t.z)/max(.1,cosLatD));
  if(max(abs(v.x),abs(v.y))>.02)return mix(local,vec4(.35,0.,0.,0.),uSeaRegionTime.y);
  vec2 p=v*(1.-v*v/3.); float d=max(abs(p.x),abs(p.y));
  float w0=1.-smoothstep(5.5,7.,d*5215.189175),w1=1.-smoothstep(5.5,7.,d*651.898647);
  vec4 sea=vec4(.35,0.,0.,0.);
  if(w1>.0001&&w0<.9999)sea=mix(sea,regionalBand(p,uSeaRegion1,651.898647,2.),w1);
  if(w0>.0001)sea=mix(sea,regionalBand(p,uSeaRegion0,5215.189175,0.),w0);
  return mix(local,sea,uSeaRegionTime.y);
 }`;

// V26 optical model only. The two exponentials and oriented 144/61/24 m
// banks mirror ocean-floor.js, which remains authoritative for navigation.
// The bed is a game shelf, NOT a kilometre-deep measured bathymetry. At a
// subpixel footprint individual banks are integrated to their zero mean.
// No added textures: seafloor colour stays still when waves or wind move.
export const WATER_COLUMN_GLSL = `
 #ifdef MERIDIAN_ESTUARY
 // Both the terrain and the local wave disk tint the water pigment
 // before lighting. Keep reflections, foam and the hull out of the mix.
 vec3 estuaryPigment(vec3 pigment,float tint){
  return mix(pigment,vec3(.435,.397,.272),tint);
 }
 #endif
 float meridianBedDepth(vec3 unit,float shelf,float footprint,out float regionalDepth){
  float c=min(0.,shelf),s=1.-exp(37.*c),i=1.-exp(145.*c);
  float banks=0.;
  if(i>.0001 && s<.89 && footprint<280.){
   vec3 p=unit*6371000.;
   // The two higher-frequency bank weights are exactly zero at these fade endpoints.
   // Do not evaluate their trigonometric terms for already-unresolved pixel footprints.
   banks=5.8*sin(dot(p,vec3(.32,.77,-.54))/144.)*(1.-smoothstep(80.,280.,footprint));
   if(footprint<135.)banks+=3.1*cos(dot(p,vec3(-.74,.14,.68))/61.)*(1.-smoothstep(35.,135.,footprint));
   if(footprint<60.)banks+=1.55*sin(dot(p,vec3(.88,-.22,.41))/24.)*cos(dot(p,vec3(0.,.8,.55))/37.)*(1.-smoothstep(14.,60.,footprint));
   banks*=1.-smoothstep(.77,.89,s);
  }
  regionalDepth=109.*s+6.4*i;return max(0.,regionalDepth+i*banks);
 }
 // Beer-type two-way attenuation through a refracting water column. The
 // coefficients are authored in inverse metres; no claim to measured water
 // chemistry. Refracted viewing/sun paths remain finite at grazing angles.
 vec3 meridianWaterColour(vec3 N,float depth,float regionalDepth,float footprint,float nv,float nl,vec3 littoralRGB){
  float temperate=smoothstep(.30,.85,abs(N.y));
  vec3 shelfRGB=mix(vec3(.077,.447,.472),vec3(.100,.351,.392),temperate);
  vec3 deepRGB=mix(vec3(.048,.139,.218),vec3(.062,.158,.219),temperate);
  // Regional optical water colour follows the broad shelf, not every
  // sinusoidal metre of the synthetic bed. Only transmitted bottom light
  // describes the finer features, so offshore waves do not form a grid.
  vec3 scatter=pow(mix(deepRGB,shelfRGB,exp(-.030*regionalDepth)),vec3(2.2));
  // Blend local erosion/deposition substrate into a regional sea floor.
  // It is a fixed bed, not moving foam/noise. Constant pale sediment formerly
  // gave exposed islands the same luminous turquoise rim as sheltered coves.
  vec3 regionalBed=mix(vec3(.590,.662,.565),vec3(.498,.563,.489),temperate);
  float substrateWeight=1.-smoothstep(13.,46.,regionalDepth);
  vec3 substrate=mix(regionalBed,clamp(littoralRGB,vec3(.16),vec3(.82)),substrateWeight);
  // A broad, real ridge/trough in the existing seabed modifies the proportion
  // of exposed sand; short unresolved banklets already fade in meridianBedDepth.
  float bar=clamp((regionalDepth-depth)*.085,-.38,.55)*(1.-smoothstep(9.,35.,regionalDepth));
  substrate*=1.+.24*bar;
  vec3 wetBed=pow(substrate,vec3(2.2));
  float viewLeg=inversesqrt(.438+.562*nv*nv),sunLeg=inversesqrt(.438+.562*nl*nl);
  float depthForBottom=mix(depth,regionalDepth,.60*smoothstep(28.,165.,footprint));
  float path=depthForBottom*(viewLeg+sunLeg)*.5;
  vec3 through=exp(-vec3(.165,.093,.066)*path*(1.+.20*temperate));
  return pow(mix(scatter,wetBed,through),vec3(1./2.2));
 }
 // Historical standalone optics probes use a neutral sandy reference bottom.
 vec3 meridianWaterColour(vec3 n,float d,float reg,float fp,float nv,float nl){
  return meridianWaterColour(n,d,reg,fp,nv,nl,vec3(.58,.60,.50));
 }
`;
