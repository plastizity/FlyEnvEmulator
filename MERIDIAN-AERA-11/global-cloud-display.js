// GlobalCloudDisplay owns two packed tiles, a 3D density map and all three global
// shell render resources. Weather, sky shafts, local volumes and surface
// shadows borrow the explicit binding records; they never own this tile.
// The coarse weather field and optical detail have independent bandwidth.
import * as T from './vendor/three.module.min.js';
import {CLOUD_OPTICS_GLSL,DECK_VOLUME_GLSL,createCloudDetailTexture,createCloudBillows} from './cloud-optics.js';
import {PLANET_LIGHT_GLSL} from './natural-light.js';
import {DECK_REGIME_GLSL,DECK_PATTERNS_GLSL} from './cloud-deck-regimes.js';
import {createCloudDecks,createMiddleDeckGeometry} from './atmosphere.js';
import {DECK_INCIDENT_GLSL} from './cloud-shadow.js';
import {CLOUD_ADVECTION_GLSL} from './weather.js';
function seeded(s){return ()=>{s=(s+0x6D2B79F5)>>>0;let a=Math.imul(s^s>>>15,1|s);a^=a+Math.imul(a^a>>>7,61|a);return ((a^a>>>14)>>>0)/4294967296;};}
function texture(a,w,h,wrap=false){const t=new T.DataTexture(a,w,h,T.RGBAFormat);t.wrapS=T.RepeatWrapping;t.wrapT=wrap?T.RepeatWrapping:T.ClampToEdgeWrapping;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true;return t;}
function cloudsTexture(){
  const N=256, out=new Uint8Array(N*N*4), rnd=seeded(0x711e8);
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
  return texture(out,N,N,true);
}
const cv=`
#include <common>
#include <logdepthbuf_pars_vertex>
${DECK_REGIME_GLSL}
uniform vec4 uMidCapRotation,uCloudBackMid;
#if __VERSION__ >= 300
 #define MERIDIAN_MID_SAMPLE textureLod
#else
 #define MERIDIAN_MID_SAMPLE texture2DLod
#endif
uniform sampler2D uCloud;
uniform vec3 uSun;
varying vec3 vNormal,vRelCamera;
varying vec3 vMidShape; // skin sign, cellular crest in [0,1], sun-facing slope
varying float vMidMacro;
varying vec2 vMidBounds;
vec3 meridianMiddleRotate(vec3 n,vec4 q){return n+2.*cross(q.xyz,cross(q.xyz,n)+q.w*n);}
void meridianSetMidWeatherNormal(vec3 position){
  // Stable injection point: receives the physical ECEF normal, not cap coordinates.
  vNormal=normalize(position);
}
// Altocumulus cells embedded in kilometre-scale banks: clustered rounded crests
// above and a shallower scalloped base below. One common column, two physical
// heights. Sun/eye position never moves the extrema; wind advects the column.
vec2 meridianMidColumn(vec3 n){
 vec3 q=meridianMiddleRotate(n,uCloudBackMid);
 vec3 w=q*q;w*=w;w/=max(.001,w.x+w.y+w.z);
 vec3 p=q*235.;vec2 j=vec2(.063*sin(42.*q.x+33.*q.z),.048*sin(59.*q.y-25.*q.x));
 vec4 v=w.x*MERIDIAN_MID_SAMPLE(uCloud,p.yz+j+vec2(.37,.59),0.)+
        w.y*MERIDIAN_MID_SAMPLE(uCloud,p.zx+j+vec2(.18,.75),0.)+
        w.z*MERIDIAN_MID_SAMPLE(uCloud,p.xy+j+vec2(.81,.29),0.);
 float c=smoothstep(.30,.71,.58*v.r+.29*v.g+.13*v.b);
 float bank=.5+.26*sin(dot(q,vec3(61.,-42.,91.))+.7*sin(57.*q.x))+
               .17*sin(132.*q.y+64.*q.z)+.07*(v.g-.5);
 return vec2(c,clamp(bank,0.,1.));
}
void main(){
  float sourceR=length(position),skin=sourceR>6371000.?1.:-1.;
  vec3 n=meridianMiddleRotate(position/sourceR,uMidCapRotation);
  meridianSetMidWeatherNormal(n);
  // Interpolate the 38–96 km envelope, never the smaller group shapes.
  // Same world field for all budgets prevents cloud banks popping on resize.
  vMidMacro=meridianMiddleMacroEnvelope(meridianMiddleRotate(n,uCloudBackMid));
  vec2 cell=meridianMidColumn(n);
  float shoulder=135.*(cell.y-.5);
  // A 175–~1,080 m envelope at 4.9 km, not a second copy of the same layer.
  float top=4900.+shoulder+95.+(350.+325.*cell.y)*cell.x;
  float base=4900.+shoulder-80.-(95.+100.*cell.y)*cell.x;
  float midHum=.5; /*WX_MID_ALT*/
  vec3 strata=meridianDeckRegime(meridianMiddleRotate(n,uCloudBackMid),midHum,1);
  // A smooth As deck or a physically deep Ns front replaces part of the
  // cellular envelope, never a freestanding camera-facing optical disc.
  // Only a high-confidence broad synoptic St/As/Ns field may alter this
  // physical envelope. A small local rain contribution must not stretch a
  // kilometre of mesh diagonally through an otherwise clear flight path.
  float deep=smoothstep(.63,.95,strata.z),broad=clamp(strata.y+strata.z,0.,1.);
  top=mix(mix(top,5295.+shoulder*.62+310.*(cell.x-.5),broad),5630.+160.*cell.y+255.*(cell.x-.5),deep);
  base=mix(mix(base,4630.+shoulder*.42-235.*(cell.x-.5),broad),1340.+90.*cell.y,deep);
  float h=mix(base,top,.5+.5*skin);vMidBounds=vec2(base,top);
  vec3 tangent=uSun-dot(n,uSun)*n;
  float toward=meridianMidColumn(normalize(n+tangent*(760./6371000.))).x;
  vMidShape=vec3(skin,cell.x,clamp((cell.x-toward)*1.65,-.72,.72));
  vec4 mv=modelViewMatrix*vec4(n*(6371000.+h),1.);
  vRelCamera=(modelMatrix*vec4(n*(6371000.+h),1.)).xyz-cameraPosition;
  gl_Position=projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}
`;
const cf=`
${PLANET_LIGHT_GLSL}
${DECK_INCIDENT_GLSL}
${CLOUD_ADVECTION_GLSL}
${DECK_REGIME_GLSL}
${DECK_PATTERNS_GLSL}
${CLOUD_OPTICS_GLSL}
${DECK_VOLUME_GLSL}
uniform vec4 uDeckMidTransport;uniform vec3 uDeckMoon;
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uSun;uniform sampler2D uCloud;uniform float uT;
varying vec3 vNormal,vRelCamera;
varying vec3 vMidShape;
varying float vMidMacro;
varying vec2 vMidBounds;
uniform float uMidEyeHeight,uDeckDetail;
vec3 field(vec3 n,float freq){
  vec3 a=abs(n);a*=a;a*=a;a/=max(dot(a,vec3(1.)),.00001);
  vec2 drift=vec2(uT*.000016,-uT*.000009);
  // RGB are pre-packed procedural channels: each triplanar band still needs
  // only the same three fetches, but carries independent erosion/lighting data.
  return a.x*texture2D(uCloud,n.yz*freq+drift+vec2(.13,.64)).rgb+
         a.y*texture2D(uCloud,n.zx*freq+drift+vec2(.76,.24)).rgb+
         a.z*texture2D(uCloud,n.xy*freq+drift+vec2(.34,.81)).rgb;
}
// Let empty and rear-facing fragments leave before the texture work.
// A bare discard can still run that work in a derivative helper lane.
// Keep the discard in main so neither colour nor depth is written.
bool shadeMiddleDeck(){
  #include <logdepthbuf_fragment>
  vec3 n=normalize(vNormal),ray=normalize(vRelCamera);
  // From outside only outward-facing entry skins are opaque. Inside the bank
  // the exit face matters: culling it creates triangle-shaped holes in midair.
  // Blending through the local base/top bounds is continuous in altitude.
  float inBank=smoothstep(vMidBounds.x-110.,vMidBounds.x+35.,uMidEyeHeight)*
     (1.-smoothstep(vMidBounds.y-35.,vMidBounds.y+110.,uMidEyeHeight));
  if(!gl_FrontFacing&&inBank<.001)return false;
  float mh=.5,midPresence=1.; /*WX_MID_GENUS*/
  if(midPresence<.004)return false;
  // Three scales give a broad weather sheet, broken-up cloud bodies and fine
  // wisps. Erosion changes silhouette without a second shell or extra samples.
  vec3 f0=field(n,3.1);
  float a=f0.r;
  vec3 f1=field(n+vec3(.025*a,-.018*a,.007*a),26.);
  float b=f1.r;
  vec3 f2=field(n+vec3(.002*b,.0007*b,-.001*b),254.);
  float c=f2.r;
  float d=.43*a+.39*b+.18*c+.057*(f2.b-.5)+.045*(f1.g-.5);
  float cov=smoothstep(.478,.624,d), viewCos=abs(dot(n,ray));
  vec3 advMid=meridianAdvect(n,uDeckMidTransport);
  vec3 strata=meridianDeckRegime(advMid,mh,1);
  vec3 ac=meridianCloudRelief(advMid,meridianAdvect(uSun,uDeckMidTransport),meridianAdvect(ray,uDeckMidTransport),mDeckAcM,f2,uDeckDetail,strata.x);
  vec3 vapour=meridianVapour(uCloud,advMid,849.);
  float groupMass=smoothstep(.25,.73,.26*f2.b+.35*vapour.r+.26*vapour.g+.13*f2.g);
  float patchMass=ac.x+.21*(vapour.b-.5)+.23*(f2.b-.5)+.37*(groupMass-.55);
  float cellDetail=1.-smoothstep(19500.,62000.,length(vRelCamera));
  vec2 acCell=vec2(mix(.23,.65*smoothstep(.22,.919,patchMass),cellDetail),ac.y);
  float alpha=cov*(.67+.20*(1.-viewCos))*smoothstep(8.,150.,length(vRelCamera));
  alpha*=dot(strata,mDeckMidOptical*vec3(.37+.77*groupMass,1.13,1.36));
  if(!gl_FrontFacing)alpha*=inBank;
  // Ns already has its lower physical surface on the low deck. Fade only
  // the middle LOWER skin where the two underside representations coincide.
  if(vMidShape.x<0.)alpha*=1.-.70*strata.z;
  alpha=clamp(alpha,0.,.993)*meridianBankFade(uMidEyeHeight,viewCos)*meridianDeckDistance(length(vRelCamera),uMidEyeHeight,viewCos);
  if(alpha<.012)return false;
  float sun=dot(n,uSun),cloudHeight=mix(vMidBounds.x,vMidBounds.y,.5+.5*vMidShape.x);
  float limb=meridianHorizonCos(cloudHeight);
  float directSun=meridianSolarVisibility(sun,cloudHeight);
  float lit=smoothstep(-.105,.20,sun-limb);
  float above=smoothstep(-.04,.16,-dot(n,ray));
  float core=smoothstep(.48,.68,d);
  float detail=1.-smoothstep(25000.,108000.,length(vRelCamera));
  float side=above;
  float acMass=smoothstep(.012,.61,acCell.x);
  float acTrans=exp(-(.19+1.49*acMass)/(.37+.63*max(0.,sun)));
  float tilt=clamp(acCell.y,-.87,.87)*directSun*detail;
  float raised=step(0.,vMidShape.x);
  float relief=detail*((.16+.11*raised)*vMidShape.z+.15*(vMidShape.y-.5));
  float forward=pow(max(0.,dot(ray,uSun)),12.)*directSun;
  float scatter=mix(.57+(.35+.25*forward)*acTrans-.16*acMass+.31*tilt,
                    .72+.35*acMass+.32*tilt,side)+relief+.13*ac.z+.1*(c-.5);
  vec3 acColor=mix(vec3(.67,.78,.95),vec3(1.06,1.04,1.),smoothstep(.35,1.04,scatter))*scatter;
  acColor+=vec3(.45,.36,.22)*forward*(.15+.84*acTrans)*(1.-.37*core);
  // Translucent ground-glass As with a diffuse aureole rather than an ice
  // halo. Its height variation follows the large-scale lifting surface.
  float asMass=smoothstep(.28,.72,.12*a+.18*b+.15*c+.13*f2.g+.10*f2.b+.07*ac.x+.25*groupMass);
  float asTrans=exp(-(.20+1.45*asMass)/(.48+.52*max(0.,sun)));
  vec3 asColor=mix(vec3(.54,.61,.72)*(.54+.97*asTrans),vec3(.79,.84,.90)*(.82+.23*asMass),side);
  asColor+=vec3(.56,.50,.38)*forward*asTrans*(1.-side)+.18*relief;
  vec3 nsColor=mix(vec3(.18,.23,.32),vec3(.76,.81,.87),side)*(.66+.31*b+.14*f2.g+.09*ac.x+relief);
  vec3 color=mix(vec3(.011,.017,.034),strata.x*acColor+strata.y*asColor+strata.z*nsColor,lit);
  alpha*=mix(1.,.74+.26*acMass,strata.x*detail);
  alpha=clamp(alpha*(1.+.29*strata.y*(asMass-.28)),0.,.995);
  vec2 optics=meridianDeckVolume(advMid,meridianAdvect(ray,uDeckMidTransport),meridianAdvect(uSun,uDeckMidTransport),
     cloudHeight,vMidBounds.y-vMidBounds.x,length(vRelCamera),uDeckDetail,alpha,.38+.62*strata.x,4020.);
  alpha=optics.x;
  color*=mix(1.,optics.y,lit);
  color=meridianDeckIncident(color,n,uSun,cloudHeight,lit,.31+.46*side,true);
  color+=meridianDeckMoon(n,ray,uDeckMoon,uSun,cloudHeight,lit,dot(strata,vec3(.70,.58,.34)));
  gl_FragColor=vec4(color,alpha);
  // Preserve the weather module's pre-output color hook; airlight is added
  // after its storm shadow and flash, as it is on the other receivers.
  gl_FragColor.rgb=meridianAerialPath(gl_FragColor.rgb,length(vRelCamera),uMidEyeHeight,cloudHeight,sun,dot(ray,uSun));
  gl_FragColor.rgb=meridianDeckVeil(gl_FragColor.rgb,length(vRelCamera),sun,uMidEyeHeight,dot(ray,uSun),lit,dot(ray,n));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  return true;
}
void main(){
  if(!shadeMiddleDeck())discard;
}
`;

let nextGeneration=0;
export class GlobalCloudDisplay{
  #tile=cloudsTexture();
  #detail=createCloudDetailTexture();
  #billows=createCloudBillows();
  #decks=null;
  #bindings=null;
  #owned=null;
  #state='unattached';
  #counts={clockPublishes:0,directPreparations:0,directOmitted:0,sharedOpticsDemanded:0};
  // The tile has to exist before the native sky material; geometry is added
  // afterwards to preserve the existing scene construction / draw ordering.
  get billows(){if(this.#state==='disposed')throw Error('GlobalCloudDisplay disposed');return this.#billows;}
  get texture(){if(this.#state==='disposed')throw Error('GlobalCloudDisplay disposed');return this.#tile;}
  get bindings(){if(this.#state!=='attached')throw Error('GlobalCloudDisplay not attached');return this.#bindings;}
  setDetail(detail){this.middle.material.uniforms.uDeckDetail.value=detail;}
  get middle(){return this.#decks?.middle??null;}
  get low(){return this.#decks?.low??null;}
  get high(){return this.#decks?.high??null;}
  get state(){return this.#state;}
  get visible(){return this.middle?.visible??false;}
  snapshot(){return Object.freeze({...this.#counts,state:this.#state,generation:this.#bindings?.generation??null});}
  attach(scene,sun,moonUniform){
    if(this.#state!=='unattached')throw Error('GlobalCloudDisplay attach is one-shot');
    if(!scene?.isScene||!sun?.isVector3||!moonUniform?.value?.isVector3)throw TypeError('Invalid global cloud display bindings');
    let cm=null,cloudGeo=null,middle=null;
    try{
      cm=new T.ShaderMaterial({uniforms:{uDeckDetail:{value:0},uSun:{value:sun},uCloud:{value:this.#tile},uCloudShape:{value:this.#detail},uDeckBillows:{value:this.#billows},uDeckFog:{value:new T.Vector4(0,1e8,0,0)},uT:{value:0},
        uDeckMoon:moonUniform,uCloudRegimePhase:{value:new T.Vector4()},uDeckMidTransport:{value:new T.Vector4(0,0,0,1)},
        uMidCapRotation:{value:new T.Quaternion()},uMidEyeHeight:{value:0},uCloudBackMid:{value:new T.Vector4(0,0,0,1)}},
        vertexShader:cv,fragmentShader:cf,transparent:true,side:T.DoubleSide,depthWrite:false});
      cm.forceSinglePass=true;
      cloudGeo=createMiddleDeckGeometry();
      middle=new T.Mesh(cloudGeo,cm);
      // The middle cap orients its sample mesh in the vertex shader; a static
      // bounds test on its encoded positions would cull the far hemisphere wrongly.
      middle.frustumCulled=false;middle.renderOrder=4;middle.name='Middle · altocumulus banks / stratiform fronts';
      this.#decks=createCloudDecks(middle);
      this.#owned={geometries:new Set([middle.geometry,this.low.geometry,this.high.geometry]),
        materials:new Set([cm,this.low.material,this.high.material])};
      scene.add(middle);
      const generation=++nextGeneration,secondaryMaterials=Object.freeze([this.low.material,this.high.material]);
      const record=Object.freeze({
        generation,tile:this.#tile,root:cm,secondary:secondaryMaterials,
        clockUniform:cm.uniforms.uT,textureUniform:cm.uniforms.uCloud,sunUniform:cm.uniforms.uSun,moonUniform,
        isCurrent:()=>this.#state==='attached'&&this.#bindings===record,
      });
      this.#bindings=record;
      this.#state='attached';
      return record;
    }catch(error){
      // Partial construction must not leave an independently drawing shell.
      // Preserve the triggering error while attempting every resource release.
      const failures=[],owned=this.#owned??this.#collectPartial(middle,cloudGeo,cm),tile=this.#invalidate();
      this.#release(middle,owned,tile,failures);
      if(failures.length)throw new AggregateError([error,...failures],'GlobalCloudDisplay attach/cleanup failed',{cause:error});
      throw error;
    }
  }
  prepareView(cameraWorld,origin,simulationTimeS,demand={direct:true,sharedOptics:true},view=null){
    if(this.#state!=='attached')throw Error('GlobalCloudDisplay not attached');
    const finiteVector=v=>v?.isVector3&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
    if(!finiteVector(cameraWorld)||cameraWorld.lengthSq()===0||!finiteVector(origin)||!Number.isFinite(simulationTimeS))throw TypeError('Invalid global cloud view');
    if(typeof demand?.direct!=='boolean'||typeof demand.sharedOptics!=='boolean')throw TypeError('Invalid global cloud demand');
    if(demand.direct){
      this.middle.position.copy(origin).multiplyScalar(-1);
      this.#decks.updateAt(cameraWorld,view);
      this.#counts.directPreparations++;
    }else this.#counts.directOmitted++;
    if(demand.sharedOptics)this.#counts.sharedOpticsDemanded++;
    // One clock, derived from the accepted world time, including paused and
    // scripted observation frames. Keep publication even when all current
    // visual consumers are absent, preserving the existing clock contract.
    this.#bindings.clockUniform.value=simulationTimeS%300000;
    this.#counts.clockPublishes++;
    return Object.freeze({generation:this.#bindings.generation,clockS:this.#bindings.clockUniform.value,clockPublished:true,directPrepared:demand.direct,sharedOpticsDemanded:demand.sharedOptics,reason:demand.direct?'prepared':'not-demanded'});
  }
  setVisible(visible){
    if(this.#state!=='attached')throw Error('GlobalCloudDisplay not attached');
    this.middle.visible=!!visible;
  }
  #collectPartial(root,geometry,material){
    const geometries=new Set(geometry?[geometry]:[]),materials=new Set(material?[material]:[]);
    root?.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material)materials.add(o.material);});
    return {geometries,materials};
  }
  #invalidate(){
    const tile=this.#tile;
    this.#state='disposed';this.#tile=null;this.#decks=null;this.#bindings=null;this.#owned=null;
    return tile;
  }
  #release(root,owned,tile,failures){
    const attempt=fn=>{try{fn();}catch(error){failures.push(error);}};
    if(root)attempt(()=>root.removeFromParent());
    for(const g of owned?.geometries??[])attempt(()=>g.dispose());
    for(const m of owned?.materials??[])attempt(()=>m.dispose());
    if(tile)attempt(()=>tile.dispose());
    const detail=this.#detail;this.#detail=null;
    if(detail)attempt(()=>detail.dispose());
    const billows=this.#billows;this.#billows=null;
    if(billows)attempt(()=>billows.dispose());
  }
  dispose(){
    if(this.#state==='disposed')return;
    const middle=this.middle,owned=this.#owned,tile=this.#invalidate(),failures=[];
    this.#release(middle,owned,tile,failures);
    if(failures.length)throw new AggregateError(failures,'GlobalCloudDisplay cleanup failed');
  }
}
