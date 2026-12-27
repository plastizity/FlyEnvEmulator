// MERIDIAN lightweight cryosphere. Signed unitY = sin(latitude), not degrees.
// Heights are metres MSL; never pass camera-relative height (AGL) for climate.
// Temperature and the precipitation split are procedural climate proxies, not a
// forecast/standard-atmosphere profile. All finite zeroes are meaningful.
const limit=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const step01=(lo,hi,v)=>{const t=limit((v-lo)/(hi-lo),0,1);return t*t*(3-2*t);};
const sinLatSq=y=>{const a=limit(y,-1,1);return a*a;};

export function temperatureK(unitY,mslM){
 const s=sinLatSq(unitY),z=limit(mslM,-500,11000);
 // Smooth latitude climatology plus a tropospheric lapse rate. Above the
 // tropopause the value is capped, not a thermospheric simulation.
 return 299.65-30*s-9*s*s*s-.00645*z;
}
export function precipitationPhase(tempK,out={}){
 out.liquidFraction=step01(272.15,275.15,tempK);
 out.solidFraction=1-out.liquidFraction;
 return out;
}
export function seaIceCoverage(unitY){
 const s=sinLatSq(unitY);
 // Buffered marine climatology, not instantaneous air temperature. Chilled
 // saline water has a broad marginal-ice band around its freezing point.
 const seaT=300-34.5*s*s;
 return 1-step01(269.15,272.65,seaT);
}
// Freshwater is a *separate* domain: apply only to a mapped lake footprint at
// its authoritative water-surface MSL, not to a blue pixel or an ocean shelf.
export function lakeIceCoverage(unitY,surfaceMsl){
 return 1-step01(269.15,273.15,temperatureK(unitY,surfaceMsl));
}
// slope = 1 - dot(normalized outward terrain normal, unit radial);
// 0=level, 0.5=60 degree face. humidityIndex = [0,1], not relative humidity.
// Snowline is an equilibrium appearance index, not a stored precipitation total.
export function snowCoverage(unitY,surfaceMsl,slope=0,humidityIndex=.5){
 const retained=temperatureK(unitY,surfaceMsl)+4*(.5-limit(humidityIndex,0,1));
 return (1-step01(267.15,274.15,retained))*(1-.93*step01(.18,.6,limit(slope,0,1)));
}

