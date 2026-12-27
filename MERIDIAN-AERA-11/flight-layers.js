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
 uniform sampler2D uScene,uDepth;
 uniform vec2 uSize,uInvCapacity;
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
   gl_FragColor=vec4(c,1.);
   // Reuse exactly the logarithmic window depth from the world pass.
   // Nearest filtering prevents depth interpolation across shorelines.
   gl_FragDepth=texture2D(uDepth,uv).x;
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
 }`;
export class FlightLayers{
  constructor(scene,terrain,sky,decks,cells){
    this.resizes=0;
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
      uniforms:{uScene:{value:rt.texture},uDepth:{value:z},uSize:{value:new T.Vector2()},uInvCapacity:{value:new T.Vector2()}}});
    this.quad=new T.Mesh(geo,m);this.quad.name='Environment resolve';
    this.quad.frustumCulled=false;this.quad.visible=false;
    this.quad.renderOrder=-1e9;scene.add(this.quad);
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
  }
  snapshot(){
    return {environmentWidth:this.target.viewport.z,environmentHeight:this.target.viewport.w,
      allocatedWidth:this.target.width,allocatedHeight:this.target.height,allocations:this.resizes,
      format:'rgba16f',frames:this.frames};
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
      r.setRenderTarget(this.target);
      r.render(scene,camera);
      if(!live())return;
      r.setRenderTarget(null);
      // Three resets per-pass counters by default. Publish the whole frame.
      r.info.autoReset=false;
      for(const o of hidden)o.visible=true;
      hidden.length=0;
      for(const o of held)o.visible=false;
      // Scene.updateMatrixWorld already visited invisible roots in pass 1.
      scene.matrixWorldAutoUpdate=false;
      quad.visible=true;
      r.render(scene,camera);this.frames++;
    }finally{
      quad.visible=false;r.info.autoReset=reset;scene.matrixWorldAutoUpdate=update;
      for(const o of hidden)o.visible=true;
      for(const o of held)o.visible=true;
      hidden.length=held.length=0;
      if(live()&&r.getRenderTarget()===this.target)r.setRenderTarget(null);
    }
  }
  dispose(lost){
    this.quad.removeFromParent();this.world.clear();
    if(!lost){this.quad.geometry.dispose();this.quad.material.dispose();this.target.dispose();}
  }
}
