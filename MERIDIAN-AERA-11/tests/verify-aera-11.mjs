// Offline simulation and contract checks. Browser timing is measured separately.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {mkdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

const root=fileURLToPath(new URL('../',import.meta.url));
const out=resolve(process.argv[2]??'aera-11-results');
mkdirSync(out,{recursive:true});
const suites=["hydrology-11","estuary-11","adaptive-environment-11","habitat-11","native-stands-11","atlas-11","terrain-channel-11","inland-water-11","aera-10","vehicle-lod","vehicle-lod-seams","terrain-display-10","aera-09","vegetation-09","terrain-showcase-final","particulate-p01/cpu","aera-08","aera-07",
  "aera-07-entry",
  "offline-entry",
  "aera-foundation-entry",
  "aera-foundation-boot",
  "render-pipeline-contract",
  "mobile-input-entry-v18b",
  "mobile-layout-v23.1",
  "motion-controls-v18b",
  "frame-perf",
  "flight-test",
  "marine-environment",
  "marine-integration",
  "cloud-layers/contract",
  "weather",
  "hud-fleet",
  "airflow-entry-v19",
  "cruiser-scenic",
  "daylight-water",
  "environment-quality-ui",
  "environment-entry-v18",
  "marine-wave-physics",
  "marine-physics"];
suites.push('relief-flight-11','airflow','airflow-v19','wake-path-11','cloud-layer-11');
suites.push('ridge-accuracy-11','terrain-detail-11','normal-flight-11','cinema-11','vehicle-materials','grove-11');
suites.push('startup-11','fleet-flight','air-mass-11','flight-air-entry-11','view-culling-11','redwood-11','horizon-pan-11');
suites.push('cloud-volumes/fixtures','cloud-passage-v20/lifecycle');
suites.push('cockpit-cover-11','marine-models','marine-hulls-11','surface-craft-11','sub-detail-11',
  'marine-wake-11','bow-spray-11','hud-marine-entry-11','bed-visibility-11','reef-11',
  'reef-relief-11','shoal-display-11','reef-navigation-11','reef-colony-11',
  'vessel-surface-11','marine-swell-11','marine-front-11','marine-light-11','marine-camera-11','marine-drift-11');
suites.push('wing-icing-11','icing-flight-entry-11','windshield-11','day-columns-11','cloud-clearance-11','bow-contact-11','vessel-film-11',
  'dive-visibility-11','reef-support-11','dive-fleet-11','coastal-vessels-11',
  'sport-aircraft-11','flight-deck-11','fleet-entry-11','fleet-handling-11',
  'civil-flight-envelope-v17','input-feel-v19a','reheat-v19b',
  'prop-models','jet-models','stealth-art','flying-wing');
const results=[];
for(const name of suites){
  const args=['--experimental-vm-modules','tests/'+name+'.mjs'];
  if(name==='cloud-volumes/fixtures')args.push(resolve(out,'volume-fixture'));
  if(name==='cloud-passage-v20/lifecycle')args.push(resolve(out,'cloud-lifecycle'));
  const r=spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',maxBuffer:8*1024*1024,windowsHide:true});
  const passed=r.status===0;
  results.push({name,passed,exit:r.status});
  console.log(passed?'PASS':'FAIL',name);
  if(!passed){
    console.error((r.error?.message||r.stderr||r.stdout||'').slice(0,700));
    process.exitCode=1;
  }
}
const sha256=createHash('sha256').update(readFileSync(resolve(root,'Planet-Flight-Offline.html'))).digest('hex');
const report={node:process.version,sha256,passed:results.filter(r=>r.passed).length,total:results.length,results};
writeFileSync(resolve(out,'checks.json'),JSON.stringify(report,null,2)+'\n');
console.log(report.passed+'/'+report.total,'offline checks');
