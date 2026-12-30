// AERA-02 · synchronous bridge between declared frame domains and existing
// native visual owners. Not a second atmosphere, scheduler or clock.
// AERA owns execution and immutable context; adapters own borrowed native
// resources. Live Three vectors are accepted only during these calls and
// never retained as frame stamps. Resource/simulation authority stays put.
import {updateCameraAtmosphere} from './camera-atmosphere.js';
import {createParticulateSample} from './particulate.js';

export function createAtmosphereSubsystem({weather,weatherDisplay,volumes,world,sky,particulateOptics,particleSample,renderDemand}){
  // Reusable, owner-local query outputs. Atmosphere's result and Air packet
  // are borrowed until the next frame; never persisted in AERA diagnostics.
  if(!renderDemand||typeof renderDemand.surfaceForParticulate!=='function')throw TypeError('Missing RenderPipeline demand owner');
  const air={},surface={},proof={nativeAGL:false};
  const Weather=Object.freeze({
    update(ef,observer,origin,dt,mode,camera,activeWeather){
      return weatherDisplay.update(observer,origin,dt,mode,camera,ef.renderRequest.workPlan.weatherVisuals,
        activeWeather,ef.view.simulationTimeS,ef.quality==='low'||!!ef.renderRequest.workPlan.graphics?.mobile);
    }
  });
  const Clouds=Object.freeze({
    update(ef,eye,origin,camera,passageWorld){
      return volumes.update(eye,origin,ef.view.simulationTimeS,ef.renderRequest.workPlan.localCloudVolumes,camera,passageWorld);
    }
  });
  const Optics=Object.freeze({
    update(ef,eye,dt,immersion){
      const look=updateCameraAtmosphere(weatherDisplay,weather,world,eye,ef.view.simulationTimeS,dt,ef.renderRequest.workPlan.localAtmosphericOptics,immersion,sky,ef.quality,air,proof);
      renderDemand.noteCameraAir(ef,eye,air,proof.nativeAGL);
      // Frame-local output. The native packet is borrowed by declared consumers;
      // it is not retained by the registry or used as a future simulation input.
      return {look,air};
    }
  });
  const Particulates=Object.freeze({
    update(ef,eye,airPacket){
      const time=ef.view.simulationTimeS,on=ef.renderRequest.workPlan.particulateOptics;
      if(on){const required=renderDemand.surfaceForParticulate(ef,eye,airPacket,surface);world.sampleParticulates(eye,time,particleSample,airPacket,required);}
      else {renderDemand.disabled(ef);if(particleSample.concentration>0||particleSample.extinctionPerM>0){Object.assign(particleSample,createParticulateSample());}}
      particulateOptics.update(particleSample,eye,time,airPacket.wind,on);
    }
  });
  return Object.freeze({Weather,Clouds,Optics,Particulates,renderDemand});
}
