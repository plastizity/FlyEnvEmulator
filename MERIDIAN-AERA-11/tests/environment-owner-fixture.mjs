// Tests only: synthetic fixed camera requests for the *real independent owners*.
// No production fallback, priority override, authority cache, or legacy Terrain facade.
import {TerraDisplay} from '../terra-display.js';
import {HydrosphereDisplay} from '../hydrosphere-display.js';
import {CryosphereDisplay} from '../cryosphere-display.js';
import {PLANET_LIGHT_GLSL} from '../natural-light.js';
import {R,WORLD_SEED,terrainFeatureSite,landMask,elevation} from '../terrain.js';
export function surfaceFixture(scene,sun,weather=null){
 const hydrosphere=new HydrosphereDisplay(),terra=new TerraDisplay(scene,sun,hydrosphere.uniforms);
 hydrosphere.attach(terra.material);
 const source=hydrosphere.bindSource(weather,weather?.seed??null,0);
 const cryosphere=new CryosphereDisplay({parent:terra.group,site:terrainFeatureSite(7),R,seed:WORLD_SEED,waterMask:landMask,elevation,terrainUniforms:terra.material.uniforms,lightGLSL:PLANET_LIGHT_GLSL});
 let next=0;
 function stamp(eye,origin,time=terra.material.uniforms.uOceanTime.value,weatherEnabled=!!weather,quality='standard'){
  const frameId=++next,glEpoch=1,simulationTimeS=time;
  const view=Object.freeze({frameId,glEpoch,simulationTimeS,eye:Object.freeze(eye.toArray()),origin:Object.freeze(origin.toArray())});
  const renderRequest=Object.freeze({frameId,glEpoch,view,simulationTimeS,quality,underwater:false,environmentEnabled:weatherEnabled});
  const world=Object.freeze({weatherSeed:weather?.seed??null,weatherEnabled,terrainSeed:WORLD_SEED,radiusM:R,timeSeconds:simulationTimeS});
  return Object.freeze({frameId,glEpoch,simulationTimeS,view,renderRequest,world,quality,underwater:false,environmentEnabled:weatherEnabled});
 }
 function prepare(eye,origin,time=terra.material.uniforms.uOceanTime.value,weatherEnabled=!!weather,quality='standard'){
  const ef=stamp(eye,origin,time,weatherEnabled,quality);
  hydrosphere.prepare(ef,eye,origin,source,()=>{});
  terra.prepareView(eye,origin,ef.view);
  cryosphere.update(eye,true);
  return ef;
 }
 function prepareTerrainOnly(eye,origin){const ef=stamp(eye,origin);terra.prepareView(eye,origin,ef.view);return ef;}
 function dispose(){cryosphere.dispose();hydrosphere.dispose();terra.dispose();}
 return {terra,hydrosphere,cryosphere,source,prepare,prepareTerrainOnly,stamp,dispose};
}
