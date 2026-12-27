// Phone tilt -> normalized game input. This module never reads a vehicle or writes its pose.
// W3C Device Orientation (intrinsic Z-X'-Y'') and Screen Orientation (angle from natural frame).
// Relative/absolute orientation, with accelerationIncludingGravity as a low-dynamic fallback.
// W3C: https://www.w3.org/TR/orientation-event/#devicemotion-event
// The accelerometer reports +g along screen-up z at rest; down = -specific force.
// Raw values remain local, transient diagnostic data; no recording/network.
const RAD = Math.PI / 180;
const d = Object.freeze({ deadZone: 2.5 * RAD, maxTilt: 28 * RAD,
  sensorTauMs: 45, outputTau: 0.065, staleMs: 4000, commandStaleMs: 500, noDataMs: 2600, stableMs: 100 });
const messages = {
  off: '体感已关闭，可使用摇杆或键盘。',
  insecure: '当前页面不是安全上下文；可使用摇杆，或用 HTTPS 浏览器页面尝试体感。',
  unsupported: '浏览器未提供方向或运动传感器，可使用摇杆。',
  gesture: '请点按「启用体感」以开启。',
  requesting: '等待浏览器授权…',
  diagnostic: '仅测试传感器，尚未接入飞行控制。',
  denied: '方向传感器尚未获准；可使用摇杆，或在浏览器设置中允许后重试。',
  blocked: '浏览器未允许读取方向传感器，可使用摇杆。',
  portrait: '请横握手机；竖屏时可使用摇杆。',
  axes: '浏览器未报告屏幕旋转方向，可使用摇杆。',
  waiting: '等待方向传感器，请横握手机。',
  nodata: '未收到方向数据，可改用摇杆或检查浏览器权限。',
  centering: '请按平常姿势横握并保持片刻，以设置中位。',
  edge: '请保持屏幕左右边缘大致等高，再点校准。',
  active: '体感正常；右侧压低向右滚转，抬高远边抬头。',
  stale: '方向数据已中断，已释放体感控制。可使用摇杆。',
  paused: '页面不在前台，体感已暂停。'
};
const trustedGestures = new Set(['click', 'change', 'pointerup', 'pointerdown', 'touchend', 'keydown']);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const set3 = (v,x,y,z) => { v.x=x; v.y=y; v.z=z; return v; };
const vec = () => ({x:0,y:0,z:0});
const dot = (a,b) => a.x*b.x + a.y*b.y + a.z*b.z;

export class MotionControls {
  constructor({ window: win = globalThis.window, document: doc = win?.document,
    now = () => globalThis.performance.now() } = {}) {
    this.w=win; this.doc=doc; this.now=now; this.state='off'; this.enabled=false;
    this.sensitivity=1; this.calibrated=false; this.generation=0; this.destroyed=false;
    this.permissionState='not-requested'; this.monitoring=false; this.source=null;
    this.permissions={orientation:'not-requested',motion:'not-requested'};
    this._permissionPending={orientation:null,motion:null};
    this.samples=Object.fromEntries(['orientation','absolute','motion'].map(k=>[k,{events:0,valid:0,last:-Infinity,lastValid:-Infinity,raw:'—'}]));
    this._listenSince=-Infinity; this._invalidCount=0; this._lastValid=-Infinity; this._listeners=false; this._blur=false; this._pageHidden=false; this._wait=0; this._last=-Infinity;
    this.g=vec(); this.neutral=vec(); this.right=vec(); this.pitchBasis=vec(); this.anchor=vec();
    this._start=-Infinity; this._angle=NaN; this._land=false; this._sin=0; this._cos=1;
    this._out={pitch:0,roll:0}; this._info={}; this._pitch=0; this._roll=0;
    this._service = e => this._sample(e,'orientation');
    this._absolute = e => this._sample(e,'absolute');
    this._motion = e => this._sample(e,'motion');
    this._orient = () => this._syncScreen(this.now());
    this._visibility = () => this._restart(this.now());
    this._onBlur = () => {this._blur=true; this._restart(this.now());};
    this._onFocus = () => {this._blur=false; this._restart(this.now());};
    this._pageHide = () => {this._pageHidden=true; this._restart(this.now());};
    this._pageShow = () => {this._pageHidden=false; this._blur=false; this._restart(this.now());};
    this._syncScreen(this.now());
  }
  _supported() {return !!(this.w && this.w.isSecureContext === true && (this.w.DeviceOrientationEvent||this.w.DeviceMotionEvent));}
  _hidden() {return this._blur || this._pageHidden || !!this.doc?.hidden;}
  _zero() {this._out.pitch=0; this._out.roll=0; return this._out;}
  _syncScreen(t) {
    const s=this.w?.screen?.orientation, legacy=this.w?.orientation;
    const a=Number.isFinite(s?.angle) ? s.angle : (Number.isFinite(legacy) ? legacy : NaN);
    const angle=Number.isFinite(a) ? ((a%360)+360)%360 : NaN;
    const type=s?.type || '';
    const land=type.startsWith('landscape') ? true : type.startsWith('portrait') ? false :
      (Number.isFinite(legacy) ? Math.abs(legacy)%180===90 :
      Number.isFinite(this.w?.innerWidth) && this.w.innerWidth>this.w.innerHeight);
    if(Object.is(angle,this._angle) && land===this._land) return;
    this._angle=angle; this._land=land;
    this._sin=Math.sin(angle*RAD); this._cos=Math.cos(angle*RAD);
    if(this.enabled) this._restart(t);
  }
  _clear() {
    this.calibrated=false; this._last=-Infinity; this._lastValid=-Infinity; this._invalidCount=0; this._start=-Infinity;
    this._pitch=0; this._roll=0; this._zero();
  }
  _expire(t) {
    // The spec permits change-only events. A quiet interval must release the game input but
    // must not turn the next movement into a new grip. Screen/page changes DO reset the grip.
    this._last=-Infinity; this._start=-Infinity; this._pitch=this._roll=0; this._zero();
    this.state='stale'; this._wait=t;
  }
  _restart(t) {
    if(!this.enabled) return;
    this._clear(); this._wait=t;
    this.state=this._hidden()?'paused':!this._land?'portrait':
      !Number.isFinite(this._angle)?'axes':'waiting';
  }
  _listen(attach) {
    if(attach===this._listeners) return;
    this._listeners=attach;
    const meth=attach?'addEventListener':'removeEventListener';
    const on=(target,name,fn)=>target?.[meth]?.(name,fn);
    const allowed=k=>['granted','unobservable'].includes(this.permissions[k]);
    if(!attach||allowed('orientation')){on(this.w,'deviceorientation',this._service);
      on(this.w,'deviceorientationabsolute',this._absolute);}
    if(!attach||allowed('motion'))on(this.w,'devicemotion',this._motion);
    on(this.w?.screen?.orientation,'change',this._orient);
    on(this.w,'orientationchange',this._orient);
    on(this.w,'resize',this._orient); on(this.w?.visualViewport,'resize',this._orient);
    on(this.doc,'fullscreenchange',this._orient); on(this.doc,'webkitfullscreenchange',this._orient);
    on(this.doc,'visibilitychange',this._visibility);
    on(this.w,'blur',this._onBlur); on(this.w,'focus',this._onFocus);
    on(this.w,'pagehide',this._pageHide); on(this.w,'pageshow',this._pageShow);
  }
  // Both permission APIs are called synchronously within the actual user gesture.
  startDiagnosticsFromGesture(event){return this._begin(event,false);}
  enableFromGesture(event,{retryDenied=false}={}){return this._begin(event,true,retryDenied);}
  async _begin(event,enable,retryDenied=false) {
    if(this.destroyed) return false;
    const retryChannel=retryDenied&&Object.values(this.permissions).some(p=>p==='denied'||p==='blocked');
    if(!retryChannel&&this.enabled && enable && !['nodata','stale'].includes(this.state))return true;
    if(this.state==='requesting')return false;
    if(this.w?.isSecureContext!==true){this.permissionState='insecure';this.state='insecure';return false;}
    // Test both streams independently: an exposed API is not proof that a sensor delivers data.
    const apis={orientation:this.w?.DeviceOrientationEvent,motion:this.w?.DeviceMotionEvent};
    if(!apis.orientation&&!apis.motion){this.permissionState='unsupported';this.state='unsupported';return false;}
    if(event?.isTrusted!==true || !trustedGestures.has(event.type) ||
       this.w.navigator?.userActivation?.isActive===false){this.state='gesture';return false;}
    if(this.monitoring&&retryChannel){this._listen(false);this.monitoring=false;this.enabled=false;this.source=null;this._clear();}
    if(this.monitoring){
      const t=this.now();this.enabled=enable;this.source=null;this._clear();this._listenSince=t;
      this._listen(false);this._listen(true);this._syncScreen(t);
      if(enable)this._restart(t);else this.state='diagnostic';
      return true;
    }
    const token=++this.generation;
    this.permissionState='requesting'; this.state='requesting';
    const requests=Object.entries(apis).map(([name,api])=>{
      if(!api){this.permissions[name]='unsupported';return null;}
      if(typeof api.requestPermission!=='function'){this.permissions[name]='unobservable';return null;}
      if(this._permissionPending[name])return this._permissionPending[name];
      if(this.permissions[name]==='granted'||(!retryDenied&&['denied','blocked'].includes(this.permissions[name])))return null;
      this.permissions[name]='requesting';
      try{
        // Record the browser result even if gameplay changes modes while the prompt
        // is open. Generation still prevents an obsolete request activating input.
        const pending=Promise.resolve(api.requestPermission()).then(result=>{
          this.permissions[name]=result==='granted'?'granted':'denied';
        },err=>{this.permissions[name]=err?.name==='NotAllowedError'?'denied':'blocked';})
          .finally(()=>{if(this._permissionPending[name]===pending)this._permissionPending[name]=null;});
        this._permissionPending[name]=pending;return pending;
      }catch(err){this.permissions[name]=err?.name==='NotAllowedError'?'denied':'blocked';return null;}
    });
    if(requests.some(Boolean))await Promise.all(requests);
    if(token!==this.generation||this.destroyed)return false;
    const values=Object.values(this.permissions);
    this.permissionState=values.includes('granted')?'granted':values.includes('unobservable')?'unobservable':
      values.includes('denied')?'denied':'blocked';
    if(!['granted','unobservable'].includes(this.permissionState)){this.state=this.permissionState;return false;}
    this._blur=false;this._pageHidden=false;this.monitoring=true;this.enabled=enable;
    const t=this.now();this._listenSince=t;this._syncScreen(t);
    if(enable)this._restart(t);else this.state='diagnostic';
    this._listen(true);return true;
  }
  disable() {
    ++this.generation;
    if(this.permissionState==='requesting')this.permissionState='not-requested';
    this.monitoring=false;this.enabled=false;this.source=null;this._listen(false);this._clear();
    this.state='off';return true;
  }
  dispose() {this.destroyed=true; this.disable();}
  setSensitivity(value) {
    const v=typeof value==='number'?value:Number.parseFloat(value);
    if(Number.isFinite(v)) this.sensitivity=clamp(v,0.5,2);
    return this.sensitivity;
  }
  _canSample() {return this.enabled && !this._hidden() && this._land && Number.isFinite(this._angle);}
  _sample(e,source='orientation') {
    if(!this.monitoring)return;
    const t=this.now(), stream=this.samples[source]; this._syncScreen(t);
    stream.events++;stream.last=t;
    const fmt=v=>Number.isFinite(v)?v.toFixed(2):'—';
    let nx,ny,z;
    if(source==='motion'){
      const a=e?.accelerationIncludingGravity, linear=e?.acceleration;
      stream.raw='含重力 '+[a?.x,a?.y,a?.z].map(fmt).join(' / ')+' m/s²；无重力 '+[linear?.x,linear?.y,linear?.z].map(fmt).join(' / ')+' m/s²；角速度 '+[e?.rotationRate?.alpha,e?.rotationRate?.beta,e?.rotationRate?.gamma].map(fmt).join(' / ')+' °/s；间隔 '+fmt(e?.interval)+' ms';
      if(![a?.x,a?.y,a?.z].every(Number.isFinite)){this._invalidCount++;return;}
      const remove=[linear?.x,linear?.y,linear?.z].every(Number.isFinite);
      nx=-a.x+(remove?linear.x:0);ny=-a.y+(remove?linear.y:0);z=-a.z+(remove?linear.z:0);
      const norm=Math.hypot(nx,ny,z);
      // Under strong translations gravity-only inference is unreliable; reject outliers.
      if(norm<6.5||norm>13.2){this._invalidCount++;return;}
      nx/=norm;ny/=norm;z/=norm;
    }else{
      stream.raw='α '+fmt(e?.alpha)+'° / β '+fmt(e?.beta)+'° / γ '+fmt(e?.gamma)+'°';
      if(!Number.isFinite(e?.beta)||!Number.isFinite(e?.gamma)||Math.abs(e.beta)>180||Math.abs(e.gamma)>90){this._invalidCount++;return;}
      const b=e.beta*RAD,q=e.gamma*RAD,cb=Math.cos(b);
      nx=Math.sin(q)*cb;ny=-Math.sin(b);z=-Math.cos(q)*cb;
    }
    stream.valid++;stream.lastValid=t;this._lastValid=t;
    if(!this._canSample())return;
    // Use lower-priority gravity streams only when the preferred sensors have not
    // supplied fresh values. Switching sensor type forces re-centering rather than
    // inheriting a grip from potentially different reference conventions.
    const current=this.source;
    const fresh=k=>this.samples[k].lastValid>=this._listenSince&&t-this.samples[k].lastValid<=700;
    if(source!=='orientation'&&fresh('orientation'))return;
    if(source==='motion'&&fresh('absolute'))return;
    if(source!=='orientation'&&!current&&t-this._listenSince<700)return;
    const x=nx*this._cos-ny*this._sin,y=nx*this._sin+ny*this._cos;
    if(this.source!==source){this.source=source;this.calibrated=false;this._last=-Infinity;this._start=-Infinity;
      this._pitch=this._roll=0;this._zero();}
    const dt=t-this._last;
    if(dt>d.staleMs || dt<0){this._expire(t); set3(this.g,x,y,z);}
    else {
      const a=-Math.expm1(-dt/(source==='motion'?160:d.sensorTauMs));
      const X=this.g.x+(x-this.g.x)*a, Y=this.g.y+(y-this.g.y)*a, Z=this.g.z+(z-this.g.z)*a;
      const l=Math.hypot(X,Y,Z);
      if(l>1e-6) set3(this.g,X/l,Y/l,Z/l); else set3(this.g,x,y,z);
    }
    this._last=t;
    if(!this.calibrated){
      // Quiet posture window; also works when an event-driven browser sends only one resting sample.
      if(!Number.isFinite(this._start) || this.anchor.x*x+this.anchor.y*y+this.anchor.z*z<0.99939){
        this._start=t; set3(this.anchor,x,y,z);
      }
      this.state='centering'; this._tryAuto(t);
    }
    if(this.calibrated){this.state='active'; this._targets();}
  }
  _tryAuto(t) {
    if(!this.calibrated && Number.isFinite(this._start) && t-this._start>=d.stableMs) this._centerOnSample();
  }
  _centerOnSample() {
    // Build an orthonormal tangent frame at the calibrated grip. Raw Euler subtraction would
    // wrap near +/-180 and couple pitch to roll when the phone is held tilted toward the user.
    const n=this.g, k=Math.hypot(n.y,n.z);
    if(k<0.2){this.calibrated=false; this._pitch=this._roll=0; this._zero(); this.state='edge'; return false;}
    set3(this.neutral,n.x,n.y,n.z);
    set3(this.right,k,-n.x*n.y/k,-n.x*n.z/k);
    set3(this.pitchBasis,0,n.z/k,-n.y/k);
    this._pitch=this._roll=0; this._zero(); this.calibrated=true; this.state='active'; return true;
  }
  recenter() {
    const t=this.now(); this._refresh(t);
    if(!this._canSample() || !Number.isFinite(this._last) || t-this._last>d.staleMs) return false;
    return this._centerOnSample();
  }
  _targets() {
    // Work in the calibrated forward hemisphere; upside-down posture is not a valid command.
    const k=dot(this.g,this.neutral);
    if(k<=0){this._pitch=this._roll=0; return;}
    this._pitch=Math.atan2(dot(this.g,this.pitchBasis),k);
    this._roll=Math.atan2(dot(this.g,this.right),k);
  }
  _command(angle) {
    const u=Math.max(0,Math.abs(angle)-d.deadZone);
    return u===0 ? 0 : Math.sign(angle)*Math.min(1,u*this.sensitivity/(d.maxTilt-d.deadZone));
  }
  _refresh(t) {
    this._syncScreen(t);
    if(!this._canSample()) return;
    if(Number.isFinite(this._last)){
      if(t<this._last || ((t-this._last>d.commandStaleMs && (Math.abs(this._pitch)>d.deadZone || Math.abs(this._roll)>d.deadZone)) || (t-this._last>d.staleMs))){
        this._expire(t);
      }else this._tryAuto(t);
    }else if(this.state==='waiting' && t-this._wait>=d.noDataMs) this.state='nodata';
  }
  resetCalibration(){if(this.enabled)this._restart(this.now());else this._zero();}
  // Reuses a mutable object. Consume immediately; do not retain it as historical state.
  read(dtSeconds,allowInput=true) {
    const t=this.now(); this._refresh(t);
    if(!allowInput || !this._canSample() || this.state!=='active' || !this.calibrated) return this._zero();
    const dt=Number.isFinite(dtSeconds)?clamp(dtSeconds,0,0.10):0;
    const a=-Math.expm1(-dt/d.outputTau);
    const p=this._command(this._pitch), r=this._command(this._roll);
    this._out.pitch+=(p-this._out.pitch)*a; this._out.roll+=(r-this._out.roll)*a;
    if(Math.abs(this._out.pitch-p)<1e-5) this._out.pitch=p;
    if(Math.abs(this._out.roll-r)<1e-5) this._out.roll=r;
    return this._out;
  }
  status() {
    this._refresh(this.now());
    const s=this._info;
    s.state=this.state; s.message=messages[this.state]; s.enabled=this.enabled;s.monitoring=this.monitoring;
    s.calibrated=this.calibrated; s.sensitivity=this.sensitivity; s.landscape=this._land;
    s.supported=this._supported();
    s.requested=this.monitoring||this.state==='requesting';s.active=this.state==='active'&&this.calibrated;
    s.retryable=['off','insecure','unsupported','gesture','denied','blocked','nodata','stale'].includes(this.state);
    s.hasFreshData=Number.isFinite(this._lastValid)&&this.now()-this._lastValid<=d.staleMs;s.canCalibrate=this._canSample()&&s.hasFreshData&&Number.isFinite(this._last);
    s.permissionState=this.permissionState;s.source=this.source;s.lastControlSampleMs=Number.isFinite(this._last)?this._last:null;
    const motionAPI=!!this.w?.DeviceMotionEvent, orientationAPI=!!this.w?.DeviceOrientationEvent;
    const fs=!!(this.doc?.fullscreenElement||this.doc?.webkitFullscreenElement);
    const diag=s.diagnostics??=(Object.create(null));
    diag.orientation=(this._land?'横屏':'竖屏')+' · '+(Number.isFinite(this._angle)?this._angle+'°':'方向角未知');
    diag.fullscreen=fs?'已全屏':'非全屏';
    diag.secureContext=this.w?.isSecureContext===true?'安全上下文'+(this.w.location?.protocol==='file:'?'（本地文件）':''):'非安全上下文';
    diag.sensorAPI='方向：'+(orientationAPI?'有':'无')+' · 运动：'+(motionAPI?'有':'无');
    const permissionLabels={'not-requested':'未请求',requesting:'等待响应',granted:'已授权',unobservable:'无显式授权接口（状态不可查询）',denied:'已拒绝',blocked:'请求失败/策略阻止',insecure:'安全上下文不满足',unsupported:'方向 API 不可用'};
    diag.permission=permissionLabels[this.permissionState]||'未知';
    if(this.permissionState==='not-requested'&&(typeof this.w?.DeviceOrientationEvent?.requestPermission==='function'||typeof this.w?.DeviceMotionEvent?.requestPermission==='function'))diag.permission='需要用户手势授权（未请求）';
    diag.permissionOrientation=permissionLabels[this.permissions.orientation]||'未知';
    diag.permissionMotion=permissionLabels[this.permissions.motion]||'未知';
    const time=this.now();
    const streams=s.streams??={};
    for(const [key,sample] of Object.entries(this.samples)){
      const numeric=streams[key]??={};
      numeric.events=sample.events;numeric.valid=sample.valid;
      numeric.lastEventMs=Number.isFinite(sample.last)?sample.last:null;
      numeric.lastValidMs=Number.isFinite(sample.lastValid)?sample.lastValid:null;
      numeric.eventAgeMs=Number.isFinite(sample.last)?Math.max(0,time-sample.last):null;
      numeric.validAgeMs=Number.isFinite(sample.lastValid)?Math.max(0,time-sample.lastValid):null;
      numeric.raw=sample.raw;
      diag[key+'Events']=sample.events+' 次事件 / '+sample.valid+' 次有效；最近事件 '+(Number.isFinite(sample.last)?Math.max(0,time-sample.last).toFixed(0)+'ms前':'—')+'；最近有效 '+(Number.isFinite(sample.lastValid)?Math.max(0,time-sample.lastValid).toFixed(0)+'ms前':'—');
      diag[key+'Raw']=sample.raw;
    }
    diag.listenerState=this._listeners?['orientation','motion'].filter(k=>['granted','unobservable'].includes(this.permissions[k])).map(k=>k==='orientation'?'direction+absolute':'motion').join(' / '):'未注册';
    diag.source=({orientation:'方向传感器（相对）',absolute:'方向传感器（绝对）',motion:'加速度倾角备用（非陀螺仪）'})[this.source]||'未接入控制';
    const policy=this.doc?.permissionsPolicy||this.doc?.featurePolicy;
    diag.policy=['accelerometer','gyroscope','magnetometer'].map(name=>{try{return name+': '+(policy?.allowsFeature?policy.allowsFeature(name)?'允许':'阻止':'不可查询');}catch{return name+': 不可查询';}}).join(' / ');
    diag.sensorData=s.hasFreshData?'有效数据':Number.isFinite(this._lastValid)?(s.active?'静止或无新数据':'数据已中断'):this._invalidCount?'仅收到无效数据':'未收到有效数据';
    diag.availableSource=Object.keys(this.samples).filter(k=>time-this.samples[k].lastValid<=d.staleMs).join(' / ')||'无近期有效数据';
    diag.calibration=this.calibrated?'已校准':this.state==='centering'?'等待中位稳定':this.state==='edge'?'握持姿态不适合校准':'未校准';
    diag.normalizedPitchRoll=this._out.pitch.toFixed(3)+' / '+this._out.roll.toFixed(3);
    s.rawPitch=this.calibrated?this._pitch/RAD:null;s.rawRoll=this.calibrated?this._roll/RAD:null;
    s.normalizedPitch=this._out.pitch;s.normalizedRoll=this._out.roll;
    diag.pitchRoll=this.calibrated?(this._pitch/RAD).toFixed(0)+'° / '+(this._roll/RAD).toFixed(0)+'°':'— / —';
    diag.controlMode=s.active?'体感':'摇杆 / 键盘';diag.fallbackReason=s.active?'无':s.message;
    return s;
  }
}
