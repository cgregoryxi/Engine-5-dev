
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),web=path.join(root,'web'),html=fs.readFileSync(path.join(web,'index.html'),'utf8'),ids=[...html.matchAll(/\bid=["']([^"']+)["']/g)].map(x=>x[1]);
if(ids.length!==new Set(ids).size)throw Error('Duplicate HTML IDs');for(const id of ['panelToggle','openSoundLab','appActions','joystick','soundLabDialog','installationSettings'])if(!ids.includes(id))throw Error('Missing UI '+id);
const manifest=JSON.parse(fs.readFileSync(path.join(web,'manifest.webmanifest'),'utf8'));for(const icon of manifest.icons)if(!fs.existsSync(path.join(web,icon.src)))throw Error('Icon missing '+icon.src);
const config=JSON.parse(fs.readFileSync(path.join(web,'offline-manifest.json'),'utf8'));for(const url of config.files)if(!url.startsWith('http')&&!fs.existsSync(path.join(web,url)))throw Error('Asset missing '+url);
if(!fs.readFileSync(path.join(web,'sw.js'),'utf8').includes("const VERSION='"+config.version+"';"))throw Error('Cache/SW version mismatch');
const actions=html.match(/<div[^>]*id="appActions"[\s\S]*?<\/div>/)?.[0]||'';if(actions.indexOf('panelToggle')<0||actions.indexOf('panelToggle')>actions.indexOf('openSoundLab'))throw Error('Command/Settings ordering wrong');
console.log(JSON.stringify({name:manifest.name,mode:config.mode,offlineAssets:config.files.length,uniqueIds:ids.length,staticChecksPassed:true},null,2));
