// MERIDIAN V28 — Cloud taxonomy and reusable visual configuration.
// Classification follows WMO International Cloud Atlas, not an atmospheric forecast.
// The numeric ranges below are MERIDIAN procedural guide ranges (metres MSL,
// approximate temperate regime), NOT WMO definitions or measured cloud bounds.
// Render groups are implementation categories; species/features are not genera.
// https://cloudatlas.wmo.int/en/clouds-genera.html
// https://cloudatlas.wmo.int/en/some-useful-concepts-levels.html
// https://cloudatlas.wmo.int/en/cloud-classification-summary.html
const range=(a,b)=>Object.freeze([a,b]);
const entry=(genus,name,zh,family,base,depth,span,density,optical,morphology,windResponse)=>Object.freeze({
 genus,name,zh,family,baseMSLRangeM:range(...base),verticalExtentM:range(...depth),
 horizontalExtentM:range(...span),densityScale:density,opticalDepthScale:optical,
 morphology,windResponse
});
export const CLOUD_TYPES=Object.freeze({
 Cu:entry('Cu','Cumulus','积云','convective',[250,2300],[150,5500],[250,8500],1,1,'lobed liquid towers; near-level condensation base','low-to-middle steering'),
 Cb:entry('Cb','Cumulonimbus','积雨云','convective',[400,2400],[5000,14000],[6000,65000],1,1,'deep towers, glaciated anvil; optional mamma/pileus','height-varying shear; upper steering'),
 Sc:entry('Sc','Stratocumulus','层积云','stratiform',[200,2000],[150,1000],[2000,160000],.8,.9,'broad cellular rolls with gaps','low-layer steering'),
 St:entry('St','Stratus','层云','stratiform',[0,1500],[100,650],[5000,200000],.72,.75,'continuous, low flat sheet','low-layer steering'),
 Ac:entry('Ac','Altocumulus','高积云','convective',[2200,6500],[150,1200],[500,15000],.76,.68,'small middle-level rounded patches; local lenses possible','middle steering'),
 As:entry('As','Altostratus','高层云','stratiform',[2000,7000],[500,2700],[10000,240000],.63,.75,'broad smooth translucent sheet','middle steering'),
 Ns:entry('Ns','Nimbostratus','雨层云','stratiform',[400,3800],[1600,6500],[12000,270000],.92,1.35,'optically thick diffuse rain/snow layer','lower-to-middle steering'),
 Ci:entry('Ci','Cirrus','卷云','ice',[5500,12500],[70,900],[4000,130000],.20,.24,'fibrous thin filaments','upper steering'),
 Cs:entry('Cs','Cirrostratus','卷层云','ice',[5500,12500],[100,1200],[15000,280000],.18,.22,'broad translucent high ice veil','upper steering'),
 Cc:entry('Cc','Cirrocumulus','卷积云','ice',[5500,12500],[60,500],[1500,70000],.34,.43,'fine ice grains or ripples','upper steering')
});
export const CLOUD_GENERA=Object.freeze(Object.keys(CLOUD_TYPES));
export const CLOUD_SPECIES=Object.freeze({
 CuHumilis:Object.freeze({genus:'Cu',name:'humilis',zh:'淡积云',morphology:'flat shallow lobes'}),
 CuMediocris:Object.freeze({genus:'Cu',name:'mediocris',zh:'中积云',morphology:'moderate vertical growth'}),
 CuCongestus:Object.freeze({genus:'Cu',name:'congestus',zh:'浓积云',morphology:'buoyant cauliflower towers'}),
 AcLenticularis:Object.freeze({genus:'Ac',name:'lenticularis',zh:'荚状高积云',morphology:'stationary orographic lenses'})
});
export const CLOUD_FEATURES=Object.freeze({
 mamma:Object.freeze({kind:'supplementary',name:'mamma',zh:'乳状云底',genus:'Cb'}),
 pileus:Object.freeze({kind:'accessory',name:'pileus',zh:'幞状云',genus:'Cu/Cb'}),
 incus:Object.freeze({kind:'supplementary',name:'incus',zh:'砧状云顶',genus:'Cb'}),
 undulatus:Object.freeze({kind:'variety',name:'undulatus',zh:'波状云',genus:'Sc/Ac/Cc/St/As/Cs'})
});
export const cloudGenusForConvective=(species)=>species==='cumulonimbus'?'Cb':species==='altocumulus'||species==='lenticularis'?'Ac':'Cu';
