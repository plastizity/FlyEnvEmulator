// Static user-supplied model exhibit. No Flight object, propulsion, targeting,
// operation, launch or simulation state. A separate one-frame artwork preview.
import * as T from './vendor/three.module.min.js';
export function mountStaticExhibit(){
 // Museum entries appear alongside (not inside) the playable registry.
 // The row is a view-only action, never supplies a data-aircraft value.
 const rows=document.querySelectorAll?.('[data-static-exhibit]')||[];
 for(const btn of rows)btn.addEventListener('click',async()=>{
   if(document.getElementById('meridian-static-exhibit'))return;
   const overlay=document.createElement('div');overlay.id='meridian-static-exhibit';overlay.setAttribute('role','dialog');overlay.setAttribute('aria-label','RT-2PM 静态外观展品');
   overlay.style.cssText='position:fixed;inset:0;z-index:5000;display:grid;place-items:center;background:#06131ded;padding:14px;box-sizing:border-box';
   const panel=document.createElement('section');panel.style.cssText='width:min(740px,100%);max-height:92dvh;overflow:auto;padding:16px;box-sizing:border-box;border:1px solid #486278;border-radius:15px;background:#102334;color:#eef8ff';
   const h=document.createElement('h2');h.textContent='RT-2PM · 静态外观展品';h.style.cssText='margin:0 0 4px;font-size:20px';
   const note=document.createElement('p');note.textContent='用户提供的原始 3D 外观艺术模型，仅供查看。无飞行或发射功能。';note.style.cssText='margin:0 0 12px;color:#bad3e2;font-size:14px';
   const cvs=document.createElement('canvas');cvs.setAttribute('aria-label','静态外观预览');cvs.style.cssText='display:block;width:100%;height:min(44vh,320px);background:#21364a;border-radius:8px';
   const close=document.createElement('button');close.type='button';close.textContent='返回载具选择';close.style.cssText='margin-top:14px;padding:9px 18px;border:1px solid #7397a9;color:white;background:#284758;border-radius:8px';
   panel.appendChild(h);panel.appendChild(note);panel.appendChild(cvs);panel.appendChild(close);overlay.appendChild(panel);document.body.appendChild(overlay);close.focus();
   let renderer=null,art=null,closed=false;
   const dispose=()=>{closed=true;window.removeEventListener('resize',render);window.removeEventListener('keydown',onEscape);art?.vehicle?.dispose?.();renderer?.dispose();overlay.remove();btn.focus();};
   const onEscape=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();dispose();}};
   let render=()=>{};
   close.addEventListener('click',dispose);window.addEventListener('keydown',onEscape);
   try{
    const {createVehicle}=await import('./models/rt-2pm.js');
    if(closed)return;
    renderer=new T.WebGLRenderer({canvas:cvs,antialias:true});renderer.outputColorSpace=T.SRGBColorSpace;
    renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
    const scene=new T.Scene();scene.background=new T.Color(0x21364a);
    const camera=new T.PerspectiveCamera(40,1,.01,1000);
    art=createVehicle(T);scene.add(art);
    const box=new T.Box3().setFromObject(art),center=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3()),d=Math.max(size.x,size.y,size.z,1);
    scene.add(new T.HemisphereLight(0xe4f1ff,0x6a6d73,2.0));
    const light=new T.DirectionalLight(0xffedd1,2.6);light.position.set(2,4,3);scene.add(light);
    render=()=>{if(closed)return;const w=Math.max(1,cvs.clientWidth),h=Math.max(1,cvs.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;camera.position.copy(center).addScaledVector(new T.Vector3(.85,.62,.85).normalize(),d*1.9*Math.max(1,1/camera.aspect));camera.lookAt(center);camera.updateProjectionMatrix();renderer.render(scene,camera);};
    window.addEventListener('resize',render);render();
   }catch(e){if(!closed){note.textContent='当前浏览器无法建立第二个 WebGL 预览上下文；原始静态资产仍包含在离线包内。';cvs.hidden=true;}}
 });
}
