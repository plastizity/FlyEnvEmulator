// Stateless render-layer demand for the two established effect stages.
// These are visibility / execution gates, not new effect or vehicle algorithms.
const validStamp=({frameId,generation,selectionRevision})=>Number.isSafeInteger(frameId)&&frameId>0&&Number.isSafeInteger(generation)&&generation>0&&Number.isSafeInteger(selectionRevision)&&selectionRevision>=0;
const bools=(...args)=>args.every(v=>typeof v==='boolean');
export function planNearEffects({frameId,generation,selectionRevision,marine,journeyOn,started,crashed,aerostat,airflowEnabled}){
  if(!validStamp({frameId,generation,selectionRevision})||!bools(marine,journeyOn,started,crashed,aerostat,airflowEnabled))throw TypeError('Invalid near-effect rendering demand');
  const prepare=!marine||journeyOn,enabled=prepare&&!journeyOn&&started&&!crashed&&!aerostat;
  return Object.freeze({frameId,generation,selectionRevision,kind:'near-effects',
    wakeUpdate:prepare,airflowUpdate:prepare,wakeEnabled:enabled,airflowEnabled:enabled&&airflowEnabled});
}
export function planLateEffects({frameId,generation,selectionRevision,journeyOn,started,crashed,underwater,quality}){
  if(!validStamp({frameId,generation,selectionRevision})||!bools(journeyOn,started,crashed,underwater)||!['low','standard','high'].includes(quality))throw TypeError('Invalid late-effect rendering demand');
  return Object.freeze({frameId,generation,selectionRevision,kind:'late-effects',quality,
    airLifeSuppressed:underwater||quality==='low',jetEnabled:!journeyOn&&started&&!crashed&&!underwater});
}
