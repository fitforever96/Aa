// Every size from a small iPhone to a large monitor: nothing cut off or covered, everything large enough for a finger, no tiny text,
// and the keyboard on the glass never over the field that is being typed in. In both engines.
const assert=require('node:assert/strict'),path=require('node:path'),{suite,serve,inApp,pictures,engine}=require('./support.cjs'),{receiving,diner}=require('./maps.cjs');
const GLASS=[[375,667],[667,375],[393,852],[852,393],[430,932],[932,430],[744,1133],[820,1180],[1180,820],[1024,1366],[1366,1024]],MOUSE=[[1024,700],[1280,720],[1366,768],[1440,900],[1920,1080],[2560,1440]];
/** Runs in the page: what is wrong with the screen as it is. */
const wrong=touch=>{
 const out=[],W=innerWidth,H=innerHeight,name=x=>(x.id?'#'+x.id:x.dataset.a?x.dataset.a+(x.dataset.v===undefined?'':':'+x.dataset.v):x.className||x.tagName)+' “'+(x.textContent||x.placeholder||'').trim().slice(0,24)+'”';
 const top=document.querySelector('dialog[open]')||document.querySelector('#presenter:not([hidden])')||document.body,shown=x=>{const r=x.getBoundingClientRect(),s=getComputedStyle(x);return r.width>1&&r.height>1&&s.visibility!=='hidden'&&s.opacity!=='0'};
 if(document.documentElement.scrollWidth>W||document.body.scrollWidth>W)out.push('the page is wider than the screen');
 for(const s of ['header','#details','#toolstrip','#paneltabs','.showbar','.mhead','#shelf'])for(const x of document.querySelectorAll(s))if(shown(x)&&top.contains(x)&&x.scrollWidth>x.clientWidth+1)out.push(name(x)+' is cut off by '+(x.scrollWidth-x.clientWidth)+' px');
 for(const x of top.querySelectorAll('button,input:not([type=file]),select,textarea,a,.pick,summary,label.safety')){
  if(!shown(x)||x.closest('.unseen')||x.matches('.pick input,.safety input'))continue;const r=x.getBoundingClientRect();
  if(r.left<-1||r.right>W+1)out.push(name(x)+' reaches over the side');
  if(touch&&!x.disabled&&(r.height<43.5||r.width<43.5))out.push(name(x)+' is only '+Math.round(r.width)+' × '+Math.round(r.height));
  // What is scrolled out of view may be covered. Everything else has to be free to tap.
  const X=(r.left+r.right)/2,Y=(r.top+r.bottom)/2,box=x.closest('#panel,.picks,dialog');if(Y<0||Y>H)continue;if(box){const b=box.getBoundingClientRect();if(Y<b.top||Y>b.bottom)continue}
  const at=document.elementFromPoint(X,Y);if(at&&!x.contains(at)&&!at.contains(x)&&!at.closest('.mhead'))out.push(name(x)+' lies under '+name(at));
 }
 const walk=document.createTreeWalker(top,NodeFilter.SHOW_TEXT);for(let n;n=walk.nextNode();){const x=n.parentElement;if(!n.data.trim()||!shown(x)||x.closest('script,style,template,noscript,.unseen,option,datalist'))continue;const z=parseFloat(getComputedStyle(x).fontSize);if(z&&z<12)out.push('“'+n.data.trim().slice(0,20)+'” is '+z+' px')}
 const stage=document.getElementById('stage').getBoundingClientRect();if(top===document.body&&(stage.height<150||stage.width<250))out.push('the map has only '+Math.round(stage.width)+' × '+Math.round(stage.height));
 return [...new Set(out)];
};
suite('sizes, touch and keyboard',async({page:open})=>{
 const site=await serve(),found=[];
 for(const [width,height,touch] of [...GLASS.map(s=>[...s,true]),...(engine==='webkit'?[[1440,900]]:MOUSE).map(s=>[...s,false]),[1366,768,true]]){
  const size=width+'×'+height+(touch?'':' with a mouse'),page=await open({viewport:{width,height},hasTouch:touch,isMobile:touch&&width<1366,deviceScaleFactor:1}),map=receiving();
  const e=await inApp(site,page,{mapId:map.id,glass:touch,ai:true,aiName:'Claude',proposals:[{id:'birch',title:'Birch Street Diner, North Harbor Road',updated:Date.now(),revision:1,maps:[map,diner()]},...Array.from({length:9},(_,i)=>({id:'p'+i,title:['Harbor Clinic','Meridian Works','Lakeside Bakery','Willow Bend Foods','Corner Pharmacy','Union Freight Depot','Garden Court Apartments','Northside Cold Storage','Maple Hall'][i],updated:Date.now()-(i+1)*864e5,revision:1,maps:[]}))]}),{f}=e,tap=async s=>f.locator(s).first()[touch?'tap':'click']();
  await f.locator('[data-a=pickPin]').first().waitFor();await page.waitForTimeout(250);
  const look=async(where,...fields)=>{
   for(const w of await e.inside().evaluate(wrong,touch))found.push(size+' '+where+': '+w);
   if([[393,852],[852,393],[820,1180],[1440,900]].some(([a,b])=>a===width&&b===height))await page.screenshot({path:path.join(pictures,engine+'-'+width+'x'+height+'-'+where.replace(/ /g,'-')+'.png')});
   if(touch&&width<1366)for(const s of fields){
    const keys=height<500?Math.round(height*.5):Math.round(height*.42);await f.locator(s).focus();await page.evaluate(n=>keyboard(n),keys);await page.waitForTimeout(120);
    const r=await e.inside().evaluate(s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.top,r.bottom,r.height]},s);if(r[0]<-1||r[0]+Math.min(r[2],40)>height-keys+1)found.push(size+' '+where+': '+s+' is under the keyboard, '+r.map(Math.round));
    await page.evaluate(()=>keyboard(0));await page.waitForTimeout(60);
   }
  };
  await look('list','#command');await tap('[data-a=pickPin]');await look('device','#type','#where','#note','#xx','#yy');
  await tap('#toolstrip [data-v=row]');await page.waitForTimeout(80);await look('row','#dev','#count');await tap('#toolstrip [data-v=wall]');await page.waitForTimeout(80);await look('walls');await tap('[data-a=end]');
  await tap('[data-v=build]');await look('layout');await tap('[data-a=details]');await look('names','#title','#ar','#width','#scope');await tap('#modal [data-a=cancel]');
  await tap('[data-a=textEdit]');await look('typed','#directions');await tap('#modal [data-a=cancel]');await tap('[data-a=done]');await look('done','#find');await tap('#modal [data-a=cancel]');
  await tap('[data-a=present]');await page.waitForTimeout(60);await look('present');await tap('#presenter [data-a=stop]');
  if(!touch||width>900){await f.locator('#view').focus();await page.keyboard.press('?');await look('keys')}
  await page.close();
 }
 // A new map, with its own first sheet
 for(const [width,height] of [[375,667],[667,375],[820,1180]]){const page=await open({viewport:{width,height},hasTouch:true,isMobile:true}),e=await inApp(site,page,{glass:true});await e.f.locator('#brief').waitFor();for(const w of await e.inside().evaluate(wrong,true))found.push(width+'×'+height+' new map: '+w);await e.act('blank');for(const w of await e.inside().evaluate(wrong,true))found.push(width+'×'+height+' blank site: '+w);await page.close()}
 assert.deepEqual(found,[]);
 return GLASS.length+(engine==='webkit'?1:MOUSE.length)+1+' sizes, ten screens each; pictures in '+pictures;
});
