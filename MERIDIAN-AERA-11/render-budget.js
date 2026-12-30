// Host frame intervals are the feedback signal. No synthetic frames, GPU
// stalls, or coupling to simulation time. Lower indices spend more on detail.
export const TARGET_FPS=30;
const budgetMs=1000/TARGET_FPS;
const steps=[
  // pixel ratio at 1366x768 / phone, global optics, nearby volumes
  [1.00,1.28,0,'balanced'],
  [ .94,1.17,1,'balanced'],
  [ .86,1.08,1,'balanced'],
  [ .78,1.00,1,'balanced'],
  [ .72, .94,2,'balanced'],
  [ .66, .86,2,'economy'],
  [ .60, .78,2,'economy'],
  [ .55, .72,2,'economy']
];

// Keep the display grid stable while the world shader workload varies.
// A user's explicit 1x setting is honoured even on larger monitors.
export function displayLayout(w,h,scale,profile,layered){
  const pixels=w*h,hand=profile.mobile;
  const nominal=Math.min(1,Math.sqrt((hand?440000:1110000)/pixels));
  const output=layered?Math.max(scale,Math.min(profile.foregroundScale??1,
    Math.sqrt((hand?620000:1200000)/pixels))):scale;
  const reservation=layered?Math.max(scale,nominal*(hand?1.17:1)):scale;
  const width=Math.max(1,Math.floor(w*scale)),height=Math.max(1,Math.floor(h*scale));
  return Object.freeze({output,width,height,capacityWidth:Math.max(width,Math.ceil(w*reservation)),
    capacityHeight:Math.max(height,Math.ceil(h*reservation)),modelPixels:Math.round(h)});
}

export class RenderBudget {
  constructor(){
    this.mobile=false;this.mode='auto';this.level=2;this.width=0;this.height=0;this.dpr=1;
    this.view='air';this.cockpit=false;
    this.frameBins=new Uint32Array(51);this.p95Ms=null;
    this.cpuConstrained=false;this.lastCpu=null;this.missRatio=0;this.revisions=0;this.lastMean=null;this._publish();this.reset();
  }
  reset(){
    this.overruns=0;this.cpu=0;this.samples=0;
    this.frameBins.fill(0);this.stress=0;
    this.warm=5;this.elapsed=0;this.frames=0;this.slow=0;this.good=0;
  }
  _publish(){
    const [laptop,phone,detailLevel,volume]=steps[this.level],auto=this.mode==='auto';
    // A phone's CSS dimensions are usually much smaller than its panel. Only
    // scale the WebGL surface. The DOM and instrument canvases stay independent.
    const pixels=Math.max(1,this.width*this.height);
    const cap=this.mobile?Math.min(phone,Math.sqrt(440000/pixels)*phone):Math.min(laptop,Math.sqrt(1110000/pixels)*laptop);
    const scale=Math.min(this.dpr,Math.max(.42,Math.floor(cap*100)/100));
    // The sky is culled underwater. Spend that margin on reef geometry
    // for one more tier, with the original low tier on constrained phones.
    const keepReef=this.view==='dive'&&!this.mobile&&!this.cpuConstrained;
    const quality=auto?(this.level>=(keepReef?6:5)?'low':'standard'):this.mode;
    const detail=auto?detailLevel:quality==='low'?2:0;
    const surface=auto&&this.view==='surface';
    const clouds=auto?(surface&&this.level>=4?'economy':volume):({low:'economy',standard:'medium',high:'high'})[quality];
    // Geometry has a separate cost on integrated GPUs. Retain a fine
    // margin for turns, scaling the extra slope and skyline splits first.
    const land=auto?[1,1,1,.94,.85,.70,.56,.46][this.level]:
      ({high:1,standard:.92,low:.52})[quality];
    // In the helm view most distant ground is a thin skyline. Preserve
    // near geometry and vessel resolution before spending more on it.
    const coast=surface&&this.level>=3?(this.cockpit?.76:.88):1;
    const relief=Math.min(land*coast,this.mobile?.64:1);
    // Freeze the near-field geometry policy across automatic pixel tiers.
    // On a busy main thread defer tile jobs while the last coherent cut stays.
    const nearRelief=auto?(this.mobile?.64:1):relief;
    const foregroundScale=Math.min(this.dpr,this.mobile?1.17:1);
    const service=auto&&this.cpuConstrained?(surface?.50:.62):1;
    this.profile=Object.freeze({mode:this.mode,level:this.level,mobile:this.mobile,target:TARGET_FPS,
      scale,foregroundScale,quality,detail,clouds,relief,nearRelief,service});
    this.revisions++;
  }
  setView(marine,underwater,cockpit){
    const view=underwater?'dive':marine?'surface':'air';
    if(this.view===view&&this.cockpit===cockpit)return false;
    this.view=view;this.cockpit=cockpit;
    if(this.mode!=='auto')return false;
    this._publish();
    // Don't charge a camera cut or a new medium's first shader to steady state.
    this.warm=Math.max(this.warm,2);
    return true;
  }
  configure(width,height,dpr,mobile){
    dpr=Number.isFinite(dpr)&&dpr>0?dpr:1;
    if(this.width===width&&this.height===height&&this.dpr===dpr&&this.mobile===mobile)return false;
    if(this.mobile!==mobile||!this.width)this.level=mobile?3:2;
    this.cpuConstrained=false;
    this.width=width;this.height=height;this.dpr=dpr;this.mobile=mobile;
    this._publish();this.reset();return true;
  }
  select(mode){
    if(!['auto','standard','low','high'].includes(mode)||this.mode===mode)return false;
    this.cpuConstrained=false;this.mode=mode;this._publish();this.reset();return true;
  }
  // Wall time spent before submitting graphics. No synchronous GL queries.
  notePreparation(ms){
    if(!this.warm&&Number.isFinite(ms)&&ms>=0){
      this.cpu+=Math.min(70,ms);this.samples++;
    }
  }
  sample(ms,autoScale=true){
    if(!(ms>0)||ms>1000){this.reset();return false;}
    if(this.warm){this.warm--;return false;}
    if(!autoScale&&this.mode!=='auto')return false;
    // A lone driver stall, aircraft change or GC must not blur the world.
    if(ms>budgetMs*1.28)this.overruns++;
    this.frameBins[Math.min(50,Math.floor(ms/2))]++;
    this.elapsed+=Math.min(ms,72);this.frames++;
    if(this.elapsed<820||this.frames<9)return false;
    const mean=this.lastMean=this.elapsed/this.frames;
    const misses=this.missRatio=this.overruns/this.frames;
    let rank=Math.ceil(.95*this.frames),bin=0;
    while(bin<50&&rank>this.frameBins[bin])rank-=this.frameBins[bin++];
    this.p95Ms=bin*2+1;
    this.frameBins.fill(0);
    // Wait for two windows of repeated long frames. A single compilation
    // or collection can't force a downgrade, even on a slow display.
    this.stress=this.p95Ms>budgetMs*1.5&&this.overruns>=3?this.stress+1:0;
    const cpu=this.lastCpu=this.samples?this.cpu/this.samples:null;
    this.elapsed=0;this.frames=0;this.overruns=0;this.samples=0;this.cpu=0;
    const wasBusy=this.cpuConstrained;
    this.cpuConstrained=this.mode==='auto'&&cpu!==null&&cpu>(wasBusy?8:14);
    const repeated=misses>.14&&mean>budgetMs*.87;
    this.slow=mean>budgetMs*1.018||repeated?this.slow+1:0;
    this.good=mean<budgetMs*.775&&misses<.07&&!this.stress?this.good+1:0;
    // When preparation alone exceeds the frame interval, reduce upload
    // pressure first. Resolution cannot solve time spent outside the GPU.
    const cpuBound=this.cpuConstrained&&(!wasBusy||cpu>mean*.80);
    const move=cpuBound?0:mean>budgetMs*1.45?2:mean>budgetMs*1.04||this.slow>=2||this.stress>=2?1:this.good>=5?-1:0;
    const index=Math.min(steps.length-1,Math.max(this.mobile?1:0,this.level+move));
    if(this.level===index&&this.cpuConstrained===wasBusy)return false;
    this.level=index;this._publish();this.reset();return true;
  }
  snapshot(){return {...this.profile,view:this.view,cockpit:this.cockpit,p95BucketMs:this.p95Ms,
    meanMs:this.lastMean,missRate:this.missRatio,preparationMs:this.lastCpu,revisions:this.revisions};}
}
