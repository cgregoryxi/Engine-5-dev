"""Chromium UI/input fixture tests; scene-graph service bridges, not real WebGL/Apple hardware."""
import asyncio,json,re,pathlib
from playwright.async_api import async_playwright
root=pathlib.Path(__file__).resolve().parents[1]
fixture_path=root/'tests'/'ui-fixture.html'
html=(root/'web'/'index.html').read_text(encoding='utf-8')
profiles=[('Desktop', 1440, 900, False, False), ('Laptop', 1366, 768, False, False), ('iPad-sized landscape', 1024, 768, True, True), ('iPad-sized portrait', 768, 1024, True, True), ('iPhone-sized portrait', 390, 844, True, True), ('Phone landscape', 844, 390, True, True), ('Small phone', 320, 568, True, True), ('Small landscape', 568, 320, True, True)]
async def ui_tests():
 results=[];errors=[];layouts=[]
 async with async_playwright() as pw:
  browser=await pw.chromium.launch(headless=True,args=['--no-sandbox','--autoplay-policy=no-user-gesture-required'])
  ctx=await browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True);page=await ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));await page.goto(fixture_path.as_uri());
  try:await page.wait_for_function('window.testBridge',timeout=4000)
  except Exception:print('FIXTURE ERRORS',errors);await browser.close();return {'results':results,'errors':errors}
  async def check(name,expr):
   try:results.append({'name':name,'pass':bool(await page.evaluate(expr))})
   except Exception as e:results.append({'name':name,'pass':False,'error':str(e)[:250]})
  await check('Command Center and Settings share a parent in correct order',"document.querySelector('#appActions').children[0].id==='panelToggle'&&document.querySelector('#appActions').children[1].id==='openSoundLab'")
  await page.click('#panelToggle');await check('Moved Command button opens real panel binding',"!document.querySelector('#panel').classList.contains('hidden')&&document.querySelector('#panelToggle').getAttribute('aria-expanded')==='true'");await page.click('#panelToggle')
  await page.click('#openSoundLab');await check('Adjacent Settings opens correct modal',"testBridge.labOpen&&testBridge.tab==='sound'&&document.querySelector('#openSoundLab').getAttribute('aria-expanded')==='true'")
  theme_ids=json.loads(re.search(r'window.Engine5Themes=(.*?);',html).group(1))
  for t in theme_ids:
   await page.click('[data-fun-theme="'+t['id']+'"]');await check('Theme/cockpit retained: '+t['id'],"testBridge.settings.theme==='"+t['id']+"'&&testBridge.toys.theme==='"+t['id']+"'")
  await page.click('#funPlay');await page.wait_for_timeout(250);await check('Preview initializes actual sound graph',"testBridge.preview&&testBridge.audioState==='running'")
  await page.click('#settingsTab-display');await check('Display tab stops preview',"testBridge.tab==='display'&&!testBridge.preview")
  await check('Installation controls present',"!!document.querySelector('#checkOffline')&&!!document.querySelector('#installApp')&&!!window.engine5InstallState")
  await page.click('#settingsTab-controls');await page.locator('#settingsTab-controls').focus();await page.keyboard.press('k');await page.keyboard.press('e');await check('Equipment hotkeys blocked by Settings',"testBridge.ladderCalls===0")
  await page.keyboard.down('ArrowUp');await check('Driving input blocked by Settings',"testBridge.keys.length===0");await page.keyboard.up('ArrowUp')
  await page.keyboard.press('Escape');await check('Escape closes modal',"!testBridge.labOpen")
  await page.click('#tMode');await check('Touch Drive switch retained',"testBridge.state.drive")
  box=await page.locator('#joystick').bounding_box();cx=box['x']+box['width']/2;cy=box['y']+box['height']/2
  await page.dispatch_event('#joystick','pointerdown',{'pointerId':11,'pointerType':'touch','clientX':cx-40,'clientY':cy,'bubbles':True,'cancelable':True});await page.dispatch_event('#tGo','pointerdown',{'pointerId':12,'pointerType':'touch','bubbles':True,'cancelable':True})
  await check('Independent joystick and GO fingers work',"testBridge.touch.driveAxes().steer>.4&&testBridge.touch.driveAxes().throttle===1")
  await page.dispatch_event('#tGo','pointerup',{'pointerId':12,'pointerType':'touch','bubbles':True});await page.dispatch_event('#joystick','pointercancel',{'pointerId':11,'pointerType':'touch','bubbles':True})
  await check('Touch cancellation clears axes',"testBridge.touch.driveAxes().steer===0&&testBridge.touch.driveAxes().throttle===0")
  await page.click('#openSoundLab');await check('Settings parks touch driving',"!testBridge.state.drive")
  await page.click('[data-fun-theme="race"]');await page.click('#styleViewCab');await check('Cab inspection shortcut retained',"!testBridge.labOpen&&testBridge.chosenCamera===2&&testBridge.toys.theme==='race'")
  await page.click('#openSoundLab');await page.click('#funReset');await check('Reset restores Fire stock steering and tires',"testBridge.settings.theme==='fire'&&testBridge.toys.steeringWheelVisible&&testBridge.toys.normalWheelsVisible")
  await page.click('#funClose');await ctx.close()
  for name,w,h,touch,mobile in profiles:
   context=await browser.new_context(viewport={'width':w,'height':h},has_touch=touch,is_mobile=mobile)
   p=await context.new_page();p.on('pageerror',lambda e:errors.append(str(e)));await p.goto(fixture_path.as_uri());await p.wait_for_function('window.testBridge')
   layout=await p.evaluate('''() => {let cmd=document.querySelector('#panelToggle').getBoundingClientRect(),set=document.querySelector('#openSoundLab').getBoundingClientRect(),brand=document.querySelector('header .brand').getBoundingClientRect();return {headerInside:cmd.x>=0&&set.right<=innerWidth+.5&&cmd.y>=0&&set.bottom<=innerHeight+.5,adjacent:cmd.right<=set.left&&Math.abs(cmd.y-set.y)<1,touchTargets:cmd.height>=44&&cmd.width>=44&&set.height>=44&&set.width>=44,noBrandOverlap:brand.right<=cmd.left||brand.bottom<=cmd.top,touchAuto:window.testBridge.touch.visible===((navigator.maxTouchPoints>0)||matchMedia('(any-pointer:coarse)').matches)}}''')
   for key,val in layout.items():results.append({'name':name+': '+key,'pass':val})
   await p.click('#openSoundLab')
   for tab in ['sound','display','controls']:
    await p.click('#settingsTab-'+tab)
    bounded=await p.evaluate("() => {const e=document.querySelector('#soundLabDialog'),r=e.getBoundingClientRect();return r.x>=0&&r.y>=0&&r.right<=innerWidth+.5&&r.bottom<=innerHeight+.5&&e.scrollWidth<=e.clientWidth+1}")
    results.append({'name':name+': '+tab+' modal bounds/overflow','pass':bounded})
   await p.keyboard.press('Escape')
   if touch:
    joystick=await p.evaluate("() => {const a=document.querySelector('#joystick').getBoundingClientRect(),b=document.querySelector('#tabletActions').getBoundingClientRect();return {inside:a.x>=0&&a.bottom<=innerHeight+.5&&b.right<=innerWidth+.5&&b.bottom<=innerHeight+.5,separate:a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top}}")
    for key,val in joystick.items():results.append({'name':name+': touch '+key,'pass':val})
   layouts.append({'profile':name,'width':w,'height':h,'touchEmulation':touch,**layout});await context.close()
  await browser.close()
 return {'scope':'Chromium DOM/UI with real audio and scene-graph service bridges, not real Safari/Windows/iOS or full WebGL','results':results,'errors':errors,'layouts':layouts}

if __name__=='__main__':
    r=asyncio.run(ui_tests())
    print(json.dumps(r,indent=2))
    raise SystemExit(0 if r['results'] and all(x['pass'] for x in r['results']) and not r['errors'] else 1)
