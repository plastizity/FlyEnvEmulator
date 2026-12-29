export const causticGLSL=`
// Crossed waves refract down the solar direction. Filter each fold by
// its footprint before combining it with the adjacent bright envelope.
float seaFocus(vec2 st,float clock){
 vec2 p=st*1.42;
 float t=clock*.68;
 vec2 ray=p+.77*sin(p.yx*1.27+vec2(t,-t))+.32*sin(p*2.31+.57*t);
 vec2 q=sin(ray*1.57+.62*sin(ray.yx*1.83-.86*t));
 float band=dot(q,vec2(.54,.46));
 float fw=fwidth(band);
 float bright=exp2(-abs(band)*11.)+.38*exp2(-abs(q.x-q.y)*9.);
 return bright*(1.-smoothstep(.13,.92,fw));
}
`;

export const waterLightGLSL=`
uniform vec3 uMedium,uRefract,uLamp,uAim,uLampArm,uVessel,uObserver;
uniform vec2 uPatch;
uniform float uTime,uDay;
float benthosHash(vec2 p){
 vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));
 q+=dot(q,q.yzx+19.19);return fract((q.x+q.y)*q.z);
}
float stoneNoise(vec2 p){
 vec2 cell=floor(p),s=fract(p);s=s*s*(3.-2.*s);
 return mix(mix(benthosHash(cell),benthosHash(cell+vec2(1,0)),s.x),
            mix(benthosHash(cell+vec2(0,1)),benthosHash(cell+1.),s.x),s.y);
}
`+causticGLSL+`
float diveSpot(vec3 beam,vec3 n){
 float r2=max(.01,dot(beam,beam));
 vec3 dir=beam*inversesqrt(r2);
 float spot=dot(dir,uAim);
 return (.32*smoothstep(.77,.96,spot)+smoothstep(.922,.994,spot))
     *(.12+max(0.,-dot(n,dir)))*(1.-smoothstep(144.,625.,r2))/(1.+.022*r2);
}
vec3 waterLighting(vec3 p,vec2 st,vec3 n,vec3 pigment,float exposure){
 float depth=max(0.,-p.y-dot(st,st)/12742000.);
 vec3 sun=exp(-depth*vec3(.044,.016,.012));
 float direct=.09+.91*max(0.,dot(n,uRefract));
 float caustic=seaFocus(st+depth*uRefract.xz/uRefract.y,uTime)*exp(-.017*depth);
 vec3 diffuse=vec3(.21,.36,.46)*(.55+.45*n.y);
 vec3 daylight=sun*(diffuse+vec3(1.25,1.19,1.08)*direct*(1.+1.14*caustic));
 vec3 light=vec3(.025,.045,.066)+uDay*daylight;
 vec3 beam=p-uLamp;
 if(dot(uLampArm,uLampArm)>.01&&dot(beam,beam)<704.){
  float lamp=diveSpot(beam-uLampArm,n)+diveSpot(beam+uLampArm,n);
  light+=vec3(2.22,1.77,1.27)*lamp;
 }
 // A diffuse hull shadow under the sub. No second shadow render.
 vec3 hull=p-uVessel;
 float height=max(0.,-hull.y);
 vec2 shadow=hull.xz+uRefract.xz*(height/uRefract.y);
 vec2 axis=uAim.xz*inversesqrt(max(1.e-5,dot(uAim.xz,uAim.xz)));
 vec2 local=vec2(dot(shadow,axis),dot(shadow,vec2(-axis.y,axis.x)));
 float blur=.035*height*height;
 float occ=exp(-dot(local,local/(vec2(3.4,1.52)+blur)));
 float umbra=(1.-smoothstep(2.,18.,height))*uDay;
 return pigment*light*exposure*(1.-.73*occ*umbra);
}
// Approximate a widening beam by two anisotropic scattering lobes. In
// compressed axial coordinates they become spheres. Integrate their
// smooth chord only between the camera and the first opaque fragment.
float lobe(vec3 centre,vec3 ray,float range,float invRadius){
 float t=dot(centre,ray);
 vec3 miss=(centre-ray*t)*invRadius;
 float segment=smoothstep(-1.,1.,t*invRadius)-smoothstep(-1.,1.,(t-range)*invRadius);
 return segment*exp2(-2.5*dot(miss,miss));
}
float beamScatter(vec3 start,vec3 ray,float range){
 vec3 c=start-.76*dot(start,uAim)*uAim;
 return lobe(c+.35*uAim,ray,range,2.67)+.42*lobe(c+1.30*uAim,ray,range,.76);
}
vec3 headlight(vec3 ray,float d){
 vec3 delta=uLamp-uObserver;
 if(dot(uLampArm,uLampArm)<.01||dot(delta,delta)>1600.)return vec3(0.);
 vec3 path=ray-.76*dot(ray,uAim)*uAim;
 float k=inversesqrt(dot(path,path));
 path*=k;
 float light=beamScatter(delta-uLampArm,path,d/k)+beamScatter(delta+uLampArm,path,d/k);
 float falloff=1.-smoothstep(484.,1600.,dot(delta,delta));
 return vec3(.176,.195,.153)*light*min(1.6,k)*falloff*(1.-.49*uDay);
}
// Short underwater light columns. The integration points are projected
// back to the wave plane along the refracted solar ray, so the shafts
// stay attached to the sea during camera rolls and patch transitions.
vec3 waterVeil(vec3 ray){
 vec3 haze=linearToOutputTexel(vec4(uMedium,1.)).rgb;
 float upward=smoothstep(-.52,.44,ray.y);
 float mu=max(0.,dot(ray,uRefract));
 vec3 color=haze*mix(vec3(.139,.212,.43),vec3(.65,1.23,1.33),upward);
 vec2 origin=uPatch+uObserver.xz;
 float altitude=uObserver.y+dot(origin,origin)/12742000.;
 if(uDay>.01&&altitude> -94.){
  vec2 lean=uRefract.xz/max(.4,uRefract.y);
  vec2 start=origin-lean*altitude;
  vec2 projected=ray.xz-lean*ray.y;
  float rays=0.;
  // Integrate at roughly constant distances across the bright columns.
  // Suppress the projection singularity while looking straight at the sun.
  vec2 travel=projected*inversesqrt(.11+dot(projected,projected));
  for(int i=0;i<5;i++){
   float t=(float(i)+.55)*.20;
   vec2 q=start+travel*(5.+40.*t*t);
   float band=.51+.27*cos(q.x*.86+q.y*.73+uTime*.22+sin(q.y*.32))+
     .22*cos(q.y*.54-q.x*.3-uTime*.31);
   rays+=.2*smoothstep(.60,.95,band);
  }
  float brightness=(.49+.87*upward)*(.75+1.24*mu*mu);
  float sunward=mu*mu*mu*mu;
  color+=(vec3(.215,.47,.39)*(rays-.088)+vec3(.095,.20,.16)*sunward)
     *brightness*uDay*exp(.029*min(0.,altitude))*(1.-smoothstep(74.,94.,-altitude));
 }
 return color;
}
vec3 waterTransmission(vec3 color,vec3 point,float d){
 vec3 trans=exp(-max(0.,d-1.4)*vec3(.052,.024,.019));
 trans*=1.-smoothstep(45.,102.,d);
 vec3 ray=normalize(point-uObserver);
 // The lamp integral is already clipped to the hit distance. Do not
 // attenuate its near end again by the transmission to the distant wall.
 return mix(waterVeil(ray),color,trans)+headlight(ray,d);
}
`;
