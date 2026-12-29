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
uniform vec3 uMedium,uRefract,uLamp,uAim,uObserver;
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
vec3 waterLighting(vec3 p,vec2 st,vec3 n,vec3 pigment,float exposure){
 float depth=max(0.,-p.y-dot(st,st)/12742000.);
 vec3 sun=exp(-depth*vec3(.044,.016,.012));
 float direct=.09+.91*max(0.,dot(n,uRefract));
 float caustic=seaFocus(st+depth*uRefract.xz/uRefract.y,uTime)*exp(-.017*depth);
 vec3 diffuse=vec3(.21,.36,.46)*(.55+.45*n.y);
 vec3 daylight=sun*(diffuse+vec3(1.25,1.19,1.08)*direct*(1.+1.14*caustic));
 vec3 light=vec3(.025,.045,.066)+uDay*daylight;
 vec3 beam=p-uLamp;
 float r2=max(.01,dot(beam,beam));
 vec3 dir=beam*inversesqrt(r2);
 float spot=dot(dir,uAim);
 float lamp=(.45*smoothstep(.76,.95,spot)+smoothstep(.91,.992,spot))
            *(.12+max(0.,-dot(n,dir)))/(1.+.015*r2);
 light+=vec3(1.9,1.65,1.37)*lamp;
 // A diffuse hull shadow under the sub. No second shadow render.
 vec3 hull=beam+uAim*1.72;
 float height=max(0.,-hull.y);
 vec2 shadow=hull.xz+uRefract.xz*(height/uRefract.y);
 vec2 axis=uAim.xz*inversesqrt(max(1.e-5,dot(uAim.xz,uAim.xz)));
 vec2 local=vec2(dot(shadow,axis),dot(shadow,vec2(-axis.y,axis.x)));
 float blur=.035*height*height;
 float occ=exp(-dot(local,local/(vec2(3.4,1.52)+blur)));
 float umbra=(1.-smoothstep(2.,18.,height))*uDay;
 return pigment*light*exposure*(1.-.73*occ*umbra);
}
// Short underwater light columns. The integration points are projected
// back to the wave plane along the refracted solar ray, so the shafts
// stay attached to the sea during camera rolls and patch transitions.
vec3 waterVeil(vec3 ray){
 vec3 haze=linearToOutputTexel(vec4(uMedium,1.)).rgb;
 float upward=smoothstep(-.52,.44,ray.y);
 float mu=max(0.,dot(ray,uRefract));
 vec3 color=haze*mix(vec3(.22,.32,.54),vec3(.78,1.10,1.28),upward);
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
   rays+=.2*smoothstep(.53,.96,band);
  }
  float brightness=(.49+.87*upward)*(.75+1.24*mu*mu);
  float sunward=mu*mu*mu*mu;
  color+=(vec3(.19,.38,.30)*(rays-.13)+vec3(.04,.13,.12)*sunward)
     *brightness*uDay*exp(.029*min(0.,altitude))*(1.-smoothstep(74.,94.,-altitude));
 }
 return color;
}
vec3 waterTransmission(vec3 color,vec3 point,float d){
 vec3 trans=exp(-max(0.,d-.5)*vec3(.041,.025,.022));
 trans*=1.-smoothstep(45.,102.,d);
 return mix(waterVeil(normalize(point-uObserver)),color,trans);
}
`;
