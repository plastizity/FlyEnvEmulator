"""Create optional one-file offline edition without external bundling tools."""
from pathlib import Path
import base64, json, shutil, subprocess, zlib
p = Path(__file__).resolve().parent
modules = {'./windshield.js':'@planet/windshield','./flight-deck.js':'@planet/flight-deck','./sport-aircraft.js':'@planet/sport-aircraft',
           './dive-craft.js':'@planet/dive-craft','./dive-profiles.js':'@planet/dive-profiles',
           './coastal-vessels.js':'@planet/coastal-vessels','./estuary.js':'@planet/estuary',
           './day-columns.js':'@planet/day-columns','./cloud-column.js':'@planet/cloud-column','./marine-light.js':'@planet/marine-light','./vessel-surface.js':'@planet/vessel-surface','./bow-spray.js':'@planet/bow-spray','./bed-visibility.js':'@planet/bed-visibility','./shoal-display.js':'@planet/shoal-display','./water-optics.js':'@planet/water-optics','./reef-display.js':'@planet/reef-display','./ground-light.js':'@planet/ground-light','./cloud-atlas.js':'@planet/cloud-atlas','./aircraft-shadow.js':'@planet/aircraft-shadow','./flight-air.js':'@planet/flight-air','./view-frustum.js':'@planet/view-frustum','./deck-sectors.js':'@planet/deck-sectors','./terrain-atlas.js':'@planet/terrain-atlas','./river-display.js':'@planet/river-display','./basin-weather.js':'@planet/basin-weather','./landform-elements.js':'@planet/landform-elements','./watershed.js':'@planet/watershed','./terra-channel.js':'@planet/terra-channel','./terra-mesh.js':'@planet/terra-mesh','./terra-worker.js':'@planet/terra-worker','./flight-layers.js':'@planet/flight-layers','./vegetation-atlas.js':'@planet/vegetation-atlas','./cloud-optics.js':'@planet/cloud-optics','./render-budget.js':'@planet/render-budget','./scenic-presentation.js':'@planet/scenic-presentation','./observation-style.js':'@planet/observation-style','./solar-state.js':'@planet/solar-state','./effects-display.js':'@planet/effects-display','./effects-render-demand.js':'@planet/effects-render-demand','./camera-atmosphere.js':'@planet/camera-atmosphere','./departure.js':'@planet/departure','./terrain-horizon.js':'@planet/terrain-horizon','./forest-display.js':'@planet/forest-display','./terra-display.js':'@planet/terra-display','./hydrosphere-display.js':'@planet/hydrosphere-display','./cryosphere-display.js':'@planet/cryosphere-display','./particulate-display.js':'@planet/particulate-display','./weather-presentation.js':'@planet/weather-presentation','./vehicle-assets.js':'@planet/vehicle-assets','./vehicle-view.js':'@planet/vehicle-view','./vehicle-presentation.js':'@planet/vehicle-presentation','./vehicle-render-demand.js':'@planet/vehicle-render-demand','./cloud-display-demand.js':'@planet/cloud-display-demand','./global-cloud-display.js':'@planet/global-cloud-display','./radiation-display.js':'@planet/radiation-display','./render-pipeline.js':'@planet/render-pipeline','./render-demand.js':'@planet/render-demand','./aera-runtime.js':'@planet/aera-runtime','./aera-environment.js':'@planet/aera-environment','./cruiser-view.js':'@planet/cruiser-view','./models/hypersonic-cruiser.js':'@planet/hypersonic-cruiser','./observation-journey.js':'@planet/observation-journey','./aerostats.js':'@planet/aerostats','./aerostat-models.js':'@planet/aerostat-models','./models/hot-air-balloon.js':'@planet/hot-air-balloon','./models/lz-127.js':'@planet/lz-127','./museum-exhibit.js':'@planet/museum-exhibit','./models/core.js':'@planet/asset-core','./models/rt-2pm.js':'@planet/static-exhibit','./cloud-deck-regimes.js':'@planet/cloud-deck-regimes','./cloud-taxonomy.js':'@planet/cloud-taxonomy','./world-context.js':'@planet/world-context','./cryosphere.js':'@planet/cryosphere','./natural-light.js':'@planet/natural-light','./regional-ocean.js':'@planet/regional-ocean','./particulate.js':'@planet/particulate','./motion-controls.js':'@planet/motion-controls','./device-adaptation.js':'@planet/device-adaptation','./camera-feel.js':'@planet/camera-feel','./map-overlay.js':'@planet/map-overlay','./jet-effects.js':'@planet/jet-effects','./cloud-volumes.js':'@planet/cloud-volumes','./cloud-shadow.js':'@planet/cloud-shadow','./air-life.js':'@planet/air-life','./atmosphere.js':'@planet/atmosphere','./lun.js':'@planet/lun','./earthrace.js':'@planet/earthrace','./faceted-ships.js':'@planet/faceted-ships','./delta-pair.js':'@planet/delta-pair','./high-pair.js':'@planet/high-pair','./concorde.js':'@planet/concorde','./vendor/three.module.min.js':'@planet/three',
           './geo-forms.js':'@planet/geo-forms','./terrain.js':'@planet/terrain','./flight.js':'@planet/flight',
           './wing-icing.js':'@planet/wing-icing','./cloud-fields.js':'@planet/cloud-fields',
           './profiles.js':'@planet/profiles','./prop-models.js':'@planet/prop','./jet-models.js':'@planet/jet','./stealth-fighters.js':'@planet/stealth-art','./slate-art-form.js':'@planet/slate-art-form','./flying-wing.js':'@planet/wing-art','./swan-art.js':'@planet/swan-art','./weather.js':'@planet/weather','./sea-wake.js':'@planet/sea-wake','./airflow.js':'@planet/airflow','./hud.js':'@planet/hud','./frame-perf.js':'@planet/frame-perf','./marine-physics.js':'@planet/marine-physics','./marine-models.js':'@planet/marine-models','./ocean-floor.js':'@planet/ocean-floor','./ocean-waves.js':'@planet/ocean-waves','./vehicle-lod.js':'@planet/vehicle-lod','./vehicle-materials.js':'@planet/vehicle-materials','./marine-environment.js':'@planet/marine-environment'}
def rewrite(src):
    for path, name in modules.items():
        src=src.replace("'" + path + "'", "'" + name + "'").replace('"' + path + '"','"' + name + '"')
    return src
imports = {}
for path, name in modules.items():
    s=rewrite((p/path).read_text(encoding='utf-8'))
    if path.startswith('./models/'):
        s=s.replace("'./core.js'","'@planet/asset-core'").replace('"./core.js"','"@planet/asset-core"')
    imports[name] = 'data:text/javascript;base64,' + base64.b64encode(s.encode()).decode()
html=(p/'index.html').read_text(encoding='utf-8')
# The local cloud templates are independent of the world and weather seeds.
# Generate them from the same code as the runtime fallback, with a single
# checksummed deflate stream for the shape metadata and raw texture bytes.
if shutil.which('node'):
    source = """
        import {bakeCloudAtlas} from './cloud-atlas.js';
        const {data,shapes}=bakeCloudAtlas();
        process.stdout.write(JSON.stringify(shapes)+'\\n');
        process.stdout.write(data);
    """
    atlas=subprocess.check_output(['node','--input-type=module','-e',source],cwd=p)
    payload=base64.b64encode(zlib.compress(atlas,6)).decode('ascii')
    html=html.replace('</body>','<script id="cloud-atlas" type="application/octet-stream">'+payload+'</script>\n</body>')
else:
    print('Node.js unavailable. The offline build will generate cloud templates at startup.')
html=html.replace('<link rel="stylesheet" href="./hud.css">','<style>\n'+(p/'hud.css').read_text(encoding='utf-8')+'\n</style>')
main=rewrite((p/'main.js').read_text(encoding='utf-8'))
html=html.replace('<script type="module" src="./main.js"></script>', '<script type="importmap">'+json.dumps({'imports':imports},separators=(',',':'))+'</script>\n<script type="module">\n'+main.replace('</script','<\\/script')+'\n</script>')
html=html.replace('<head>','<head>\n<!-- Bundled Three.js: \n'+(p/'vendor/THREE-LICENSE.txt').read_text(encoding='utf-8')+'\n-->')
(p/'Planet-Flight-Offline.html').write_bytes(html.replace('\n','\r\n').encode('utf-8'))
