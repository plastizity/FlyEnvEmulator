// Radiation resource owner. Cache the optical column, never the visible sky.
// SolarCycle owns world clock and direction; this owner only publishes actual representation.
// Global cloud texture and terrain/cloud receiver materials are borrowed, never disposed here.
import * as T from './vendor/three.module.min.js';
import {DayColumns,columnGLSL} from './day-columns.js';
import {GroundLight} from './ground-light.js';
import {isCurrentSolarPacket} from './solar-state.js';
import {LIGHT_PLANET_RADIUS_M,writeSolarTransmission,PLANET_LIGHT_GLSL,NATURAL_SKY_GLSL,lunarDirectionAtTime,stellarFrameAtTime} from './natural-light.js';
import {LOW_CLOUD_FIELD_GLSL,CLOUD_SHELL_PROJECT_GLSL,bindTerrainCloudShadow} from './cloud-shadow.js';
import {cloudHumidityGLSL} from './weather.js';
const rad=Math.PI/180,X=new T.Vector3(1,0,0),Y=new T.Vector3(0,1,0),A=(x,y,z)=>new T.Vector3(x,y,z);
function seeded(s){return ()=>{s=(s+0x6D2B79F5)>>>0;let a=Math.imul(s^s>>>15,1|s);a^=a+Math.imul(a^a>>>7,61|a);return ((a^a>>>14)>>>0)/4294967296;};}
function starsTexture(){
  const n=128,w=3*n,h=2*n,a=new Uint8Array(w*h*4),rng=seeded(708923);
  // One bright record per angular bin. No external catalogue/texture. Unit
  // directions, sub-bin positions, magnitude and colour survive polar views.
  let x,y,z;
  for(let i=0;i<13000;i++){
    let az=rng()*2*Math.PI, sy=2*rng()-1,co=Math.sqrt(1-sy*sy);
    x=co*Math.cos(az);y=sy;z=co*Math.sin(az);
    if(i>=10500){
      // Narrower Galactic-plane population; this is a fictional sky, not a star map.
      const v=(rng()+rng()+rng()-1.5)*.22,cv=Math.cos(v),sv=Math.sin(v);
      x=cv*(.969*Math.cos(az)+.115*Math.sin(az))+.210*sv;
      y=cv*(-.248*Math.cos(az)+.511*Math.sin(az))+.820*sv;
      z=cv*(.850*Math.sin(az))-.530*sv;
      const w3=1/Math.hypot(x,y,z);x*=w3;y*=w3;z*=w3;
    }
    const ax=Math.abs(x),ay=Math.abs(y),az0=Math.abs(z);let f,u,v;
    if(ax>=ay&&ax>=az0){f=x>0?0:1;u=y/ax;v=z/ax;}
    else if(ay>=az0){f=y>0?2:3;u=x/ay;v=z/ay;}
    else{f=z>0?4:5;u=x/az0;v=y/az0;}
    const U=Math.min(n-1e-6,(u*.5+.5)*n),V=Math.min(n-1e-6,(v*.5+.5)*n);
    const k=4*(Math.floor(U)+n*(f%3)+w*(Math.floor(V)+n*(f/3|0))),p=rng(),b=Math.round(8+149*p**4+94*p**24),t=rng();
    if(b>a[k+2]){a[k]=Math.round((U%1)*255);a[k+1]=Math.round((V%1)*255);a[k+2]=b;a[k+3]=Math.round(t*255);}
  }
  const t=new T.DataTexture(a,w,h,T.RGBAFormat);t.minFilter=t.magFilter=T.NearestFilter;t.generateMipmaps=false;t.needsUpdate=true;return t;
}
const quadVertex=`
uniform vec3 uRight, uUp, uForward; varying vec3 vRay;
void main(){ vRay=uForward+uRight*position.x+uUp*position.y; gl_Position=vec4(position.xy,1.,1.); }
`;
const skyFragment=`
uniform vec3 uRadial, uSun, uMoon; // uMoon is a unit world-space direction (zero disables it)
uniform vec2 uStarSpin; // cos/sin of synthetic local sidereal time
uniform float uAuroraPhase; // ring phase driven solely by simulation time
uniform float uSkySamples;
uniform float uAlt,uWeatherHaze,uOptHumidity,uOptCloudTime,uOptShaftGain;
uniform vec4 uWeatherOptics; // shallow fog, in-cloud occupancy, storm, low-altitude cover
uniform sampler2D uStars,uOptCloud;
varying vec3 vRay;
const float PI=3.14159265359;
${PLANET_LIGHT_GLSL}
${LOW_CLOUD_FIELD_GLSL}
${CLOUD_SHELL_PROJECT_GLSL}
${cloudHumidityGLSL}
${NATURAL_SKY_GLSL}
${columnGLSL}
// One (Standard) or two (High) representative atmospheric scattering distances.
// Uses the visible cap's triplanar density and the same sun direction as the
// surface shadows. Not a radial texture/fixed screen overlay or full raymarch.
float scatteredSun(vec3 U,vec3 D,float h,float dist){
 vec3 n=normalize(U+D*(dist/6371000.));
 float hSample=h+dist*dot(U,D);
 vec3 q=meridianCloudRay(n,uSun,clamp(hSample,0.,1550.),1550.);
 float h0=wxHumidity(q);vec3 first=q,reg=meridianDeckRegime(meridianAdvect(q,uCloudBackLow),h0,0);
 float lowH=meridianDeckLowHeight(reg);q=meridianCloudRay(n,uSun,clamp(hSample,0.,lowH),lowH);
 float hProjected=all(equal(q,first))?h0:wxHumidity(q);
 vec3 lowQ=meridianAdvect(q,uCloudBackLow),wave=meridianMacroWaves(lowQ,0.);
 reg=meridianDeckRegime(lowQ,hProjected,0);
 float body=meridianLowBody(meridianLowFieldAdvected(uOptCloud,lowQ,wave),hProjected);
 float cell=meridianShadowCell(lowQ,mDeckScM,reg.x==0.||body<=.382);
 float mask=meridianDeckLowMask(body,reg,cell)*meridianLowOpacity(hProjected)*meridianMacroFactor(wave,hProjected);
 return 1.-mask*(1.-smoothstep(lowH-80.,lowH,hSample));
}
void main(){
  vec3 D=normalize(vRay),U=uRadial;float r=1.+uAlt,b=r*dot(U,D),rad=1.015;
  float c=uAlt*(uAlt+2.), ds=b*b-c, da=b*b+(rad-r)*(rad+r);
  float opt=0., aeroOpt=0., sunHeight=dot(U,uSun);
  float mu=clamp(dot(D,uSun),-1.,1.),toward=max(0.,mu);
  vec3 rayScatter=vec3(0.),mistScatter=vec3(0.),viewT=vec3(1.);
  if(uUseColumns&&b>=0.){
    readDayColumns(dot(U,D),mu,viewT,opt,aeroOpt,rayScatter,mistScatter);
  }else if(da>0.){
    float k=sqrt(da), lo=max(0.,-b-k),hi=-b+k;
    if(b<0. && ds>=0.) hi=min(hi,max(0.,c/max(-b+sqrt(ds),1.e-7)));
    float len=max(0.,hi-lo);
    if(len>0.){
      // Optical depth in scale heights. Nonuniform samples keep zenith blue near
      // the ground instead of integrating only high, very thin air.
      float wSum=0., litSum=0., aerosols=0.;
      // The closest point on *this segment*, not camera altitude, tells us
      // where the density peak lives. Monotone warp crowds samples toward it
      // and stays continuous when the tangent moves through an endpoint.
      float densest=clamp((-b-lo)/len,0.,1.);
      for(int i=0;i<8;i++){
        if(float(i)>=uSkySamples)break;
        vec2 linearU=vec2(float(i),float(i+1))/uSkySamples,off=linearU-densest;
        vec2 width=mix(vec2(densest),vec2(1.-densest),step(vec2(0.),off));
        vec2 warped=densest+off*abs(off)/max(vec2(1.e-7),width);
        vec2 seg=mix(linearU,warped,.94);
        float v0=seg.x,v1=seg.y;
        float t=lo+.5*len*(v0+v1);
        vec3 P=U*r+D*t; float h=max(0.,length(P)-1.);
        float density=exp(-h/.00129), w=density*(v1-v0), dd=density*density;
        aerosols+=w*dd*dd; // 1.64 km aerosol scale, smooth rather than altitude-color bands.
        float hM=h*6371000.,sDot=dot(normalize(P),uSun);
        wSum+=w; litSum+=w*(sDot-meridianHorizonCos(hM));
        // Beer-Lambert transfer on both the Sun->sample and sample->observer
        // legs. Process segments front to back, including low-altitude aerosols.
        vec3 tauR=mRayBeta*len*w/.00129,tauM=mMieBeta*len*w*dd*dd/.000258;
        vec3 tau=tauR+tauM,nextT=exp(-min(vec3(45.),tau));
        vec3 add=viewT*(1.-nextT)*mIncident(hM,sDot)/max(tau,vec3(.000001));
        rayScatter+=add*tauR;mistScatter+=add*tauM;
        viewT*=nextT;
      }
      opt=min(40.,len*wSum/.00129);aeroOpt=min(40.,len*aerosols/.000258);if(wSum>1.e-8)sunHeight=litSum/wSum;
    }
  }
  // Wavelength-dependent optical depth, with a separate forward-scattering
  // aerosol lobe. The broad Rayleigh lobe retains clear blue overhead while
  // optically long, nearly horizontal rays fade to a pale horizon.
  float lit=smoothstep(-.135,.19,sunHeight), twilight=smoothstep(-.19,-.015,sunHeight)*(1.-smoothstep(.015,.20,sunHeight));
  vec3 trans=viewT;
  float airglow=1.-exp(-opt*.19), rPhase=.61*(1.+mu*mu);
  // Physically motivated single scattering, plus a small broad twilight
  // multiple-scattering floor. Hue follows incident depth, not an altitude LUT.
  float forward=.10+.90*pow(toward,8.);
  vec3 color=(1.-trans)*mix(vec3(.006,.012,.031),vec3(.106,.192,.295),lit)*rPhase;
  color+=rayScatter*vec3(1.06,1.32,1.62)*rPhase;
  // Broad, normalized-in-angle forward lobe; finite at zero separation.
  float md=1.4225-1.30*mu;
  float miePhase=.21+.30*.5775/(md*sqrt(md));
  color+=mistScatter*vec3(1.35,1.18,1.02)*miePhase;
  float horizonAir=1.-exp(-opt*.085);
  color+=twilight*airglow*(vec3(.092,.053,.070)*forward+vec3(.025,.024,.075));
  // The antisolar rose arch lies above the Earth's blue shadow only just before
  // sunrise/after sunset. Work in angular sky/solar elevation, never screen Y.
  float sunDep=asin(clamp(-dot(U,uSun),-1.,1.));
  float anti=smoothstep(.25,1.,-mu)*smoothstep(-.017,.018,sunDep)
           *(1.-smoothstep(.11,.205,sunDep))*exp(-max(0.,uAlt)*190.);
  if(anti>0.){
    float el=asin(clamp(dot(U,D),-1.,1.)),offset=(el-.045-1.13*sunDep)/.076;
    color+=anti*exp(-offset*offset)*(1.-exp(-opt*.24))*vec3(.163,.048,.063);
  }
  float heightM=max(0.,uAlt*6371000.);
  float solarElev=dot(U,uSun), observerLimb=meridianHorizonCos(heightM);
  float rayMu=dot(D,U), rayAA=clamp(fwidth(rayMu)*.5,.00008,.002);
  float unblocked=smoothstep(observerLimb-rayAA,observerLimb+rayAA,rayMu);
  // Reddened multiple scattering is most visible along long, sun-facing paths.
  // Preserve the cold-air blue overhead instead of tinting every sunset pixel.
  float relativeSun=solarElev-observerLimb;
  float warmWindow=smoothstep(-.205,-.063,relativeSun)*(1.-smoothstep(.078,.275,relativeSun));
  // Both windows depend only on the observer and Sun. Outside their exact
  // zero support, keep every original term (no new epsilon or time-of-day).
  float afterglow=smoothstep(.025,.11,sunDep)*(1.-smoothstep(.13,.26,sunDep));
  float facing=0.;
  if(warmWindow!=0.||afterglow!=0.){
   facing=.24*pow(toward,1.6)+.76*pow(toward,4.6);
  }
  vec3 sunsetBody=vec3(0.);
  float lowAnglePath=0.;
  if(warmWindow!=0.){
   float beltDepth=(1.-exp(-opt*.21))*(1.-exp(-opt*.091));
   sunsetBody=vec3(.64,.180,.039)*beltDepth;
   lowAnglePath=(1.-exp(-aeroOpt*.53))*exp(-abs(rayMu-observerLimb)*5.2);
  }
  color+=warmWindow*facing*(sunsetBody+vec3(.43,.18,.048)*lowAnglePath);
  // A weaker, softer long-wave component after the direct disk is below
  // the horizon. No local lens flare or camera-aligned billboard is drawn.
  color+=afterglow*facing*airglow*vec3(.135,.039,.024);

  // Sky radiance dilutes point-source contrast on daylight/high twilight paths;
  // space away from the bright limb keeps stars even over the daylight hemisphere.
  float skyLum=dot(color,vec3(.2126,.7152,.0722));
  // Resolved stars disappear into a photopic sky; the old rational tail
  // left bright dots on a blue sky at 10 km. Gate by radiance of the ray,
  // not altitude/day: the black part of a sunlit orbital view stays starry.
  float starContrast=1.-smoothstep(.0015,.031,skyLum);
  float starVis=starContrast*starContrast*exp(-opt*.135)*unblocked/(1.+190.*skyLum);
  vec3 siderealRay=vec3(dot(D.xz,uStarSpin),D.y,dot(D.zx,vec2(uStarSpin.x,-uStarSpin.y)));
  float starPixel=.5*(length(dFdx(siderealRay))+length(dFdy(siderealRay)));
  vec3 starLight=vec3(0.);
  if(starVis>0.){
    float band=pow(max(0.,1.-abs(dot(siderealRay,normalize(vec3(.21,.82,-.53))))),20.);
    float galLon=atan(siderealRay.z,siderealRay.x);
    float starCloud=.44+.56*pow(.5+.5*sin(4.*galLon+.74*sin(7.*galLon)),1.4);
    float dustLane=smoothstep(.009,.092,abs(dot(siderealRay,normalize(vec3(.21,.82,-.53)))+.035*sin(3.*galLon)));
    vec3 points=starVis>.008?mStarField(siderealRay,starPixel):vec3(0.);
    starLight=starVis*(vec3(.0009,.0015,.0031)+vec3(.0085,.010,.014)*band*starCloud*mix(.24,1.,dustLane)+points*1.16);
    color+=starLight;
  }
  // One small analytic moon on the existing sky pass. The sun lights a sphere
  // (crescent direction is not painted on the screen); the same air attenuates
  // moonlight and the solar disc. No texture, shadow map, mesh or draw call.
  vec3 moonResidual=D-uMoon;
  float moonR=.00456, moonR2=dot(moonResidual,moonResidual)/(moonR*moonR);
  // Evaluate derivatives uniformly across pixel quads (no nonuniform texture or
  // derivative inside the disc branch). Keep supersampled limb below one pixel.
  float moonAA=clamp(.5*fwidth(moonR2),.015,.50);
  if(moonR2<1.51 && unblocked>.001){
    vec3 tangent=(D-dot(D,uMoon)*uMoon)/moonR;
    vec3 moonNormal=normalize(tangent-sqrt(max(.0001,1.-min(1.,moonR2)))*uMoon);
    float moonDisk=(1.-smoothstep(1.-moonAA,1.+moonAA,moonR2))*unblocked;
    float lunarLit=max(0.,dot(moonNormal,uSun));
    // Thin diffuse earthshine prevents a black cutout, not a second sunlight.
    vec3 me=normalize(abs(uMoon.y)<.98?cross(vec3(0.,1.,0.),uMoon):cross(vec3(1.,0.,0.),uMoon));
    vec2 mc=vec2(dot(tangent,me),dot(tangent,cross(uMoon,me)));
    // Subtle, synthetic lunar maria only become discernible when the disc is
    // resolved. Preserve the real apparent size and the solar terminator.
    vec2 a=(mc-vec2(.22,.22))*vec2(2.8,3.4),b=(mc-vec2(-.34,.14))*vec2(3.2,5.);
    float maria=.15*exp(-dot(a,a))+.105*exp(-dot(b,b));
    vec3 moonColor=vec3(.69,.73,.80)*(.011+1.05*lunarLit)*(1.-maria);
    color+=moonDisk*(trans*moonColor-starLight); // the unlit lunar limb also occults distant stars
  }
  // Earth-fixed auroral curtains and a much thinner, fainter orbital airglow.
  // Heavy weather/fog/medium and particulate transmittance are applied afterward.
  float dark=1.-smoothstep(-.23,-.04,solarElev);
  float orbital=smoothstep(.006,.020,max(0.,uAlt));
  if(unblocked>.001 && max(dark,orbital)>.001){
    float edge=mGlowPath(r,b);
    color+=unblocked*dark*trans*vec3(.0003,.0028,.0013)*smoothstep(.028,.11,edge);
    // The largest plausible change of subpoint to the emission band is generous
    // near the surface, so midlatitude travellers can see distant curtains.
    float latitudeReach=.32+sqrt(clamp(2.*max(0.,uAlt),0.,1.));
    if(abs(dot(U,vec3(.12,.978366,-.1684)))+latitudeReach>.755){
      color+=unblocked*max(dark,orbital)*trans*mAurora(U,D,r,b,uAuroraPhase);
    }
  }
  // Low sun: longer paths lose blue first. Preserve the cooler zenith
  // and the clear direct disc, which is added after this diffuse term.
  float belt=warmWindow*(1.-smoothstep(.03,.48,rayMu))*facing;
  color*=mix(vec3(1.),vec3(1.05,.64,.34),belt);
  color*=mix(vec3(1.),vec3(.68,.80,.96),smoothstep(.04,.57,rayMu)*lit*(1.-toward*toward));
  color=meridianLimb(color,heightM,rayMu,solarElev,mu);
  // Physical-looking compact disk and two restrained halo scales; avoid a
  // uniformly orange zenith during golden hour. Terrain still masks the disk.
  float sunR2=dot(D-uSun,D-uSun)/(.00465*.00465);
  float sunRadius=sqrt(max(0.,sunR2));
  float sunAA=clamp(.72*fwidth(sunRadius),.012,.80);
  float disk=1.-smoothstep(1.-sunAA,1.+sunAA,sunRadius);
  float glare=pow(toward,1050.)*(1.-exp(-opt*.30));
  // Warm the source near the local horizon, not every direction. Leave sun
  // and stars outside the atmosphere unchanged when viewing them from orbit.
  float visibleSun=meridianSolarVisibility(solarElev,heightM);
  float localAir=1.-smoothstep(7800.,16600.,heightM);
  float lowSun=meridianSolarWarmth(solarElev,heightM)*smoothstep(-.14,-.01,solarElev-observerLimb);
  vec3 solarTint=mix(vec3(1.),vec3(1.,.54,.24),lowSun);
  vec4 wx=clamp(uWeatherOptics,0.,1.);
  float blanket=smoothstep(.55,.98,wx.w);
  float filteredSun=(1.-.79*blanket)*(1.-.94*wx.x)*(1.-.98*wx.y);
  color+=(disk*unblocked*vec3(15.,13.,10.)+glare*visibleSun*vec3(1.16,.82,.53))*trans*filteredSun; // trans already reddens the disc
  // Air-scattered near-disc aureole and a compact optical shoulder.
  // Extinction along the ray is applied even at very low solar elevations.
  color+=filteredSun*trans*visibleSun*unblocked*vec3(1.14,.92,.70)*
     (.81*exp(-.088*sunR2)+.195*exp(-.006*sunR2)*(.46+.54*airglow));
  color+=vec3(.22,.137,.075)*pow(toward,42.)*airglow*(.18+.82*lit)*mix(.40,1.,filteredSun);
  // A broad aureole remains visible after the disc dips behind the limb.
  // It shares the sun direction, weather attenuation and air column.
  float aureole=airglow*warmWindow*pow(toward,11.)*filteredSun;
  color+=aureole*vec3(.47,.166,.052)*(.28+.72*unblocked);
  float forwardMist=1./(1.+max(0.,1.-mu)*395.);
  color+=solarTint*localAir*visibleSun*filteredSun*unblocked*forwardMist*(.19+1.34*lowSun);
  color*=mix(vec3(1.),vec3(.81,.89,1.04),localAir*(1.-horizonAir)*lit*(1.-toward));
  // Broad atmospheric veil and the deeper, scalar near-camera medium are
  // separate: a thick overcast beneath the observer does not erase the top sky.
  float elev=dot(D,U),localLit=smoothstep(-.125,.20,solarElev-observerLimb);
  float nearHorizon=exp(-7.*abs(elev));
  vec3 weatherAir=meridianWeatherAir(solarElev,heightM,mu,localLit);
  vec3 overcast=weatherAir*vec3(.91,.93,.95);
  overcast*=1.-.19*wx.z*(1.-.65*nearHorizon);
  overcast+=solarTint*vec3(.091,.064,.039)*lowSun*pow(toward,4.);
  float regional=max(uWeatherHaze*(.20+.60*airglow),blanket*(.35+.35*max(0.,elev)));
  color=mix(color,overcast,localAir*clamp(regional,0.,.89));
  vec3 medium=weatherAir;
  medium+=vec3(.072,.047,.018)*pow(toward,5.)*(1.-.7*wx.z)*localLit;
  float fogOcclusion=wx.x*(.75+.23*nearHorizon);
  float cloudOcclusion=wx.y*(.20+.78*wx.y);
  color=mix(color,medium,clamp(1.-(1.-fogOcclusion)*(1.-cloudOcclusion),0.,.99)*localAir);
  // Restrained shafts only in broken low cloud, below base, near a low sun.
  // Clear, overcast, overhead sun, vacuum, underwater, Low mode: zero cloud fetches.
  float shafts=uOptShaftGain*smoothstep(.08,.33,wx.w)*(1.-smoothstep(.66,.96,wx.w))
      *(1.-smoothstep(950.,1470.,heightM))*smoothstep(.027,.095,solarElev)*(1.-smoothstep(.36,.63,solarElev))
      *smoothstep(.54,.96,toward)*smoothstep(-.025,.04,elev)*(1.-smoothstep(.27,.55,elev))
      *(1.-wx.y)*(1.-wx.x);
  if(shafts>.0015){
    float clearBeam=scatteredSun(U,D,heightM,700.);
    // Standard samples one shadow footprint; High resolves a second distance.
    if(uOptShaftGain>.95)clearBeam=.42*clearBeam+.58*scatteredSun(U,D,heightM,1900.);
    // Multiple scattering precludes black rays; only modulate forward haze.
    color+=shafts*(clearBeam-.30)*vec3(.16,.115,.064)*(.40+.60*airglow);
  }
  gl_FragColor=vec4(color,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
export class RadiationDisplay{
  #scene;#radius;#solarDirection;#displaySun;#solarPacket=null;
  #columns=null;
  #surface=null;#probe=new GroundLight();#point=new T.Vector3();
  #ambient;#daylight;#sky=null;#stars=null;#cloudTile=null;#shadow=null;#terrain=null;#descriptor=null;#disposed=false;
  constructor(scene,sunDirection,radius=LIGHT_PLANET_RADIUS_M){
    if(!scene?.isScene||!sunDirection?.isVector3||![sunDirection.x,sunDirection.y,sunDirection.z].every(Number.isFinite)||!(sunDirection.lengthSq()>0)||radius!==LIGHT_PLANET_RADIUS_M)
      throw new TypeError('Radiation requires a finite planetary solar direction, native scene and radius');
    this.#scene=scene;this.#radius=radius;this.#solarDirection=sunDirection;this.#displaySun=sunDirection.clone().normalize();
    this.#ambient=new T.HemisphereLight(0xb7d7ff,0x5a5747,1.05);this.#daylight=new T.DirectionalLight(0xfff1db,2.35);
    this.#daylight.position.copy(sunDirection).multiplyScalar(10000);
    try{scene.add(this.#ambient);scene.add(this.#daylight,this.#daylight.target);}
    catch(error){try{this.dispose();}catch{}throw error;}
    this.Lighting=Object.freeze({update:(ef,look,solar,immersion)=>this.#lighting(ef,look,solar,immersion)});
    this.Shadows=Object.freeze({update:(ef,eye)=>{this.#requireReceivers();
      const u=this.#sky.material.uniforms;
      const count=u.uSkySamples.value=[8,6,4][ef.renderRequest?.workPlan?.graphics?.detail??0];
      u.uUseColumns.value=this.visible&&this.#columns.update(u.uAlt.value,u.uRadial.value.dot(this.#displaySun),count);
      return this.#shadow.update({enabled:ef.environmentEnabled,quality:ef.renderRequest?.workPlan?.graphics?.detail===2&&ef.renderRequest.workPlan.graphics.mode==='auto'?'adaptive':ef.quality==='standard'?'medium':ef.quality,cameraWorld:eye});}});
  }
  get displaySun(){return this.#displaySun;} get solarDirection(){return this.#solarDirection;}
  get ambient(){return this.#ambient;} get daylight(){return this.#daylight;}
  get sky(){return this.#sky;} get visible(){return !!this.#sky?.visible;}
  setVisible(on){this.#requireSky();this.#sky.visible=!!on;}
  get moonUniform(){return this.#sky?.material.uniforms.uMoon??null;}
  get radialUniform(){return this.#sky?.material.uniforms.uRadial??null;}
  get cloudShadow(){return this.#shadow;}
  get disposed(){return this.#disposed;}
  #live(){if(this.#disposed)throw Error('Radiation display retired');}
  #requireSky(){
    this.#live();if(!this.#sky)throw Error('Radiation sky is unattached');
    const u=this.#sky.material.uniforms;if(u.uOptCloud?.value!==this.#cloudTile||u.uStars?.value!==this.#stars||u.uDayColumns?.value!==this.#columns?.texture||u.uSun?.value!==this.#displaySun)
      throw Error('Radiation sky resource binding changed');
  }
  #requireReceivers(){this.#requireSky();if(!this.#terrain||!this.#shadow||!this.#descriptor?.isCurrent()||!this.#shadow.isCurrent())throw Error('Radiation receivers are unavailable or stale');}
  attachSky(cloudTile){
    this.#live();if(this.#sky||!cloudTile?.isTexture)throw Error('Radiation sky requires a single borrowed global cloud tile');
    let columns=null,stars=null,geometry=null,material=null,mesh=null;
    try{stars=starsTexture();
      columns=new DayColumns();
      const su={uDayColumns:{value:columns.texture},uUseColumns:{value:false},uSkySamples:{value:8},uRadial:{value:A(1,0,0)},uSun:{value:this.#displaySun},uMoon:{value:A(0,0,0)},uStarSpin:{value:new T.Vector2(1,0)},uAuroraPhase:{value:0},uAlt:{value:0},uWeatherHaze:{value:0},
        uWeatherOptics:{value:new T.Vector4(0,0,0,0)},uOptCloud:{value:cloudTile},
        wxAxis:{value:[A(0,0,0),A(0,0,0),A(0,0,0),A(0,0,0)]},wxPhase:{value:new T.Vector4()},wxHome:{value:A(0,0,0)},wxFwd:{value:A(0,0,0)},wxRight:{value:A(0,0,0)},wxCells:{value:[new T.Vector4(),new T.Vector4(),new T.Vector4()]},wxDrift:{value:new T.Vector2()},
        uCloudRegimePhase:{value:new T.Vector4()},uOptCloudTime:{value:0},uOptHumidity:{value:0},uOptShaftGain:{value:0},
        uRight:{value:A(1,0,0)},uUp:{value:A(0,1,0)},uForward:{value:A(0,0,-1)},uStars:{value:stars}};
      // Opaque-last sky at far depth: shade only samples whose depth is still the
      // clear value (1). Keep the atmospheric shader/resolution and the later
      // transparent queue unchanged; no extra prepass or depth texture.
      geometry=new T.PlaneGeometry(2,2);material=new T.ShaderMaterial({uniforms:su,vertexShader:quadVertex,fragmentShader:skyFragment,depthWrite:false,depthTest:true,depthFunc:T.EqualDepth});mesh=new T.Mesh(geometry,material);
      mesh.frustumCulled=false;mesh.renderOrder=100000;mesh.name='Analytic atmosphere and stars';this.#scene.add(mesh);

      this.#columns=columns;this.#stars=stars;this.#cloudTile=cloudTile;this.#sky=mesh;return mesh;
    }catch(error){
      // Detach and dispose only the resources successfully acquired here. The tile is borrowed.
      for(const retire of [()=>columns?.dispose(),()=>mesh?.removeFromParent(),()=>geometry?.dispose(),()=>material?.dispose(),()=>stars?.dispose()])try{retire();}catch{}
      throw error;
    }
  }
  attachReceivers(terrainMaterial,globalDescriptor,volumes,surface=null){
    this.#requireSky();
    if(this.#shadow||!terrainMaterial?.isShaderMaterial||globalDescriptor?.tile!==this.#cloudTile||
       globalDescriptor?.sunUniform?.value!==this.#displaySun||globalDescriptor?.moonUniform!==this.moonUniform||!globalDescriptor.isCurrent())
      throw Error('Radiation receiver snapshot mismatch or duplicate binding');
    const projector=bindTerrainCloudShadow(terrainMaterial,globalDescriptor,volumes);
    if(surface&&terrainMaterial.uniforms.uGroundReturn){
      this.#surface=surface;
      volumes.groundLobe=terrainMaterial.uniforms.uGroundLobe?.value;
      for(const cell of volumes.group.children)
        cell.material.uniforms.uGroundReturn=terrainMaterial.uniforms.uGroundReturn;
    }
    this.#terrain=terrainMaterial;this.#descriptor=globalDescriptor;this.#shadow=projector;
    return projector;
  }
  #celestialTime(worldSeconds,sunDir){
    const u=this.#sky.material.uniforms;
    lunarDirectionAtTime(u.uMoon.value,sunDir,worldSeconds);
    stellarFrameAtTime(u.uStarSpin.value,worldSeconds);
    u.uAuroraPhase.value=2*Math.PI*((worldSeconds%1300)/1300);
  }
  // Same synchronous authoritative origin as SolarCycle, not camera C.
  // The exact pre-camera light/celestial writes remain here, without authority mutation.
  prepareSolar(solar,origin){
    this.#requireReceivers();
    if(!origin?.isVector3||solar===this.#solarPacket||!isCurrentSolarPacket(solar,this.#solarDirection,origin))
      throw Error('Radiation requires the current SolarCycle packet and origin');
    this.#point.copy(origin);this.#ambient.position.copy(origin).normalize();
    if(solar.changed){
      this.#celestialTime(solar.simulationTimeS,this.#solarDirection);
      this.#daylight.position.copy(this.#solarDirection).multiplyScalar(10000);
    }
    this.#displaySun.copy(this.#solarDirection);
    this.#terrain.uniforms.uSun.value.copy(this.#solarDirection);this.#solarPacket=solar;
  }
  // Camera-relative optical projection. Does not write solar authority, terrain or global clouds.
  prepareView(camera,C){
    this.#requireSky();const su=this.#sky.material.uniforms,tan=Math.tan(camera.fov*rad*.5)/camera.zoom;
    su.uRadial.value.copy(C).normalize();su.uAlt.value=(C.length()-this.#radius)/this.#radius;
    su.uRight.value.copy(X).applyQuaternion(camera.quaternion).multiplyScalar(tan*camera.aspect);
    su.uUp.value.copy(Y).applyQuaternion(camera.quaternion).multiplyScalar(tan);
    su.uForward.value.set(0,0,-1).applyQuaternion(camera.quaternion);
  }
  #lighting(ef,look,solar,immersion){
    this.#requireReceivers();if(solar!==this.#solarPacket||!isCurrentSolarPacket(solar,this.#solarDirection))throw Error('Radiation lighting requires same current solar packet');
      // Publish exactly the native optical contract to the surface material.
      // Terrain retains ownership of the material and drawing.
      this.#terrain.uniforms.uNightMoon?.value.copy(this.moonUniform.value);
      this.#terrain.uniforms.uWeatherHaze.value=look.haze;
      this.#terrain.uniforms.uWeatherVisibility.value=look.visibility;
      const {sunDot,horizon,radial,direct,localWeatherFade}=solar;
      const ambientDay=T.MathUtils.smoothstep(sunDot,horizon-.15,horizon+.14);
      const visualCover=Math.max(0,Math.min(1,look.cloudiness||0))*localWeatherFade;
      const solarHaze=.42*visualCover+.16*look.haze;
      writeSolarTransmission(this.#daylight.color,sunDot,radial-this.#radius,this.#radius);
      this.#daylight.intensity=2.46*direct*(1.-solarHaze);
      // Shift the direct key gently towards warm white in the lower air.
      const tint=localWeatherFade*(1.-visualCover*.6);
      this.#daylight.color.r*=1.+.054*tint;
      this.#daylight.color.b*=1.-.033*tint;
      const overcastFill=visualCover*ambientDay;
      this.#ambient.color.setRGB(.12+.27*ambientDay+.19*overcastFill,.22+.30*ambientDay+.15*overcastFill,.47+.40*ambientDay+.045*overcastFill);
      this.#ambient.groundColor.setRGB(.030+.060*ambientDay,.038+.053*ambientDay,.057+.047*ambientDay);
      this.#ambient.intensity=.30+(.51+.28*visualCover)*ambientDay;
      if(direct===0){
        const moon=this.moonUniform.value;
        const strength=T.MathUtils.smoothstep(moon.dot(this.#ambient.position),.0,.2)
                      *(.5-.5*moon.dot(this.#solarDirection))*(1.-solarHaze);
        this.#daylight.position.copy(moon).multiplyScalar(10000);
        this.#daylight.color.setRGB(.38,.57,.95);
        this.#daylight.intensity=.58*strength;
      }else this.#daylight.position.copy(this.#solarDirection).multiplyScalar(10000);
      this.#daylight.intensity*=1-.72*Math.min(1,Math.max(0,immersion||0));
      if(this.#surface)this.#probe.apply(this.#surface.active,this.#point,this.#solarDirection,
        radial-this.#radius,ambientDay,this.#ambient,this.#daylight,this.#terrain.uniforms.uGroundReturn.value,
        this.#terrain.uniforms.uGroundLobe?.value,this.#surface.horizon);

  }
  dispose(){
    if(this.#disposed)return;this.#disposed=true;const shadow=this.#shadow,sky=this.#sky,stars=this.#stars,columns=this.#columns;this.#columns=null;
    this.#surface=null;this.#shadow=null;this.#terrain=null;this.#descriptor=null;this.#sky=null;this.#stars=null;this.#cloudTile=null;this.#solarPacket=null;
    // Called before weather and global tile retirement; shadow only releases its bindings.
    // All cleanups are attempted once, even when an external dispose callback throws.
    let fault=null;
    for(const retire of [()=>columns?.dispose(),()=>shadow?.dispose(),()=>sky?.removeFromParent(),()=>sky?.geometry?.dispose(),()=>sky?.material?.dispose(),()=>stars?.dispose(),
      ()=>this.#ambient?.removeFromParent(),()=>this.#daylight?.removeFromParent(),()=>this.#daylight?.target?.removeFromParent(),()=>this.#ambient?.dispose?.(),()=>this.#daylight?.dispose?.()]){
      try{retire();}catch(error){fault??=error;}
    }
    if(fault)throw fault;
  }
}
