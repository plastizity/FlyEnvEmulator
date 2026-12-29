// One camera and one simulation sample. Reconstruct a linear, depth-bearing
// background behind the native foreground without ever reading pixels back.
import * as T from './vendor/three.module.min.js';
const vertexShader=`
 varying vec2 vUv;
 void main(){
   gl_Position=vec4(position.xy,0.,1.);
   vUv=position.xy*.5+.5;
 }`;
const fragmentShader=`
 varying vec2 vUv;
 uniform sampler2D uScene,uDepth,uCloud,uCloudZ;
 uniform vec2 uCloudSize,uInvCloud;
 // The volume pass writes associated colour against transparent black.
 // Reject each ray behind the *current* terrain sample before interpolation.
 // Do not interpolate log depth across a cliff or give a far bank the
 // coverage of its unoccluded neighbours.
 vec4 cloudRay(ivec2 pixel,float z){
   return texelFetch(uCloudZ,pixel,0).x<=z?texelFetch(uCloud,pixel,0):vec4(0.);
 }
 vec4 clouds(float z){
   vec2 p=clamp(vUv*uCloudSize-.5,vec2(0.),uCloudSize-1.);
   vec2 f=fract(p);
   f+=f*(1.-f)*(2.*f-1.)*.55;
   // Sky needs no per-tap rejection. Hardware filters the premultiplied
   // radiance and transmittance together, including at the texture edge.
   if(z>=1.)return texture2D(uCloud,(floor(p)+f+.5)*uInvCloud);
   ivec2 a=ivec2(p),b=min(a+1,ivec2(uCloudSize)-1);
   return mix(mix(cloudRay(a,z),cloudRay(ivec2(b.x,a.y),z),f.x),
              mix(cloudRay(ivec2(a.x,b.y),z),cloudRay(b,z),f.x),f.y);
 }
 uniform vec2 uSize,uInvCapacity;
 uniform float uLens;
 uniform sampler2D uRainNoise;
 uniform vec4 uRainX,uRainZ,uRainPath;
 uniform mat3 uRainView;
 uniform vec3 uRainUp,uRainSun;
 // Trace two patches of falling water between the observer and cloud
 // base, before the glass, hull, spray and near rain are drawn. Use the
 // same volume noise and moving chart as cloud edges and wind streaks.
 vec3 shower(vec3 c,float depth){
   vec3 ray=normalize(uRainView*vec3(vUv*2.-1.,1.));
   float height=dot(ray,uRainUp);
   float distanceFade=smoothstep(uRainPath.z,uRainPath.w,depth);
   vec2 ground=vec2(dot(ray,uRainX.xyz),dot(ray,uRainZ.xyz));
   vec2 phase=vec2(uRainX.w,uRainZ.w);
   // Integrate along a wind-slanted column rather than stretching
   // isotropic noise over the sky. Keep distant rain soft at the horizon.
   vec2 along=ground*inversesqrt(.072+dot(ground,ground));
   vec3 a=texture2D(uRainNoise,phase+.49*along).rgb;
   vec3 b=texture2D(uRainNoise,4.*phase+2.68*along+.047*(a.rg-.5)).rgb;
   float sheet=clamp(.44+1.19*(a.r-.49)+.41*(b.r-.50)+.21*(b.b-.51),0.,1.);
   float ceiling=1.-smoothstep(.105,.414,height+.145*(a.g-.5));
   float density=uRainPath.x*distanceFade*ceiling*(.66+.34*smoothstep(.0,.082,height));
   float forward=max(0.,dot(ray,uRainSun));
   vec3 overcast=vec3(.124,.174,.233)*(.72+.28*forward*forward)*uRainPath.y;
   float curtain=.26+.47*sheet;
   vec3 shade=mix(c*.78,overcast,curtain);
   return mix(c,shade,density);
 }
 // Optical scatter over a small neighbourhood of the existing linear HDR
 // image. A smooth threshold protects night detail and shadow contrast.
 vec3 shoulder(vec2 coord,vec2 lo,vec2 hi){
   vec3 c=texture2D(uScene,clamp(coord,lo,hi)).rgb;
   float y=dot(c,vec3(.2126,.7152,.0722));
   return c*(smoothstep(.70,1.68,y)/max(1.,.25*y));
 }
 void main(){
   // Sharpen the reconstruction kernel, not the shading. The monotone
   // remap interpolates inside the original four samples without halos.
   vec2 p=vUv*uSize-.5;
   vec2 f=fract(p);
   vec2 hi=(uSize-.5)*uInvCapacity,lo=.5*uInvCapacity;
   vec2 xy=p+.5+f*(1.-f)*(2.*f-1.)*.35;
   vec2 uv=clamp(xy*uInvCapacity,lo,hi);
   vec3 c=texture2D(uScene,uv).rgb;
   // Only filter strong contrast edges in the reconstructed landscape.
   // Follow the local tangent, keeping the horizon sharp across its normal.
   float l=dot(c,vec3(.21,.72,.07));
   vec2 gradient=vec2(dFdx(l),dFdy(l));
   float contrast=dot(gradient,gradient);
   float edge=smoothstep(.006,.07,contrast/((l+.09)*(l+.09)));
   if(edge>.01){
     vec2 stepUV=vec2(-gradient.y,gradient.x)*inversesqrt(contrast)*uInvCapacity*.86;
     vec3 a=texture2D(uScene,clamp(uv+stepUV,lo,hi)).rgb;
     vec3 b=texture2D(uScene,clamp(uv-stepUV,lo,hi)).rgb;
     c=mix(c,.5*(a+b),edge*.52);
   }
   float depth=texture2D(uDepth,uv).x;
   if(uCloudSize.x>0.){
     vec4 air=clouds(depth);
     c=c*(1.-air.a)+air.rgb;
   }
   if(uRainPath.x>0.)c=shower(c,depth);
   if(uLens>0.){
     vec2 corner=vUv*2.-1.;
     // Off-axis falloff. Keep the centre of the optical field neutral.
     float r=dot(corner,corner*vec2(.69,.48));
     c*=1.-.16*r*r;
     if(uLens>.5){
       vec2 a=max(1.35,uSize.y*.0032)*uInvCapacity;
       vec2 b=a*vec2(.7071,.7071);
       vec3 bloom=shoulder(uv+vec2(a.x,0.),lo,hi)+shoulder(uv-vec2(a.x,0.),lo,hi)
                 +shoulder(uv+vec2(0.,a.y),lo,hi)+shoulder(uv-vec2(0.,a.y),lo,hi)
                 +shoulder(uv+b,lo,hi)+shoulder(uv-b,lo,hi)
                 +shoulder(uv+vec2(b.x,-b.y),lo,hi)+shoulder(uv+vec2(-b.x,b.y),lo,hi);
       c+=bloom*vec3(.016,.0145,.013);
     }
   }
   gl_FragColor=vec4(c,1.);
   // Reuse exactly the logarithmic window depth from the world pass.
   // Nearest filtering prevents depth interpolation across shorelines.
   gl_FragDepth=depth;
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
 }`;
// Trace local cells on a separate grid only when they span enough of
// the view to pay for the resolve. All dimensions refer to the world
// viewport, never the aircraft / instrument resolution.
function volumeTarget(cells){
  if(!cells?.children[0]?.material?.defines?.VOLUME_3D||
     /[?&]cloudLayer=0(?:&|$)/.test(globalThis.location?.search||''))return null;
  const z=new T.DepthTexture(1,1,T.UnsignedIntType);
  z.minFilter=z.magFilter=T.NearestFilter;
  const rt=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthTexture:z,
    depthBuffer:true,stencilBuffer:false,generateMipmaps:false});
  rt.texture.name='Flight / local cloud radiance and coverage';
  return rt;
}
export class FlightLayers{
  constructor(scene,terrain,sky,decks,cells,surface=null){
    this.surface=surface;this.sky=sky?.material?.uniforms;
    this.resizes=0;
    this.cells=cells;this.cloudTarget=volumeTarget(cells);
    this.cloudFrames=0;this.clear=new T.Color();
    this.frustum=new T.Frustum();this.view=new T.Matrix4();
    this.world=new Set([terrain,sky,decks,cells]);
    this.hidden=[];this.held=[];this.frames=0;
    const z=new T.DepthTexture(1,1,T.UnsignedIntType);
    z.minFilter=z.magFilter=T.NearestFilter;
    const rt=this.target=new T.WebGLRenderTarget(1,1,{
      type:T.HalfFloatType,depthTexture:z,depthBuffer:true,stencilBuffer:false,
      minFilter:T.LinearFilter,magFilter:T.LinearFilter,generateMipmaps:false
    });
    rt.texture.name='Flight / linear environment';
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0],3));
    const m=new T.ShaderMaterial({name:'Flight / depth resolve',vertexShader,fragmentShader,
      depthTest:true,depthWrite:true,depthFunc:T.AlwaysDepth,
      uniforms:{uRainView:{value:new T.Matrix3()},uRainX:{value:new T.Vector4()},uRainZ:{value:new T.Vector4()},
        uRainNoise:{value:null},uRainUp:{value:new T.Vector3()},uRainSun:{value:new T.Vector3()},uRainPath:{value:new T.Vector4(0,0,0,0)},
        uCloud:{value:this.cloudTarget?.texture??null},uCloudZ:{value:this.cloudTarget?.depthTexture??null},
        uCloudSize:{value:new T.Vector2()},uInvCloud:{value:new T.Vector2()},uLens:{value:0},uScene:{value:rt.texture},uDepth:{value:z},uSize:{value:new T.Vector2()},uInvCapacity:{value:new T.Vector2()}}});
    this.quad=new T.Mesh(geo,m);this.quad.name='Environment resolve';
    this.quad.frustumCulled=false;this.quad.visible=false;
    this.quad.renderOrder=-1e9;scene.add(this.quad);
  }
  setCinemaLight(light,extent,mobile,cinema=true,plane=null,lod=null,time=0){
    // Flight rebases at the airframe. The directional key is always 10 km
    // away and points to that origin. Bound its orthographic shadow camera
    // tightly to the plane, independent of scene size or orbit distance.
    const active=Number.isFinite(extent)&&extent>0;
    this.quad.material.uniforms.uLens.value=active&&cinema?(mobile?.5:1):0;
    const previous=this.key;
    this.key=active&&!mobile?light:null;
    if(previous&&previous!==this.key)previous.shadow.autoUpdate=true;
    if(!this.key){this.caster=null;return;}
    const shadow=light.shadow,h=extent*.76;
    // Only the aircraft casts. At the floating origin, forward motion and
    // camera orbit don't move it in light space. Refresh on a changed caster,
    // LOD, attitude or solar direction (well below a shadow texel at the tip).
    const resized=previous!==light||this.extent!==extent;
    shadow.autoUpdate=!plane;
    if(plane){
      this.rotation??=new T.Quaternion();
      this.direction??=new T.Vector3();
      // Some models animate propellers or control surfaces locally even
      // in steady flight. Bound staleness without redrawing on pause.
      if(resized||!shadow.map||this.caster!==plane||this.lod!==lod||Math.abs(time-this.shadowTime)>.12||
          1-Math.abs(this.rotation.dot(plane.quaternion))>3e-8||
          this.direction.distanceToSquared(light.position)>25){
        shadow.needsUpdate=true;this.caster=plane;this.lod=lod;this.shadowTime=time;
        this.rotation.copy(plane.quaternion);this.direction.copy(light.position);
      }
    }
    if(!resized)return;
    this.extent=extent;
    shadow.mapSize.set(768,768);
    shadow.normalBias=.00295*extent;shadow.bias=-.00063;
    const centre=light.position.distanceTo(light.target.position);
    Object.assign(shadow.camera,{left:-h,right:h,bottom:-h,top:h,near:centre-h,far:centre+h});
    shadow.camera.updateProjectionMatrix();
  }
  resize(layout){
    const {width:w,height:h,capacityWidth:cw,capacityHeight:ch}=layout;
    const rt=this.target,u=this.quad.material.uniforms;
    // Reserve the largest automatic tier once per viewport. Moving between
    // tiers then changes only the active rectangle and the sampling domain.
    if(cw!==rt.width||ch!==rt.height){
      rt.setSize(cw,ch);this.resizes++;
      u.uInvCapacity.value.set(1/cw,1/ch);
    }
    rt.viewport.set(0,0,w,h);
    rt.scissor.copy(rt.viewport);rt.scissorTest=true;
    u.uSize.value.set(w,h);
    const cloud=this.cloudTarget;
    if(!cloud)return;
    // Reserve once like the main target. Bound the extra RGBA16F + D24
    // allocation on very large displays, including explicit supersampling.
    const k=Math.min(2/3,Math.sqrt(1500000/(cw*ch)));
    cloud.setSize(Math.ceil(cw*k),Math.ceil(ch*k));
    cloud.viewport.set(0,0,Math.ceil(w*k),Math.ceil(h*k));
    cloud.scissor.copy(cloud.viewport);cloud.scissorTest=true;
    u.uInvCloud.value.set(1/cloud.width,1/cloud.height);
  }
  disableCloudTarget(){
    this.cloudTarget?.dispose();this.cloudTarget=null;
    const u=this.quad.material.uniforms;
    u.uCloud.value=u.uCloudZ.value=null;u.uCloudSize.value.set(0,0);
  }
  useCloudTarget(camera){
    // Keep the original integration grid for the quality override, lens
    // bloom and near-field passages through wisps or the interior.
    if(!this.cloudTarget||!this.cells.visible||this.quad.material.uniforms.uLens.value)return false;
    // The producer just moved the proxies. The world pass has not yet
    // propagated this frame's transforms at the point we make the choice.
    this.cells.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    let span=0;
    for(const o of this.cells.children){
      if(!o.visible||(o.frustumCulled&&!this.frustum.intersectsObject(o)))continue;
      const u=o.material.uniforms;
      if(u.uSteps.value>10||u.uMistGain.value>0)return false;
      const eye=u.uEye.value,d=u.uDims.value;
      const x=Math.max(0,Math.abs(eye.x-.5)-.5)*d.x;
      const y=Math.max(0,Math.abs(eye.y-.5)-.5)*d.y;
      const z=Math.max(0,Math.abs(eye.z-.5)-.5)*d.z;
      const range=x*x+y*y+z*z;
      if(range<180*180)return false;
      span+=Math.max(d.x,d.z)*d.y/range;
    }
    return span>.08;
  }
  renderClouds(r,camera,live){
    const group=this.cells,rt=this.cloudTarget;
    const alpha=r.getClearAlpha();
    r.getClearColor(this.clear);
    // Preserve the producer's back-to-front transparent order. AlwaysDepth
    // records the frontmost submitted optical surface without dropping the
    // contributions of other overlapping volumes.
    try{
      r.setRenderTarget(rt);r.setClearColor(0,0);
      for(const {material:m} of group.children){
        m.depthWrite=true;m.depthFunc=T.AlwaysDepth;
      }
      group.visible=true;
      r.render(group,camera);
      this.quad.material.uniforms.uCloudSize.value.set(rt.viewport.z,rt.viewport.w);
      this.cloudFrames++;
    }finally{
      group.visible=false;
      for(const {material:m} of group.children){
        m.depthWrite=false;m.depthFunc=T.LessEqualDepth;
      }
      if(live())r.setClearColor(this.clear,alpha);
    }
  }
  snapshot(){
    return {environmentWidth:this.target.viewport.z,environmentHeight:this.target.viewport.w,
      allocatedWidth:this.target.width,allocatedHeight:this.target.height,allocations:this.resizes,
      cloudFrames:this.cloudFrames,cloudWidth:this.quad.material.uniforms.uCloudSize.value.x,
      cloudHeight:this.quad.material.uniforms.uCloudSize.value.y,format:'rgba16f',frames:this.frames};
  }
  prepareShower(camera){
    const u=this.quad.material.uniforms,sea=this.surface,sky=this.sky;
    const path=u.uRainPath.value,wind=sea?.uSeaBreeze?.value;
    path.x=0;u.uRainNoise.value=null;
    // The vessel bindings disappear on returning to an aircraft. Dry,
    // simple, underwater and single-pass views have no rain texture reads.
    if(!wind||wind.w<.015||!sea.uSeaQuality.value||!sky?.uOptCloud?.value||!sky.uWeatherHaze.value)return;
    const light=sea.uSeaLight.value,wx=sky.uWeatherOptics.value;
    const rain=T.MathUtils.smoothstep(wind.w,.015,.92)*(1-wx.x)*T.MathUtils.smoothstep(light.w,.02,.25);
    if(rain<.002)return;
    const inv=1/Math.log2(1+camera.far);
    path.set(rain,light.w+.3*light.y,Math.log2(39)*inv,Math.log2(1081)*inv);
    u.uRainNoise.value=sky.uOptCloud.value;
    const up=u.uRainUp.value.copy(sky.uRadial.value);
    u.uRainSun.value.copy(sky.uSun.value);
    const x=sky.uRight.value,y=sky.uUp.value,z=sky.uForward.value;
    u.uRainView.value.set(x.x,y.x,z.x,x.y,y.y,z.y,x.z,y.z,z.z);
    // Project the wind at 76% of the surface speed down a nominal
    // 8 m/s rainfall trajectory. Anchor both layers to the wind film.
    const offset=sea.uSeaOffset.value,height=sky.uAlt.value*6371000;
    this.rainAxis(u.uRainX.value,sea.uSeaRun.value,offset.x,camera.position,wind,up,height);
    this.rainAxis(u.uRainZ.value,sea.uSeaReach.value,offset.y,camera.position,wind,up,height);
  }
  rainAxis(row,axis,offset,eye,wind,up,height){
    const tilt=.095*axis.dot(wind);
    row.set(axis.x+tilt*up.x,axis.y+tilt*up.y,axis.z+tilt*up.z,(offset+axis.dot(eye)+height*tilt)/3600);
  }
  render(r,scene,camera,live){
    const reset=r.info.autoReset,hidden=this.hidden,held=this.held;
    const quad=this.quad,update=scene.matrixWorldAutoUpdate;
    try{
      // Partition at roots only. Keep the producer-owned hierarchy, lights,
      // skinning, transforms and per-object visibility intact.
      for(const o of scene.children){
        if(!o.visible||o.isLight)continue;
        if(this.world.has(o))held.push(o);
        else{hidden.push(o);o.visible=false;}
      }
      this.prepareShower(camera);
      quad.material.uniforms.uCloudSize.value.set(0,0);
      const separate=this.useCloudTarget(camera);
      if(separate)this.cells.visible=false;
      r.setRenderTarget(this.target);
      r.render(scene,camera);
      if(!live())return;
      // Three resets per-pass counters by default. Publish the whole frame.
      r.info.autoReset=false;
      if(separate){
        this.renderClouds(r,camera,live);
        if(!live())return;
      }
      r.setRenderTarget(null);
      for(const o of hidden)o.visible=true;
      hidden.length=0;
      for(const o of held)o.visible=false;
      // Scene.updateMatrixWorld already visited invisible roots in pass 1.
      scene.matrixWorldAutoUpdate=false;
      quad.visible=true;
      const key=this.key;
      if(key){
        // Enable native PCF only for this foreground pass. Never walk
        // terrain and cloud meshes as casters or render a second world.
        const {enabled,type}=r.shadowMap,cast=key.castShadow;
        try{
          r.shadowMap.type=T.PCFSoftShadowMap;r.shadowMap.enabled=key.castShadow=true;
          r.render(scene,camera);
        }finally{
          key.castShadow=cast;r.shadowMap.enabled=enabled;r.shadowMap.type=type;
        }
      }else r.render(scene,camera);
      this.frames++;
    }finally{
      quad.visible=false;r.info.autoReset=reset;scene.matrixWorldAutoUpdate=update;
      for(const o of hidden)o.visible=true;
      for(const o of held)o.visible=true;
      hidden.length=held.length=0;
      if(live()){
        const bound=r.getRenderTarget();
        if(bound&&(bound===this.target||bound===this.cloudTarget))r.setRenderTarget(null);
      }
    }
  }
  dispose(lost){
    if(this.key)this.key.shadow.autoUpdate=true;
    this.surface=this.sky=this.quad.material.uniforms.uRainNoise.value=null;
    this.caster=this.key=null;this.quad.removeFromParent();this.world.clear();
    if(!lost){this.quad.geometry.dispose();this.quad.material.dispose();this.target.dispose();this.disableCloudTarget();}
  }
}
