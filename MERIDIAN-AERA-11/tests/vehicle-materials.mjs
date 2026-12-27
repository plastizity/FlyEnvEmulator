// Public decoration contract: finite uniforms, no runtime allocations to draw,
// no changes to mesh buffers or translucent/luminous art. No canvas/network.
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {applyVehicleFinish} from '../vehicle-materials.js';
const root=new T.Group(),g=new T.BoxGeometry(),up={value:new T.Vector3(0,1,0)};
const p=new T.MeshStandardMaterial({name:'Pearl enamel',vertexColors:true}),metal=new T.MeshStandardMaterial({name:'Brushed fittings'}),
  glass=new T.MeshStandardMaterial({name:'Laminated glass'}),seal=new T.MeshStandardMaterial({name:'Carbon seal'}),
  lamp=new T.MeshBasicMaterial({name:'Navigation lamp'}),translucent=new T.MeshStandardMaterial({transparent:true,opacity:.49}),
  mapped=new T.MeshStandardMaterial({envMap:new T.CubeTexture()});
const list=[p,metal,glass,seal,lamp,translucent,mapped,p];
for(const m of list)root.add(new T.Mesh(g,m));
const shapes=root.children.map(o=>o.geometry),materials=root.children.map(o=>o.material),before=list.map(m=>m.version);
let prevInvoked=false;p.onBeforeCompile=function(shader){prevInvoked=true;shader.defines={PRESERVED:1};};
const lampHook=lamp.onBeforeCompile;assert.equal(applyVehicleFinish(root,up),4);assert.equal(applyVehicleFinish(root,up),0);
assert.equal(lamp.onBeforeCompile,lampHook);assert.equal(translucent.version,before[5]);assert.equal(mapped.version,before[6]);
assert.equal(root.children.length,8);root.children.forEach((o,i)=>{assert.equal(o.geometry,shapes[i]);assert.equal(o.material,materials[i]);});
const patchOf=m=>{const s={fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}};m.onBeforeCompile(s);return s;};
const sh=materials.slice(0,4).map(patchOf);assert(prevInvoked);assert.equal(sh[0].defines.PRESERVED,1);
for(const s of sh){assert.equal(s.uniforms.uVehicleGeodeticUp,up);assert(s.uniforms.uVehicleFinish.value.toArray().every(Number.isFinite));
  assert(s.fragmentShader.includes('material.specularF90'));assert(!s.fragmentShader.includes('sampler2D uVehicle'));}
assert(sh[2].uniforms.uVehicleFinish.value.x>sh[1].uniforms.uVehicleFinish.value.x);
assert(sh[1].uniforms.uVehicleFinish.value.x>sh[0].uniforms.uVehicleFinish.value.x);
assert(sh[0].uniforms.uVehicleFinish.value.x>sh[3].uniforms.uVehicleFinish.value.x);
const sharedKey=metal.customProgramCacheKey();assert.equal(glass.customProgramCacheKey(),sharedKey);
up.value.set(1,0,0);assert.equal(sh[0].uniforms.uVehicleGeodeticUp.value.x,1);assert.equal(lamp.map,null);
console.log('Vehicle finish: gated/radial light, existing color, no added mesh/map, lamp/glass/trim categories, idempotence and shader chaining PASS.');
// A paint batch keeps all existing vertices, animated children and PBR objects;
// programme keys depend on the source callback, not on the active aircraft.
const more=new T.Group(),fakeMat=(n,kind)=>{const m=new T.MeshStandardMaterial({name:n,vertexColors:true});if(kind)m.userData.vehicleFinish=kind;return m;};
const combo=fakeMat('Marine enamel • timber and fabric'),matte=fakeMat('Canvas upholstery'),opaqueGlass=fakeMat('Manual colour bucket','glass'),sk=fakeMat('Exempt','skip');
const emf=fakeMat('Unread panel');emf.emissive.set('#17a14c');
const mats=[combo,matte,opaqueGlass,sk,emf];for(const m of mats)more.add(new T.Mesh(g,m));assert.equal(applyVehicleFinish(more,up),3);
for(const [m,name] of [[sk,'skip'],[emf,'luminous']])assert.equal(m.onBeforeCompile,T.Material.prototype.onBeforeCompile,name);
const full=m=>{const s={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}};m.onBeforeCompile(s);return s;};
const a=full(combo),b=full(matte),c=full(opaqueGlass);
assert(a.uniforms.uVehicleCoat.value.z>0);assert.equal(b.uniforms.uVehicleCoat.value.z,0);assert.equal(c.uniforms.uVehicleFinish.value.z,1);
assert(c.uniforms.uVehicleCoat.value.x<a.uniforms.uVehicleCoat.value.x);assert(a.uniforms.uVehicleCoat.value.x<b.uniforms.uVehicleCoat.value.x);
assert(a.vertexShader.includes('vMeridianCoatCoord=vec2(dot(transformed'));assert(a.fragmentShader.includes('smoothstep(vec2(.13),vec2(.47),ft)'));
assert(a.fragmentShader.includes('fogColor*.90'));assert(!a.fragmentShader.includes('texture2D(uVehicle'));
const unknown={vertexShader:'void main(){}',fragmentShader:'void main(){}',uniforms:{}};combo.onBeforeCompile(unknown);assert.deepEqual(unknown.uniforms,{});
const d=fakeMat('Anodised metal'),cp=new T.Group().add(new T.Mesh(g,d));applyVehicleFinish(cp,up,{cockpit:true});assert.equal(full(d).uniforms.uVehicleCoat.value.z,0);
console.log('V9: paint/glass/matte, mixed boat batch, emissive/explicit exemptions, AA in object space, day/underwater shader paths, dashboard detail preserved.');
