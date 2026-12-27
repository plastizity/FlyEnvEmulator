// Optional, bounded performance recorder. GPU queries are asynchronous; an
// unmeasurable/dropped sample is null, not a 0-ms sample or a CPU estimate.
const STAGES=['physics','effects','terrain','submit','hud'];
const capacity=180,scratch=new Float64Array(capacity);
const q=(sorted,f)=>sorted[Math.max(0,Math.ceil(f*sorted.length)-1)] ?? null;
export class FramePerf {
  constructor(gl,now=()=>performance.now()){
    this.gl=gl;this.now=now;this.enabled=false;this.ext=undefined;this.pending=[];this.active=null;
    this.glEpoch=1;this.glLost=false;this.queryBroken=false;this.status='not-requested';
    this.samples=Array.from({length:6},()=>new Float64Array(capacity));this.clear();
  }
  clear(){
    this._live(); // Physical loss can precede delivery of the canvas loss event.
    if(this.active)this.endGPU(false);
    this._dropPending();this.n=0;this.slot=0;this.tick=0;this.frameId=0;this.prev=0;this.keepFrame=false;
  }
  _forget(){this.gpuMs=null;this.gpuIssuedFrame=null;this.gpuArrivedFrame=null;}
  _delete(query){if(!query||!this._live())return;try{this.gl.deleteQuery(query);}catch{this.queryBroken=true;this.status='driver-error';}}
  _dropPending(){for(const entry of this.pending)this._delete(entry.query);this.pending.length=0;this._forget();}
  _driverError(){this.queryBroken=true;this.status='driver-error';this._dropPending();}
  contextLost(){
    if(this.glLost)return;
    this.glLost=true;++this.glEpoch;this.active=null;this.pending.length=0;this._forget();this.status='context-lost';
    // The application deliberately reloads after context loss. Invalid query
    // objects are not ended, polled, or deleted on the lost context.
  }
  _live(){if(!this.glLost&&this.gl?.isContextLost?.())this.contextLost();return !this.glLost;}
  set(on){
    on=!!on;if(on===this.enabled)return;
    this.clear();this.enabled=on;
    if(this.glLost){this.status='context-lost';return;}
    if(on&&this.ext===undefined){const gl=this.gl;
      try{this.ext=gl?.getExtension?.('EXT_disjoint_timer_query_webgl2')??null;
        if(!gl?.createQuery||!gl?.beginQuery||!gl?.endQuery||!gl?.deleteQuery||!gl?.getQueryParameter||!gl?.getParameter)this.ext=null;
      }catch{this.ext=null;this._driverError();}}
    if(!this.queryBroken)this.status=on?(this.ext?'sampling':'unavailable'):'disabled';
  }
  begin(rawMs,frameId){
    if(!this.enabled)return;
    ++this.tick;this.frameId=Number.isSafeInteger(frameId)?frameId:this.tick;
    this.keepFrame=this.tick>1&&Number.isFinite(rawMs)&&rawMs>0;
    if(this.keepFrame)this.samples[0][this.slot]=rawMs;
    // The arrival frame is not the frame that the query timed. Never wait for
    // QUERY_RESULT; poll on a small, bounded cadence and only after availability.
    if(this.ext&&!this.queryBroken&&!this.glLost&&this.tick%12===1){
      const gl=this.gl;
      try{
        if(this._live()){
          if(gl.getParameter(this.ext.GPU_DISJOINT_EXT)){this._dropPending();this.status='disjoint';}
          else if(this.pending.length){
            const head=this.pending[0];
            if(gl.getQueryParameter(head.query,gl.QUERY_RESULT_AVAILABLE)){
              const ns=gl.getQueryParameter(head.query,gl.QUERY_RESULT);
              this.pending.shift();
              // Availability when polled does not prove that the result remained
              // valid across the actual RESULT read. Recheck live + disjoint.
              const validAfterRead=this._live()&&!gl.getParameter(this.ext.GPU_DISJOINT_EXT);
              this._delete(head.query);
              if(this._live()&&!validAfterRead&&!this.queryBroken){this._dropPending();this.status='disjoint';}
              else if(validAfterRead&&!this.glLost&&!this.queryBroken&&head.epoch===this.glEpoch&&Number.isFinite(ns)&&ns>=0){
                this.gpuMs=ns/1e6;this.gpuIssuedFrame=head.frame;this.gpuArrivedFrame=this.frameId;this.status='valid';
              }else{this._forget();if(!this.glLost&&!this.queryBroken)this.status='invalid-result';}
            }
          }
        }
      }catch{this._driverError();}
    }
    this.prev=this.now();
  }
  mark(index){
    if(!this.enabled)return;
    const t=this.now();
    if(this.keepFrame)this.samples[index+1][this.slot]=Math.max(0,t-this.prev);
    this.prev=t;
  }
  _current(){return this.gl.CURRENT_QUERY!==undefined&&typeof this.gl.getQuery==='function'?
    this.gl.getQuery(this.ext.TIME_ELAPSED_EXT,this.gl.CURRENT_QUERY):undefined;}
  beginGPU(frameId=this.frameId){
    if(!this.enabled||!this.ext||this.glLost||this.queryBroken||this.active||this.tick%12!==2||this.pending.length>=3)return false;
    const gl=this.gl;let x=null;
    try{
      if(!this._live())return false;
      // Never nest a TIME_ELAPSED query owned by a different GL consumer.
      if(this._current()){this.status='query-target-busy';return false;}
      x=gl.createQuery();if(!x)return false;
      gl.beginQuery(this.ext.TIME_ELAPSED_EXT,x);
      const current=this._current();
      if(current!==undefined&&current!==x){this._delete(x);this.status='query-not-started';return false;}
      this.active={query:x,frame:frameId,epoch:this.glEpoch};return this.active;
    }catch{
      // A driver/test callback may throw after beginning. Close only a proven
      // owner, never a different consumer's target; disable future GPU samples.
      try{if(x&&this._live()&&this._current()===x)gl.endQuery(this.ext.TIME_ELAPSED_EXT);}catch{}
      this._delete(x);this._driverError();return false;
    }
  }
  endGPU(complete=true,expected=this.active){
    const entry=this.active;if(!entry||entry!==expected)return;
    this.active=null;
    try{
      if(!this._live())return;
      const current=this._current();
      if(current!==undefined&&current!==entry.query){this._delete(entry.query);this._driverError();return;}
      this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
      if(complete&&this.enabled&&entry.epoch===this.glEpoch&&this._live())this.pending.push(entry);
      else this._delete(entry.query);
    }catch{this._delete(entry.query);this._driverError();}
  }
  end(){if(this.keepFrame){this.n=Math.min(capacity,this.n+1);this.slot=(this.slot+1)%capacity;}}
  snapshot(){
    let sum=0;for(let i=0;i<this.n;i++){sum+=this.samples[0][i];scratch[i]=this.samples[0][i];}
    const sorted=scratch.subarray(0,this.n);sorted.sort();const stages={};
    for(let j=0;j<STAGES.length;j++){let mean=0;for(let i=0;i<this.n;i++)mean+=this.samples[j+1][i];
      stages[STAGES[j]]=this.n?mean/this.n:null;}
    const age=this.gpuIssuedFrame===null?null:this.frameId-this.gpuIssuedFrame;
    return {frames:this.n,fps:sum?1000*this.n/sum:null,p50:q(sorted,.50),p95:q(sorted,.95),stages,
      gpuSupported:!!this.ext&&!this.glLost&&!this.queryBroken,gpuStatus:age!==null&&age>180?'stale':this.status,
      gpuMs:age===null||age<0||age>180?null:this.gpuMs,gpuIssueFrame:this.gpuIssuedFrame,gpuArrivalFrame:this.gpuArrivedFrame,gpuAgeFrames:age,glEpoch:this.glEpoch};
  }
}
