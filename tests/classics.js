
'use strict';
window.Engine5Core = (() => {
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const lerp=(a,b,f)=>a+(b-a)*f;
 const motionKeys=new Set(['w','s','a','d','arrowup','arrowdown','arrowleft','arrowright',' ']);
 function step(body,keys,delta,blocked=false,analog=null){
  const dt=clamp(Number(delta)||0,0,.05);
  body.boundary=false;body.acc=0;
  if(blocked){body.speed=0;return body}
  
  const axes=window.Engine5Touch.driveAxes(keys,analog||{}),throttle=axes.throttle,brake=axes.brake;
  if(brake){body.speed*=Math.exp(-dt*12);if(Math.abs(body.speed)<.04)body.speed=0}
  else {
   if(throttle!==0){body.acc=throttle>0?(body.speed<-.15?9:3.4)*throttle:(body.speed>.15?10:2.7)*throttle;body.speed+=body.acc*dt}
   else {body.speed*=Math.exp(-dt*.55);if(Math.abs(body.speed)<.02)body.speed=0}
   body.speed=clamp(body.speed,-5,20.1);
  }
  const target=axes.steer*.53/(1+Math.abs(body.speed)*.045);
  body.steer=lerp(body.steer,target,1-Math.exp(-dt*6.5));
  body.heading+=body.speed/5.25*Math.tan(body.steer)*dt;
  body.x-=Math.cos(body.heading)*body.speed*dt;body.z+=Math.sin(body.heading)*body.speed*dt;
  const limit=window.Engine5World?.LIMIT||1950;if(Math.abs(body.x)>limit||Math.abs(body.z)>limit){body.x=clamp(body.x,-limit,limit);body.z=clamp(body.z,-limit,limit);body.speed=0;body.boundary=true}
  return body;
 }
 // Local door geometry extends along +X from a front-edge hinge. Negative yaw moves it toward +Z.
 const doorAngle=(side,open)=>open?-side*1.12:0;
 const ladderTargets=(raised,extension,elevation)=>({angle:raised?-clamp(elevation,15,70)*Math.PI/180:0,offsets:[0,1,2].map(i=>raised?-clamp(extension,0,1)*i*2.5:0)});
 function bindInput(options){
  const {keys,getDrive,setDrive,getParkAim=()=>false,action=()=>{},status=()=>{},onRelease=()=>{},isEnabled=()=>true}=options;
  const keyboard=new Set(),pointers=new Map(),pulse=new Set();
  function sync(){keys.clear();for(const k of keyboard)keys.add(k);for(const k of pointers.values())keys.add(k);for(const k of pulse)keys.add(k);const aliases={w:'arrowup',s:'arrowdown',a:'arrowleft',d:'arrowright'};document.querySelectorAll('[data-key]').forEach(b=>b.classList.toggle('held',keys.has(b.dataset.key)||keys.has(aliases[b.dataset.key])));const el=document.querySelector('#inputStatus');if(el)el.textContent=keys.size?(getDrive()?'DRIVE: ':'AIM: ')+[...keys].map(k=>k===' '?'BRAKE':k.toUpperCase()).join(' + '):getDrive()?'READY — HOLD A DRIVE KEY':getParkAim()?'PARKED — WASD / ARROWS AIM':'READY';}
  function release(reason='reset'){keyboard.clear();pointers.clear();pulse.clear();onRelease(reason);sync()}
  window.addEventListener('keydown',e=>{
   const target=e.target,k=e.key.toLowerCase();
   const editing=target?.isContentEditable||target?.tagName==='TEXTAREA'||target?.tagName==='SELECT'||(target?.tagName==='INPUT'&&!['range','button','checkbox','radio'].includes(target.type));
   if(editing)return;if(!isEnabled()){if(['p','escape'].includes(k)&&!e.repeat){e.preventDefault();action(k)}return;}
   if(k==='shift'&&getParkAim()){keyboard.add(k);sync();return}
   if(motionKeys.has(k)){
    if(!getDrive()&&getParkAim()){e.preventDefault();if(k===' '){if(!e.repeat)action('stop-water');return}keyboard.add(k);sync();return}
    if(!getDrive()){if(target?.tagName!=='INPUT'){e.preventDefault();if(!e.repeat)status('Select DRIVE, then hold W or the Forward button')}return}
    e.preventDefault();keyboard.add(k);sync();return;
   }
   if(['l','q','h','c','r','p','escape','g','f','t','m','v','b'].includes(k)){e.preventDefault();if(!e.repeat)action(k)}
  },true);
  window.addEventListener('keyup',e=>{const k=e.key.toLowerCase();if(keyboard.has(k)){e.preventDefault();keyboard.delete(k);sync()}},true);
  window.addEventListener('pagehide',()=>release('pagehide'));window.addEventListener('blur',()=>release('blur'));document.addEventListener('visibilitychange',()=>{if(document.hidden)release('hidden')});
  document.querySelectorAll('[data-key]').forEach(b=>{
   b.addEventListener('pointerdown',e=>{if(!isEnabled())return;e.preventDefault();if(!getDrive()&&getParkAim()&&b.dataset.key===' '){action('stop-water');return}if(!getDrive()&&!getParkAim())setDrive(true);pointers.set(e.pointerId,b.dataset.key);try{b.setPointerCapture(e.pointerId)}catch{}sync()});
   const end=e=>{pointers.delete(e.pointerId);sync()};for(const ev of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(ev,end);
   b.addEventListener('click',e=>{if(e.detail!==0||!isEnabled())return;if(!getDrive()&&getParkAim()&&b.dataset.key===' '){action('stop-water');return}if(!getDrive()&&!getParkAim())setDrive(true);const k=b.dataset.key;pulse.add(k);sync();setTimeout(()=>{pulse.delete(k);sync()},250)});
  });
  sync();return {release,sync};
 }
 return {step,doorAngle,ladderTargets,bindInput};
})();


window.Engine5World = (()=>{
 const LIMIT=1950,SPACING=240;
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 function random(seed=9127){let n=seed>>>0;return ()=>{n=(n*1664525+1013904223)>>>0;return n/4294967296}}
 
class SpatialGrid{
  constructor(size=48){this.size=size;this.cells=new Map();this.objects=[];this.known=new WeakSet()}
  remove(o){for(const key of o._cellKeys||[]){const c=this.cells.get(key);if(!c)continue;const i=c.indexOf(o);if(i!==-1)c.splice(i,1);if(!c.length)this.cells.delete(key)}o._cellKeys=[];o.active=false;return o}
  add(o){if(this.known.has(o))this.remove(o);else{this.known.add(o);o.index=this.objects.length;this.objects.push(o)}o.active=true;o._cellKeys=[];const r=o.r||0,hx=o.hx||r,hz=o.hz||r;
   for(let x=Math.floor((o.x-hx)/this.size);x<=Math.floor((o.x+hx)/this.size);x++)for(let z=Math.floor((o.z-hz)/this.size);z<=Math.floor((o.z+hz)/this.size);z++){const key=x+','+z;if(!this.cells.has(key))this.cells.set(key,[]);this.cells.get(key).push(o);o._cellKeys.push(key)}return o}
  query(x,z,r=8){const out=new Set();for(let i=Math.floor((x-r)/this.size);i<=Math.floor((x+r)/this.size);i++)for(let j=Math.floor((z-r)/this.size);j<=Math.floor((z+r)/this.size);j++){const c=this.cells.get(i+','+j);if(c)for(const o of c)if(o.active!==false)out.add(o)}return [...out]}
 }
 function overlap(x,z,heading,o,pad=0){
  const c=Math.cos(heading),sn=Math.sin(heading),L=4.65+pad,W=1.45+pad,dx=o.x-x,dz=o.z-z;
  if(o.r){const localX=dx*c-dz*sn,localZ=dx*sn+dz*c;return (localX-clamp(localX,-L,L))**2+(localZ-clamp(localZ,-W,W))**2<o.r*o.r}
  const hx=o.hx,hz=o.hz;
  if(Math.abs(dx)>hx+Math.abs(c)*L+Math.abs(sn)*W)return false;
  if(Math.abs(dz)>hz+Math.abs(sn)*L+Math.abs(c)*W)return false;
  if(Math.abs(dx*c-dz*sn)>L+hx*Math.abs(c)+hz*Math.abs(sn))return false;
  if(Math.abs(dx*sn+dz*c)>W+hx*Math.abs(sn)+hz*Math.abs(c))return false;
  return true;
 }
 function findCollision(x,z,heading,grid){for(const o of grid.query(x,z,9))if(overlap(x,z,heading,o))return o;return null}
 function resolveMotion(previous,next,grid){
  const travel=Math.hypot(next.x-previous.x,next.z-previous.z),turn=Math.abs(next.heading-previous.heading)*5;
  const n=Math.max(1,Math.ceil(Math.max(travel,turn)/.3));let safe={x:previous.x,z:previous.z,heading:previous.heading};
  for(let i=1;i<=n;i++){const f=i/n,p={x:previous.x+(next.x-previous.x)*f,z:previous.z+(next.z-previous.z)*f,heading:previous.heading+(next.heading-previous.heading)*f};const hit=findCollision(p.x,p.z,p.heading,grid);if(hit){next.x=safe.x;next.z=safe.z;next.heading=safe.heading;next.speed=0;next.collision=hit;return hit}safe=p}
  next.collision=null;return null;
 }
 function makeWorld(){
  const rng=random(),grid=new SpatialGrid(),houses=[],trees=[],cars=[],barriers=[];
  const roads=[];for(let i=-7;i<=7;i++)roads.push(i*SPACING);
  for(let ix=-7;ix<7;ix++)for(let iz=-7;iz<7;iz++)for(const ax of [-1,1])for(const az of [-1,1]){
   const x=ix*SPACING+120+ax*55+(rng()-.5)*18,z=iz*SPACING+120+az*55+(rng()-.5)*18;
   if(Math.hypot(x,z)<150)continue;
   const h={kind:'house',id:houses.length,x,z,hx:7+rng()*4,hz:6+rng()*3.5,height:4+rng()*2.2,face:az,shade:Math.floor(rng()*6),roofShade:Math.floor(rng()*4),roadZ:az<0?iz*SPACING:(iz+1)*SPACING};
   h.address=(100+houses.length)+' '+['Cedar','Oak','Maple','Pine','Willow','Ash'][((iz+7)%6)]+' '+(ix+8)+' Avenue';houses.push(h);grid.add(h);
  }
  // Parked vehicles stay on driveways, leaving the road network passable.
  for(let i=0;i<houses.length;i+=7){const h=houses[i],z=h.roadZ+(h.face<0?1:-1)*10;const car={kind:'parked car',x:h.x+13,z,hx:1.05,hz:2.5,height:1.8,color:Math.floor(rng()*5)};cars.push(car);grid.add(car)}
  // Trunks are solid. Canopies are decorative and do not block the truck at ground level.
  for(let tries=0;trees.length<1700&&tries<30000;tries++){
   const x=(rng()-.5)*3700,z=(rng()-.5)*3700;if(Math.hypot(x,z)<160)continue;
   const nearX=Math.abs(x-Math.round(x/SPACING)*SPACING),nearZ=Math.abs(z-Math.round(z/SPACING)*SPACING);
   const alleyX=Math.abs(x-(Math.floor(x/SPACING)*SPACING+120)),alleyZ=Math.abs(z-(Math.floor(z/SPACING)*SPACING+120));if(Math.abs(x)<1690&&Math.abs(z)<1690&&(alleyX<7||alleyZ<7))continue;
   if(grid.query(x,z,76).some(h=>h.kind==='house'&&Math.abs(x-h.x)<6&&z>Math.min(h.roadZ,h.z+h.face*h.hz)&&z<Math.max(h.roadZ,h.z+h.face*h.hz)))continue;
   if((Math.abs(x)<1720&&nearX<25)||(Math.abs(z)<1720&&nearZ<25))continue;
   if(grid.query(x,z,10).some(o=>Math.abs(x-o.x)<(o.hx||o.r)+8&&Math.abs(z-o.z)<(o.hz||o.r)+8))continue;
   const tree={kind:'tree',id:trees.length,x,z,r:.45+rng()*.3,height:6+rng()*6,shade:Math.floor(rng()*4)};trees.push(tree);grid.add(tree);
  }
  // A few marked roadside worksites require going around rather than through them.
  for(let i=-5;i<=5;i+=2){for(const sign of [-1,1]){const x=i*SPACING+70,z=sign*SPACING+5;const b={kind:'road barrier',x,z,hx:4,hz:.55,height:1.5};barriers.push(b);grid.add(b)}}
  grid.add({kind:'fire station',x:-52,z:-83,hx:32,hz:7,height:10});
  return {limit:LIMIT,roads,houses,trees,cars,barriers,grid};
 }
 class Director{
  constructor(houses,chooseRandom=Math.random){this.houses=houses;this.rng=chooseRandom;this.reset()}
  reset(){this.time=0;this.nextAt=30;this.active=null;this.completed=0;this.sequence=0;this.last=null;this.lastWater=0}
  choose(x,z){let pool=this.houses.filter(h=>h.id!==this.last&&Math.hypot(h.x-x,h.z-z)>110&&Math.hypot(h.x-x,h.z-z)<(this.sequence?850:520));if(!pool.length)pool=this.houses.filter(h=>h.id!==this.last);return pool.length?pool[Math.floor(this.rng()*pool.length)]:null}
  update(dt,x,z,waterOnTarget=false){
   this.time+=Math.max(0,dt);let event=null;
   if(!this.active&&this.time>=this.nextAt){const house=this.choose(x,z);if(house){this.active={house,heat:1,startedAt:this.time};this.sequence++;event={type:'dispatch',house}}}
   if(this.active){if(waterOnTarget){this.active.heat-=dt*.13*Math.min(1,Number(waterOnTarget)||0);this.lastWater=this.time}else this.active.heat=Math.min(1,this.active.heat+dt*.009);
    if(this.active.heat<=0){const house=this.active.house;this.last=house.id;this.active=null;this.completed++;this.nextAt=this.time+45+this.rng()*30;event={type:'extinguished',house}}
   }
   return event;
  }
 }
 // Sample the same ballistic arc used by the visible water particles; stop at the first solid object.
 function waterImpact(origin,direction,grid,power=30){
  for(let t=.04;t<3.1;t+=.025){const x=origin.x+direction.x*power*t,y=origin.y+direction.y*power*t-4.9*t*t,z=origin.z+direction.z*power*t;if(y<0)return null;
   for(const o of grid.query(x,z,1)){if(y>(o.height||6)+2)continue;const inside=o.r?(x-o.x)**2+(z-o.z)**2<(o.r+.15)**2:Math.abs(x-o.x)<o.hx+.2&&Math.abs(z-o.z)<o.hz+.2;if(inside)return o}
  }return null;
 }
 function aimSolution(origin,target,power=30){
  const dx=target.x-origin.x,dz=target.z-origin.z,dy=target.y-origin.y,d=Math.hypot(dx,dz),v2=power*power,g=9.8,disc=v2*v2-g*(g*d*d+2*dy*v2);
  if(disc<0||d<.2)return null;return {yaw:Math.atan2(dz,-dx),pitch:Math.atan((v2-Math.sqrt(disc))/(g*d)),distance:d};
 }
 return {LIMIT,SPACING,SpatialGrid,overlap,findCollision,resolveMotion,makeWorld,Director,waterImpact,aimSolution,random};
})();


Object.assign(window.Engine5World,(()=>{
 const names=['Cedar','Maple','Oak','Pine','Willow','Birch','Elm','Juniper','Aspen','Laurel','Spruce','Cypress','Magnolia','Sycamore','Redwood'];
 const ordinal=n=>n+(n%100>=11&&n%100<=13?'th':({1:'st',2:'nd',3:'rd'}[n%10]||'th'));
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 const street=(coordinate,vertical=false)=>vertical?ordinal(Math.round(coordinate/240)+8)+' Avenue':names[clamp(Math.round(coordinate/240)+7,0,14)]+' Street';
 const alleyName=(coordinate,vertical=false)=>vertical?ordinal(Math.floor(coordinate/240)+8)+' Service Alley':names[clamp(Math.floor(coordinate/240)+7,0,14)]+' Mews';
 function currentStreet(p){
  const rx=clamp(Math.round(p.x/240)*240,-1680,1680),rz=clamp(Math.round(p.z/240)*240,-1680,1680),dx=Math.abs(p.x-rx),dz=Math.abs(p.z-rz);
  if(Math.min(dx,dz)<15)return street(dx<dz?rx:rz,dx<dz);
  const ax=Math.floor(p.x/240)*240+120,az=Math.floor(p.z/240)*240+120;
  if(Math.abs(p.x)<1690&&Math.abs(p.z)<1690&&Math.min(Math.abs(p.x-ax),Math.abs(p.z-az))<6)return alleyName(Math.abs(p.x-ax)<Math.abs(p.z-az)?ax:az,Math.abs(p.x-ax)<Math.abs(p.z-az));
  if(Math.hypot(p.x+52,p.z+83)<65)return 'Station 05 forecourt';return 'Neighborhood grounds';
 }
 function gaps(lo,hi,centers,half){let at=lo,out=[];for(const c of [...centers].sort((a,b)=>a-b)){if(c+half<lo||c-half>hi)continue;const end=Math.max(lo,c-half);if(end>at+.01)out.push([at,end]);at=Math.max(at,c+half)}if(at<hi)out.push([at,hi]);return out}
 function surfaces(roads){
  const pavement=[],walks=[],paint=[],alleys=[],crosswalk=[];
  for(const z of roads)pavement.push({x:0,z,w:3400,d:18});
  for(const x of roads)for(const [a,b] of gaps(-1700,1700,roads,9))pavement.push({x,z:(a+b)/2,w:18,d:b-a});
  for(const r of roads){for(const sign of [-1,1])for(const [a,b] of gaps(-1700,1700,roads,14)){walks.push({x:r+sign*11.5,z:(a+b)/2,w:4,d:b-a},{x:(a+b)/2,z:r+sign*11.5,w:b-a,d:4})}
   for(let k=-1687;k<=1687;k+=14){if(Math.abs(k-Math.round(k/240)*240)<19)continue;paint.push({x:r,z:k,w:.26,d:5.5},{x:k,z:r,w:5.5,d:.26})}
  }
  const mids=[];for(let i=-7;i<7;i++)mids.push(i*240+120);
  for(const z of mids)for(const [a,b] of gaps(-1680,1680,roads,14))alleys.push({x:(a+b)/2,z,w:b-a,d:7});
  for(const x of mids)for(const [a,b] of gaps(-1680,1680,[...roads.map(r=>r-10.5),...roads.map(r=>r+10.5),...mids],3.5)){
   // Trim a second time against full main-road/sidewalk envelopes.
   for(const [aa,bb] of gaps(a,b,roads,14))alleys.push({x,z:(aa+bb)/2,w:7,d:bb-aa});
  }
  for(const x of roads.filter(v=>Math.abs(v)<=720))for(const z of roads.filter(v=>Math.abs(v)<=720))for(const sign of [-1,1])for(let n=-3;n<=3;n++){
   crosswalk.push({x:x+n*2,z:z+sign*15.8,w:1.05,d:3.2},{x:x+sign*15.8,z:z+n*2,w:3.2,d:1.05});
  }
  return {pavement,walks,paint,alleys,crosswalk,mids};
 }
 const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
 const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
 const yaw=(a,b)=>Math.atan2(b.z-a.z,-(b.x-a.x));
 function compact(points){let result=[];for(const p of points){if(result.length&&distance(result[result.length-1],p)<.1)continue;result.push({...p});while(result.length>=3){const n=result.length,a=result[n-3],b=result[n-2],c=result[n-1];const cross=(b.x-a.x)*(c.z-b.z)-(b.z-a.z)*(c.x-b.x),dot=(b.x-a.x)*(c.x-b.x)+(b.z-a.z)*(c.z-b.z);if(Math.abs(cross)<.01&&dot>=0)result.splice(n-2,1);else break}}return result}
 function roadRoute(p,h,grid){
  const rx=clamp(Math.round(p.x/240)*240,-1680,1680),rz=clamp(Math.round(p.z/240)*240,-1680,1680),end={x:h.x,z:h.z+h.face*(h.hz+26)};
  const candidates=[];const targetRoads=[clamp(Math.floor(h.x/240)*240,-1680,1680),clamp(Math.ceil(h.x/240)*240,-1680,1680)];
  for(const tx of targetRoads)candidates.push(compact([p,{x:p.x,z:rz},{x:tx,z:rz},{x:tx,z:h.roadZ},{x:h.x,z:h.roadZ},end]));
  candidates.push(compact([p,{x:rx,z:p.z},{x:rx,z:h.roadZ},{x:h.x,z:h.roadZ},end]));
  // Alleys can be used as shortcuts when the truck is already on one.
  const ax=Math.floor(p.x/240)*240+120,az=Math.floor(p.z/240)*240+120;
  if(Math.abs(p.x-ax)<6)candidates.push(compact([p,{x:ax,z:h.roadZ},{x:h.x,z:h.roadZ},end]));
  if(Math.abs(p.z-az)<6)for(const tx of targetRoads)candidates.push(compact([p,{x:tx,z:az},{x:tx,z:h.roadZ},{x:h.x,z:h.roadZ},end]));
  let best=null,score=Infinity;
  for(const route of candidates){let total=0,blocked=0;for(let i=1;i<route.length;i++){const a=route[i-1],b=route[i],len=distance(a,b),head=yaw(a,b);total+=len;if(grid){for(let d=0;d<=len;d+=8){const f=len?d/len:0;if(Engine5World.findCollision(a.x+(b.x-a.x)*f,a.z+(b.z-a.z)*f,head,grid)){blocked++;break}}}}
   const cost=total+blocked*10000;if(cost<score){score=cost;best=route}}
  return best||[p,end];
 }
 function segmentDistance(p,a,b){const dx=b.x-a.x,dz=b.z-a.z,l=dx*dx+dz*dz,f=l?clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/l,0,1):0;return distance(p,{x:a.x+dx*f,z:a.z+dz*f})}
 class Navigator{
  constructor(grid){this.grid=grid;this.reset()}
  reset(){this.id=null;this.points=[];this.index=1;this.lastReplan=-99;this.remaining=0;this.revision=0}
  plan(p,h,time){this.id=h.id;this.points=roadRoute(p,h,this.grid);this.index=1;this.lastReplan=time;this.revision++}
  update(p,h,heading,time){
   if(!h){this.reset();return {symbol:'↗',title:'Explore the county',detail:currentStreet(p),remaining:0,turn:'patrol'}}
   if(this.id!==h.id)this.plan(p,h,time);
   while(this.index<this.points.length-1&&distance(p,this.points[this.index])<13)this.index++;
   const a=this.points[Math.max(0,this.index-1)],b=this.points[this.index]||this.points.at(-1);
   let nearest=Infinity;for(let i=this.index;i<this.points.length;i++)nearest=Math.min(nearest,segmentDistance(p,this.points[i-1],this.points[i]));
   if(nearest>32&&time-this.lastReplan>3){this.plan(p,h,time);return this.update(p,h,heading,time)}
   // Passing a turn at a small lane offset still advances the route.
   if(this.index<this.points.length-1){const dx=b.x-a.x,dz=b.z-a.z,l=dx*dx+dz*dz,projection=l?((p.x-a.x)*dx+(p.z-a.z)*dz)/l:0;if(projection>=1&&segmentDistance(p,a,b)<18)this.index++}
   const next=this.points[this.index]||this.points.at(-1),d=distance(p,next);this.remaining=d;for(let i=this.index+1;i<this.points.length;i++)this.remaining+=distance(this.points[i-1],this.points[i]);
   const direct=distance(p,h);if(direct<55)return {symbol:'⌂',title:'The fire is close — slow down',detail:'Look for the tall smoke. Park 15–45 m from the house.',remaining:this.remaining,turn:'arrive',point:next};
   const relative=wrap(yaw(p,next)-heading);
   if(Math.abs(relative)>2.35&&d>22)return {symbol:'↶',title:'Turn around when it is safe',detail:'Then follow '+currentStreet(p),remaining:this.remaining,turn:'uturn',point:next};
   if(this.index<this.points.length-1){const after=this.points[this.index+1],incoming=this.points[this.index-1],delta=wrap(yaw(next,after)-yaw(incoming,next)),vertical=Math.abs(after.z-next.z)>Math.abs(after.x-next.x),onto=currentStreet({x:(next.x+after.x)/2,z:(next.z+after.z)/2}),turn=delta>0?'left':'right';
    if(Math.abs(delta)>.3)return {symbol:delta>0?'↰':'↱',title:d<22?'Turn '+turn+' onto '+onto:'In '+Math.round(d)+' m, turn '+turn,detail:d<22?'Continue toward the smoke':'Onto '+onto+' · now on '+currentStreet(p),remaining:this.remaining,turn,point:next};
   }
   return {symbol:'↑',title:'Continue for '+Math.round(d)+' m',detail:currentStreet(p)+' · follow the smoke ahead',remaining:this.remaining,turn:'straight',point:next};
  }
 }
 return {street,alleyName,currentStreet,surfaces,roadRoute,Navigator,wrap,distance};
})());


window.Engine5Immersion=(()=>{
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
 const normalize=v=>{const l=Math.hypot(v.x,v.y,v.z)||1;return {x:v.x/l,y:v.y/l,z:v.z/l}};
 const cross=(a,b)=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
 const power=(pressure,spread)=>30*Math.sqrt(clamp(pressure,50,120)/100)*(1-clamp(spread,0,1)*.28);
 const point=(o,d,v,t)=>({x:o.x+d.x*v*t,y:o.y+d.y*v*t-4.9*t*t,z:o.z+d.z*v*t});
 function contains(p,o){
  if(p.y<0)return false;
  if(o.r)return (p.x-o.x)**2+(p.z-o.z)**2<(o.r+.06)**2&&p.y<(o.height||6);
  const dx=Math.abs(p.x-o.x),dz=Math.abs(p.z-o.z);
  if(o.kind==='house'){if(p.y<=o.height)return dx<o.hx&&dz<o.hz;if(dx>o.hx+.75||dz>o.hz+.75)return false;const roof=o.height+3*(1-dx/(o.hx+.75));return p.y<roof}
  return dx<o.hx&&dz<o.hz&&p.y<(o.height||5);
 }
 function surfaceNormal(p,o){
  if(!o)return {x:0,y:1,z:0};
  if(o.r)return normalize({x:p.x-o.x,y:0,z:p.z-o.z});
  if(o.kind==='house'&&p.y>o.height+.01){return normalize({x:Math.sign(p.x-o.x)*3/(o.hx+.75),y:1,z:0})}
  const dx=Math.abs(Math.abs(p.x-o.x)-o.hx),dz=Math.abs(Math.abs(p.z-o.z)-o.hz),dy=Math.abs(p.y-(o.height||5));
  if(dy<Math.min(dx,dz))return {x:0,y:1,z:0};return dx<dz?{x:Math.sign(p.x-o.x)||1,y:0,z:0}:{x:0,y:0,z:Math.sign(p.z-o.z)||1};
 }
 function trace(o,d,grid,v=30){
  let previous=0;
  for(let t=.018;t<=3.6;t+=.018){const p=point(o,d,v,t);let hit=null,ground=p.y<=.055;
   if(!ground)for(const obj of grid.query(p.x,p.z,1)){if(contains(p,obj)){hit=obj;break}}
   if(ground||hit){let lo=previous,hi=t;for(let i=0;i<8;i++){const m=(lo+hi)/2,mp=point(o,d,v,m);if(ground?mp.y<=.055:contains(mp,hit))hi=m;else lo=m}const contact=point(o,d,v,hi);return {t:hi,point:contact,normal:surfaceNormal(contact,hit),object:hit,ground};}previous=t;
  }
  return {t:3.6,point:point(o,d,v,3.6),normal:{x:0,y:1,z:0},object:null,ground:false};
 }
 function basis(d){const side=normalize(Math.hypot(d.x,d.z)>.001?{x:d.z,y:0,z:-d.x}:{x:1,y:0,z:0});return {side,up:normalize(cross(d,side))}}
 function rays(d,spread){const dirs=[d];if(spread<.025)return dirs;const b=basis(d),angle=spread*.25;for(let i=0;i<8;i++){const a=i*Math.PI/4;dirs.push(normalize({x:d.x+b.side.x*Math.cos(a)*angle+b.up.x*Math.sin(a)*angle,y:d.y+b.up.y*Math.sin(a)*angle,z:d.z+b.side.z*Math.cos(a)*angle+b.up.z*Math.sin(a)*angle}))}return dirs}
 function interval(clock,startAt,stopAt,travelTime){const min=Math.max(0,clock-stopAt),max=Math.min(travelTime,clock-startAt);return {min,max,visible:max>min+.0001}}
 class LookRig{
  constructor(){this.yaw=0;this.pitch=0;this.targetYaw=0;this.targetPitch=0;this.fov=72;this.targetFov=72;this.sensitivity=1;this.follow=true;this.mode=0;this.dragging=false}
  drag(dx,dy){this.targetYaw=wrap(this.targetYaw-dx*.004*this.sensitivity);this.targetPitch=clamp(this.targetPitch-dy*.003*this.sensitivity,-1.05,1.05)}
  zoom(delta){this.targetFov=clamp(this.targetFov+delta*.035,40,90)}
  step(dt){const f=1-Math.exp(-Math.max(0,dt)*16);this.yaw+=wrap(this.targetYaw-this.yaw)*f;this.pitch+=(this.targetPitch-this.pitch)*f;this.fov+=(this.targetFov-this.fov)*f}
  recenter(){this.yaw=this.pitch=this.targetYaw=this.targetPitch=0;this.follow=true}
 }
 return {clamp,wrap,normalize,cross,power,point,contains,trace,basis,rays,interval,LookRig};
})();


window.Engine5Finish=(()=>{
 function steps(){const out=[];for(const side of [-1,1]){
  const parts=[['bumper tread',-3.94,1.28,1.12,.42,.08,.32],['cab upper step',-1.35,1.05,1.21,.72,.10,.34],['cab lower step',-1.37,.72,1.30,.64,.10,.30],['pump running board',.43,1.07,1.20,2.14,.12,.28],['rear tread',3.64,1.07,1.20,.20,.12,.28]];
  for(const [name,x,y,z,w,h,d] of parts)out.push({name,side,x,y,z:z*side,w,h,d});
 }return out}
 function wheelSamples(steer,side,front=true){const pts=[],x=front?-2.7:2.55,z=side*1.12;for(let i=0;i<80;i++)for(const ax of [-.225,.225]){const a=i/80*Math.PI*2,rx=Math.cos(a)*.735,ry=Math.sin(a)*.735;pts.push({x:x+rx*Math.cos(steer)+ax*Math.sin(steer),y:.71+ry,z:z-rx*Math.sin(steer)+ax*Math.cos(steer)})}return pts}
 const intersects=(p,b,pad=.035)=>Math.abs(p.x-b.x)<=b.w/2+pad&&Math.abs(p.y-b.y)<=b.h/2+pad&&Math.abs(p.z-b.z)<=b.d/2+pad;
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 function breakupSpan(from,to){return {from:Math.max(from,to-Math.min(.32,to*.30)),to}}
 function terminalSize(phase,intensity,spread){return {width:(.022+.033*phase)*(1+spread*.9)*(.65+intensity*.65),length:(.11+.30*phase)*(1+intensity*.6)}}
 return {steps,wheelSamples,intersects,clamp,breakupSpan,terminalSize};
})();


window.Engine5Response=(()=>{
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));

 function stepAim(yaw,pitch,keys,delta,analog=null){
  const dt=clamp(Number(delta)||0,0,.05),axes=window.Engine5Touch.aimAxes(keys,analog||{}),factor=axes.fine?.28:1,turn=axes.turn,lift=axes.lift;
  return {yaw:wrap(yaw+turn*.82*factor*dt),pitch:clamp(pitch+lift*.48*factor*dt,0,Math.PI/3),moving:Math.abs(turn)>.0001||Math.abs(lift)>.0001,fine:factor<1};
 }
 return {stepAim};
})();


window.Engine5Play=(()=>{
 const TAU=Math.PI*2,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 const eyes={1:{x:-4.12,y:2.78,z:0},2:{x:-2.90,y:2.91,z:.57}};
 function fixedEye(p,heading,mode=2){const e=eyes[mode]||eyes[2],c=Math.cos(heading),s=Math.sin(heading);return {x:p.x+e.x*c+e.z*s,y:(p.y||0)+e.y,z:p.z-e.x*s+e.z*c}}
 const steeringRotation=steer=>steer*2.5;
 function landingRadius(tree){return tree.height*.62+3}
 function safeLanding(county,tree,x,z,truck,reservations=[]){
  const radius=landingRadius(tree);if(Math.abs(x)>1900-radius||Math.abs(z)>1900-radius)return false;
  if(truck&&Math.hypot(x-truck.x,z-truck.z)<radius+17)return false;
  const rx=Math.max(-1680,Math.min(1680,Math.round(x/240)*240)),rz=Math.max(-1680,Math.min(1680,Math.round(z/240)*240));
  if((Math.abs(z)<1715&&Math.abs(x-rx)<radius+14)||(Math.abs(x)<1715&&Math.abs(z-rz)<radius+14))return false;
  const ax=Math.floor(x/240)*240+120,az=Math.floor(z/240)*240+120;if(Math.abs(x)<1680&&Math.abs(z)<1680&&(Math.abs(x-ax)<radius+5||Math.abs(z-az)<radius+5))return false;
  for(const plan of reservations){if(plan.tree===tree)continue;if(Math.hypot(plan.end.x-x,plan.end.z-z)<radius+landingRadius(plan.tree)+2)return false}
  for(const o of county.grid.query(x,z,radius+16)){
   if(o===tree)continue;
   if(o.r){if(Math.hypot(x-o.x,z-o.z)<radius+o.r+1)return false}
   else{const dx=Math.max(0,Math.abs(x-o.x)-(o.hx||0)),dz=Math.max(0,Math.abs(z-o.z)-(o.hz||0));if(Math.hypot(dx,dz)<radius+1.5)return false}
  }return true;
 }
 class TreePlay{
  constructor(county,rng=Math.random){this.county=county;this.rng=rng;this.flights=[];this.originals=new Map();this.launched=0;this.landed=0}
  pickLanding(tree,truck,origin=tree){
   for(let i=0;i<850;i++){
    const angle=this.rng()*TAU,radius=45+this.rng()*65;const x=i<180?origin.x+Math.cos(angle)*radius:(this.rng()-.5)*3650,z=i<180?origin.z+Math.sin(angle)*radius:(this.rng()-.5)*3650;
    if(safeLanding(this.county,tree,x,z,truck,this.flights))return {x,z,y:-tree.height*.075};
   }return null;
  }
  launch(tree,truck,speed=0){
   if(tree.inFlight||this.flights.length>=12)return null;const end=this.pickLanding(tree,truck);if(!end)return null;
   if(!this.originals.has(tree))this.originals.set(tree,{x:tree.x,z:tree.z,y:tree.y||0,r:tree.r,rot:tree.rot?{...tree.rot}:{x:0,y:0,z:0}});
   tree.baseR??=tree.r;this.county.grid.remove(tree);tree.inFlight=true;
   const tilt=.17+this.rng()*.24,az=this.rng()*TAU,flight={tree,start:{x:tree.x,y:tree.y||0,z:tree.z},end,elapsed:0,duration:3.1+this.rng()*1.1,height:29+this.rng()*20,spinX:(this.rng()>.5?1:-1)*(2+Math.floor(this.rng()*3))*TAU,spinZ:(this.rng()>.5?1:-1)*(1+Math.floor(this.rng()*2))*TAU,startRot:tree.rot?{...tree.rot}:{x:0,y:0,z:0},endRot:{x:Math.cos(az)*tilt,y:this.rng()*TAU,z:Math.sin(az)*tilt}};
   this.flights.push(flight);this.launched++;return flight;
  }
  update(delta,truck){
   const changed=[];for(const f of [...this.flights]){
    f.elapsed+=Math.max(0,delta);const u=clamp(f.elapsed/f.duration,0,1),t=u*u*(3-2*u),pose={x:f.start.x+(f.end.x-f.start.x)*t,y:f.start.y+(f.end.y-f.start.y)*t+f.height*4*u*(1-u),z:f.start.z+(f.end.z-f.start.z)*t,rot:{x:f.startRot.x*(1-t)+f.endRot.x*t+f.spinX*u,y:f.startRot.y*(1-t)+f.endRot.y*t,z:f.startRot.z*(1-t)+f.endRot.z*t+f.spinZ*u},landed:false};
    if(u===1){
     if(!safeLanding(this.county,f.tree,f.end.x,f.end.z,truck,this.flights)){
      const redirect=this.pickLanding(f.tree,truck,f.end);if(redirect){f.start={x:pose.x,y:Math.max(pose.y,3),z:pose.z};f.startRot={...pose.rot};f.end=redirect;f.elapsed=0;f.duration=1.6;f.height=15;changed.push({tree:f.tree,pose});continue}
      f.elapsed=f.duration*.6;continue;
     }
     Object.assign(f.tree,{x:f.end.x,z:f.end.z,y:f.end.y,rot:{...f.endRot},inFlight:false});f.tree.r=Math.max(f.tree.baseR,Math.sin(.42)*f.tree.height*.48+.5);this.county.grid.add(f.tree);pose.rot={...f.endRot};pose.landed=true;this.flights.splice(this.flights.indexOf(f),1);this.landed++;
    }
    changed.push({tree:f.tree,pose});
   }return changed;
  }
  reset(){const changed=[];for(const [tree,original] of this.originals){Object.assign(tree,{x:original.x,z:original.z,y:original.y,r:original.r,rot:{...original.rot},inFlight:false});this.county.grid.add(tree);changed.push({tree,pose:{x:tree.x,y:tree.y,z:tree.z,rot:{...tree.rot},landed:true,reset:true}})}this.flights=[];this.originals.clear();this.launched=0;this.landed=0;return changed}
 }
 return {fixedEye,eyes,steeringRotation,safeLanding,landingRadius,TreePlay};
})();


window.Engine5Touch=(()=>{
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 function vector(dx,dy,radius,deadZone=.12){const x=dx/Math.max(1,radius),y=dy/Math.max(1,radius),length=Math.hypot(x,y),limited=Math.min(1,length);if(length<=deadZone)return {x:0,y:0,knobX:x,knobY:y};const amount=(limited-deadZone)/(1-deadZone);return {x:x/length*amount,y:y/length*amount,knobX:x/length*limited,knobY:y/length*limited}}
 class State{
  constructor(){this.stickId=null;this.x=this.y=this.knobX=this.knobY=0;this.held=new Map();this.fine=false}
  start(id){if(this.stickId!==null&&this.stickId!==id)return false;this.stickId=id;return true}
  move(id,dx,dy,radius){if(this.stickId!==id)return false;Object.assign(this,vector(dx,dy,radius));return true}
  end(id){if(this.stickId===id){this.stickId=null;this.x=this.y=this.knobX=this.knobY=0}this.held.delete(id)}
  press(id,action){this.held.set(id,action)}
  owns(id){return this.stickId===id||this.held.has(id)}
  clear(){this.stickId=null;this.x=this.y=this.knobX=this.knobY=0;this.held.clear()}
  has(action){return [...this.held.values()].includes(action)}
  drive(){const go=this.has('go'),reverse=this.has('reverse'),brake=this.has('brake')||(go&&reverse);return {steer:-this.x,throttle:go||reverse?(go?1:0)-(reverse?1:0):-this.y,brake}}
  aim(){return {turn:-this.x,lift:-this.y,fine:this.fine}}
 }
 function driveAxes(keys,analog={}){
  const forward=keys.has('w')||keys.has('arrowup'),back=keys.has('s')||keys.has('arrowdown'),left=keys.has('a')||keys.has('arrowleft'),right=keys.has('d')||keys.has('arrowright');
  return {throttle:forward||back?(forward?1:0)-(back?1:0):clamp(analog.throttle||0,-1,1),steer:left||right?(left?1:0)-(right?1:0):clamp(analog.steer||0,-1,1),brake:keys.has(' ')||!!analog.brake};
 }
 function aimAxes(keys,analog={}){const left=keys.has('a')||keys.has('arrowleft'),right=keys.has('d')||keys.has('arrowright'),up=keys.has('w')||keys.has('arrowup'),down=keys.has('s')||keys.has('arrowdown');return {turn:left||right?(left?1:0)-(right?1:0):clamp(analog.turn||0,-1,1),lift:up||down?(up?1:0)-(down?1:0):clamp(analog.lift||0,-1,1),fine:keys.has('shift')||!!analog.fine}}
 return {vector,State,driveAxes,aimAxes};
})();

window.Engine5Themes=[{"id":"fire","name":"Fire Truck","tag":"Heavy inline-six diesel","visual":"Original Engine 5 apparatus","kind":"heavy","idle":625,"top":2050,"events":3,"wave":"triangle","cutoff":550,"color":"#ef6262","boost":1},{"id":"monster","name":"Monster Truck","tag":"Loping V8 growl","visual":"Oversized outboard mud tires and tread blocks","kind":"v8","idle":500,"top":3400,"events":4,"wave":"triangle","cutoff":650,"color":"#a5df70","boost":2.3},{"id":"icecream","name":"Ice Cream Truck","tag":"Soft van motor + original chime","visual":"Waffle-cone water nozzles with vanilla scoops","kind":"van","idle":750,"top":2900,"events":2,"wave":"triangle","cutoff":700,"color":"#ffc2df","notes":[72,76,79,76,74,77,81,0,79,76,74,72],"tempo":160,"boost":2.1},{"id":"dirtbike","name":"Dirt Bike","tag":"High-rev two-stroke rasp","visual":"Cab handlebars replace the steering wheel","kind":"twoStroke","idle":1800,"top":7800,"events":1,"wave":"sawtooth","cutoff":1700,"color":"#ffb166","boost":2.7},{"id":"clown","name":"Clown Car","tag":"Wobbly putter + comic honks","visual":"Red bumper nose and bobbing balloons","kind":"clown","idle":800,"top":2400,"events":1,"wave":"triangle","cutoff":650,"color":"#ff90c5","notes":[64,0,59,0,67,0,0,0],"tempo":150,"boost":2.2},{"id":"gokart","name":"Go-Kart","tag":"Small four-stroke kart buzz","visual":"Orange whip flag and checkerboard rear badge","kind":"kart","idle":1500,"top":6500,"events":0.5,"wave":"square","cutoff":1000,"color":"#ffcd68","boost":1.7},{"id":"race","name":"Race Truck","tag":"Bright V8 track howl","visual":"Rear wing and roof/deck racing stripes","kind":"race","idle":1000,"top":6200,"events":4,"wave":"sawtooth","cutoff":2100,"color":"#82c6ff","boost":2.7},{"id":"tractor","name":"Tractor","tag":"Slow three-cylinder chug","visual":"Tall exhaust stack with hinged rain cap","kind":"tractor","idle":480,"top":1650,"events":1.5,"wave":"triangle","cutoff":430,"color":"#c2df67","boost":2.2},{"id":"spaceship","name":"Spaceship","tag":"Twin-frequency sci-fi hum","visual":"Glowing rear thrusters and a roof halo","kind":"space","idle":600,"top":2200,"events":1,"wave":"sine","cutoff":1200,"color":"#84e7ff","boost":1.9},{"id":"robot","name":"Robot","tag":"Stepped 8-bit motor + bleeps","visual":"Twin antennae and glowing grille eyes","kind":"robot","idle":700,"top":3300,"events":2,"wave":"square","cutoff":1300,"color":"#9ef0d2","notes":[60,0,72,67,0,79,0,0],"tempo":190,"boost":1.6},{"id":"pirate","name":"Pirate","tag":"Launch-boat chug + original bell motif","visual":"Deck mast, sail and crossbones pennant","kind":"pirate","idle":550,"top":1900,"events":1,"wave":"triangle","cutoff":520,"color":"#e7c38c","notes":[57,64,0,60,67,0,64,0],"tempo":100,"boost":2.1},{"id":"duck","name":"Rubber Duck","tag":"Motorboat putter + quacky squeaks","visual":"Giant yellow cab-roof duck","kind":"duck","idle":650,"top":2400,"events":1,"wave":"triangle","cutoff":700,"color":"#ffe780","notes":[69,0,69,67,0,0,0,0],"tempo":140,"boost":2.1}];

window.Engine5Heavy=(()=>{
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 class Model{
  constructor(){this.rpm=625;this.gear=0;this.load=0;this.shift=0;this.air=0;this.previousBrake=false;this.ratios=[10.5,6.6,4.4,3.2,2.4,1.9];this.up=[2.4,4.8,8,11.8,16]}
  step(input={},delta=1/60){const dt=clamp(Number(delta)||0,0,.1),speed=Number.isFinite(input.speed)?input.speed:0,v=Math.abs(speed),throttle=clamp(Number(input.throttle)||0,-1,1),drive=!!input.drive;let next=this.gear;
   if(!drive||speed<-.15)next=0;else if(next<5&&v>this.up[next])next++;else if(next>0&&v<this.up[next-1]*.72)next--;
   if(next!==this.gear){this.gear=next;this.shift=.26}this.shift=Math.max(0,this.shift-dt);
   const pushing=drive&&!input.brake&&Math.abs(throttle)>.04;this.load+=((pushing?Math.abs(throttle):input.pump?.32:.035)-this.load)*(1-Math.exp(-dt*3.5));
   let target=drive?Math.max(625,v/.69*60/(Math.PI*2)*this.ratios[this.gear]*3.7,pushing?740+Math.abs(throttle)*(180+Math.max(0,1-v/5)*380):625):input.pump?1000:625;
   target=clamp(target,600,2050);this.rpm+=(target-this.rpm)*(1-Math.exp(-dt*(target>this.rpm?2.2:4.7)));
   const braking=!!input.brake;if(braking&&!this.previousBrake&&v>1.5)this.air=1;this.previousBrake=braking;this.air*=Math.exp(-dt*5);
   return {rpm:this.rpm,gear:speed<-.15?'R':!drive?'P':this.gear+1,load:this.load,shift:this.shift,air:this.air,drive,pump:!!input.pump,speed:v};}
 }
 function makeBank(c,rpm){const rate=c.sampleRate,cycles=8,length=Math.round(rate*120/rpm*cycles),body=new Float32Array(length),knock=new Float32Array(length),weights=[1,.94,1.035,.97,1.015,.955];let seed=505+rpm;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296*2-1};
  for(let event=0;event<cycles*6;event++){const jitter=event===0?0:random()*.00012,start=Math.round(event*length/(cycles*6)+jitter*rate),weight=weights[event%6]*(1+random()*.025);let low=0;
   for(let j=0;j<Math.round(rate*.13);j++){const t=j/rate,noise=random();low+=.17*(noise-low);const attack=1-Math.exp(-t*2200),puff=Math.exp(-t*115)-.24*Math.exp(-t*27),resonance=.82*Math.sin(2*Math.PI*84*t)*Math.exp(-t*31)+.35*Math.sin(2*Math.PI*168*t+.2)*Math.exp(-t*57),index=((start+j)%length+length)%length;
    body[index]+=weight*attack*(.48*puff+resonance+low*.15*Math.exp(-t*48));knock[index]+=weight*attack*((noise-low)*.78*Math.exp(-t*410)+.18*Math.sin(2*Math.PI*820*t)*Math.exp(-t*230));}}
  function buffer(data){let mean=0;for(const x of data)mean+=x;mean/=data.length;let peak=0;for(let i=0;i<data.length;i++){data[i]-=mean;peak=Math.max(peak,Math.abs(data[i]))}const scale=.72/Math.max(.72,peak);for(let i=0;i<data.length;i++)data[i]*=scale;const b=c.createBuffer(1,data.length,rate);b.copyToChannel(data,0);return b}
  return {rpm,body:buffer(body),knock:buffer(knock)};}
 function create(c,dest){const model=new Model(),bus=c.createGain();bus.gain.value=0;bus.connect(dest);let enabled=true,level=.8,character=.22,last=model.step();const sources=[];
  const bodyFilter=c.createBiquadFilter();bodyFilter.type='lowpass';bodyFilter.frequency.value=430;bodyFilter.Q.value=.55;
  const hp=c.createBiquadFilter();hp.type='highpass';hp.frequency.value=32;hp.Q.value=.5;const shelf=c.createBiquadFilter();shelf.type='lowshelf';shelf.frequency.value=140;shelf.gain.value=3.5;
  const exhaust=c.createGain();exhaust.gain.value=.8;bodyFilter.connect(hp);hp.connect(shelf);shelf.connect(exhaust);exhaust.connect(bus);
  const metal=c.createBiquadFilter();metal.type='bandpass';metal.frequency.value=1100;metal.Q.value=.55;const mg=c.createGain();mg.gain.value=.1;metal.connect(mg);mg.connect(bus);
  const banks=[600,800,1100,1450,1800,2100].map(rpm=>{const b=makeBank(c,rpm),g1=c.createGain(),g2=c.createGain();g1.gain.value=g2.gain.value=0;g1.connect(bodyFilter);g2.connect(metal);for(const [buffer,gain] of [[b.body,g1],[b.knock,g2]]){const s=c.createBufferSource();s.buffer=buffer;s.loop=true;s.playbackRate.value=625/rpm;s.connect(gain);sources.push(s)}return {rpm,g1,g2}});
  const nb=c.createBuffer(1,c.sampleRate*2,c.sampleRate),n=nb.getChannelData(0);let seed=67;for(let i=0;i<n.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;n[i]=(seed/4294967296*2-1)*.5}
  const noise=c.createBufferSource();noise.buffer=nb;noise.loop=true;sources.push(noise);const breath=c.createBiquadFilter();breath.type='bandpass';breath.frequency.value=620;breath.Q.value=.75;const bg=c.createGain();bg.gain.value=0;noise.connect(breath);breath.connect(bg);bg.connect(bus);
  const air=c.createBiquadFilter();air.type='highpass';air.frequency.value=2100;const ag=c.createGain();ag.gain.value=0;noise.connect(air);air.connect(ag);ag.connect(bus);
  for(const s of sources)s.start(c.currentTime+.03);const sm=(p,v,t,w)=>p.setTargetAtTime(v,w,t);
  return {update(input={},dt=1/60,w=c.currentTime,pitch=1){last=model.step(input,dt);let k=0;while(k<banks.length-2&&last.rpm>banks[k+1].rpm)k++;const f=clamp((last.rpm-banks[k].rpm)/(banks[k+1].rpm-banks[k].rpm),0,1);
    for(let i=0;i<banks.length;i++){const weight=i===k?Math.cos(f*Math.PI/2):i===k+1?Math.sin(f*Math.PI/2):0;sm(banks[i].g1.gain,weight,.055,w);sm(banks[i].g2.gain,weight,.055,w);for(let j=0;j<2;j++)sm(sources[i*2+j].playbackRate,last.rpm/banks[i].rpm*pitch,.055,w)}
    sm(exhaust.gain,(.65+last.load*.35)*(last.shift>0?.76:1),.08,w);sm(bodyFilter.frequency,360+last.load*230+(last.rpm-625)*.055,.15,w);sm(mg.gain,Math.sqrt(character)*1.25*(1-last.load*.2),.12,w);sm(breath.frequency,470+last.rpm*.14,.25,w);sm(bg.gain,.006+last.load*.038,.22,w);sm(ag.gain,last.air*.11,.025,w);sm(bus.gain,enabled&&!input.muted?level*(last.drive?.72:last.pump?.6:.5):0,.1,w);return last;},setEnabled(v){enabled=!!v},setLevel(v){level=clamp(+v||0,0,1)},setClatter(v){character=clamp(+v||0,0,1)},snapshot:()=>last,dispose(){for(const s of sources){try{s.stop()}catch{}}bus.disconnect()}};
 }
 return {Model,makeBank,create};
})();

window.Engine5Fun=(()=>{
 const list=window.Engine5Themes,byId=new Map(list.map(t=>[t.id,t])),clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 const defaults={theme:'fire',engine:.8,effects:.35,pitch:1,clatter:.22,tunes:true,visuals:true,enabled:true};
 function normalize(input={}){const out={...defaults};if(byId.has(input.theme))out.theme=input.theme;for(const k of ['engine','effects','clatter'])if(Number.isFinite(input[k]))out[k]=clamp(input[k],0,1);if(Number.isFinite(input.pitch))out.pitch=clamp(input.pitch,.7,1.3);for(const k of ['tunes','visuals','enabled'])if(typeof input[k]==='boolean')out[k]=input[k];return out}
 function load(){try{return normalize(JSON.parse(localStorage.getItem('engine5.funlab.v3')||'{}'))}catch{return {...defaults}}}
 function save(settings){try{localStorage.setItem('engine5.funlab.v3',JSON.stringify(normalize(settings)))}catch{}}
 function create(c,destination,initial={}){
  let settings=normalize(initial),theme=byId.get(settings.theme),slot=-1,phaseAt=c.currentTime,model=new Engine5Heavy.Model(),last=model.step(),disposed=false;
  const bus=c.createGain();bus.gain.value=0;bus.connect(destination);const heavy=Engine5Heavy.create(c,bus),sources=[];
  const noiseBuffer=c.createBuffer(1,c.sampleRate,c.sampleRate),nd=noiseBuffer.getChannelData(0);let seed=319;for(let i=0;i<nd.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;nd[i]=(seed/4294967296*2-1)*.5}
  const sm=(p,v,time=.06,when=c.currentTime)=>p.setTargetAtTime(v,when,time);
  function voice(){const gain=c.createGain();gain.gain.value=0;gain.connect(bus);const filter=c.createBiquadFilter();filter.type='lowpass';filter.Q.value=.6;filter.connect(gain);const primary=c.createOscillator(),secondary=c.createOscillator(),pg=c.createGain(),sg=c.createGain();pg.gain.value=.34;sg.gain.value=.1;primary.connect(pg);secondary.connect(sg);pg.connect(filter);sg.connect(filter);primary.start();secondary.start();sources.push(primary,secondary);
   const noise=c.createBufferSource(),ng=c.createGain();noise.buffer=noiseBuffer;noise.loop=true;ng.gain.value=0;noise.connect(ng);ng.connect(filter);noise.start();sources.push(noise);return {gain,filter,primary,secondary,ng,cfg:null};}
  const voices=[voice(),voice()];
  const fx=c.createOscillator(),fx2=c.createOscillator(),fg=c.createGain(),fg2=c.createGain();fg.gain.value=fg2.gain.value=0;fx.connect(fg);fx2.connect(fg2);fg.connect(bus);fg2.connect(bus);fx.start();fx2.start();sources.push(fx,fx2);
  function select(id,when=c.currentTime){if(!byId.has(id))id='fire';settings.theme=id;theme=byId.get(id);phaseAt=when;slot=(slot+1)%2;
   for(const v of voices)sm(v.gain.gain,0,.05,when);const v=voices[slot];v.cfg=theme;v.primary.type=theme.wave;v.secondary.type=theme.kind==='robot'?'square':'sine';fx.type=theme.kind==='clown'?'sawtooth':theme.kind==='robot'?'square':theme.kind==='duck'?'sawtooth':'triangle';fx2.type='sine';return theme;}
  select(settings.theme);
  return {select,configure(next){const old=settings.theme;settings=normalize({...settings,...next});if(settings.theme!==old)select(settings.theme);},snapshot:()=>({version:'fun-patrol-3.0',...settings,rpm:last.rpm,gear:last.gear,load:last.load,activeTheme:theme.id,voiceSlots:voices.length,disposed}),
   update(input={},dt=1/60,when=c.currentTime){if(disposed)return last;const base=model.step(input,dt),v=Math.min(1,Math.abs(input.speed||0)/20),load=base.load;
    last={...base,rpm:theme.kind==='heavy'?base.rpm:theme.idle+(theme.top-theme.idle)*clamp(v*.78+load*.22,0,1)};
    heavy.setEnabled(settings.enabled&&theme.kind==='heavy');heavy.setLevel(settings.engine);heavy.setClatter(settings.clatter);heavy.update(input,dt,when,settings.pitch);
    sm(bus.gain,settings.enabled&&!input.muted?.8:0,input.muted||!settings.enabled?.025:.08,when);
    for(let i=0;i<voices.length;i++){const voice=voices[i],active=i===slot&&theme.kind!=='heavy';sm(voice.gain.gain,active?settings.engine*(input.drive?.60:.33)*theme.boost:0,.07,when);if(!active)continue;
     let freq=last.rpm/60*theme.events;if(theme.kind==='space')freq=72+v*130+load*80;if(theme.kind==='robot')freq=Math.round(freq/12)*12;
     const wobble=theme.kind==='clown'?1+Math.sin((when-phaseAt)*14)*.09:theme.kind==='v8'?1+Math.sin((when-phaseAt)*7)*.025:1;
     sm(voice.primary.frequency,Math.max(10,freq*settings.pitch*wobble),.08,when);sm(voice.secondary.frequency,Math.max(10,freq*(theme.kind==='space'?1.507:theme.kind==='race'?2:.5)*settings.pitch),.09,when);
     sm(voice.filter.frequency,theme.cutoff*(.7+load*.8),.12,when);sm(voice.ng.gain,theme.kind==='space'?.06:theme.kind==='twoStroke'?.045:.008+load*.02,.09,when);
    }
    let noteGain=0,noteHz=440;if(theme.notes&&settings.tunes){const beat=Math.max(0,(when-phaseAt)*theme.tempo/60),step=Math.floor(beat),fraction=beat-step,note=theme.notes[step%theme.notes.length];if(note){noteHz=440*Math.pow(2,(note-69)/12);if(theme.kind==='duck')noteHz*=1.35-fraction*.65;noteGain=settings.effects*.15*Math.exp(-fraction*(theme.kind==='clown'?8:theme.kind==='pirate'?6:4));}}
    sm(fx.frequency,noteHz,.014,when);sm(fx2.frequency,noteHz*2.01,.018,when);sm(fg.gain,noteGain,.012,when);sm(fg2.gain,noteGain*(theme.kind==='pirate'?.35:.12),.018,when);return last;
   },dispose(){if(disposed)return;disposed=true;heavy.dispose();for(const n of sources){try{n.stop()}catch{}}bus.disconnect();}
  };
 }
 return {themes:list,byId,defaults,normalize,load,save,create};
})();

window.Engine5LabUI={mount(options){
 const $=s=>document.querySelector(s),cards=$('#funCards');let state=Engine5Fun.normalize(options.settings),preview=false,until=0;
 cards.innerHTML=Engine5Fun.themes.map(t=>'<button type="button" class="fun-card" data-fun-theme="'+t.id+'" style="--theme-color:'+t.color+'"><strong>'+t.name+'</strong><small>'+t.tag+'</small></button>').join('');
 function sync(){cards.querySelectorAll('[data-fun-theme]').forEach(b=>{const selected=b.dataset.funTheme===state.theme;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected))});const t=Engine5Fun.byId.get(state.theme);$('#funDescription').textContent=t.name+' — '+t.tag+'. Matching toy: '+t.visual+'.';
  for(const [key,id] of [['engine','Engine'],['effects','Effects'],['pitch','Pitch'],['clatter','Clatter']]){$('#fun'+id).value=Math.round(state[key]*100);$('#fun'+id+'Value').textContent=Math.round(state[key]*100)+'%'}for(const [key,id] of [['tunes','Tunes'],['visuals','Visuals'],['enabled','Enabled']])$('#fun'+id).checked=state[key];
 }
 function changed(){state=Engine5Fun.normalize(state);sync();Engine5Fun.save(state);options.onChange?.({...state})}
 cards.addEventListener('click',e=>{const b=e.target.closest('[data-fun-theme]');if(!b)return;state.theme=b.dataset.funTheme;changed()});
 for(const [key,id] of [['engine','Engine'],['effects','Effects'],['pitch','Pitch'],['clatter','Clatter']])$('#fun'+id).addEventListener('input',e=>{state[key]=+e.target.value/100;changed()});
 for(const [key,id] of [['tunes','Tunes'],['visuals','Visuals'],['enabled','Enabled']])$('#fun'+id).onchange=e=>{state[key]=e.target.checked;changed()};
 $('#funPlay').onclick=()=>{preview=true;until=performance.now()+8000;$('#funPreviewStatus').textContent='Playing '+Engine5Fun.byId.get(state.theme).name+' — preview stops after 8 seconds.';Promise.resolve(options.onPlay?.()).catch(()=>{stop();$('#funPreviewStatus').textContent='Audio could not start in this browser.'})};
 function stop(){preview=false;until=0;$('#funPreviewStatus').textContent='Preview stopped.';options.onStop?.()}
 $('#funStop').onclick=stop;$('#funReset').onclick=()=>{state={...Engine5Fun.defaults};$('#funSpeed').value=0;$('#funThrottle').value=0;changed();stop()};
 $('#funShuffle').onclick=()=>{const others=Engine5Fun.themes.filter(t=>t.id!==state.theme);state.theme=others[Math.floor(Math.random()*others.length)].id;changed()};
 $('#funClose').onclick=()=>{stop();options.onClose?.()};
 $('#funSpeed').oninput=e=>$('#funSpeedValue').textContent=(+e.target.value).toFixed(1)+' m/s';$('#funThrottle').oninput=e=>$('#funThrottleValue').textContent=e.target.value+'%';
 sync();return {stop,get settings(){return {...state}},get preview(){if(preview&&performance.now()>until)stop();return preview},input(){return {speed:+$('#funSpeed').value,throttle:+$('#funThrottle').value/100,drive:true,brake:false,pump:false}},set(next){state=Engine5Fun.normalize({...state,...next});changed()}};
}};

window.Engine5MakeToys=function(THREE,env){
 const {rig,barrel,hoseBarrel,steeringWheel,wheels,mat,nozzle=null,hoseEmitter=null}=env,roots=new Map(Engine5Themes.map(t=>[t.id,[]])),moving=[],monster=[],materials=[];let selected='fire',enabled=true;
 const material=(color,extra={})=>{const m=mat(color,.18,.55,extra);materials.push(m);return m};
 const black=material(0x151c20),silver=material(0xb9cbd5),yellow=material(0xffd93d),orange=material(0xff8a30),white=material(0xfff0d7),red=material(0xef3750),blue=material(0x54dfff,{emissive:0x168ac9,emissiveIntensity:1.5}),green=material(0x70ffb9,{emissive:0x20a95b,emissiveIntensity:1}),waffle=material(0xdca15b),pink=material(0xff91bd);
 function root(id,parent=rig){const g=new THREE.Group();g.name='fun-'+id;g.visible=false;parent.add(g);roots.get(id).push(g);return g}
 function mesh(g,geometry,m,x=0,y=0,z=0){const o=new THREE.Mesh(geometry,m);o.position.set(x,y,z);o.castShadow=true;g.add(o);return o}
 const box=(g,w,h,d,m,x=0,y=0,z=0)=>mesh(g,new THREE.BoxGeometry(w,h,d),m,x,y,z);
 const ball=(g,r,m,x,y,z)=>mesh(g,new THREE.SphereGeometry(r,16,12),m,x,y,z);
 function cyl(g,r,h,m,x,y,z,axis='y',r2=r){const o=mesh(g,new THREE.CylinderGeometry(r,r2,h,24),m,x,y,z);if(axis==='x')o.rotation.z=Math.PI/2;if(axis==='z')o.rotation.x=Math.PI/2;return o}
 function torus(g,r,t,m,x,y,z,axis='z'){const o=mesh(g,new THREE.TorusGeometry(r,t,8,32),m,x,y,z);if(axis==='x')o.rotation.y=Math.PI/2;if(axis==='y')o.rotation.x=Math.PI/2;return o}
 function triangle(g,points,m){const geom=new THREE.BufferGeometry();geom.setAttribute('position',new THREE.Float32BufferAttribute(points.flat(),3));geom.computeVertexNormals();const mm=m.clone();mm.side=THREE.DoubleSide;materials.push(mm);return mesh(g,geom,mm)}
 root('fire');
 // The larger wheels sit outboard of the original fenders; physical wheels/colliders do not move.
 for(const w of wheels){const g=root('monster',w.pivot);g.position.set(0,.29,w.side*.77);const spin=new THREE.Group();g.add(spin);cyl(spin,.98,.70,black,0,0,0,'z');torus(spin,.73,.11,black,0,0,w.side*.36);cyl(spin,.43,.75,silver,0,0,0,'z');cyl(spin,.20,.80,green,0,0,0,'z');
  for(let i=0;i<32;i++){const a=i*Math.PI/16,b=box(spin,.24,.13,.76,black,Math.sin(a)*.96,Math.cos(a)*.96,0);b.rotation.z=-a}
  for(let i=0;i<8;i++){const a=i*Math.PI/4;cyl(spin,.034,.80,silver,Math.cos(a)*.31,Math.sin(a)*.31,0,'z')}
  cyl(g,.075,.7,silver,0,-.29,-w.side*.38,'z');monster.push({root:g,spin});}
 // Real nozzles/emitters stay in place, inside tapered cone sleeves.
 for(const [parent,scale,emitter] of [[barrel,1,nozzle],[hoseBarrel,.67,hoseEmitter]]){const g=root('icecream',parent);g.scale.setScalar(scale*1.9);const outlet=emitter?.position.x??(-.79*scale);g.position.x=outlet+.79*scale*1.9;cyl(g,.065,.58,waffle,-.48,0,0,'x',.24);ball(g,.23,white,-.16,.16,0);ball(g,.12,pink,-.17,.345,.02);for(let i=0;i<4;i++){const f=i/4;torus(g,.09+f*.13,.012,waffle,-.72+f*.46,0,0,'x')}}
 const handlebars=root('dirtbike');handlebars.position.copy(steeringWheel.position);handlebars.rotation.z=steeringWheel.rotation.z;box(handlebars,.07,.07,.82,silver,0,0,0);for(const side of [-1,1]){cyl(handlebars,.045,.22,black,0,.03,side*.44,'z');box(handlebars,.035,.025,.18,red,-.04,.08,side*.40)}cyl(handlebars,.045,.20,silver,0,-.1,0);
 const clown=root('clown');ball(clown,.24,red,-4.43,1.98,0);const balloonGroup=new THREE.Group();clown.add(balloonGroup);
 for(let i=0;i<5;i++){const x=2.1+(i%3)*.35,y=4.5+(i%2)*.5,z=(i-2)*.26;ball(balloonGroup,.22,[pink,blue,yellow,red,green][i],x,y,z);cyl(balloonGroup,.009,y-3.3,silver,x,(y+3.3)/2,z)}moving.push({kind:'balloons',object:balloonGroup});
 const kart=root('gokart');cyl(kart,.021,1.8,silver,3.55,4.12,-.65);const flag=new THREE.Group();flag.position.set(3.55,4.94,-.65);flag.scale.setScalar(1.2);kart.add(flag);triangle(flag,[[0,0,0],[0,-.42,0],[0,-.16,.62]],orange);moving.push({kind:'flag',object:flag});for(let r=0;r<3;r++)for(let c=0;c<5;c++)box(kart,.03,.13,.13,(r+c)%2?white:black,4.03,2.1+r*.13,-.30+c*.13);
 const race=root('race');for(const z of [-.85,.85])box(race,.12,.57,.07,silver,3.33,3.52,z);box(race,.55,.09,2.95,black,3.35,3.84,0);for(const z of [-.30,.30]){box(race,1.65,.025,.16,white,-2.8,3.65,z);box(race,2.7,.025,.16,white,1.6,3.31,z)}
 const tractor=root('tractor');cyl(tractor,.095,1.45,black,-1.34,4.10,-.65);cyl(tractor,.14,.12,silver,-1.34,3.43,-.65);const flap=box(tractor,.25,.035,.23,black,-1.34,4.85,-.65);moving.push({kind:'cap',object:flap});
 const space=root('spaceship');for(const z of [-.66,.66]){cyl(space,.30,.45,silver,4.02,2.3,z,'x',.19);const flame=cyl(space,.22,.80,blue,4.50,2.3,z,'x',.03);moving.push({kind:'flame',object:flame})}torus(space,.57,.038,green,-2.6,4.06,0,'y');
 const robot=root('robot');for(const z of [-.4,.4]){cyl(robot,.025,.65,silver,-2.2,4.1,z);ball(robot,.105,green,-2.2,4.45,z);box(robot,.04,.16,.28,blue,-4.23,2.1,z)}
 const pirate=root('pirate');cyl(pirate,.045,2.15,waffle,2.55,4.35,0);triangle(pirate,[[2.55,5.25,.04],[2.55,3.75,.04],[2.55,3.75,1.05]],white);const pennant=new THREE.Group();pennant.position.set(2.55,5.43,0);pirate.add(pennant);triangle(pennant,[[0,0,0],[0,-.35,0],[0,-.12,.60]],black);for(const sign of [-1,1]){const b=box(pennant,.012,.035,.23,white,.01,-.16,.19);b.rotation.x=sign*.65}moving.push({kind:'flag',object:pennant});
 const duck=root('duck');duck.position.set(-2.5,3.72,0);duck.scale.setScalar(1.2);ball(duck,.49,yellow,0,.42,0);ball(duck,.33,yellow,-.33,.88,0);box(duck,.30,.105,.25,orange,-.64,.80,0);for(const side of [-1,1])ball(duck,.042,black,-.52,.97,side*.21);torus(duck,.20,.045,orange,.02,0,0,'y');

 // All cockpit variants share the original wheel mount and steering angle.
 // Nothing is parented to the camera or to physics objects.
 const steeringControls=new Map([['dirtbike',{group:handlebars,kind:'handlebars'}]]);
 const steeringLabels={fire:'standard pumper wheel',monster:'chunky mud-grip wheel',icecream:'pastel sundae wheel',dirtbike:'motocross handlebars',clown:'circus-color wheel',gokart:'compact kart wheel',race:'flat-bottom race wheel',tractor:'large thin-rim utility wheel',spaceship:'flight yoke',robot:'angular control wheel',pirate:'wooden helm',duck:'yellow duck-badge wheel'};
 const wood=material(0x86552e),carbon=material(0x202c36);
 function steeringRoot(id){const g=root(id);g.name='fun-steering-'+id;g.position.copy(steeringWheel.position);g.rotation.z=steeringWheel.rotation.z;steeringControls.set(id,{group:g,kind:steeringLabels[id]});return g}
 function hub(g,m=silver,r=.062){cyl(g,r,.075,m,.018,0,0,'x')}
 function spoke(g,a,r=.20,m=silver){const b=box(g,.025,r,.024,m,0,Math.cos(a)*r*.5,Math.sin(a)*r*.5);b.rotation.x=a;return b}
 function round(g,r,m,t=.027,spokes=3,spokeMaterial=silver){torus(g,r,t,m,0,0,0,'x');for(let i=0;i<spokes;i++)spoke(g,i*Math.PI*2/spokes,r,spokeMaterial);hub(g)}
 function outline(g,points,m,r=.026){const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)),true,'centripetal');return mesh(g,new THREE.TubeGeometry(curve,64,r,8,true),m)}
 const mudWheel=steeringRoot('monster');round(mudWheel,.232,black,.035,3,carbon);hub(mudWheel,green,.075);for(let i=0;i<12;i++){const a=i*Math.PI/6,b=box(mudWheel,.050,.045,.045,black,0,Math.cos(a)*.232,Math.sin(a)*.232);b.rotation.x=a}
 const sundaeWheel=steeringRoot('icecream');round(sundaeWheel,.215,pink,.03,3,white);hub(sundaeWheel,waffle,.075);ball(sundaeWheel,.055,white,.070,.02,0);ball(sundaeWheel,.023,red,.090,.065,0);for(const side of [-1,1])ball(sundaeWheel,.036,white,0,0,side*.215);
 const circusWheel=steeringRoot('clown');round(circusWheel,.215,yellow,.027,3,red);ball(circusWheel,.068,red,.05,0,0);for(let i=0;i<6;i++){const a=i*Math.PI/3;ball(circusWheel,.032,[pink,blue,yellow,red,green,orange][i],0,Math.cos(a)*.215,Math.sin(a)*.215)}
 const kartWheel=steeringRoot('gokart');round(kartWheel,.178,black,.026,3,silver);box(kartWheel,.035,.038,.06,orange,.01,.18,0);hub(kartWheel,orange,.05);
 const raceWheel=steeringRoot('race'),racePoints=[];for(let i=0;i<32;i++){const a=i*Math.PI/16;racePoints.push([0,Math.max(-.13,Math.cos(a)*.215),Math.sin(a)*.215])}outline(raceWheel,racePoints,black,.029);for(const a of [0,2.1,4.18])spoke(raceWheel,a,.17,carbon);box(raceWheel,.04,.035,.25,carbon,0,-.125,0);hub(raceWheel,red,.06);box(raceWheel,.04,.036,.055,white,.01,.215,0);
 const tractorWheel=steeringRoot('tractor');round(tractorWheel,.238,black,.018,3,black);hub(tractorWheel,green,.070);
 const flightYoke=steeringRoot('spaceship');box(flightYoke,.05,.045,.39,silver,0,-.04,0);for(const side of [-1,1]){box(flightYoke,.07,.22,.07,carbon,0,.035,side*.205);ball(flightYoke,.032,blue,.025,.15,side*.205)}hub(flightYoke,silver,.06);box(flightYoke,.04,.07,.12,blue,.06,.02,0);
 const robotWheel=steeringRoot('robot');outline(robotWheel,[[0,.17,-.16],[0,.17,.16],[0,.12,.215],[0,-.12,.215],[0,-.17,.16],[0,-.17,-.16],[0,-.12,-.215],[0,.12,-.215]],silver,.025);box(robotWheel,.035,.025,.34,carbon,0,0,0);hub(robotWheel,green,.065);for(const side of [-1,1])box(robotWheel,.03,.07,.045,blue,.035,.08,side*.12);
 const shipWheel=steeringRoot('pirate');torus(shipWheel,.185,.021,wood,0,0,0,'x');for(let i=0;i<8;i++){const a=i*Math.PI/4;spoke(shipWheel,a,.24,wood);ball(shipWheel,.022,wood,0,Math.cos(a)*.245,Math.sin(a)*.245)}hub(shipWheel,waffle,.066);
 const duckWheel=steeringRoot('duck');round(duckWheel,.213,yellow,.031,3,orange);ball(duckWheel,.065,yellow,.07,0,0);for(const side of [-1,1])ball(duckWheel,.012,black,.125,.027,side*.025);box(duckWheel,.045,.020,.064,orange,.138,-.012,0);
 function apply(id,visuals=true){selected=Engine5Themes.some(t=>t.id===id)?id:'fire';enabled=!!visuals;for(const [key,groups] of roots)for(const g of groups)g.visible=enabled&&key===selected;for(const w of wheels)w.spin.visible=!(enabled&&selected==='monster');steeringWheel.visible=!enabled||selected==='fire';return snapshot()}
 function tick(t,steer=0,roll=0,speed=0){for(const [id,control] of steeringControls){if(id==='dirtbike'){control.group.rotation.x=0;control.group.rotation.y=steer*.65}else control.group.rotation.x=steeringWheel.rotation.x;}for(const wheel of monster)wheel.spin.rotation.z=roll*.69/.98;for(const item of moving){if(item.kind==='balloons')item.object.position.y=Math.sin(t*2)*.09;if(item.kind==='flag')item.object.rotation.x=Math.sin(t*3)*.10;if(item.kind==='cap')item.object.rotation.z=Math.sin(t*14)*.09;if(item.kind==='flame')item.object.scale.y=.8+Math.min(1,Math.abs(speed)/10)*.5+Math.sin(t*17)*.09}}
 function snapshot(){return {theme:selected,visuals:enabled,activeRoots:[...roots].filter(([id])=>enabled&&id===selected).map(([id])=>id),rootCount:[...roots.values()].reduce((s,a)=>s+a.length,0),monsterWheels:monster.length,normalWheelsVisible:wheels.every(w=>w.spin.visible),steeringWheelVisible:steeringWheel.visible,steeringStyle:enabled?steeringLabels[selected]:steeringLabels.fire,themedSteeringCount:steeringControls.size,activeSteering:[...steeringControls].filter(([id,c])=>c.group.visible).map(([id])=>id),iceCreamScale:1.9,duckScale:1.2}}
 apply('fire');return {apply,tick,snapshot};
};

window.Engine5MakeParkedWipers=function(THREE,{rig,box,cyl,black}){
 const root=new THREE.Group();root.name='parked-wipers';rig.add(root);const pieces=[];
 for(const side of [-1,1]){
  const pivot=cyl(root,.031,.023,black,-3.940,2.368,side*.74,'x');pivot.name='wiper-pivot';pieces.push(pivot);
  const arm=box(root,.017,.017,.25,black,-3.929,2.396,side*.62);arm.rotation.x=side*.22;arm.name='wiper-arm';pieces.push(arm);
  const blade=box(root,.025,.025,.68,black,-3.938,2.430,side*.48);blade.name='wiper-blade';pieces.push(blade);
  const rubber=box(root,.011,.012,.70,black,-3.954,2.419,side*.48);rubber.name='wiper-rubber';pieces.push(rubber);
 }
 return {root,snapshot:()=>({layout:'low-parked-twin',glassBottom:2.35,maxBladeHeight:2.4425,driverEyeHeight:2.91,visible:root.visible,pieces:pieces.length})};
};
