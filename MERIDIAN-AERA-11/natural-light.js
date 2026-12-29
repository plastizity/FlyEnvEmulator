// Planetary occultation, not a terrain/local mountain shadow map or ephemeris.
// h is receiver altitude above the ocean datum (metres), not AGL or camera height.
// One finite-solar-disc gate is shared by daylight, terrain, ocean and cloud light.
export const LIGHT_PLANET_RADIUS_M=6371000;
export const SUN_RADIUS_SIN=.00465; // nominal terrestrial angular solar semidiameter
const smooth=(x)=>{const k=Math.min(1,Math.max(0,x));return k*k*(3-2*k);};
export function planetHorizonCos(hMSL,radiusM=LIGHT_PLANET_RADIUS_M){
 if(!Number.isFinite(hMSL)||!(radiusM>0&&Number.isFinite(radiusM)))return NaN;
 const h=Math.max(0,hMSL),ratio=h/(radiusM+h);
 // -sqrt(1 - (R/(R+h))^2), rearranged to retain sub-metre altitude in float.
 return h===0?0:-Math.sqrt(ratio*(2-ratio));
}
export function solarDiskVisibility(sunDot,hMSL,radiusM=LIGHT_PLANET_RADIUS_M){
 const horizon=planetHorizonCos(hMSL,radiusM);
 const width=SUN_RADIUS_SIN*Math.sqrt(Math.max(1e-6,1-horizon*horizon));
 return smooth(.5+.5*(sunDot-horizon)/width);
}
// Crude optical air mass on the actual solar-ray tangent: at altitude a Sun
// below the local horizontal can still graze dense atmosphere. Scale height 8 km.
export function solarWarmth(sunDot,hMSL,radiusM=LIGHT_PLANET_RADIUS_M){
 const c=Math.max(-1,Math.min(1,sunDot)),h=Math.max(0,hMSL),d=Math.min(0,c);
 const tangent=h-(radiusM+h)*d*d/(1+Math.sqrt(Math.max(0,1-d*d)));
 return Math.exp(-Math.max(0,tangent)/8000)*(1-smooth((c-.025)/.415));
}
// Same finite solar disc and air columns as the sky, applied in *linear*
// RGB. Effective optical depths, not calibrated spectral irradiance.
function sunColumn(z,mu,tan,H,k){
 const a=Math.abs(mu),out=Math.exp(-z/H)/(a+Math.exp(-25*a)/k);
 return mu>=0?out:Math.max(out,2*k*Math.exp(-Math.max(0,tan)/H)-out);
}
export function writeSolarTransmission(out,mu,z,r=LIGHT_PLANET_RADIUS_M){
 z=Math.max(0,z);mu=Math.min(1,Math.max(-1,mu));const d=Math.min(0,mu);
 const tangent=z-(r+z)*d*d/(1+Math.sqrt(Math.max(0,1-d*d)));
 const ray=sunColumn(z,mu,tangent,8200,35),aer=sunColumn(z,mu,tangent,1640,78);
 const channel=(x,y)=>Math.exp(-Math.min(45,x*ray+y*aer));
 return out.setRGB(channel(.065,.027),channel(.147,.029),channel(.306,.032));
}
export const PLANET_LIGHT_GLSL=`
 float meridianHorizonCos(float hMSL){
   float h=max(0.,hMSL), q=h/(6371000.+h);
   return -sqrt(max(0.,q*(2.-q)));
 }
 float meridianSolarWarmth(float sunDot,float hMSL){
   float warmthWeight=1.-smoothstep(.025,.44,sunDot);
   if(warmthWeight==0.)return 0.;
   float h=max(0.,hMSL),d=clamp(sunDot,-1.,0.);
   float tangent=h-(6371000.+h)*d*d/(1.+sqrt(max(0.,1.-d*d)));
   return exp(-max(0.,tangent)/8000.)*warmthWeight;
 }

 // Shared tangent radiance. Near the limb, the two rays on either side
 // of the last terrain pixel should traverse the same long column of air.
 // Work in observer angles so a rolled horizon keeps the same gradient.
 vec3 meridianLimb(vec3 col,float eye,float rayUp,float sunUp,float raySun){
   float amount=1.-smoothstep(84000.,185000.,eye);
   if(amount<.001)return col;
   float edge=meridianHorizonCos(eye),offset=abs(rayUp-edge);
   amount*=1.-smoothstep(.0006,mix(.043,.022,smoothstep(1000.,12000.,eye)),offset);
   if(amount<.001)return col;
   float sun=clamp(sunUp-edge*raySun,-1.,1.);
   float facing=smoothstep(-.29,.96,raySun);
   float day=smoothstep(-.11,.115,sun);
   vec3 clear=mix(vec3(.28,.455,.681),vec3(.64,.718,.804),facing);
   float dusk=1.-smoothstep(.01,.24,abs(sun));
   vec3 edgeLight=mix(clear,mix(vec3(.215,.268,.461),vec3(.98,.438,.196),facing),dusk);
   vec3 air=mix(vec3(.007,.016,.049),edgeLight,day);
   float toward=max(0.,raySun);
   vec3 marine=mix(vec3(.32,.46,.61),vec3(.74,.81,.84),toward*toward);
   vec3 gold=mix(vec3(.32,.33,.47),vec3(1.35,.54,.196),toward*toward);
   vec3 lower=mix(vec3(.009,.017,.038),mix(marine,gold,dusk),day);
   return mix(col,mix(lower,air,smoothstep(4000.,14800.,eye)),amount);
 }
 float meridianBankFade(float eye,float slant){
   float fade=smoothstep(4800.,12500.,eye)*(1.-smoothstep(94000.,184000.,eye));
   return mix(1.,smoothstep(.005,.076,abs(slant)),fade);
 }
 // Broad atmospheric veil, used by both landscape and the sky boundary.
 // A neutral, viewer-centred grey fog at low Sun would undo the direction
 // of the lighting. Keep exposed solar and shaded antisolar air distinct.
 vec3 meridianWeatherAir(float mu,float h,float raySun,float day){
   float daylight=mu-meridianHorizonCos(h);
   float grazing=meridianSolarWarmth(mu,h)*smoothstep(-.14,.10,daylight);
   float forward=pow(max(0.,raySun),3.);
   vec3 cold=vec3(.290,.347,.462),lit=mix(cold,vec3(.667,.428,.288),forward);
   vec3 air=mix(vec3(.345,.460,.578),lit,.86*grazing);
   return mix(vec3(.012,.020,.035),air,day);
 }

 // V28 finite-segment clear-air perspective. All receivers use the same
 // coefficients. These are visual clear-atmosphere approximations, not weather.
 // Integral of an exponential vertical profile for a linear height segment.
 // Symmetric endpoint form avoids overflow on rays descending from orbit.
 vec2 meridianMeanDensity(float a,float b){
   const vec2 invH=vec2(1./8200.,1./1750.);
   vec2 x=abs(a-b)*invH;
   vec2 factor=mix(vec2(1.)-.5*x+x*x/6.,
                   (vec2(1.)-exp(-x))/max(x,vec2(.0001)),step(vec2(.012),x));
   return exp(-min(a,b)*invH)*factor;
 }
 // Estimate actual sag of the spherical sightline, not a flat-plane range.
 // Integrate two height segments instead of attenuating everything according
 // to camera height (which erases distinctions between water and high ridges).
 vec2 meridianAirColumn(float lengthM,float eyeHeight,float hitHeight){
   float d=clamp(lengthM,0.,25000000.);
   float a=clamp(eyeHeight,0.,30000000.),b=clamp(hitHeight,0.,30000000.);
   float mid=.5*(a+b),horiz2=max(0.,d*d-(a-b)*(a-b)),rr=6371000.+mid;
   float midH=max(0.,mid-.25*horiz2/(rr+sqrt(max(0.,rr*rr-.25*horiz2))));
   return .5*d*(meridianMeanDensity(a,midH)+meridianMeanDensity(midH,b));
 }
 // Affine radiance transfer can be evaluated once per terrain vertex.
 // Cloud rays and orbital views use the same coefficients per fragment.
 void meridianAirFactors(float distanceM,float eyeHeight,float hitHeight,float sunCos,float raySun,
                         out vec3 transmit,out vec3 added){
   vec2 column=meridianAirColumn(distanceM,eyeHeight,hitHeight);
   // Effective clear molecular and near-surface aerosol coefficients per metre.
   vec3 tauR=column.x*vec3(.0000058,.0000090,.0000146),tauM=column.y*vec3(.0000059,.0000050,.0000041);
   // A shallow maritime boundary layer. The cube of the mean aerosol
   // density concentrates haze near the surface without a third ray integral.
   // Long, steep paths out of the atmosphere spend little time in this layer.
   float density=column.y/max(1.,distanceM);
   float lowColumn=column.y*density*density;
   float lowland=density*density*density;
   tauM+=lowColumn*lowland*vec3(.000110,.000121,.000136);
   tauM+=lowColumn*vec3(.000055,.000062,.000073);
   vec3 tau=tauR+tauM;transmit=exp(-min(tau,vec3(28.)));
   float lower=min(max(0.,eyeHeight),max(0.,hitHeight)),lit=smoothstep(-.135,.17,sunCos-meridianHorizonCos(lower));
   float mu=clamp(raySun,-1.,1.),toward=max(0.,mu),forward=toward*toward*toward*toward;
   // Use the same two view columns for in-scatter as for extinction. Low, dense
   // air has a forward aerosol component; elevated mountain paths stay cooler.
   float grazing=meridianSolarWarmth(sunCos,lower+min(3900.,.23*abs(eyeHeight-hitHeight)))*smoothstep(-.19,-.055,sunCos);
   vec3 ray=mix(vec3(.009,.017,.046),vec3(.189,.354,.612)*(.81+.32*mu*mu),lit);
   vec3 mie=mix(vec3(.006,.012,.029),mix(vec3(.255,.357,.497),vec3(.84,.743,.601),forward),lit);
   ray=mix(ray,vec3(.637,.349,.256)*lit,.64*grazing*forward);
   mie=mix(mie,vec3(.95,.339,.1)*lit,.94*grazing*mix(.03,1.,toward*toward));
   // Forward haze separates receding ridges. At very low Sun a line
   // of sight into the shadow stays cooler than the illuminated layer.
   float forwardHaze=forward*forward/(1.22-.92*toward);
   mie+=mix(vec3(.265,.235,.192),vec3(.34,.126,.039),grazing)*forwardHaze*lit;
   ray*=mix(vec3(1.),vec3(.70,.81,1.12),grazing*(1.-forward)*.66);
   vec3 inscatter=(tauR*ray+tauM*mie)/max(tau,vec3(.000001));
   added=inscatter*(vec3(1.)-transmit);
 }
 vec3 meridianAerialPath(vec3 surface,float distanceM,float eyeHeight,float hitHeight,float sunCos,float raySun){
   vec3 transmit,added;
   meridianAirFactors(distanceM,eyeHeight,hitHeight,sunCos,raySun,transmit,added);
   return surface*transmit+added;
 }
 // Cosine to the radial up, not the surface normal: Lambert shading is separate.
 float meridianSolarVisibility(float sunDot,float hMSL){
   float limb=meridianHorizonCos(hMSL);
   float w=.00465*sqrt(max(.000001,1.-limb*limb));
   return smoothstep(limb-w,limb+w,sunDot);
 }
const vec3 mRayBeta=vec3(.065,.147,.306),mMieBeta=vec3(.027,.029,.032);
// Slant column toward the Sun in scale heights. Above the horizon this transitions
// from secant zenith distance to a finite grazing column; below it we subtract the
// outward column from the whole tangent chord. Earth occultation is a separate gate.
float mSlant(float z,float mu,float tangent,float H,float tangentColumn){
  float k=max(0.,abs(mu));
  float outward=exp(-z/H)/(k+exp(-25.*k)/tangentColumn);
  return mu>=0.?outward:max(outward,2.*tangentColumn*exp(-max(0.,tangent)/H)-outward);
}
vec3 meridianSolarTransmission(float z,float mu){
  float d=min(mu,0.),tangent=z-(6371000.+z)*d*d/(1.+sqrt(max(0.,1.-d*d)));
  float ray=mSlant(z,mu,tangent,8200.,35.);
  float mie=mSlant(z,mu,tangent,1640.,78.);
  return exp(-min(vec3(45.),mRayBeta*ray+mMieBeta*mie));
}
vec3 meridianSolarBeam(float z,float mu){
 return meridianSolarVisibility(mu,z)*meridianSolarTransmission(z,mu);
}
// Receiver surfaces only: no atmospheric sky sampling or raw transmission changes.
vec3 meridianSurfaceSolarBeam(float z,float mu){
 float v=meridianSolarVisibility(mu,z);
 if(v==0.)return vec3(0.);
 return v*meridianSolarTransmission(z,mu);
}

`;
// Shared, lowland mist on the two surface vertex paths. The wetness and
// wind response come from the active weather sample. Detail is a fixed
// world field so the pockets don't turn with the camera. It is deliberately
// thin in dry air and suppressed in heavy overcast (weather has its own fog).
export const LOW_MIST_GLSL=`
 uniform sampler2D uDetail;
 uniform float uMist;
 vec4 meridianMist(vec3 radial,float d,float eye,float bed,float above,float sun,float toward){
   float local=uMist*(1.-smoothstep(320.,1200.,eye))*
     smoothstep(1.,36.,bed)*(1.-smoothstep(490.,1050.,bed))*smoothstep(-.105,.085,sun);
   if(local<.001)return vec4(0.);
   vec2 uv=vec2(dot(radial,vec3(1271.,-859.,518.)),dot(radial,vec3(-306.,961.,1330.)));
   float bank=smoothstep(.31,.69,textureLod(uDetail,uv,1.).r);
   float golden=1.-smoothstep(.075,.47,sun);
   float density=(.17+1.05*golden)*(.32+.94*bank)*exp(-above/95.);
   float opacity=local*(1.-exp(-min(d,6000.)*.00087*density));
   float forward=clamp(.5+.5*toward,0.,1.);
   vec3 tint=mix(vec3(.205,.305,.45),vec3(.62,.72,.8),forward*forward);
   tint=mix(tint,vec3(1.13,.52,.211),golden*forward*forward);
   return vec4(tint,opacity);
 }`;
// A reproducible synthetic lunar month. Existing solar motion defines the daily
// rotation; elongation adds the relative lunar phase (initial waxing gibbous).
// Returns an ECEF unit DIRECTION; no real date, GPS or observatory is implied.
export const GAME_LUNATION_SECONDS=29.53059*86400;
export function lunarDirectionAtTime(out,sunUnit,worldSeconds){
 const {x,y,z}=sunUnit, e=Math.hypot(x,z),ex=e>1e-6?-z/e:1,ez=e>1e-6?x/e:0;
 const nx=y*ez,ny=z*ex-x*ez,nz=-y*ex;
 const p=2.43+2*Math.PI*((worldSeconds%GAME_LUNATION_SECONDS)/GAME_LUNATION_SECONDS);
 const a=Math.cos(p),b=Math.sin(p),c=Math.cos(.089),s=Math.sin(.089);
 return out.set(a*x+b*(c*ex+s*nx),a*y+b*s*ny,a*z+b*(c*ez+s*nz)).normalize();
}
export const GAME_SIDEREAL_SECONDS=86164.09;
export function stellarFrameAtTime(out,worldSeconds){
 const a=2*Math.PI*((worldSeconds%GAME_SIDEREAL_SECONDS)/GAME_SIDEREAL_SECONDS);
 return out.set(Math.cos(a),Math.sin(a));
}

// Sky-only shader library. The game sun and finite-planet shadow are authoritative.
// RGB coefficients are effective scale-height optical depths (linear display radiance),
// not a measured atmosphere. No lookup texture, camera-relative sprites or external data.
export const NATURAL_SKY_GLSL=`
vec3 mIncident(float z,float mu){return meridianSolarBeam(z,mu);}
// Sparse synthetic star catalogue in a 3x2 cube grid (128 bins/face). Use
// packed positions, NOT a stretched colour picture: resolve stars at physical
// directions and approximately one display pixel under every latitude/zoom.
vec2 mStarUV(vec3 d,out int face){
 vec3 a=abs(d);vec2 q;
 if(a.x>=a.y&&a.x>=a.z){face=d.x>0.?0:1;q=d.yz/a.x;}
 else if(a.y>=a.z){face=d.y>0.?2:3;q=d.xz/a.y;}
 else{face=d.z>0.?4:5;q=d.xy/a.z;}
 return clamp(q*.5+.5,0.,.999999)*128.;
}
vec3 mFaceRay(int face,vec2 xy){
 vec2 q=xy*(2./128.)-1.;
 if(face<2)return vec3(face==0?1.:-1.,q);
 if(face<4)return vec3(q.x,face==2?1.:-1.,q.y);
 return vec3(q,face==4?1.:-1.);
}
vec3 mStarField(vec3 d,float pixel){
 int face;vec2 uv=mStarUV(d,face),cell=floor(uv),f=fract(uv);
 float radius=clamp(pixel*128.*2.8,.06,1.);
 vec3 lum=vec3(0.);
 for(int j=-1;j<=1;j++){
  if((j<0&&f.y>radius)||(j>0&&1.-f.y>radius))continue;
  for(int i=-1;i<=1;i++){
   if((i<0&&f.x>radius)||(i>0&&1.-f.x>radius))continue;
   int other=face;vec2 cc=cell+vec2(float(i),float(j));
   if(any(lessThan(cc,vec2(0.)))||any(greaterThanEqual(cc,vec2(128.)))){
    cc=floor(mStarUV(mFaceRay(face,cc+.5),other));
   }
   vec2 tile=vec2(mod(float(other),3.),floor(float(other)/3.));
   vec4 entry=texture2D(uStars,(tile+(cc+.5)/128.)/vec2(3.,2.));
   if(entry.b>.001){
    vec3 star=normalize(mFaceRay(other,cc+entry.rg)),diff=star-d;
    float sigma=max(.000037,pixel*(.40+.14*entry.b));
    float shape=exp(-dot(diff,diff)/(2.*sigma*sigma));
    vec3 tint=mix(vec3(1.,.77,.61),vec3(.81,.89,1.),smoothstep(.05,.40,entry.a));
    // max (not sum) also prevents double brightness at cube-face corner bins.
    lum=max(lum,tint*entry.b*shape);
   }
  }
 }
 return lum;
}
// Two radii plus forward/backward roots locate a real spherical emission band.
// Caller only samples rays unobstructed by the planet and only on the dark side.
vec2 mShellRoots(float r,float b,float radius){
  float disc=b*b+(radius-r)*(radius+r);
  if(disc<=0.)return vec2(1.e3,-1.e3);
  float k=sqrt(disc);return vec2(-b-k,-b+k);
}
// Faint edge-on airglow at 84–99 km, not the polar aurora. An optically thin path
// through a shell is its outer chord minus its inner chord, including orbital views.
float mGlowPath(float r,float b){
  vec2 o=mShellRoots(r,b,1.01554),i=mShellRoots(r,b,1.01318);
  float outer=max(0.,max(0.,o.y)-max(0.,o.x)),inner=max(0.,max(0.,i.y)-max(0.,i.x));
  return max(0.,outer-inner);
}
vec3 mAuroraAt(vec3 q,vec3 chord,float t){
  float z=(length(q)-1.)*6371.,green=smoothstep(97.,109.,z)*exp(-max(0.,z-113.)/32.),dz=(z-213.)/63.,red=exp(-dz*dz);
  vec3 n=normalize(q);
  // Synthetic magnetic coordinates, deliberately not a contemporary geomagnetic model.
  const vec3 pole=vec3(.1200,.978366,-.1684);
  float m=clamp(dot(n,pole),-.99999,.99999);
  float lat=asin(abs(m)),sgn=m<0.?-1.:1.;if(lat<.92||lat>1.41)return vec3(0.);
  vec3 X=normalize(vec3(pole.z,0.,-pole.x)),Y=cross(pole,X);
  float a=atan(dot(n,Y),dot(n,X))*sgn;
  // World-longitude folds. All harmonics wrap at longitude/clock seams. Consistent
  // between two observers looking at the same ECEF region; not an overlay on the sky.
  float fold=.036*sin(3.*a+.6*sin(5.*a-t))+.017*sin(7.*a+t)+.010*sin(13.*a-2.*t);
  float center=1.182+fold+.0064*sin(23.*a+.87*sin(11.*a-t))+.0027*sin(47.*a+2.*t)+.004*sin(t)+.023*sgn;
  float dy=lat-center+.000044*(z-120.);
  // Analytically widen each curtain by the angular footprint of the integration
  // step and conserve its area. Thin layers then do not form horizontal steps
  // on oblique/tangent sightlines.
  vec3 dn=(chord-n*dot(chord,n))/length(q);
  float dl=sgn*dot(dn,pole)/max(.15,sqrt(max(0.,1.-m*m)));
  float x=dot(n,X),y=dot(n,Y);
  float da=sgn*(x*dot(dn,Y)-y*dot(dn,X))/max(.009,x*x+y*y);
  float slope=.036*cos(3.*a+.6*sin(5.*a-t))*(3.+3.*cos(5.*a-t))
    +.119*cos(7.*a+t)+.13*cos(13.*a-2.*t)
    +.0064*cos(23.*a+.87*sin(11.*a-t))*(23.+9.57*cos(11.*a-t))+.1269*cos(47.*a+2.*t);
  float span=abs(dl-slope*da+.2803*dot(n,chord));
  vec4 scale=vec4(.019,.0048,.0019,.0032),wd=sqrt(scale*scale+span*span*.166667);
  vec4 dd=(vec4(dy)-vec4(0.,0.,0.,.012))/wd;
  float ridge=dot(vec4(.16,.84,1.03,.46)*scale/wd,exp(-dd*dd));
  float sector=.25+.75*smoothstep(-.72,.56,sin(2.*a-t)*.64+sin(5.*a+2.*t)*.36);
  float filaments=.46+.54*pow(.5+.5*cos(53.*a+4.*sin(13.*a+t)+2.*sin(19.*a-3.*t)),2.);
  float granular=.68+.16*sin(168.*a+7.*sin(11.*a-t))+.16*sin(337.*a+5.*sin(25.*a+2.*t));
  float night=1.-smoothstep(-.23,-.035,dot(n,uSun));
  return ridge*sector*filaments*granular*night*(vec3(.009,.323,.134)*green+vec3(.046,.005,.016)*red);
}
vec3 mAurora(vec3 U,vec3 D,float r,float b,float timePhase){
  vec2 outer=mShellRoots(r,b,1.04395),inner=mShellRoots(r,b,1.01475);
  float first=max(0.,outer.x),last=outer.y;
  if(last<=first)return vec3(0.);
  // Rays from orbit may cross both faces of a thin hollow shell. Integrating
  // the empty centre would produce large steps and alias the limb.
  vec3 col=vec3(0.);
  for(int seg=0;seg<2;seg++){
    float lo=first,hi=last;
    if(inner.y>first && inner.x<last && inner.y>inner.x){
      if(seg==0)hi=clamp(inner.x,first,last);else lo=clamp(inner.y,first,last);
    }else if(seg==1)break;
    float stepLen=(hi-lo)/12.;if(stepLen<.0000001)continue;
    for(int i=0;i<12;i++){
      float distance=lo+(float(i)+.5)*stepLen;
      col+=mAuroraAt(r*U+D*distance,D*stepLen,timePhase)*stepLen;
    }
  }
  // Scale-height unit and modest saturation for the long tangent chord.
  return min(vec3(.8),col/.0115);
}
`;
