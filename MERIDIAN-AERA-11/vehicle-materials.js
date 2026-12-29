// Original, textureless decoration of ordinary game-model PBR finishes.
// Keep the silhouette in the geometry. Small variations bend reflected light,
// not the outline: no post pass, planar mirrors, baked photos or projected grids.
import {Matrix3,Vector3,Vector4} from './vendor/three.module.min.js';
import {causticGLSL} from './water-optics.js';

const patched=new WeakSet(), defaultUp={value:new Vector3(0,1,0)};
const tag='meridian-vehicle-finish/4';
const vdecl='varying vec2 vMeridianCoatCoord;\n';
const axes='const vec3 meridianA=vec3(1.53,.92,.61),meridianB=vec3(-.77,2.93,1.68);\n';
const decl=vdecl+axes+`
#ifndef USE_NORMALMAP_OBJECTSPACE
 uniform mat3 normalMatrix; // already provided per draw by Three
#endif
uniform vec3 uVehicleGeodeticUp;
uniform mat3 uGroundLobe;
uniform float uCabin;
uniform vec3 uVehicleFinish; // environment exposure, pigment roll-off, glass backing
uniform vec4 uVehicleCoat;   // broad roughness, conductive fraction, variation, waviness in metres
`;
const albedo=`
  float meridianHi=max(max(diffuseColor.r,diffuseColor.g),diffuseColor.b);
  diffuseColor.rgb*=1.-uVehicleFinish.y*smoothstep(.30,.91,meridianHi);
  // The windows in this offline game are an opaque, tinted interior backing
  // plus the ordinary Fresnel reflection, not emissive cobalt plastic.
  float meridianY=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
  diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(meridianY),diffuseColor.rgb,.67)*.39,uVehicleFinish.z);
`;
const finishLayer=`
  // Use object coordinates: moving/rolling the craft or rebasing the origin
  // cannot slide the surface. This C1 periodic polynomial costs no texture
  // reads or sine/noise loops. Two nonparallel scales avoid a printed grid.
  // Detail fades before Nyquist rather than turning the far craft into glitter.
  float meridianGrain=0.;
  if(uVehicleCoat.z>0.){
    vec2 p=vMeridianCoatCoord;
    vec2 dx=dFdx(p),dy=dFdy(p),ft=abs(dx)+abs(dy);
    vec2 keep=vec2(1.)-smoothstep(vec2(.13),vec2(.47),ft);
    vec2 z=fract(p)-.5,w=2.*abs(z);
    vec2 c=w*w*(3.-2.*w);
    vec2 mixW=keep*vec2(.67,.33);
    meridianGrain=dot(2.*c-1.,mixW);
    // Analytic height derivative (including only the prefiltered amplitudes);
    // do not take second screen derivatives or rely on a UV/tangent basis.
    vec2 dc=24.*sign(z)*w*(1.-w)*mixW;
    // The gradient is known analytically in object space. Transform it as
    // a covector and project onto the tangent plane in view space. No inverse
    // per pixel, no finite difference of the camera position, no degenerate UV.
    vec3 grad=normalMatrix*(meridianA*dc.x+meridianB*dc.y);
    normal=normalize(normal-faceDirection*uVehicleCoat.w*(grad-normal*dot(normal,grad)));
  }
  // Preserve the artist's material, but paint and glass must not become
  // colored conductors just because there was no environment map in V1.
  roughnessFactor=clamp(mix(roughnessFactor,uVehicleCoat.x,.42)+uVehicleCoat.z*meridianGrain,.075,1.);
  metalnessFactor=clamp(metalnessFactor*uVehicleCoat.y,0.,1.);
`;
const skyReflection=`
#if NUM_HEMI_LIGHTS > 0 && !defined(USE_ENVMAP)
  vec3 meridianUp=mat3(viewMatrix)*uVehicleGeodeticUp;
  float mr=material.roughness, rr=mr*mr;
  vec3 ray=reflect(-geometryViewDir,geometryNormal);
  float e=clamp(dot(ray,meridianUp),-1.,1.);
  // Approximate the *blurred* whole-sky radiance field of a smooth coating.
  // Broad flecks of horizon/cloud light are azimuthal, not an outline effect.
  float mw=.012+.48*rr, upper=smoothstep(-mw,mw,e);
  float band=1.-smoothstep(.023+.085*rr,.19+.46*rr,abs(e-.044));
  vec3 mcSky=hemisphereLights[0].skyColor;
  vec3 mcGround=hemisphereLights[0].groundColor;
  // The probe is fixed to Earth. Rotate the visible surface normal and
  // the specular ray back out of camera space, including aircraft bank.
  vec3 bounce=uGroundLobe*(geometryNormal*mat3(viewMatrix));
  float groundView=.5-.5*dot(geometryNormal,meridianUp);
  reflectedLight.indirectDiffuse+=RECIPROCAL_PI*material.diffuseColor*bounce*groundView;
  mcGround+=uGroundLobe*(ray*mat3(viewMatrix));
  float msun=0.;
  vec3 rim=vec3(0.);
  #if NUM_DIR_LIGHTS > 0
    vec3 key=directionalLights[0].color;
    float toward=clamp(.5+.5*dot(ray,directionalLights[0].direction),0.,1.);
    msun=toward*toward*toward*min(1.,dot(key,vec3(.2126,.7152,.0722))*.50);
    // Broad coloured sky around the key. The actual direct glint and
    // occlusion stay with the normal GGX light path.
    float gleam=max(0.,dot(ray,directionalLights[0].direction));
    rim=key*(.19*band*msun+.32*pow(gleam,22.))*(1.-rr);
    // Thin, sunlit coating at grazing angles. Use the actual normal
    // rather than a screen-space silhouette outline.
    float backlit=max(0.,dot(-geometryViewDir,directionalLights[0].direction));
    float wrap=1.-max(0.,dot(geometryNormal,geometryViewDir));
    rim+=key*(.1+1.7*wrap*wrap)*pow(backlit,8.)*(1.-rr);
    #ifdef MERIDIAN_BRIDGE
      // The foredeck shares the helm draw but lies beyond the glazing.
      float inside=1.-smoothstep(1.53,2.1,vViewPosition.z);
    #else
      const float inside=1.;
    #endif
    if(uCabin>.5&&inside>.0){
      // Flight decks are camera-aligned. Project the key onto the windscreen
      // and two side windows. The soft edge represents the padded coaming.
      vec3 p=-vViewPosition,L=directionalLights[0].direction;
      vec3 wnd=p+L*min(0.,-1.52-p.z)/min(-.01,L.z);
      float glass=smoothstep(-.04,.18,-L.z)*(1.-smoothstep(.82,1.04,abs(wnd.x)))
        *smoothstep(-.48,-.27,wnd.y)*(1.-smoothstep(.62,.81,wnd.y));
      vec3 side=p+L*(1.02-sign(L.x)*p.x)/max(.01,abs(L.x));
      float sideWindow=smoothstep(.17,.58,abs(L.x))*smoothstep(-.56,-.29,side.y)
        *(1.-smoothstep(.54,.74,side.y))*(1.-smoothstep(.24,.53,abs(side.z+.84)));
      float shield=smoothstep(-.48,-.35,p.y+.15*p.x*p.x);
      float aperture=clamp(max(glass,sideWindow)+.36*max(L.y,0.),0.,1.)*(.15+.85*shield);
      aperture=mix(1.,aperture,inside);
      reflectedLight.directDiffuse*=.09+.91*aperture;
      reflectedLight.directSpecular*=.04+.96*aperture;
      rim*=aperture;
      // Return of window light from the fascia. Small blue-green spill
      // concentrates at the instrument surround, leaving the glazing clear.
      vec3 sky=inside*(mcSky*(.36+.40*shield)+mcGround*(.76-.32*shield));
      float surround=(1.-shield)*(1.-smoothstep(.22,.66,abs(p.x)));
      vec3 spill=vec3(.035,.115,.16)*surround*inside;
      reflectedLight.indirectDiffuse+=material.diffuseColor*(sky+spill);
      reflectedLight.indirectSpecular+=material.specularColor*(.24*sky+.62*spill);
    }
  #endif
  vec3 ns=mix(vec3(dot(mcSky,vec3(.2126,.7152,.0722))),mcSky,.82);
  vec3 field=mix(mcGround*(.57+.34*(1.+e)),ns*(1.08-.58*max(e,0.)),upper)
             +ns*(band*(.67+1.18*msun)*(1.-.64*rr))+rim;
  #if defined(USE_FOG) && defined(FOG_EXP2)
    // In this game only the underwater optical medium installs exponential
    // scene fog. Reflect its filtered radiance rather than an above-water sky.
    field=mix(fogColor*.90,fogColor*(1.78+.38*msun),upper);
  #endif
  vec3 meridianBRDF=EnvironmentBRDF(geometryNormal,geometryViewDir,material.specularColor,material.specularF90,mr);
  // The clear coat also reflects at grazing incidence on dark livery.
  reflectedLight.indirectSpecular+=field*meridianBRDF*uVehicleFinish.x;
  reflectedLight.directDiffuse*=1.-.24*uVehicleFinish.z;
#endif
`;

// The research sub's painted hull and observation seat share the same
// moving caustic sheet as the seabed. Unlit instruments stay legible.
const waterDecl=causticGLSL+'uniform vec4 uReefX,uReefZ,uDive;\n';
const diveReflection=`
 #if defined(USE_FOG) && defined(FOG_EXP2)
  vec3 point=cameraPosition-vViewPosition*mat3(viewMatrix);
  vec2 uv=vec2(dot(uReefX,vec4(point,1.)),dot(uReefZ,vec4(point,1.)));
  float caustic=seaFocus(uv,uDive.y,uDive.x);
  float incidence=max(0.,dot(normal,mat3(viewMatrix)*uVehicleGeodeticUp))*(1.-.45*uCabin);
  vec3 attenuation=exp(-uDive.x*vec3(.036,.013,.009));
  vec3 direct=attenuation*(.85+1.63*caustic*incidence*uDive.z);
  reflectedLight.directDiffuse*=direct;
  reflectedLight.directSpecular*=direct;
  reflectedLight.indirectDiffuse*=mix(vec3(.54,.72,.83),attenuation,.45);
  reflectedLight.indirectDiffuse+=material.diffuseColor*vec3(.05,.092,.114)*(.55+.45*incidence)*(.19+.81*uDive.w);
 #endif
`;
// The observation port looks into a short blue-green water column.
// Its bronze return and panel see an elliptical opening, without an
// atmospheric horizon, sun rim or the wheelhouse's two side windows.
const portLight=`
  vec3 portPoint=-vViewPosition;
  vec2 port=vec2(portPoint.x,(portPoint.y-.020)*1.29);
  float radial=dot(port,port);
  float opening=1.-smoothstep(.86,1.44,radial);
  float edge=1.-smoothstep(.008,.154,abs(radial-.978));
  float consoleFace=1.-smoothstep(-.51,-.36,portPoint.y);
  // Occlusion from the raised instrument binnacle and the rolled edge.
  float recess=1.-smoothstep(.31,.461,abs(portPoint.x));
  float recessShade=recess*consoleFace*smoothstep(.98,1.051,vViewPosition.z);
  vec3 portRay=reflect(-geometryViewDir,geometryNormal);
  float glint=max(0.,dot(portRay,normalize(vec3(-port.x,-port.y+.43,-.34))));
  float crown=clamp(.28+.55*geometryNormal.y-.48*geometryNormal.z,0.,1.);
  float light=(.14+.47*opening+.46*crown+.19*edge)*(1.-.47*recessShade);
  vec3 back=vec3(.024,.120,.146)*consoleFace*recess;
  // Upper water is brighter. The lower half of the ring sees the
  // instruments, and a narrow lip reflects a broken patch of daylight.
  float windowLight=clamp(.61+.44*port.y,0.,1.);
  vec3 fill=vec3(.34,.49,.58)*light*windowLight*(.06+.94*uDive.w);
  float rim=glint*glint;
  vec3 reflection=fogColor*(.26+.7*opening+rim*(1.36+2.25*edge)+.41*crown);
  #if NUM_DIR_LIGHTS > 0
   vec2 key=directionalLights[0].direction.xy;
   float sheen=smoothstep(.33,.92,dot(port,key));
   reflection+=edge*(.06+.94*uDive.w)*vec3(.44,.51,.50)*sheen;
  #endif
  reflectedLight.indirectDiffuse*=.3+.47*light*windowLight;
  reflectedLight.indirectDiffuse+=material.diffuseColor*(back+fill);
  reflectedLight.indirectSpecular+=material.specularColor*(reflection+.43*back);
  reflectedLight.directDiffuse*=.09+.54*crown+.29*edge;
  reflectedLight.directSpecular*=(.23+.77*uDive.w)*(.06+.71*crown+.23*edge);
`;
const finish={
  // [reflection exposure, bright pigment rolloff, dark backing, rough aim, metal multiplier, grain Δroughness, height m]
  paint:[1.26,.090,0,.229,.43,.019,.00045],
  metal:[1.55,.025,0,.225,1.33,.028,.00037],
  glass:[2.94,0,1,.088,.13,0,0],
  matte:[.27,0,0,.78,.17,0,0],
};
function kind(m){
 const override=m.userData?.vehicleFinish;
 if(override==='skip'||Object.hasOwn(finish,override))return override;
 const n=(m.name||'').toLowerCase();
 if(/glaz|glass|canop|acrylic|window|porthole/.test(n))return 'glass';
 if(/metal|nickel|fitting|anodi|brushed|alumi|alloy|machined|brightwork|bezel|chrome|steel/.test(n))return 'metal';
 // Composite batches may include "enamel • timber and fabric"; most of their
 // surface is paint. Keep all baked vertex colours and existing material slots.
 if(/enamel|lacquer|paint|gelcoat|pearl|porcelain/.test(n))return 'paint';
 if(/rubber|seal|carbon|fabric|charcoal|interior|upholster|leather|timber|teak|wood/.test(n))return 'matte';
 return 'paint';
}
/** Patch opaque standard materials once in place. LOD swaps geometry, never the material. */
export function applyVehicleFinish(group,radialUniform=defaultUp,{cockpit=false,groundLobe={value:new Matrix3().multiplyScalar(0)},cabin={value:cockpit?1:0},hullLight=null}={}){
 if(!group?.traverse)return 0;
 const up=radialUniform?.value?.isVector3?radialUniform:defaultUp;
 const bridge=cockpit&&group.userData?.marineHelm;
 let applied=0;
 group.traverse(obj=>{
  if(!obj.isMesh)return;
  for(const m of (Array.isArray(obj.material)?obj.material:[obj.material])){
   if(!m?.isMeshStandardMaterial||m.transparent||m.opacity!==1||m.envMap||patched.has(m))continue;
   const k=kind(m);
   if(k==='skip'||(m.emissive&&m.emissive.getHex()!==0&&m.emissiveIntensity>0))continue;
   const a=finish[k],fn=m.onBeforeCompile,key=m.customProgramCacheKey();
   const environment=bridge&&hullLight?
    '\n#if defined(USE_FOG) && defined(FOG_EXP2)\n'+portLight+'\n#else\n'+skyReflection+'\n#endif\n':skyReflection;
   const f={value:new Vector3(a[0]*(cockpit?.44:1),a[1]*(cockpit?.35:1),a[2])};
   // Dashboard/small instruments: no coating ripple or loss of printed detail.
   const coat={value:new Vector4(a[3],a[4],cockpit?0:a[5],cockpit?0:a[6])};
   m.onBeforeCompile=function(shader,renderer){
    fn.call(this,shader,renderer);
    const s=shader.fragmentShader,v=shader.vertexShader;
    if(!s.includes('#include <normal_fragment_maps>')||!s.includes('#include <lights_fragment_end>')
     ||!s.includes('#include <color_fragment>')||(v!=null&&!v.includes('#include <begin_vertex>')))return;
    if(v!=null)shader.vertexShader=vdecl+axes+v.replace('#include <begin_vertex>','#include <begin_vertex>\n vMeridianCoatCoord=vec2(dot(transformed,meridianA),dot(transformed,meridianB))+vec2(.19,.64);');
    shader.uniforms.uGroundLobe=groundLobe;shader.uniforms.uCabin=cabin;
    shader.uniforms.uVehicleGeodeticUp=up;shader.uniforms.uVehicleFinish=f;shader.uniforms.uVehicleCoat=coat;
    if(hullLight)Object.assign(shader.uniforms,hullLight);
    shader.fragmentShader=(bridge?'#define MERIDIAN_BRIDGE\n':'')+decl+(hullLight?waterDecl:'')+s.replace('#include <color_fragment>','#include <color_fragment>'+albedo)
         .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>'+finishLayer)
         .replace('#include <lights_fragment_end>','#include <lights_fragment_end>'+environment+(hullLight?diveReflection:''));
   };
   m.customProgramCacheKey=()=>key+'|'+tag+(hullLight?'/sub':'')+(bridge?'/bridge':'');patched.add(m);m.needsUpdate=true;applied++;
  }
 });
 return applied;
}
