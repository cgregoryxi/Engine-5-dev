"""Real service-worker/cache tests with synthetic dependency modules; not full WebGL/offline game certification."""
import asyncio,pathlib,re,json,shutil,tempfile
from playwright.async_api import async_playwright
root=pathlib.Path(__file__).resolve().parents[1]
html=(root/'web/index.html').read_text(encoding='utf-8')
sw=re.sub(r"const VERSION='[^']+';","const VERSION='1.0.0';",(root/'web/sw.js').read_text(encoding='utf-8'))
offline_config=json.loads((root/'web/offline-manifest.json').read_text())
local_files=[p for p in offline_config['files'] if not p.startswith('http') and '/vendor/' not in p]
import http.server,functools,threading,copy
temp=tempfile.TemporaryDirectory();pwa_root=pathlib.Path(temp.name)/'site';(pwa_root/'release').mkdir(parents=True)
shutil.copytree(root/'web',pwa_root/'release',dirs_exist_ok=True)
deps=pathlib.Path(temp.name)/'deps'
module_files={'three/build/three.module.js':"export const token=7;",'three/examples/jsm/controls/OrbitControls.js':"import {token} from 'three';export const OrbitControls=token+1;",'three/examples/jsm/environments/RoomEnvironment.js':"import {token} from 'three';export const RoomEnvironment=token+2;"}
for rel,text in module_files.items():p=deps/rel;p.parent.mkdir(parents=True,exist_ok=True);p.write_text(text)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
class Cors(Quiet):
 def end_headers(self):self.send_header('Access-Control-Allow-Origin','*');super().end_headers()
def serve_dir(directory,handler=Quiet):
 server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(handler,directory=str(directory)));threading.Thread(target=server.serve_forever,daemon=True).start();return server
cdn_server=serve_dir(deps,Cors);cdn_origin=f'http://127.0.0.1:{cdn_server.server_port}/'
fixture_config=copy.deepcopy(offline_config);fixture_config['version']='1.0.0';fixture_config['mode']='synthetic-test';fixture_config['files']=local_files+[cdn_origin+p for p in module_files];(pwa_root/'release/offline-manifest.json').write_text(json.dumps(fixture_config))
fixture_index=re.sub(r'<script type="module">.*?</script>','',html,flags=re.S);fixture_index=re.sub(r'<script>window.engine5LoadWatchdog=.*?</script>','',fixture_index,flags=re.S)
fixture_map={'imports':{'three':cdn_origin+'three/build/three.module.js','three/addons/':cdn_origin+'three/examples/jsm/'}}
fixture_index=re.sub(r'<script type="importmap">.*?</script>',lambda _: '<script type="importmap">'+json.dumps(fixture_map)+'</script>',fixture_index,count=1,flags=re.S)
fixture_index=fixture_index.replace('</body>', '''<script type="module">try{const a=await import('three');const b=await import('three/addons/controls/OrbitControls.js');const c=await import('three/addons/environments/RoomEnvironment.js');window.syntheticModules=a.token+b.OrbitControls+c.RoomEnvironment;document.querySelector('#loading').style.display='none'}catch(e){window.syntheticError=e.message}</script></body>''')
(pwa_root/'release/index.html').write_text(fixture_index)
# A distinct broken scope proves incomplete caching never advertises offline readiness.
shutil.copytree(pwa_root/'release',pwa_root/'broken',dirs_exist_ok=True)
broken_config=copy.deepcopy(fixture_config);broken_config['files'].append(cdn_origin+'missing-module.js');(pwa_root/'broken/offline-manifest.json').write_text(json.dumps(broken_config))
web_server=serve_dir(pwa_root);origin=f'http://127.0.0.1:{web_server.server_port}'
async def pwa_tests():
 results=[];errors=[]
 async with async_playwright() as pw:
  b=await pw.chromium.launch(headless=True,args=['--no-sandbox']);ctx=await b.new_context(service_workers='allow');p=await ctx.new_page();p.on('pageerror',lambda e:errors.append(str(e)))
  await p.goto(origin+'/release/');await p.wait_for_function("window.engine5InstallState?.ready",timeout=15000)
  async def check(name,expr):results.append({'name':name,'pass':bool(await p.evaluate(expr))})
  await check('All declared files cached before ready',"engine5InstallState.cache.ready&&engine5InstallState.cache.total===9&&engine5InstallState.cache.missing.length===0")
  await check('Cross-origin addon module graph loads',"syntheticModules===24")
  await check('Worker claims scope under a subfolder',"navigator.serviceWorker.controller&&navigator.serviceWorker.controller.scriptURL.includes('/release/sw.js')")
  cdp=await ctx.new_cdp_session(p);await cdp.send('Network.enable');await cdp.send('Network.setCacheDisabled',{'cacheDisabled':True})
  await ctx.set_offline(True);await p.reload();await p.wait_for_function('window.syntheticModules===24&&window.engine5InstallState?.ready',timeout=10000)
  await check('Cold-style offline reload serves HTML and cross-origin modules',"syntheticModules===24&&engine5InstallState.ready")
  await p.goto(origin+'/release/?source=homescreen');await p.wait_for_function('window.syntheticModules===24&&window.engine5InstallState?.ready',timeout=10000)
  await check('Home-screen-style navigation query works offline',"syntheticModules===24&&engine5InstallState.ready")
  await ctx.set_offline(False)
  await p.evaluate("async url=>{for(const key of await caches.keys())if(key.startsWith('engine5-playful-patrol:/release/:')){const c=await caches.open(key);await c.delete(url)}}",cdn_origin+'three/build/three.module.js')
  await p.evaluate("document.querySelector('#checkOffline').click()")
  await p.wait_for_function('window.engine5InstallState?.ready',timeout=15000)
  await check('Explicit retry repairs a removed cached dependency',"engine5InstallState.ready&&engine5InstallState.cache.missing.length===0")
  # Update flow is tested with a separate synthetic build revision, not the shipped package.
  cfg=copy.deepcopy(fixture_config);cfg['version']='1.0.1';(pwa_root/'release/offline-manifest.json').write_text(json.dumps(cfg));(pwa_root/'release/sw.js').write_text(sw.replace("const VERSION='1.0.0'","const VERSION='1.0.1'"));(pwa_root/'release/index.html').write_text(fixture_index.replace('Engine 5: Playful Patrol</title>','Engine 5: Update Fixture</title>'))
  await p.evaluate("async()=>{await caches.open('unrelated-project');const r=await navigator.serviceWorker.getRegistration();await r.update()}")
  await p.wait_for_function('window.engine5InstallState?.updateAvailable',timeout=15000)
  await check('New build waits for user approval',"!document.querySelector('#applyAppUpdate').hidden&&document.title==='Engine 5: Playful Patrol'")
  await p.evaluate("document.querySelector('#applyAppUpdate').click()")
  await p.wait_for_function("document.title==='Engine 5: Update Fixture'&&window.syntheticModules===24",timeout=15000)
  await check('Approved update reloads new cached build',"document.title==='Engine 5: Update Fixture'&&syntheticModules===24")
  await check('Cache cleanup preserves unrelated projects',"caches.keys().then(keys=>keys.includes('unrelated-project'))")
  bad=await ctx.new_page();await bad.goto(origin+'/broken/');await bad.wait_for_function("window.engine5InstallState?.error",timeout=15000)
  results.append({'name':'Missing required asset prevents Offline ready','pass':bool(await bad.evaluate("!engine5InstallState.ready&&document.querySelector('#offlineStatus').textContent.includes('incomplete')"))})
  await b.close()
 return {'scope':'Real Chromium service worker/cache with synthetic module dependencies served from two local origins; NOT real-Three.js/offline gameplay or iOS Safari validation.','results':results,'errors':errors}

if __name__=='__main__':
    try:
        r=asyncio.run(pwa_tests())
        print(json.dumps(r,indent=2))
        raise SystemExit(0 if all(x['pass'] for x in r['results']) and not r['errors'] else 1)
    finally:
        web_server.shutdown();cdn_server.shutdown();temp.cleanup()
