
const fs=require('fs'),vm=require('vm'),path=require('path');global.window=global;const html=fs.readFileSync(process.argv[2]||path.join(__dirname,'..','web','index.html'),'utf8');for(const m of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)){if(!m[1].trim()&&!m[2].includes('engine5LoadWatchdog')&&!m[2].includes('engine5InstallState'))vm.runInThisContext(m[2]);}
let results=[];function check(name,fn){try{results.push({name,pass:!!fn()})}catch(e){results.push({name,pass:false,error:e.message})}}
function body(){return {x:0,z:0,speed:0,heading:0,steer:0}}function sim(keys,analog){let b=body();for(let i=0;i<120;i++)Engine5Core.step(b,new Set(keys),1/60,false,analog);return b}
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
for(let [a,b] of [['w','arrowup'],['s','arrowdown'],['a','arrowleft'],['d','arrowright']]){check('Drive keyboard parity '+a,()=>eq(sim([a]),sim([b])));check('Inspect keyboard parity '+a,()=>eq(Engine5Response.stepAim(.2,.3,new Set([a]),.04),Engine5Response.stepAim(.2,.3,new Set([b]),.04)))}
check('Analog throttle and steering parity',()=>eq(sim(['w','a']),sim([],{throttle:1,steer:1})));
check('Joystick dead zone',()=>Engine5Touch.vector(1,1,60).x===0);
check('GO plus joystick independent fingers',()=>{let s=new Engine5Touch.State();s.start(1);s.move(1,-60,0,60);s.press(2,'go');return s.drive().steer===1&&s.drive().throttle===1});
check('Touch clear returns neutral',()=>{let s=new Engine5Touch.State();s.start(1);s.move(1,60,60,60);s.press(2,'go');s.clear();return s.x===0&&s.y===0&&s.held.size===0});
const W=Engine5World,county=W.makeWorld();check('County houses and trees retained',()=>county.houses.length===780&&county.trees.length===1700);
check('Dispatch at 30 seconds',()=>{let d=new W.Director(county.houses,W.random(1));return d.update(30,0,0)?.type==='dispatch'});
check('Water extinguishes fire',()=>{let d=new W.Director(county.houses,W.random(1));d.update(30,0,0);for(let i=0;i<80;i++)d.update(.1,0,0,1);return d.completed===1&&!d.active});
check('Fixed driver mount retained',()=>{let p=Engine5Play.fixedEye({x:100,y:0,z:20},0,2);return Math.abs(p.x-(100-2.9))<1e-8});
check('Ladder extension retained',()=>eq(Engine5Core.ladderTargets(true,1,35).offsets,[0,-2.5,-5]));
check('Door mirroring retained',()=>Engine5Core.doorAngle(1,true)<0&&Engine5Core.doorAngle(-1,true)>0);
check('Tree launch landing and reset retained',()=>{let tree=county.trees[0],x=tree.x,z=tree.z,p=new Engine5Play.TreePlay(county,W.random(505));if(!p.launch(tree,{x:0,z:0}))return false;for(let i=0;i<300&&p.flights.length;i++)p.update(.05,{x:0,z:0});let landed=p.landed===1&&tree.active;p.reset();return landed&&tree.x===x&&tree.z===z});
console.log(JSON.stringify(results,null,2));if(!results.every(x=>x.pass))process.exit(1);
