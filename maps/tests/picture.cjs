// The renderer: a kept picture that only moves shows the same as a new one, and the plan is where 3D ends.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{suite,maps}=require('./support.cjs'),{receiving,crowded}=require('./maps.cjs');
suite('the picture',async({page:open})=>{
 const page=await open();await page.setContent('<body></body>');await page.addScriptTag({content:fs.readFileSync(path.join(maps,'src/scene.js'),'utf8')});
 const r=await page.evaluate(([receiving,crowded])=>{
  const W=780,H=520,canvas=()=>{const c=document.createElement('canvas');c.width=W;c.height=H;c.getContext('2d',{alpha:true,willReadFrequently:true});return c},read=c=>c.getContext('2d').getImageData(0,0,W,H).data;
  const off=(a,b)=>{const p=read(a),q=read(b);let far=0;for(let i=0;i<p.length;i+=4)if(Math.abs(p[i]*p[i+3]-q[i]*q[i+3])+Math.abs(p[i+1]*p[i+3]-q[i+1]*q[i+3])+Math.abs(p[i+2]*p[i+3]-q[i+2]*q[i+3])>60*255)far++;return far/(W*H)};
  const out={};
  for(const [name,m] of [['receiving',receiving],['crowded',crowded]])for(const [view,v] of [['plan',{plan:true}],['3D',{angle:-16,pitch:52}]])for(const zoom of [1,3]){
   // Along the way the kept picture runs out of its margin and is painted again.
   const keep={},a=canvas(),b=canvas();let worst=0,painted=0,was=null;
   for(let i=0;i<24;i++){const cam={...v,zoom,panX:Math.round(-zoom*60+i*17*zoom),panY:Math.round(zoom*30-i*7*zoom),live:true,unit:1.5,lod:5,moving:i>0};MapScene.draw(a,m,{...cam,keep});MapScene.draw(b,m,cam);worst=Math.max(worst,off(a,b));if(keep.at!==was){painted++;was=keep.at}}
   out[name+' '+view+' ×'+zoom]={worst,painted};
  }
  // Turning needs a new picture every time, and a changed shape is seen at once.
  const keep={},a=canvas(),b=canvas();for(const angle of [0,5,5,5,9]){const cam={angle,pitch:52,live:true,unit:1.5};MapScene.draw(a,receiving,{...cam,keep});MapScene.draw(b,receiving,cam);out.turned=Math.max(out.turned||0,off(a,b))}
  const moved={...receiving,objects:receiving.objects.map((o,i)=>i===18?{...o,x:o.x+4}:o)},cam={angle:9,pitch:52,live:true,unit:1.5};MapScene.draw(a,receiving,{...cam,keep});MapScene.draw(a,moved,{...cam,keep});MapScene.draw(b,moved,cam);out.changed=off(a,b);
  // The last step of the way to the plan
  MapScene.draw(a,receiving,{angle:0,pitch:89.98,live:true,unit:1.5});MapScene.draw(b,receiving,{plan:true,live:true,unit:1.5});out.plan=off(a,b);
  // How far a corner, a wall and a device move from one frame to the next while the camera goes up in 60 steps
  let most=0,last=null;for(let i=0;i<=60;i++){const cam={angle:-16+16*i/60,pitch:52+38*i/60,live:true,unit:1.5},p=MapScene.draw(a,receiving,cam).marks.map(k=>[k.x,k.y]);if(last)p.forEach((q,k)=>most=Math.max(most,Math.hypot(q[0]-last[k][0],q[1]-last[k][1])));last=p}out.step=most;
  return out;
 },[receiving(),crowded()]);
 for(const [k,v] of Object.entries(r))if(v.painted){assert.ok(v.worst<.004,k+': '+(v.worst*100).toFixed(2)+'% of the picture differs');assert.ok(v.painted<=8,k+' was painted '+v.painted+' times for 24 frames')}
 assert.ok(r.turned<.001,'turned '+r.turned);assert.ok(r.changed<.001,'changed '+r.changed);assert.ok(r.plan<.012,'the plan is where 3D ends: '+(r.plan*100).toFixed(2)+'%');assert.ok(r.step<9,'one step moved a device by '+r.step.toFixed(1)+' px');
 return 'a kept picture is painted '+Math.max(...Object.values(r).map(v=>v.painted||0))+' times at most in 24 frames, and the way to the plan has no jump';
});
