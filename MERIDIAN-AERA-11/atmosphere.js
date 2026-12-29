// Visual atmosphere: approximate terrestrial cloud levels, in metres above mean
// sea level. Not a forecast, model-specific flight envelope, or a CFD solver.
// References: WMO International Cloud Atlas, "Levels"; NASA, "Earth's Atmosphere: A Multi-layered Cake".
import {ViewFrustum} from './view-frustum.js';
import {DeckSectors} from './deck-sectors.js';
import * as T from './vendor/three.module.min.js';
import {CLOUD_OPTICS_GLSL,DECK_VOLUME_GLSL} from './cloud-optics.js';
import {DECK_PATTERNS_GLSL,LOW_BOUNDS_GLSL} from './cloud-deck-regimes.js';
import {PLANET_LIGHT_GLSL} from './natural-light.js';
import {LOW_CLOUD_FIELD_GLSL,LOWER_DECK_HEIGHT,DECK_INCIDENT_GLSL} from './cloud-shadow.js';
import {cloudLocalHumidityGLSL} from './weather.js';
const R=6371000, clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), UP=new T.Vector3(0,1,0);
export const LOW_CLOUD_M=LOWER_DECK_HEIGHT, MID_CLOUD_M=4900;
export function highCloudM(sinLat=0){return 11600-4650*clamp(sinLat*sinLat,0,1);}
export function tropopauseM(sinLat=0){return 16500-7900*clamp(sinLat*sinLat,0,1);}
export function atmosphereLabel(altM,sinLat=0){
  if(altM<0)return '海面以下';
  if(altM<tropopauseM(sinLat))return '对流层';
  if(altM<50000)return '平流层';
  if(altM<85000)return '中间层';
  if(altM<600000)return '热层';
  return '外逸层';
}
// Cloud-front relief cannot be sampled on the old 180-km middle-shell edges.
// Keep one indexed draw, with independent outward-facing crests and inward-
// facing bases. Packed source radius stores just the skin bit, not cloud height.
// All front geometry, weather and wind are evaluated at a world-space position.
export function createMiddleDeckGeometry(){return createDeckCap(88,[.45,.9,1.5,2.2,3.1,4.2,5.5,7,8.8,10.9,13.4,16.2,19.5,23.5]);}
function createDeckCap(sides,nearKm){
 const radii=[...nearKm,28,33,39,46,54,64,76,90,106,125,147,174,204,240,280,326,380,442,514,600,700,820,950,1100,1280,1480,1700].map(km=>km/6371);
 for(let q=radii[radii.length-1]+.033;q<1.70;q+=.033)radii.push(q);
 const nv=1+sides*radii.length,p=new Float32Array(nv*6),idx=[],ends=[];
 function put(i,x,y,z){for(let layer=0;layer<2;layer++){const r=R+(layer?1200:-1200),o=3*(i+layer*nv);p[o]=x*r;p[o+1]=y*r;p[o+2]=z*r;}}
 put(0,0,1,0);
 for(let j=0;j<radii.length;j++){
   const a=radii[j],rr=Math.sin(a),y=Math.cos(a),base=1+j*sides;
   for(let k=0;k<sides;k++){const b=2*Math.PI*k/sides;put(base+k,rr*Math.cos(b),y,rr*Math.sin(b));}
   const tri=(a,b,c)=>idx.push(a+nv,b+nv,c+nv,c,b,a); // top outward; base inward
   for(let k=0;k<sides;k++){const s=base+k,t=base+(k+1)%sides;
     if(!j)tri(0,t,s);else{tri(s-sides,t-sides,s);tri(t-sides,t,s);}}
   ends.push(idx.length);
 }
 // No depth writes on translucent banks. Submit outer rings first, so a
 // nearby crest masks the one behind it. Keep each top/base pair intact.
 for(let a=0,b=idx.length-6;a<b;a+=6,b-=6)for(let j=0;j<6;j++){
   const i=idx[a+j];idx[a+j]=idx[b+j];idx[b+j]=i;
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(p,3));g.setIndex(idx);
 Object.assign(g.userData,{ringEnd:ends,angles:radii,kind:'fixed-world relief skins',sides});
 return g;
}
// World-space relief & drift, so moving the camera-centered mesh never moves a cloud.
// Near rings are dense for correct parallax. Far rings have only enough resolution
// for the limb and silhouette. Both decks SHARE this mesh/index buffer.
const vc=`
${LOW_CLOUD_FIELD_GLSL}
${LOW_BOUNDS_GLSL}
#include <common>
#include <logdepthbuf_pars_vertex>
uniform sampler2D uCloud;
#ifdef HIGH_DECK
uniform vec3 uCirrusWindAxis;
uniform vec4 uCloudBackHigh;
#endif
varying vec3 vN,vRel,vDeckBounds;
varying float vHumidity; varying float vLightHeight;
void main(){
 float skin=length(position)>6371000.?1.:-1.;
 vec3 local=normalize(position),n=normalize(mat3(modelMatrix)*local);
 vN=n; vHumidity=.5; /*WX_SECONDARY*/
 // Do not undersample small turrets on the coarser horizon rings.
 float rangeM=length((modelMatrix*vec4(local*6371000.,1.)).xyz-cameraPosition);
 float localGain=1.-smoothstep(6500.,33000.,rangeM);
 #ifdef HIGH_DECK
 vec3 iceQ=meridianAdvect(n,uCloudBackHigh);
 float hW=dot(iceQ,uCirrusWindAxis);
 float centre=11600.-4650.*n.y*n.y+165.*sin(81.*hW+19.*iceQ.z)+85.*sin(118.*iceQ.x-62.*hW);
 // Wind-stretched cirrus and denser tufts of cirrocumulus.
 vec3 iceReg=meridianDeckRegime(iceQ,vHumidity,2);
 float drift=0.;
 if(localGain>.001){
   vec3 ijk=meridianDeckBasis(iceQ);
   vec2 icePatch=texture2D(uCloud,vec2(ijk.x+.35*ijk.y,ijk.z-.24*ijk.y)*vec2(70.,179.)).rg;
   drift=localGain*(smoothstep(.29,.74,dot(icePatch,vec2(.59,.41)))-.5);
 }
 float base=centre-96.+drift*135.;
 float top=centre+112.+94.*iceReg.y+drift*(291.+247.*iceReg.y);
 #else
 float hh=vHumidity; /*WX_STRAT_ALT*/
 vec3 q=meridianAdvect(n,uCloudBackLow);
 vec3 lowReg=meridianDeckRegime(q,hh,0);
 // Sc has a softly scalloped base and rounded crests. St stays shallow.
 // The upper part of a deep Ns column belongs to the middle layer.
 float body=.5,roughness=.5;
 if(localGain>.001){
   vec4 field=meridianLowFieldAdvected(uCloud,q,meridianMacroWaves(q,0.));
   body=meridianLowBody(field,hh);roughness=field.b;
 }
 vec2 bounds=meridianLowBounds(lowReg,body,roughness,localGain);
 float base=bounds.x,top=bounds.y;
 #endif
 vDeckBounds=vec3(base,top,skin);
 float height=mix(base,top,.5+.5*skin);
 vLightHeight=height;
 vec3 p=local*(6371000.+height);
 vec4 mv=modelViewMatrix*vec4(p,1.);
 vRel=(modelMatrix*vec4(p,1.)).xyz-cameraPosition;
 gl_Position=projectionMatrix*mv;
 #include <logdepthbuf_vertex>
}`;
const fc=`
${PLANET_LIGHT_GLSL}
${DECK_INCIDENT_GLSL}
#include <common>
#include <logdepthbuf_pars_fragment>
${LOW_CLOUD_FIELD_GLSL}
${DECK_PATTERNS_GLSL}
${CLOUD_OPTICS_GLSL}
${DECK_VOLUME_GLSL}
${cloudLocalHumidityGLSL}
#ifdef HIGH_DECK
uniform vec3 uCirrusWindAxis;
uniform vec4 uCloudBackHigh;
#endif
uniform vec3 uSun,uDeckMoon;uniform sampler2D uCloud;uniform float uT,uDeckAlpha,uAerialEyeHeight,uDeckDetail;
varying vec3 vN,vRel,vDeckBounds;
varying float vHumidity; varying float vLightHeight;
#ifdef HIGH_DECK
// Small finite fall streaks in the transported ice layer, using its packed
// procedural texture. q is an equal-angle chart in *packet* units. Latitude
// changes the along-wind scale; replace it by a regular tangent chart close
// to the steering poles. No new weather, cloud instances, template or clock.
float meridianIceTufts(vec2 q,float wrapX){
 // Distort packet centres *before* constructing local strokes: kilometres
 // of ice streaks must not become parallel rows of brush stamps. The along-
 // chart frequencies are exact 8192-period harmonics at the meridian seam.
 vec2 original=q;
 q+=vec2(1.18*sin(.23*original.y+.19634954*original.x)+.48*sin(.37*original.y-.39269908*original.x),
           1.12*sin(.39269908*original.x+.22*original.y)+.47*sin(.78539816*original.x-.30*original.y));
 // Explicit UV gradients cross a packet boundary continuously. Using the
 // implicit derivative of per-packet jitter gave a one-pixel dotted dark
 // meridian as adjacent fragment quads sampled the wrong texture mip.
 vec2 ddx=dFdx(q),ddy=dFdy(q);
 ddx.x-=wrapX*floor(ddx.x/wrapX+.5);ddy.x-=wrapX*floor(ddy.x/wrapX+.5);
 vec2 cell=floor(q),frac=fract(q);float total=0.;
 for(int i=0;i<4;i++){
   vec2 corner=vec2(float(i%2),float(i/2)),key=cell+corner;
   key.x=mod(key.x,wrapX);
   // Same integer hash as liquid-deck lobes; avoid mediump sine-hash noise.
   float h=meridianDeckPerm(meridianDeckPerm(key.y)+mod(key.x,289.));
   vec4 r=mod(h*vec4(83.,127.,61.,97.)+vec4(17.,61.,93.,33.),289.)/288.;
   vec2 d=frac-corner-.51*(r.xy-.5);
   float halfL=.35+.34*r.z;
   if(abs(d.x)>=halfL || abs(d.y)>=.81)continue;
   float t=clamp(.5+.5*d.x/halfL,0.,1.),fur=1.-t;
   // Streamer tail hooks in its own direction, then feathers, rather than
   // sharing a constant crosswind phase with a whole geographic belt.
   float slope=.77*(r.y-.49);
   float curve=slope*(t-.55)+(.82*r.w-.43)*(fur*fur-.19)
                   +.046*sin(7.5*t+6.283*r.x)*fur;
   float s=max(0.,4.*t*fur);
   float rad=(.23+.29*r.x)*sqrt(s)*(.74+.43*t);
   float lateral=d.y-curve;
   if(abs(lateral)>rad+.19)continue;
   float y=lateral/max(rad,.015);
   // Finite optical ink: dense little head, fine, fanned and separated tail.
   float stem=max(0.,1.-y*y);
   float head=(t-.72)/.19;float loft=exp(-head*head-4.5*y*y);
   float fanCentre=.75*(r.z-.34)*fur+.21*sin(3.0*t+6.283*r.y);
   float gap=y-fanCentre;float fork=exp(-8.*gap*gap)*(1.-smoothstep(.72,1.,t));
   vec2 uv=vec2((.41+.34*r.y)*t+.83*r.z,
        1.85*lateral+1.07*fur*fur*(r.w-.55)+.035*sin(8.*t+6.283*r.y)+1.3*r.x);
   float ku=(.41+.34*r.y)/(2.*halfL);
   float dcurve=slope-2.*(.82*r.w-.43)*fur+
      .046*(7.5*cos(7.5*t+6.283*r.x)*fur-sin(7.5*t+6.283*r.x));
   float kv=(-1.85*dcurve-2.14*fur*(r.w-.55)+.28*cos(8.*t+6.283*r.y))/(2.*halfL);
   vec2 ux=vec2(ku*ddx.x,1.85*ddx.y+kv*ddx.x),uy=vec2(ku*ddy.x,1.85*ddy.y+kv*ddy.x);
   vec4 f=textureGrad(uCloud,uv,ux,uy);
   float brush=smoothstep(.31,.70,.43*f.r+.24*f.g+.22*f.b+.11*f.a);
   float tip=smoothstep(0.,.20,t)*(1.-smoothstep(.82,1.,t))*(1.-smoothstep(.65,.73,abs(d.y)));
   // Irregular tufts in broken groupings, including natural absences. This
   // field is multiplied by the untouched humidity / genus / macro swath.
   float h2=meridianDeckPerm(h+53.);
   float strength=.05+1.06*smoothstep(.15,.72,h2/288.);
   total+=tip*strength*(.46+.54*r.w)*(.83*stem*stem*(.20+.80*brush)+.35*fork*brush+.31*loft);
 }
 return min(1.35,total);
}
// The seeded steering axis is the pole of this coordinate system: ice
// fibres elongate along the local wind (axis cross n). Two overlapping
// Cartesian charts avoid a longitude seam. Near a steering pole, blend to a
// smooth tangent-plane chart instead of normalizing a vanishing wind vector.
vec4 meridianIceField(vec3 n,vec3 q,vec3 viewRay,float distanceToEye,float ciMix,out float band,out float strandMass){
 vec3 pole=normalize(uCirrusWindAxis+vec3(.00001));
 vec3 a=normalize(cross(abs(pole.y)<.82?vec3(0.,1.,0.):vec3(1.,0.,0.),pole));
 vec3 b=cross(pole,a),p=vec3(dot(q,a),dot(q,b),dot(q,pole));
 float bend=.47*sin(39.*p.x-31.*p.y+15.*p.z)+.18*sin(73.*p.y+27.*p.x+10.*p.z);
 // A finite fall-streak packet, not a latitudinal sine comb. Kilometre-scale
 // patch noise bends, interrupts and fans the fibres within each broad swath.
 vec2 packetUV=vec2(.73*p.x-.68*p.y,.55*p.z+.29*p.y+.24*p.x)*vec2(112.,138.);
 vec4 packet=texture2D(uCloud,packetUV+vec2(.35+.16*bend,.18));
 float warp=bend+.14*sin(117.*p.x-69.*p.z)+.80*(packet.g-.5)+.20*(packet.b-.5);
 vec2 A=vec2(78.*p.x+.20*bend,230.*p.z+warp)+vec2(.63,.97);
 vec2 B=vec2(85.*p.y-.18*bend,210.*p.z+.78*warp)+vec2(.21,.32);
 vec2 w=p.xy*p.xy;w*=w;
 vec4 fibres=mix(texture2D(uCloud,A),texture2D(uCloud,B),w.x/max(.00001,w.x+w.y));
 // A near ray sees a second ice filament at a different height across the
 // layer: the offset is in physical metres projected along that ray. This
 // small optical interval disappears smoothly into the distant 2.5-D sheet.
 float nearIce=1.-smoothstep(18000.,58000.,distanceToEye);
 if(nearIce>.01){
   float mu=dot(n,viewRay),metres=95.+205.*packet.r;
   vec3 shift=meridianAdvect(viewRay-n*mu,uCloudBackHigh)*(-sign(mu)*metres/(6371000.*max(.12,abs(mu))));
   vec2 stepUV=vec2(78.*dot(shift,a),230.*dot(shift,pole));
   vec4 strand=texture2D(uCloud,A+stepUV+vec2(.05*(packet.g-.5),.06*(packet.r-.5)));
   fibres=mix(fibres,strand,nearIce*(.12+.12*packet.r)*(1.-.6*abs(mu)));
 }
 float polar=smoothstep(.86,.98,abs(p.z));
 if(polar>0.)fibres=mix(fibres,texture2D(uCloud,p.xy*vec2(56.,246.)+vec2(.32,warp)),polar);
 // Large, uneven swaths have real gaps, not a uniform veil with faint stripes.
 vec4 broad=texture2D(uCloud,vec2(.72*p.x+.69*p.y,p.z)*vec2(12.,36.)+vec2(.18+.1*bend,.46+.13*warp));
 band=.33*broad.r+.13*broad.g+.30*packet.r+.15*packet.g+.09*fibres.r+.045*bend;
 // At close range the old packed sine comb became a few parallel bands
 // filling the entire sky. Reuse the transported sheet, but restrict optical
 // streaks to irregular, locally curved and tapered packets within its swath.
 strandMass=.42;
 if(nearIce>.005 && ciMix>0.){
  float brushed=0.;
  if(polar<.999){
    float along=(atan(p.y,p.x)*.159154943091895+.5)*8192.;
    float across=asin(clamp(p.z,-1.,1.))*.159154943091895*24576.;
    brushed=meridianIceTufts(vec2(along+.67*(packet.r-.5),
                              across+.49*(packet.g-.5)+.28*bend),8192.);
  }
  if(polar>.001){
    // Blend scalar fields, not coordinates: blending kilometre-distant UV
    // values would cause high-frequency tearing through the chart transition.
    float cap=meridianIceTufts(p.xy*vec2(1303.8,3911.4)+vec2(.43,.64*warp),8192.);
    brushed=mix(brushed,cap,polar);
  }
  strandMass=mix(strandMass,brushed,nearIce);
 }
 return fibres;
}
#endif
// Let empty and rear-facing fragments leave before the texture work.
// A bare discard can still run that work in a derivative helper lane.
// Keep the discard in main so neither colour nor depth is written.
bool shadeOuterDeck(){
 #include <logdepthbuf_fragment>
 vec3 n=normalize(vN),ray=normalize(vRel);float dist=length(vRel);
 float inBank=smoothstep(vDeckBounds.x-90.,vDeckBounds.x+45.,uAerialEyeHeight)*
              (1.-smoothstep(vDeckBounds.y-45.,vDeckBounds.y+90.,uAerialEyeHeight));
 if(!gl_FrontFacing&&inBank<.001)return false;
 vec3 column=n;
 #ifdef HIGH_DECK
 // A local shower can feed ice downstream. Break up the circular outline
 // of its parent cell with transported folds and shear in the upper wind.
 // Away from coastal cells the input stays exactly the global humidity.
 if(dot(n,wxHome)>.99990){
   vec3 wind=cross(uCirrusWindAxis,n);
   vec3 folds=meridianVapour(uCloud,meridianAdvect(n,uCloudBackHigh),142.);
   vec2 warp=vec2(1850.+5110.*(folds.r-.5),3320.*(folds.g-.5));
   column=normalize(n-(wind*warp.x+cross(n,wind)*warp.y)/6371000.);
 }
 #endif
 float humidity=meridianRegionalHumidity(column,vHumidity);
 float presence=meridianCloudPresence(humidity);
 // Clear air does not reserve a minimum cloud count or a minimum sheet alpha.
 // Compute this before the packed texture lookups and use the world column,
 // not the observer's weather, so distant moist banks can still be visible.
 if(presence<=0.)return false;
 #ifdef HIGH_DECK
 // All tiers keep the upper-layer phase, genus weights and opacity law.
 // Sampling different wavelength bands is cheaper than marching the sheet.
 vec3 adv=meridianAdvect(n,uCloudBackHigh),ice=meridianDeckRegime(adv,humidity,2);
 presence*=meridianRegionalOpticalSupport(adv,humidity,2.);
 if(presence<.004)return false;
 vec3 pole=normalize(uCirrusWindAxis+vec3(.00001));
 vec3 swing=normalize(cross(pole,abs(pole.y)<.82?vec3(0.,1.,0.):vec3(1.,0.,0.)));
 vec3 p=vec3(dot(adv,swing),dot(adv,cross(pole,swing)),dot(adv,pole));
 vec4 broad=texture2D(uCloud,vec2(.72*p.x-.69*p.y,.36*p.x+.28*p.y+p.z)*vec2(31.,53.));
 vec4 s=texture2D(uCloud,vec2(p.y+.59*p.x,p.z-.28*p.x)*vec2(127.,186.)+.097*broad.gb);
 float band=.33*broad.r+.17*broad.g+.34*s.r+.16*s.g;
 vec3 eddy=meridianVapour(uCloud,adv,614.);
 float filaments=0.;
 if(ice.x+ice.z>.002){
   // A periodic longitude follows the actual upper wind. Both frequencies
   // are whole numbers of turns. Fade into a regular chart at the poles.
   vec2 flow=vec2(atan(p.y,p.x+1.e-7),asin(clamp(p.z,-1.,1.)))*.15915494309;
   vec2 curl=vec2(.12*s.r+.09*eddy.g,.23*s.r+.22*broad.r+.047*eddy.r+.0035*eddy.b);
   float polar=smoothstep(.72,.965,abs(p.z));
   float thin=texture2D(uCloudShape,flow*vec2(2560.,2208.)+curl).a;
   float jets=texture2D(uCloudShape,flow*vec2(1224.,1376.)-.62*curl+.4).a;
   float head=texture2D(uCloudShape,p.xy*vec2(358.,403.)+curl).a;
   float fall=mix(.71*thin+.55*jets,1.12*head,polar);
   filaments=fall*(.19+1.29*smoothstep(.23,.72,.47*eddy.r+.39*eddy.b+.14*s.a));
   if(uDeckDetail<.5&&ice.x>.002){
     float bFine,sFine;vec4 fine=meridianIceField(n,adv,ray,dist,ice.x,bFine,sFine);
     filaments+=.41*sFine*smoothstep(.17,.74,fine.a+bFine*.35);
   }
 }
 #else
 vec3 lowQ=meridianAdvect(n,uCloudBackLow),lowWave=meridianMacroWaves(lowQ,0.);
 float lowSupport=meridianMacroFactor(lowWave,humidity);
 if(lowSupport*presence<.003)return false;
 vec4 s=meridianLowFieldAdvected(uCloud,lowQ,lowWave);
 #endif
 float sun=dot(n,uSun),limb=meridianHorizonCos(vLightHeight),lit=smoothstep(-.12,.18,sun-limb);
 float directSun=meridianSolarVisibility(sun,vLightHeight);
 float lightFacing=max(0.,dot(ray,uSun)),mu=abs(dot(ray,n));
 #ifdef HIGH_DECK
 // Ice grains scatter nearly white. Thin Ci fibres have large clear gaps,
 // while Cs keeps a continuous optical path and a solar scattering maximum.
 float swath=smoothstep(.29,.64,band);
 // Partial ice coverage fans out into streamers at the perimeter.
 float fray=.37*band+.27*eddy.g+.19*s.b+.17*eddy.r;
 float edgeIce=mix(.10,1.,smoothstep(.30,.62,fray+.19*(presence-.64)));
 float path=presence*mix(edgeIce,1.,.62*ice.z+.21*presence)*inversesqrt(.23+mu*mu);
 float ciTau=(.09+.91*swath)*(.032+1.37*filaments+.13*eddy.r+.052*s.b);
 float grain=.0;
 float clump=smoothstep(.30,.68,.39*eddy.r+.28*eddy.g+.33*s.b);
 float grainFootprint=length(fwidth(adv))*(6371000./mDeckCcM);
 if(ice.y>.002){
    float detail=(1.-smoothstep(9000.,28700.,dist))*(1.-smoothstep(.27,1.17,grainFootprint));
    grain=.23;
    if(detail>0.){
      vec2 cc=meridianLobes(adv,vec3(0.),mDeckCcM,vec3(.5)+2.31*(s.rgb-.5)+.53*(eddy-.5));
      grain=mix(.23,smoothstep(.31,.80,cc.x+.24*(eddy.b-.5)+.27*(clump-.54)),detail);
    }
 }
 float ccTau=(.032+.968*smoothstep(.29,.68,.31*band+.22*s.b+.47*clump))*(.012+.69*grain);
 float csTau=(.135+.23*swath+.13*s.g+.13*filaments+.12*eddy.r);
 vec3 trans=exp(-path*vec3(ciTau,ccTau,csTau)*mDeckHighOptical);
 vec3 weights=ice*(1.-trans);
 float alpha=dot(weights,vec3(1.));
 float ahead=pow(lightFacing,9.)*directSun;
 vec3 ciLight=vec3(.87,.93,1.)*(.86+.23*s.r+.13*filaments)+ahead*vec3(.32,.25,.15);
 vec3 ccLight=vec3(.92,.95,1.)*(.86+.13*grain+.13*s.r)+.14*ahead;
 vec3 csLight=vec3(.84,.90,.99)*(.85+.17*broad.g)+.23*ahead;
 // Spectral separation at the inner edge of a 22-degree ice halo. Use
 // cosine space and a finite pixel footprint even on reduced render scales.
 float width=.0036+.58*fwidth(lightFacing);
 vec3 delta=(lightFacing-vec3(.9281,.9265,.9246))/width;
 vec3 halo=exp(-delta*delta)*(.0036/width);
 csLight+=vec3(.53,.46,.39)*halo*directSun*(1.-smoothstep(-.12,.05,-dot(n,ray)));
 vec3 color=mix(vec3(.021,.031,.057),(weights.x*ciLight+weights.y*ccLight+weights.z*csLight)/max(.001,alpha),lit);
 color=meridianDeckIncident(color,n,uSun,vLightHeight,lit,.62,false);
 #else
 // Rounded, broken lower cloud streets. Packed coarse cells supply the body;
 // erosion, edge light and a darker underside remain readable from below.
 // Interpolate only the broad global humidity, never a narrow rain cell across
 // the large camera-centred cap triangles. Same localized fields as the shadow.
 float body=meridianLowBody(s,humidity);
 vec3 lowReg=meridianDeckRegime(lowQ,humidity,0);
 vec3 lowRelief=meridianCloudRelief(lowQ,meridianAdvect(uSun,uCloudBackLow),meridianAdvect(ray,uCloudBackLow),mDeckScM,s.rgb,uDeckDetail,lowReg.x);
 vec3 turbulence=meridianVapour(uCloud,lowQ,2780.);
 float fineMass=.51*turbulence.r+.32*turbulence.g+.17*turbulence.b;
 float thickness=clamp(lowRelief.x+.22*(s.b-.5)+.23*(s.g-.5)+.49*(fineMass-.5),0.,1.);
 vec2 lowCell=vec2(smoothstep(.10,.88,thickness),lowRelief.y);
 float coverage=lowSupport*meridianDeckLowMask(body,lowReg,lowCell.x);
 if(coverage<=0.)return false;
 float core=smoothstep(.55,.69,body);
 float above=mix(smoothstep(-.09,.09,-dot(n,ray)),.5+.5*vDeckBounds.z,
                 (1.-inBank)*smoothstep(.035,.22,mu));
 float shade=.65+.18*above+.16*s.g+.17*(s.b-.5)-.18*(1.-above)*core;
 // Shallow stratocumulus: soft cells with an uneven illuminated rim, and a
 // dimmer base. Sample towards the sun in the *same* transported occurrence
 // field, not another texture/decorrelation. No change to optical/shadow mask.
 float nearBody=1.-smoothstep(26000.,95000.,dist);
 if(nearBody>.01&&coverage>.02&&lit>.01&&uDeckDetail<1.5){
   vec3 toSun=uSun-dot(uSun,n)*n;
   float upBody=meridianLowBody(meridianLowField(uCloud,normalize(n+toSun*(1030./6371000.)),uT),humidity);
   float ramp=clamp((body-upBody)*4.,-.6,.6);
   shade+=nearBody*(.27*ramp+.06*(s.g-.5)-.055*core*(1.-above));
 }
 // Sc: diffuse skylight in deep seams, rounded sunlit shoulders, darker
 // core below. Phase-dependent light is gated by the actual solar altitude.
 float scMass=clamp(.17*core+.83*lowCell.x,0.,1.);
 float forward=pow(lightFacing,9.)*directSun;
 float trans=exp(-(.28+2.36*scMass)/(.42+.58*max(0.,sun)));
 float tilt=clamp(lowCell.y,-.85,.85)*directSun*nearBody;
 float edge=4.*scMass*(1.-scMass);
 float scLight=mix(.53+.61*trans-.21*scMass+.33*tilt,.53+.58*scMass+.49*tilt,above);
 scLight+=.13*lowRelief.z+.085*edge+.19*(fineMass-.5);
 vec3 scColor=mix(vec3(.59,.71,.88),vec3(1.07,1.04,.99),smoothstep(.20,.98,scLight));
 scColor*=scLight*(.61+.50*shade);
 scColor+=vec3(.46,.35,.19)*forward*(.23+.71*trans+.32*edge);
 // St varies over kilometres with softly transmitted sunlight. Ns has
 // a lower, colder base and scud from the finest, advected liquid path.
 float stMass=smoothstep(.25,.73,.25*s.r+.21*s.g+.19*s.b+.22*thickness+.13*fineMass);
 float stTrans=exp(-(.43+1.58*stMass)/(.43+.57*max(0.,sun)));
 vec3 stColor=mix(vec3(.46,.53,.64)*(.50+1.05*stTrans),vec3(.82,.87,.93)*(.74+.39*stMass),above);
 stColor+=vec3(.35,.32,.27)*stTrans*forward;
 float rainRags=smoothstep(.21,.83,.22*s.g+.24*s.b+.33*thickness+.21*fineMass-.13*lowRelief.z);
 vec3 nsColor=mix(vec3(.24,.30,.40)*(.48+.66*(1.-rainRags)+.23*s.r),
                   vec3(.69,.75,.81)*(.73+.31*rainRags+.08*tilt),above);
 vec3 color=mix(vec3(.014,.021,.04),lowReg.x*scColor+lowReg.y*stColor+lowReg.z*nsColor,lit);
 color=meridianDeckIncident(color,n,uSun,vLightHeight,lit,.29+.49*above,true);
 float scOpacity=1.-exp(-(.21+2.7*scMass)*inversesqrt(mu*mu+.18));
 float alpha=coverage*dot(lowReg,mDeckLowOptical*vec3(.23+.76*scOpacity,.63+.34*stMass+.055*(1.-mu),.974+.025*rainRags))*meridianLowOpacity(humidity);
 float overhead=above*smoothstep(4600.,19500.,uAerialEyeHeight);
 alpha*=mix(1.,.57+.43*smoothstep(.14,.79,thickness),overhead*lowReg.x);
 #endif
 alpha*=uDeckAlpha*smoothstep(8.,180.,dist)*meridianBankFade(uAerialEyeHeight,mu)*meridianDeckDistance(dist,uAerialEyeHeight,mu);
 if(!gl_FrontFacing)alpha*=inBank;
 if(alpha<.009)return false;
 #ifdef HIGH_DECK
 vec2 optics=meridianDeckVolume(adv,meridianAdvect(ray,uCloudBackHigh),meridianAdvect(uSun,uCloudBackHigh),
    vLightHeight,vDeckBounds.y-vDeckBounds.x,dist,uDeckDetail,alpha,.14+.53*ice.y,2660.);
 #else
 vec2 optics=meridianDeckVolume(lowQ,meridianAdvect(ray,uCloudBackLow),meridianAdvect(uSun,uCloudBackLow),
    vLightHeight,vDeckBounds.y-vDeckBounds.x,dist,uDeckDetail,alpha,.56+.44*lowReg.x,4890.);
 #endif
 alpha=optics.x;
 color*=mix(1.,optics.y,lit);
 // Colour now follows incident light at the actual layer altitude, not a preset orange twilight.
 // Thin ice and low water cloud now share the finite eye-to-sheet clear-air
 // path with terrain and Cb lobes, rather than an angle-only wash. Alpha
 // remains the actual cloud optical coverage. No convolution or post blur.
 color+=meridianDeckMoon(n,ray,uDeckMoon,uSun,vLightHeight,lit,.65);
 color=meridianAerialPath(color,dist,uAerialEyeHeight,vLightHeight,sun,dot(ray,uSun));
 color=meridianDeckVeil(color,dist,sun,uAerialEyeHeight,dot(ray,uSun),lit,dot(ray,n));
 gl_FragColor=vec4(color,alpha);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 return true;
}
void main(){
 if(!shadeOuterDeck())discard;
}`;
// Use the same program variants for preflight and the first actual draw.
export function setDeckSides(low,middle,high,a){
  // Outside each possible in-bank fade, back faces would all be discarded
  // by the fragment shader. Cull them before rasterization instead.
  low.material.side=a<700||a>2600?T.FrontSide:T.DoubleSide;
  high.material.side=a<6100||a>12800?T.FrontSide:T.DoubleSide;
  middle.material.side=a<1200||a>6100?T.FrontSide:T.DoubleSide;
}
export function createCloudDecks(middle){
 const g=createDeckCap(72,[.18,.35,.55,.80,1.1,1.4,1.75,2.15,2.6,3.15,3.85,4.7,5.7,6.9,8.4,10.3,12.7,15.6,19.1,23.3]),rootM=middle.material,fade={value:1},make=(high)=>{
  const m=new T.ShaderMaterial({uniforms:{uDeckDetail:rootM.uniforms.uDeckDetail??{value:0},uSun:rootM.uniforms.uSun,uDeckMoon:rootM.uniforms.uDeckMoon,uCloudRegimePhase:rootM.uniforms.uCloudRegimePhase,uCloud:rootM.uniforms.uCloud,uCloudShape:rootM.uniforms.uCloudShape,uDeckBillows:rootM.uniforms.uDeckBillows,uDeckFog:rootM.uniforms.uDeckFog,uT:rootM.uniforms.uT,uDeckAlpha:fade,uAerialEyeHeight:rootM.uniforms.uMidEyeHeight,
    uCloudBackLow:{value:new T.Vector4(0,0,0,1)},...(high?{uCloudBackHigh:{value:new T.Vector4(0,0,0,1)},uCirrusWindAxis:{value:new T.Vector3(.31,.82,.48).normalize()}}:{})},
   vertexShader:(high?'#define HIGH_DECK\n':'')+vc,fragmentShader:(high?'#define HIGH_DECK\n':'')+fc,
   transparent:true,depthWrite:false,side:T.DoubleSide});
  m.forceSinglePass=true;
  const ob=new T.Mesh(g,m);ob.name=high?'High · cirrus streamers':'Low · broken cumulus';ob.frustumCulled=false;middle.add(ob);return ob;
 };
 const low=make(false),high=make(true),up=new T.Vector3();
 const frustum=new ViewFrustum();
 const outerSectors=new DeckSectors(g,500,13000);
 const midSectors=middle.geometry.userData.ringEnd?new DeckSectors(middle.geometry,1200,6100):null;
 const updateAt=(c,view)=>{
  const radius=c.length();if(!radius)return;up.copy(c).multiplyScalar(1/radius);
  low.quaternion.setFromUnitVectors(UP,up);high.quaternion.copy(low.quaternion);
  const a=Math.max(0,radius-R),upper=highCloudM(up.y),k=clamp((a-70000)/90000,0,1);
 const midGeo=middle.geometry,mu=rootM.uniforms.uMidCapRotation;
 if(mu)mu.value.copy(low.quaternion);
 if(rootM.uniforms.uMidEyeHeight)rootM.uniforms.uMidEyeHeight.value=a;
  // Local puffs and filaments become subpixel and visibly tiled in orbit.
  // Smoothly hand them off to the global front sheet. Above 160 km the two
  // materials do not enter the render list at all, even when weather is on.
  fade.value=1-k*k*(3-2*k);low.visible=high.visible=fade.value>0;
  // A low camera cannot see through the planet. Keep a guard ring outside the
  // sum of observer and maximum-cloud horizon angles; camera from orbit gets
  // a larger cap without changing buffers. This avoids processing hidden rings.
  const limit=Math.acos(clamp(R/(R+a),0,1))+Math.acos(R/(R+11600))+.012;
  const edges=g.userData.angles;let j=0;while(j<edges.length-1&&edges[j]<limit)j++;
  const clip=frustum.set(view,low.quaternion)?frustum:null;
  outerSectors.select(j,radius,clip);
  setDeckSides(low,middle,high,a);
 if(midGeo.userData.ringEnd){
   const angles=midGeo.userData.angles;let m=0;
   while(m<angles.length-1&&angles[m]<limit)m++;
   midSectors.select(m,radius,clip);
 }
  // All transparent layers draw above the existing water/sky and before rain.
  // Overhead decks: high first. Below-observer decks: low first.
  if(a<LOW_CLOUD_M){high.renderOrder=4;middle.renderOrder=4.1;low.renderOrder=4.2;}
  else if(a<MID_CLOUD_M){high.renderOrder=4;middle.renderOrder=4.1;low.renderOrder=4.2;}
  else if(a<upper){high.renderOrder=4;low.renderOrder=4.1;middle.renderOrder=4.2;}
  else {low.renderOrder=4;middle.renderOrder=4.1;high.renderOrder=4.2;}
 };
 return {low,middle,high,updateAt};
}
