// Transport the short wave trains from the camera-relative surface
// to the reef anchor. Coordinates here are doubles. Delay phase wrapping
// until after subtracting the origin to avoid shimmer on patch snaps.
export function causticTrain(out,frame,band,gain,ex,ez,east,south,offset){
 const k=frame.kX[band],l=frame.kZ[band],tau=2*Math.PI;
 const phase=frame.phase[band]-k*offset.dot(ex)-l*offset.dot(ez);
 return out.set(k*ex.dot(east)+l*ez.dot(east),k*ex.dot(south)+l*ez.dot(south),
                phase%tau,frame.amplitude[band]*gain);
}

// Ellipsoidal lobes describing the shafts in front of the two lenses.
// Their separation is perpendicular to the aim, including while rolled.
export function prepareLampPath(u,scratch){
 const path=u.uLampPath.value,dist=u.uLampLength2.value;
 const arm=u.uLampArm.value,aim=u.uAim.value;
 const q=scratch.copy(u.uLamp.value).sub(u.uObserver.value);
 const range2=q.lengthSq();
 if(arm.lengthSq()<.01||range2>=1600){path.w=0;return;}
 const t=Math.max(0,(range2-484)/1116);
 q.addScaledVector(aim,-.76*q.dot(aim));
 path.set(q.x,q.y,q.z,(1-.49*u.uDay.value)*(1-t*t*(3-2*t)));
 const near=q.addScaledVector(aim,.35).lengthSq()+arm.lengthSq(),d=2*q.dot(arm);
 const far=q.addScaledVector(aim,.95).lengthSq()+arm.lengthSq();
 dist.set(near-d,near+d,far-d,far+d);
}

// Inside the water the whole optically visible volume is local. Let the
// depth unit reject hidden fragments before evaluating a coral or sand
// material. Every submerged participant has to use the same convention.
// Only the vessel crosses between media. The renderer selects its fog
// program when entering the water, so the surface keeps its log depth.
const depthMaterials=new WeakSet();
export function localWaterDepth(root,vessel=false){
 const normal='#undef USE_LOGDEPTHBUF\n#undef USE_LOGDEPTHBUF_EXT\n';
 const prefix=vessel?'#ifdef FOG_EXP2\n'+normal+'#endif\n':normal+'#define LOCAL_WATER_DEPTH\n';
 root.traverse(o=>{
  const mat=o.material;
  if(!mat||depthMaterials.has(mat))return;
  const prior=mat.onBeforeCompile,key=mat.customProgramCacheKey();
  mat.onBeforeCompile=function(shader,renderer){
   prior.call(this,shader,renderer);
   shader.vertexShader=prefix+shader.vertexShader;
   shader.fragmentShader=prefix+shader.fragmentShader;
  };
  mat.customProgramCacheKey=()=>key+(vessel?'|immersion':'|local-depth');
  mat.needsUpdate=true;depthMaterials.add(mat);
 });
}

export const causticGLSL=`
uniform vec4 uCausticA,uCausticB;
vec2 waveColumn(vec2 st){
 return vec2(dot(uCausticA.xy,st)+uCausticA.z,dot(uCausticB.xy,st)+uCausticB.z);
}
// Crossed waves refract down the solar direction. Filter each fold by
// its footprint before combining it with the adjacent bright envelope.
float seaFocus(vec2 st,float clock,float depth){
 // First-order Snell deflection from the two short-wave gradients.
 // Limit focal distance as extinction washes out small bright folds.
 vec2 phase=waveColumn(st);
 vec2 amp=vec2(uCausticA.w,uCausticB.w);
 vec2 slope=amp*cos(phase);
 vec2 drift=uCausticA.xy*slope.x+uCausticB.xy*slope.y;
 vec2 p=(st-.269*min(32.,depth)*drift)*1.42;
 float t=clock*.68;
 vec2 ray=p+.77*sin(p.yx*1.27+vec2(t,-t))+.32*sin(p*2.31+.57*t);
 vec2 q=sin(ray*1.57+.62*sin(ray.yx*1.83-.86*t));
 float band=dot(q,vec2(.54,.46));
 float fw=fwidth(band);
 float bright=exp2(-abs(band)*11.)+.38*exp2(-abs(q.x-q.y)*9.);
 float concentration=dot(amp*sin(phase),vec2(dot(uCausticA.xy,uCausticA.xy),dot(uCausticB.xy,uCausticB.xy)));
 return bright*clamp(1.+.37*min(31.,depth)*concentration,.55,1.53)*(1.-smoothstep(.13,.92,fw));
}
`;

export const waterLightGLSL=`
uniform float uEstuaryExtinction;
uniform vec3 uMedium,uRefract,uLamp,uAim,uLampArm,uVessel,uObserver;
uniform vec2 uPatch,uHullShadow;
uniform float uTime,uDay;
uniform vec4 uSeaLight,uSeaShade,uReefAxes;
uniform vec4 uPanelCover,uPanelViewport,uColumn;
// Reject only complete 2x2 derivative quads behind opaque camera-space
// metal. Near geometry and glass remain visible at every render scale.
bool belowPanel(){
 #ifdef LOCAL_WATER_DEPTH
 // Opaque metal is already in the depth buffer before this group.
 return false;
 #else
 if(uPanelCover.x<=0.||gl_FragCoord.w>=.5)return false;
 vec2 q=(uPanelViewport.xy-floor(gl_FragCoord.xy*.5)*2.-1.)*uPanelViewport.zw;
 if(abs(q.x)<uPanelCover.x&&q.y<uPanelCover.y&&q.y>uPanelCover.z+uPanelCover.w*q.x*q.x)return true;
 // The submarine's flange is an annulus. Both the hole and the outside
 // of the flange are open in the mask, including at very wide fields.
 if(uColumn.w<.5)return false;
 vec2 p=abs(q+vec2(0.,.018)),pad=uPanelViewport.zw*6.;
 vec2 inner=max(vec2(0.),p-pad)/vec2(.851,.666);
 vec2 outer=(p+pad)/vec2(1.846,1.435);
 return dot(inner,inner)>1.&&dot(outer,outer)<1.;
 #endif
}
`+causticGLSL+`
// The two parallel beams have the same axial projection. Their radius
// and incidence differ only in the sign of the sideways offset.
float twinSpots(vec3 beam,vec3 n){
 float core=dot(beam,beam)+dot(uLampArm,uLampArm);
 vec2 r2=max(vec2(.01),core+vec2(-2.,2.)*dot(beam,uLampArm));
 float aim=dot(beam,uAim);
 if(aim<=0.||aim*aim<=.5929*min(r2.x,r2.y))return 0.;
 vec2 inv=inversesqrt(r2),spot=aim*inv;
 vec2 incidence=max(vec2(0.),(vec2(-dot(n,beam))+vec2(1.,-1.)*dot(n,uLampArm))*inv);
 vec2 beams=(.32*smoothstep(vec2(.77),vec2(.96),spot)+smoothstep(vec2(.922),vec2(.994),spot))*
  (.12+incidence)*(1.-smoothstep(vec2(144.),vec2(625.),r2))/(1.+.022*r2);
 if(uEstuaryExtinction>0.)beams*=exp(-uEstuaryExtinction*(r2*inv));
 return beams.x+beams.y;
}
vec3 waterLighting(vec3 p,vec2 st,vec3 n,vec3 pigment,float exposure,float skyPath){
 float depth=max(0.,-p.y-dot(st,st)/12742000.);
 vec4 trans=exp(-depth*vec4(vec3(.043,.016,.010)+uEstuaryExtinction,.017));
 vec3 sun=trans.rgb;
 // The sun is attenuated along its cloud and water path. Hemispherical
 // skylight still reaches vertical faces, even directly under the sub.
 vec3 diffuse=vec3(.25,.426,.536)*(.56+.44*n.y)*uSeaLight.w;
 vec3 light=vec3(.009,.024,.046)+sun*diffuse;
 vec3 beam=p-uLamp;
 if(dot(uLampArm,uLampArm)>.01&&dot(beam,beam)<704.){
  float lamp=twinSpots(beam,n);
  light+=vec3(2.22,1.77,1.27)*lamp;
 }
 if(uSeaLight.r<=.0001)return pigment*exposure*light;
 float direct=.09+.91*max(0.,dot(n,uRefract));
 vec2 toSurface=depth*uReefAxes.xy;
 float caustic=seaFocus(st+toSurface,uTime,depth)*trans.w;
 vec3 key=vec3(1.22,1.28,1.15)*direct*(.88+1.49*caustic)*uSeaLight.rgb;
 // A diffuse hull shadow under the sub. No second shadow render.
 vec3 hull=p-uVessel;
 float height=max(0.,-hull.y);
 vec2 shadow=hull.xz+uReefAxes.xy*height;
 vec2 axis=uReefAxes.zw;
 vec2 local=vec2(dot(shadow,axis),dot(shadow,vec2(-axis.y,axis.x)));
 float blur=.035*height*height;
 float occ=exp(-dot(local,local/(uHullShadow+blur)));
 float umbra=(1.-smoothstep(2.,18.,height))*(1.-smoothstep(.2,1.,hull.y))*occ;
 // Apply the cloud gradient at the refracted surface intercept. The
 // lamp and the diffuse term are independent of direct solar occlusion.
 vec2 intercept=hull.xz+toSurface;
 float through=clamp(1.+dot(intercept,uSeaShade.xy+intercept*uSeaShade.zw),.22,1.75);
 return pigment*exposure*(light+sun*key*skyPath*through*(1.-.88*umbra));
}
vec3 waterLighting(vec3 p,vec2 st,vec3 n,vec3 pigment,float exposure){
 return waterLighting(p,st,n,pigment,exposure,1.);
}
// Approximate a widening beam by two anisotropic scattering lobes. In
// compressed axial coordinates they become spheres. Integrate their
// smooth chord only between the camera and the first opaque fragment.
uniform vec4 uLampPath,uLampLength2;
vec3 headlight(vec3 ray,float d){
 if(uLampPath.w<=0.)return vec3(0.);
 // Project the ray into the two beams. Bases, tip lengths and falloff
 // are constant for a frame and shared by the entire water column.
 float along=dot(ray,uAim);
 // Axial length is scaled to .24. The perpendicular arm is unchanged.
 float k=inversesqrt(1.-.9424*along*along);
 float arm=dot(ray,uLampArm);
 float core=dot(ray-.76*along*uAim,uLampPath.xyz);
 vec4 t=k*(core+along*vec4(.084,.084,.312,.312)+vec4(-arm,arm,-arm,arm));
 vec4 inv=vec4(2.67,2.67,.76,.76);
 vec4 miss=max(vec4(0.),uLampLength2-t*t);
 vec4 start=clamp(.5+.5*(t*inv),0.,1.),end=clamp(.5+.5*((t-d/k)*inv),0.,1.);
 vec4 segment=start*start*(3.-2.*start)-end*end*(3.-2.*end);
 // Reuse the lobe exponential. Convert the compressed axial coordinate
 // to metres along the ray before applying the round trip attenuation.
 vec4 falloff=-2.5*miss*inv*inv;
 if(uEstuaryExtinction>0.)falloff-=2.88539008*uEstuaryExtinction*clamp(t*k,0.,d);
 float light=dot(segment*exp2(falloff),vec4(1.,1.,.42,.42));
 return vec3(.176,.195,.153)*light*min(1.6,k)*uLampPath.w;
}
// Short underwater light columns. The integration points are projected
// back to the wave plane along the refracted solar ray, so the shafts
// stay attached to the sea during camera rolls and patch transitions.
vec3 waterVeil(vec3 ray){
 vec3 haze=uMedium;
 float upward=smoothstep(-.52,.44,ray.y);
 float mu=max(0.,dot(ray,uRefract));
 vec3 color=haze*mix(vec3(.139,.212,.43),vec3(.65,1.23,1.33),upward);
 if(uSeaLight.r>.005&&uColumn.z>0.){
  vec2 projected=ray.xz-uReefAxes.xy*ray.y;
  // Keep both harmonics periodic in each wave's 2π phase. A fractional
  // phase multiplier made shafts jump when a train crossed its wrap.
  vec2 travel=projected*inversesqrt(.11+dot(projected,projected));
  vec2 rate=vec2(dot(travel,uCausticA.xy),dot(travel,uCausticB.xy));
  // Three nonuniform distances along the ray. Use vectors so both
  // angular terms can be evaluated without a loop or any texture reads.
  const vec3 span=vec3(4.2,12.75,29.91);
  vec3 a=uColumn.x+span*rate.x,b=uColumn.y+span*rate.y;
  vec3 band=.51+.27*sin(a+.80*sin(b))+.22*sin(b-a);
  float rays=dot(smoothstep(vec3(.60),vec3(.95),band),vec3(.34,.36,.30));
  float brightness=(.49+.87*upward)*(.75+1.24*mu*mu);
  float sunward=mu*mu*mu*mu;
  color+=(vec3(.215,.47,.39)*(rays-.088)+vec3(.095,.20,.16)*sunward)
     *brightness*uSeaLight.rgb*uColumn.z;
 }
 return color;
}
vec3 waterTransmission(vec3 color,vec3 ray,float d){
 // Only clear-water attenuation has a near-field fade. C applies to the
 // complete optical path; fold it into the existing exponential.
 vec3 trans=exp(-max(0.,d-1.4)*vec3(.047,.022,.017)-uEstuaryExtinction*d);
 trans*=1.-smoothstep(45.,102.,d);
 // The lamp integral is already clipped to the hit distance. Do not
 // attenuate its near end again by the transmission to the distant wall.
 return mix(waterVeil(ray),color,trans)+headlight(ray,d);
}
`;
