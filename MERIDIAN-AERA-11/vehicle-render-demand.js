// Stateless render-layer work plan. No scene/asset/simulation ownership.
// This migration preserves the old rendering gates, rather than inventing
// extra culling/demand policies. It may be scheduled against an accepted view.
export function planVehiclePresentation({frameId,generation,mode,observation=false,external=false,observationView=false}){
  if(!Number.isSafeInteger(frameId)||frameId<1||!Number.isSafeInteger(generation)||generation<1||!Number.isInteger(mode)||mode<0||mode>2||
    [observation,external,observationView].some(v=>typeof v!=='boolean'))throw TypeError('Invalid VehiclePresentation demand');
  const kind=observation?'observation':external?'external':'internal',internal=kind==='internal';
  return Object.freeze({frameId,generation,mode,kind,
    modelPose:internal,
    exteriorVisible:internal&&(mode!==1||observationView),
    cockpitVisible:internal&&mode===1&&!observationView,
    cockpitPose:internal&&mode===1,
    modelUpdate:internal,
    exteriorLOD:internal&&(mode!==1||observationView),
    externalDecor:kind==='external'});
}
