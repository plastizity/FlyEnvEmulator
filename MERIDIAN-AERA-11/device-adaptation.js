// Runtime interaction capabilities, not an operating-system or UA guess.
// A mouse-primary touchscreen remains desktop until a trusted touch interaction.
export const capabilityQueries=['(pointer: coarse)','(pointer: fine)','(any-pointer: coarse)','(any-pointer: fine)','(hover: hover)','(any-hover: hover)'];
export function detectDevice(win,doc,lastTouch=false){
  const query=q=>{try{return win?.matchMedia?.(q)?.matches===true;}catch{return false;}};
  const [primaryCoarse,primaryFine,anyCoarse,anyFine,hover,anyHover]=capabilityQueries.map(query);
  const maxTouchPoints=Number(win?.navigator?.maxTouchPoints)||0;
  const touch=maxTouchPoints>0||primaryCoarse||anyCoarse||lastTouch||('ontouchstart' in (win||{}));
  // Coarse primary wins even if an optional mouse is connected. Fine-primary hybrids
  // only enter the mobile presentation after an actual touch, not just a small window.
  const classification=touch?(primaryCoarse||(!primaryFine&&!hover&&!anyFine&&!anyHover)?'mobile':'hybrid'):'desktop';
  const mobile=classification==='mobile'||classification==='hybrid'&&lastTouch;
  const vv=win?.visualViewport, num=(v,b)=>Number.isFinite(v)&&v>0?v:Number.isFinite(b)&&b>0?b:1;
  const width=num(vv?.width,win?.innerWidth),height=num(vv?.height,win?.innerHeight);
  const root=doc?.documentElement||doc?.body,orientation=win?.screen?.orientation;
  const angle=Number.isFinite(orientation?.angle)?orientation.angle:Number.isFinite(win?.orientation)?win.orientation:null;
  const fullscreenSupported=(typeof root?.requestFullscreen==='function'||typeof root?.webkitRequestFullscreen==='function')&&doc?.fullscreenEnabled!==false;
  return {classification,mobile,touch,primaryCoarse,primaryFine,anyCoarse,anyFine,hover,anyHover,maxTouchPoints,width,height,
    angle,screenOrientation:orientation?.type||(width>height?'landscape':'portrait'),landscape:width>height,
    fullscreenSupported,orientationAPISupported:!!orientation,orientationLockSupported:typeof orientation?.lock==='function',
    orientationSensor:!!win?.DeviceOrientationEvent,motionSensor:!!win?.DeviceMotionEvent,
    orientationPermissionRequired:typeof win?.DeviceOrientationEvent?.requestPermission==='function',
    motionPermissionRequired:typeof win?.DeviceMotionEvent?.requestPermission==='function',secure:win?.isSecureContext===true};
}
export function wantsMotion(preference,device){return preference==='motion'||preference==='auto'&&device.mobile;}
export function fallbackInput(preference,device){return preference==='keyboard'?'keyboard':preference==='touch'||device.mobile?'touch':'keyboard';}
