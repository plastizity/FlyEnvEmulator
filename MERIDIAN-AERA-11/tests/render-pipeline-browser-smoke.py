from pathlib import Path
from playwright.sync_api import sync_playwright
import json,hashlib,sys
p=Path(sys.argv[1]).resolve();out=Path(sys.argv[2]);errs=[];net=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/tmp/meridian-camera-159/chrome-headless-shell-linux64/chrome-headless-shell',args=['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--allow-file-access-from-files'])
 g=b.new_page(viewport={'width':640,'height':360},device_scale_factor=1);g.on('pageerror',lambda e:errs.append(str(e)));g.on('console',lambda m:errs.append(m.text) if m.type=='error' else None);g.on('request',lambda r:net.append(r.url) if r.url.startswith(('http:','https:','ws:','wss:')) else None)
 g.add_init_script("window.__step=(()=>{let t=0,q=[];window.requestAnimationFrame=f=>(q.push(f),q.length);window.cancelAnimationFrame=()=>{};return n=>{for(let i=0;i<n;i++){const a=q;q=[];t+=1000/60;a.forEach(f=>f(t))}}})();")
 g.goto(p.as_uri()+'?seed=893&weatherSeed=893',wait_until='domcontentloaded');g.wait_for_function('!!window.__flightSim || !!document.querySelector("#unsupported-reason")?.textContent',timeout=120000)
 d=g.evaluate("""()=>{const s=window.__flightSim;if(!s)return {boot:false,error:document.querySelector('#unsupported-reason').textContent};
 document.querySelector('[data-aircraft="trainer"]').click();document.querySelector('#fh-start').click();return {boot:true,rawRendererPresent:'renderer'in s};}""")
 if d.get('boot'):
  g.keyboard.press('p');g.evaluate('window.__step(3)');d.update(g.evaluate("""()=>{const s=window.__flightSim;return {runtime:s.aera.snapshot(),stats:s.renderPipeline.readRenderInfo(),perf:s.renderPipeline.perfSnapshot()};}"""))
 d.update(sourceSHA=hashlib.sha256(p.read_bytes()).hexdigest(),errors=errs,http=net)
 out.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
 print(json.dumps({k:v for k,v in d.items() if k!='runtime'},ensure_ascii=False)[:1000]);assert d['boot'] and not d['rawRendererPresent'] and not errs and not net and d['runtime']['submitted']==3
 b.close()
