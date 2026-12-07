"""Actual Web Audio synth renders, no full game/WebGL."""
import asyncio,pathlib,json
from playwright.async_api import async_playwright
audio_fixture=pathlib.Path(__file__).resolve().parent/'audio-fixture.html'
async def render_audio():
 async with async_playwright() as pw:
  b=await pw.chromium.launch(headless=True,args=['--no-sandbox']);p=await b.new_page();await p.goto(audio_fixture.as_uri());r=await p.evaluate("""async()=>{const r=[];for(const t of Engine5Themes){const c=new OfflineAudioContext(1,16000,16000),g=c.createGain();g.gain.value=.5;g.connect(c.destination);const engine=Engine5Fun.create(c,g,{theme:t.id});for(let i=0;i<60;i++)engine.update({drive:true,speed:5,throttle:.8},1/60,i/60);const b=await c.startRendering(),f=b.getChannelData(0);let peak=0,sum=0,finite=true;for(const x of f){finite=finite&&Number.isFinite(x);peak=Math.max(peak,Math.abs(x));sum+=x*x}r.push({theme:t.id,finite,peak,rms:Math.sqrt(sum/f.length),pass:finite&&peak<1&&sum>0})}return r;}""");await b.close();return r

if __name__=='__main__':
    r=asyncio.run(render_audio());print(json.dumps(r,indent=2));raise SystemExit(0 if all(x['pass'] for x in r) else 1)
