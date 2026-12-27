// Global, regional and local views all use one world seed.
import {WORLD_SEED} from './terrain.js';
import {sampleAtlas,previewSpec,fineSpec} from './terrain-atlas.js';
import {workerEntry} from './terra-channel.js';
export const MAP_OVERLAY_CSS = `
#fh-shell #fh-map[role="button"]{pointer-events:auto;cursor:zoom-in;touch-action:manipulation}
#fh-shell #fh-map[role="button"]:hover{border-color:#b2ddc7}
#fh-shell .fh-map-overlay{position:absolute;inset:0;z-index:120;pointer-events:auto;color:#e8f0dd;
  display:flex;align-items:flex-start;justify-content:center;background:rgba(4,15,19,.86);
  padding:calc(max(8px,env(safe-area-inset-top)) + 54px) max(8px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(8px,env(safe-area-inset-left));overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain}
/* Keep the original aircraft heading instrument visible above the map, not a second heading display. */
#fh-shell[data-map-open="true"] .fh-compass{z-index:121;top:max(8px,env(safe-area-inset-top));pointer-events:none}
#fh-shell .fh-map-overlay[hidden]{display:none!important}
#fh-shell .fh-map-window{display:flex;flex-direction:column;gap:6px;overflow:hidden;width:min(100%,1100px);height:min(100%,720px);min-height:156px;margin-block:auto;flex-shrink:0;
  border:1px solid #7b9d90;border-radius:8px;background:#0b2025;padding:clamp(6px,1.2vw,15px);box-shadow:0 24px 70px #0006}
#fh-shell .fh-map-head,#fh-shell .fh-map-tools{display:flex;align-items:center;justify-content:space-between;gap:8px;flex:0 0 auto;min-width:0}
#fh-shell .fh-map-head h2{margin:0;font-size:clamp(15px,2vw,23px);line-height:1.2;letter-spacing:.045em}
#fh-shell .fh-map-head small{display:block;color:#a7c2b4;font-size:10px}
#fh-shell .fh-map-tools{flex-wrap:wrap;gap:3px 10px;font-size:12px}
#fh-shell .fh-map-tools label{display:flex;align-items:center;gap:6px;min-width:0;flex:1 1 130px}
#fh-shell .fh-map-tools output{font:600 12px var(--fh-mono);min-width:46px;color:#ffd5a0}
#fh-shell .fh-map-tools input[type=range]{pointer-events:auto;flex:1;min-width:45px;width:100%;height:38px;accent-color:#edbf81;touch-action:pan-x}
#fh-shell .fh-map-overlay button{background:#203a3b;border:1px solid #94b3a47a;border-radius:5px;padding:5px 10px;min-height:40px;white-space:nowrap;touch-action:manipulation}
#fh-shell .fh-map-overlay button:active{background:#40635c}
#fh-shell .fh-map-body{position:relative;min-height:0;flex:1 1 auto;overflow:hidden;background:#101f25;border:1px solid #98c6b14d}
#fh-shell .fh-map-body canvas{display:block;width:100%;height:100%;min-height:0;touch-action:none;cursor:grab}
#fh-shell .fh-map-body canvas:active{cursor:grabbing}
#fh-shell .fh-map-compass{position:absolute;left:7px;top:7px;width:60px;height:60px;display:grid;grid-template:repeat(3,1fr)/repeat(3,1fr);align-items:center;justify-items:center;
  background:#0c2024da;border:1px solid #9cc1b15c;border-radius:50%;font:700 10px var(--fh-mono);color:#e7eddb;pointer-events:none}
#fh-shell .fh-map-compass b:nth-child(1){grid-area:1/2;color:#ffc98f}
#fh-shell .fh-map-compass b:nth-child(2){grid-area:2/3}
#fh-shell .fh-map-compass b:nth-child(3){grid-area:3/2}
#fh-shell .fh-map-compass b:nth-child(4){grid-area:2/1}
#fh-shell .fh-map-compass b:nth-child(5){grid-area:2/2;color:#b8d7cb;font-size:15px}
#fh-shell .fh-map-foot{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:1px 10px;
  color:#b3c8b9;font-size:11px;flex:0 0 auto}
#fh-shell .fh-map-foot b{color:#f1e7cf;font:600 11px var(--fh-mono)}
#fh-shell .fh-map-legend i{display:inline-block;width:9px;height:9px;background:#f34b50;border:1px solid #ffe9dd;border-radius:50%;margin-right:4px}
@media (max-width:600px), (max-height:430px) {
  #fh-shell .fh-map-window{gap:3px;padding:6px}
  #fh-shell .fh-map-overlay{padding-top:calc(max(8px,env(safe-area-inset-top)) + 39px)}
  #fh-shell .fh-map-head small{display:none}
  #fh-shell .fh-map-overlay button{min-height:36px;padding:4px 7px;font-size:12px}
  #fh-shell .fh-map-tools input[type=range]{height:31px}
  #fh-shell .fh-map-compass{width:46px;height:46px;font-size:9px;left:4px;top:4px}
  #fh-shell .fh-map-compass b:nth-child(5){font-size:12px}
}
#fh-shell .fh-map-window{background:#101e2a;border-color:#435663;border-radius:12px}
#fh-shell .fh-map-head small,#fh-shell .fh-map-foot{color:#acc1cf}
#fh-shell .fh-map-tools input[type=range]{accent-color:#69dccb}
#fh-shell .fh-map-overlay button{background:#223849;border-color:#486478}
#fh-shell .fh-map-pin,#fh-shell .fh-map-gauge{position:absolute;pointer-events:none;background:#071a26e8;color:#f3f6f7;bottom:10px;padding:7px 11px;border-radius:5px;font-size:12px}
#fh-shell .fh-map-pin{left:10px}
#fh-shell .fh-map-pin small{display:block;color:#acccd2;font:11px var(--fh-mono);margin-top:3px}
#fh-shell .fh-map-gauge{right:10px}
#fh-shell .fh-map-gauge b{display:block;text-align:center;white-space:nowrap;border:solid #deebee;border-width:0 1px 2px;padding-bottom:2px;font:11px var(--fh-mono)}
#fh-shell .fh-map-body:after{content:'';width:25px;height:25px;top:50%;left:50%;transform:translate(-50%,-50%);position:absolute;pointer-events:none;background:linear-gradient(#fff,#fff) center/1px 100% no-repeat,linear-gradient(#fff,#fff) center/100% 1px no-repeat;filter:drop-shadow(0 1px 1px #000)}
@media(max-width:510px){#fh-shell .fh-map-pin,#fh-shell .fh-map-gauge{padding:5px;font-size:11px}#fh-shell .fh-map-pin small{font-size:10px}}
`;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const wrapLon=x=>((x+180)%360+360)%360-180;
const validPoint=t=>t&&Number.isFinite(t.lat)&&Number.isFinite(t.lon);
const MAX_ZOOM=8192;
export const scenicMapZoom=value=>Math.exp(Math.log(MAX_ZOOM)*clamp(Number(value)||0,0,100)/100);
export function scenicMapProjection(width,height,zoom,lat,lon) {
  const w=Math.max(1,width),h=Math.max(1,height);
  const z=clamp(Number(zoom)||1,1,MAX_ZOOM),scale=Math.min(w/360,h/180)*z;
  const halfLat=h/(2*scale);
  const centerLat=z<=1+1e-6||halfLat>=90?0:clamp(Number(lat)||0,-90+halfLat,90-halfLat);
  const centerLon=z<=1+1e-6?0:wrapLon(Number(lon)||0);
  return {w,h,z,scale,centerLat,centerLon,px:longitude=>w/2+(longitude-centerLon)*scale,py:latitude=>h/2-(latitude-centerLat)*scale};
}
function label(lat,lon) {
  const angle=(a,pos,neg)=>Math.abs(a).toFixed(2)+'°'+(a<0?neg:pos);
  return angle(lat,'N','S')+' · '+angle(wrapLon(lon),'E','W');
}

export class MapOverlay {
  constructor(owner) {
    this.owner=owner;this.doc=owner.root.ownerDocument||document;
    this.win=this.doc.defaultView||window;
    this.mini=owner.mapCanvas;this.opened=false;this.zoom=1;this.follow=true;this.lat=0;this.lon=0;
    this.t=null;this.lastPaint=-Infinity;this.paintCount=0;this.listeners=[];this.drag=null;
    const style=this.doc.createElement('style');style.textContent=MAP_OVERLAY_CSS;owner.root.appendChild(style);this.style=style;
    const node=this.doc.createElement('div');node.id='fh-map-overlay';node.classList.add('fh-map-overlay');
    node.hidden=true;node.setAttribute('role','dialog');node.setAttribute('aria-modal','true');node.setAttribute('aria-label','展开的程序景观地图');
    node.innerHTML='<section class="fh-map-window"><header class="fh-map-head"><div><h2>地形图</h2><small>北向上 · 滚轮或滑杆缩放，拖动定位 · 程序生成星球</small></div><button id="fh-map-close" type="button" aria-label="关闭地图">返回飞行 ×</button></header><div class="fh-map-body"><canvas id="fh-map-large" width="800" height="400" aria-label="红点为当前位置，橙线为已走过的轨迹"></canvas><div class="fh-map-pin"><b id="fh-map-field"></b><small id="fh-map-resolution"></small></div><div class="fh-map-gauge"><b id="fh-map-distance"></b></div><div class="fh-map-compass" aria-label="地图方向：北上、东右、南下、西左"><b>N</b><b>E</b><b>S</b><b>W</b><b>↑</b></div></div><div class="fh-map-tools"><label>缩放 <input id="fh-map-zoom" type="range" min="0" max="100" step="1" value="0" aria-label="大地图缩放"><output id="fh-map-scale">1.0×</output></label><button id="fh-map-recenter" type="button">回到红点</button></div><footer class="fh-map-foot"><span class="fh-map-legend"><i></i>当前位置 · <b id="fh-map-position">––</b></span><span><span id="fh-map-follow">跟随中</span></span></footer></section>';
    owner.root.appendChild(node);this.node=node;
    const id=name=>node.querySelector('#'+name);
    this.readout=id('fh-map-field');this.resolution=id('fh-map-resolution');this.bar=id('fh-map-distance');
    this.canvas=id('fh-map-large');this.slider=id('fh-map-zoom');this.scaleText=id('fh-map-scale');this.closeButton=id('fh-map-close');
    this.recenterButton=id('fh-map-recenter');this.positionText=id('fh-map-position');this.followText=id('fh-map-follow');
    this.slider.value='0';
    this.mini.setAttribute('role','button');this.mini.setAttribute('tabindex','0');this.mini.setAttribute('aria-haspopup','dialog');this.mini.setAttribute('aria-controls','fh-map-overlay');this.mini.setAttribute('aria-expanded','false');
    this.mini.setAttribute('title','点击或按 Enter 展开世界地图');
    this.listen(this.mini,'click',e=>{e.preventDefault?.();e.stopPropagation?.();this.open();});
    this.listen(this.mini,'keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault?.();e.stopPropagation?.();this.open();}});
    this.listen(this.closeButton,'click',e=>{e.stopPropagation?.();this.close();});
    this.listen(this.recenterButton,'click',e=>{e.stopPropagation?.();this.recenter();});
    this.listen(this.slider,'input',()=>this.setZoomValue(this.slider.value));
    this.listen(this.canvas,'wheel',e=>{if(!this.opened)return;e.preventDefault?.();e.stopPropagation?.();const delta=Number(e.deltaY)||0;if(delta)this.setZoomValue(Number(this.slider.value)-Math.sign(delta)*7);},{passive:false});
    this.listen(this.canvas,'pointerdown',e=>this.beginDrag(e));
    this.listen(this.canvas,'pointermove',e=>this.moveDrag(e));
    for(const event of ['pointerup','pointercancel','lostpointercapture'])this.listen(this.canvas,event,e=>this.endDrag(e));
    // Release held controls on map open. While open, don't let keydowns (incl.
    // arrow changes on the slider) reach flight action handlers. Keyups are
    // still allowed through, so a key held before open cannot remain stuck.
    this.listen(this.win,'keydown',e=>{
      if(!this.opened)return;
      if(e.key==='Escape'){e.preventDefault?.();e.stopImmediatePropagation?.();this.close();return;}
      if(e.key==='Tab'){e.stopImmediatePropagation?.();const controls=[this.closeButton,this.slider,this.recenterButton];const at=controls.indexOf(this.doc.activeElement);const next=e.shiftKey?(at<=0?2:at-1):(at<0||at===2?0:at+1);e.preventDefault?.();controls[next]?.focus?.({preventScroll:true});return;}
      e.stopImmediatePropagation?.();
      if(e.target!==this.slider&&!['Enter',' '].includes(e.key))e.preventDefault?.();
    },{capture:true});
    this.listen(this.win,'resize',()=>{if(this.opened)this.paint();});
  }
  listen(node,event,handler,opts){if(node){node.addEventListener(event,handler,opts);this.listeners.push([node,event,handler,opts]);}}
  open(){
    if(this.opened||!this.owner.started||this.owner.help||this.owner.crashed)return false;
    this.opened=true;this.owner.root.dataset.mapOpen='true';this.node.hidden=false;this.mini.setAttribute('aria-expanded','true');
    this.owner.liftAll?.();this.resumeOnClose=!this.owner.paused;
    if(this.resumeOnClose)this.owner.cb.onPause?.(true);
    this.follow=true;this.syncCenter();this.paint();this.closeButton?.focus?.({preventScroll:true});return true;
  }
  close({resume=true,focus=true}={}){
    if(!this.opened)return false;
    this.releaseAtlas();this.opened=false;this.owner.root.dataset.mapOpen='false';this.node.hidden=true;this.mini.setAttribute('aria-expanded','false');this.drag=null;
    const restore=this.resumeOnClose;this.resumeOnClose=false;
    if(resume&&restore)this.owner.cb.onPause?.(false);
    if(focus)this.mini.focus?.({preventScroll:true});return true;
  }
  update(t,now=performance.now()){
    if(validPoint(t)){
      // Small immutable copy: no alias to flight state or model geometry.
      this.t={lat:clamp(t.lat,-90,90),lon:wrapLon(t.lon)};
      if(this.opened&&(now<this.lastPaint||now-this.lastPaint>=150)){this.syncCenter();this.paint(now);}
    }
  }
  syncCenter(){if(this.follow&&validPoint(this.t)){this.lat=this.t.lat;this.lon=this.t.lon;}}
  recenter(){this.follow=true;this.syncCenter();if(this.opened)this.paint();}
  setZoomValue(v){
    const n=clamp(Number(v)||0,0,100);this.slider.value=String(n);this.zoom=scenicMapZoom(n);this.syncCenter();
    if(this.zoom<=1+1e-6){this.follow=true;this.syncCenter();}if(this.opened)this.paint();
  }
  beginDrag(e){
    if(!this.opened||this.zoom<=1+1e-6||this.drag||e.button>0)return;
    const rect=this.canvas.getBoundingClientRect?.();if(!rect?.width||!rect?.height)return;
    this.follow=false;const p=this.projection();
    this.lat=p.centerLat;this.lon=p.centerLon;
    this.drag={id:e.pointerId,x:e.clientX,y:e.clientY,scaleX:this.canvas.width/rect.width/p.scale,scaleY:this.canvas.height/rect.height/p.scale};
    this.canvas.setPointerCapture?.(e.pointerId);e.preventDefault?.();e.stopPropagation?.();
  }
  moveDrag(e){
    const d=this.drag;if(!d||d.id!==e.pointerId)return;
    this.lon=wrapLon(this.lon-(e.clientX-d.x)*d.scaleX);this.lat=clamp(this.lat+(e.clientY-d.y)*d.scaleY,-90,90);
    this.lat=this.projection().centerLat;d.x=e.clientX;d.y=e.clientY;this.paint();
    e.preventDefault?.();e.stopPropagation?.();
  }
  endDrag(e){
    if(this.drag?.id!==e.pointerId)return;this.drag=null;
    if(this.canvas.hasPointerCapture?.(e.pointerId))this.canvas.releasePointerCapture?.(e.pointerId);
    e.stopPropagation?.();
  }
  projection(){return scenicMapProjection(this.canvas.width,this.canvas.height,this.zoom,this.lat,this.lon);}
  resizeCanvas(){
    const r=this.canvas.getBoundingClientRect?.();
    if(!(r?.width>0&&r?.height>0))return; // headless fixture / hidden mount
    const dpr=clamp(Number(this.win.devicePixelRatio)||1,1,2);
    const w=Math.max(1,Math.min(1800,Math.round(r.width*dpr))),h=Math.max(1,Math.min(1200,Math.round(r.height*dpr)));
    if(this.canvas.width!==w)this.canvas.width=w;if(this.canvas.height!==h)this.canvas.height=h;
  }
  releaseAtlas(){
    this.renderId=(this.renderId||0)+1;
    clearTimeout(this.atlasTimer);clearTimeout(this.watchdog);
    this.worker?.terminate();this.worker=null;this.workerReady=false;
    for(const url of this.urls||[])URL.revokeObjectURL(url);
    this.urls=[];this.atlasKey='';this.sheet=null;this.pending=null;this.recentSheets=[];
    this.node.dataset.relief='idle';
  }
  refine(p){
    if(!this.win.setTimeout||!this.readout||!this.win.ImageData)return;
    const {w,h,centerLon:lon,centerLat:lat,scale,z:zoom}=p;
    const key=[w,h,lon,lat,scale].join('/');
    if(this.atlasKey===key)return;
    this.atlasKey=key;
    const id=this.renderId=(this.renderId||0)+1;
    clearTimeout(this.atlasTimer);clearTimeout(this.watchdog);this.pending=null;
    this.recentSheets??=[];
    const previous=this.recentSheets.find(s=>s.key===key);
    if(previous){
      this.sheet=previous;this.node.dataset.relief='ready';this.node.dataset.engine=previous.engine;
      this.readout.textContent=previous.readout;this.resolution.textContent=previous.resolution;
      return;
    }
    const mobile=this.win.innerWidth<850||this.owner.root.dataset.touchDevice==='true';
    const ratio=Math.min(1,(mobile?350:610)/Math.max(w,h));
    const width=Math.max(4,Math.round(w*ratio)),height=Math.max(4,Math.round(h*ratio));
    const spec={width,height,lat,lon,progressive:true,adaptive:true,dx:w/scale/width,dy:h/scale/height,zoom};
    this.readout.textContent='正在采样地表…';
    this.node.dataset.relief='sampling';
    const apply=(result,engine,quick=false)=>{
      if(id!==this.renderId||!this.opened||result.seed!==WORLD_SEED)return;
      if(!quick){clearTimeout(this.watchdog);this.pending=null;}
      const {width,height}=result;
      const sheet=this.doc.createElement('canvas');sheet.width=width;sheet.height=height;
      sheet.getContext('2d').putImageData(new this.win.ImageData(result.rgba,width,height),0,0);
      this.sheet={sheet,p};this.node.dataset.engine=engine;
      this.node.dataset.relief=quick?'preview':'ready';
      const {interval,centerM,form,spacing}=result;
      const detail=spacing>=1000?(spacing/1000).toFixed(1)+' km':Math.round(spacing)+' m';
      this.readout.textContent='中心  '+form+'  ·  海拔 '+Math.round(centerM)+' m';
      this.resolution.textContent=(quick?'细化中…  ':'')+(zoom<48?'全球概览':'地形采样 '+detail)+(interval?'  ·  等高距 '+interval+' m':'');
      if(!quick){
       this.recentSheets.unshift({sheet,p,key,engine,readout:this.readout.textContent,resolution:this.resolution.textContent});
       if(this.recentSheets.length>3)this.recentSheets.pop();
      }
      this.paint();
    };
    const fallback=()=>{
      if(!this.pending||this.pending.id!==id)return;
      this.pending=null;clearTimeout(this.watchdog);
      this.worker?.terminate();this.worker=null;this.workerReady=false;
      const small=this.node.dataset.relief==='preview'?null:previewSpec(spec);
      const start=performance.now();
      let quick=!!small,gen=sampleAtlas(small||spec);
      const run=()=>{
        if(id!==this.renderId||!this.opened)return;
        const end=performance.now()+5;
        do{const s=gen.next();if(s.done){
          apply(s.value,'local',quick);if(!quick)return;
          quick=false;gen=sampleAtlas(fineSpec(spec,small,performance.now()-start));
        }}while(performance.now()<end);
        this.atlasTimer=setTimeout(run,0);
      };
      run();
    };
    this.atlasTimer=setTimeout(()=>{
      const watch=()=>{clearTimeout(this.watchdog);this.watchdog=setTimeout(fallback,15000);};
      this.pending={id,fallback,apply,spec,watch};
      try{
        if(!this.worker){
          this.urls??=[];
          const port=this.worker=new this.win.Worker(workerEntry(this.urls,true),{type:this.urls.length?'classic':'module',name:'meridian-terra-'+WORLD_SEED});
          port.onerror=e=>{e.preventDefault?.();if(this.worker===port)this.pending?.fallback()};
          port.onmessageerror=()=>{if(this.worker===port)this.pending?.fallback()};
          port.onmessage=({data})=>{
            if(port!==this.worker)return;
            if(data.ready&&data.seed===WORLD_SEED){
              for(const url of this.urls)URL.revokeObjectURL(url);
              this.urls=[];this.workerReady=true;
              if(this.pending){this.pending.watch();port.postMessage({id:this.pending.id,spec:this.pending.spec});}
            }else if(data.failed||data.ready)this.pending?.fallback();
            else if(this.pending&&data.id===this.pending.id){
              this.pending.watch();
              if(data.result)this.pending.apply(data.result,'worker',data.quick);
            }
          };
        }
        if(this.workerReady)this.worker.postMessage({id,spec});
        watch();
      }catch{fallback();}
    },100);
  }
  paintDetail(ctx,p){
    this.refine(p);
    const old=this.sheet;
    if(old){
      const k=p.scale/old.p.scale;
      const x=p.w/2+wrapLon(old.p.centerLon-p.centerLon)*p.scale;
      const y=p.py(old.p.centerLat);
      if(k>=.25&&k<=8)ctx.drawImage(old.sheet,x-old.p.w*k*.5,y-old.p.h*k*.5,old.p.w*k,old.p.h*k);
    }
    if(!this.bar)return;
    const m=Math.max(1e-6,111195*Math.cos(p.centerLat*Math.PI/180)/p.scale);
    const px=this.canvas.getBoundingClientRect().width/p.w;
    const estimate=m*92/px,decade=10**Math.floor(Math.log10(estimate));
    const dist=(estimate>=5*decade?5:estimate>=2*decade?2:1)*decade;
    this.bar.style.width=Math.max(1,px*dist/m)+'px';
    this.bar.textContent=dist>=1000?Math.round(dist/1000)+' km':Math.round(dist)+' m';
  }
  paint(now=performance.now()){
    if(!this.opened)return;this.resizeCanvas();this.lastPaint=now;++this.paintCount;
    this.scaleText.textContent=this.zoom.toFixed(1)+'×';this.followText.textContent=this.follow?'跟随中':'手动浏览';
    const t=this.t;if(validPoint(t)){this.positionText.textContent=label(t.lat,t.lon);}
    const ctx=this.canvas.getContext('2d');if(!ctx)return;
    const p=this.projection(),{w,h,scale,px,py,z}=p;
    const atlas=this.owner.mapBase;
    const y0=py(90),y1=py(-90),worldW=360*scale,worldH=180*scale;
    const shifts=z<=1+1e-6?[0]:[-360,0,360];
    ctx.clearRect(0,0,w,h);ctx.fillStyle='#0d1920';ctx.fillRect(0,0,w,h);
    // The thumbnail is visible only while the requested viewport is being sampled.
    for(const shift of shifts){const x=px(-180+shift);if(x>w||x+worldW<0)continue;
      ctx.fillStyle='#183034';ctx.fillRect(x,y0,worldW,worldH);if(atlas&&z<100)ctx.drawImage(atlas,x,y0,worldW,worldH);
    }
    ctx.save();ctx.beginPath();const clipX=z<=1+1e-6?Math.max(0,px(-180)):0;
    const clipR=z<=1+1e-6?Math.min(w,px(180)):w;ctx.rect(clipX,Math.max(0,y0),Math.max(0,clipR-clipX),Math.max(0,Math.min(h,y1)-Math.max(0,y0)));ctx.clip();
    this.paintDetail(ctx,p);
    const span=Math.min(w,h)/scale,unit=10**Math.floor(Math.log10(span/4));
    const step=unit*(span>=unit*20?5:span>=unit*8?2:1);
    ctx.strokeStyle='rgba(209,240,246,.19)';ctx.lineWidth=Math.max(.95,w/1000);ctx.beginPath();
    const left=p.centerLon-w/(2*scale),south=p.centerLat-h/(2*scale);
    for(let a=Math.ceil(south/step)*step;a<=south+h/scale;a+=step){ctx.moveTo(0,py(a));ctx.lineTo(w,py(a));}
    for(let a=Math.ceil(left/step)*step;a<=left+w/scale;a+=step){ctx.moveTo(px(a),0);ctx.lineTo(px(a),h);}
    ctx.stroke();
    const path=this.owner.track;
    if(path?.length>1){ctx.strokeStyle='#ffc182';ctx.lineWidth=Math.max(1.7,w/600);ctx.beginPath();
      let last=null;
      for(const pt of path){
        if(!validPoint(pt)){last=null;continue;}
        if(last){const start=wrapLon(last.lon),end=start+wrapLon(pt.lon-start);
          for(const shift of [-360,0,360]){const x0=px(start+shift),x1=px(end+shift);
            if(Math.max(x0,x1)>=0&&Math.min(x0,x1)<=w){ctx.moveTo(x0,py(last.lat));ctx.lineTo(x1,py(pt.lat));}}
        }last=pt;
      }ctx.stroke();
    }
    ctx.restore();
    if(validPoint(t)){
      const size=Math.max(6,Math.min(10,w/95));
      for(const shift of [-360,0,360]){
        const x=px(t.lon+shift),y=py(t.lat);if(x< -size||x>w+size||y< -size||y>h+size)continue;
        ctx.beginPath();ctx.arc(x,y,size+2,0,Math.PI*2);ctx.fillStyle='#122328';ctx.fill();
        ctx.beginPath();ctx.arc(x,y,size,0,Math.PI*2);ctx.fillStyle='#f34b50';ctx.fill();ctx.strokeStyle='#fff1dc';ctx.lineWidth=1.5;ctx.stroke();
      }
    }
  }
  destroy(){this.close({resume:false,focus:false});for(const [node,event,handler,opts] of this.listeners)node.removeEventListener(event,handler,opts);this.listeners.length=0;this.node.remove?.();this.style.remove?.();}
}
