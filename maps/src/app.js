'use strict';
(()=>{
const $=sel=>document.querySelector(sel),el=id=>document.getElementById(id),view=el('view'),modal=el('modal'),main=$('main');
const {normalize,fit,check,id,limit,round,line,resize,saveProposal}=Model;
const icon=n=>'<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><use href="#i'+n+'"/></svg>';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(a,t,i='',cls='',attrs='')=>'<button data-a="'+a+'" class="'+cls+'" '+attrs+'>'+(i?icon(i):'')+esc(t)+'</button>';
const act=(a,t,sub,ic='Map',arg='',sel=false)=>'<button class="action '+(sel?'selected':'')+'" data-a="'+a+'" data-v="'+esc(arg)+'">'+(ic?icon(ic):'')+'<div><strong>'+esc(t)+'</strong><small>'+esc(sub)+'</small></div>' + '</button>';
const field=(k,t,value='',attrs='')=>'<label>'+esc(t)+'<input id="'+k+'" value="'+esc(value)+'" '+attrs+'></label>';
const numField=(k,t,n,min=0,max=2000)=>field(k,t,round(n),'type="number" inputmode="decimal" step="any" min="'+min+'" max="'+max+'"');
const area=(k,t,v,rows=2,max=240)=>'<label>'+esc(t)+'<textarea id="'+k+'" rows="'+rows+'" maxlength="'+max+'">'+esc(v)+'</textarea></label>';
const sel=(k,opts,value,attrs='')=>'<select aria-label="'+k+'" id="'+k+'" '+attrs+'>'+opts.map(t=>{let [v,s]=Array.isArray(t)?t:[t,t];return '<option value="'+esc(v)+'" '+(v===value?' selected':'')+'>'+esc(s)+'</option>'}).join('')+'</select>';
const val=k=>el(k)?.value.trim()||'',num=k=>{const n=Number(val(k));if(!val(k)||!el(k).checkValidity()||!Number.isFinite(n))throw Error('Check the highlighted number and its allowed range.');return n};
const embedded=window.parent!==window&&new URLSearchParams(location.search).get('ps')==='1';
const media=matchMedia('(max-width:860px)'),reduce=matchMedia('(prefers-reduced-motion:reduce)');
const pretty=n=>(''+n).padStart(2,'0'),cap=t=>t.charAt(0).toUpperCase()+t.slice(1),fmt=n=>Math.round(n*100)/100;
const SAMPLE={works:'The plan covers both loading doors, the storage aisles and the staff entrance. A separate monitor covers the break room sink.',hotel:'Six floor drains behind the lobby bar are marked for inspection before opening.',warehouse:'Two alternating routes cover the exterior perimeter. Each group includes 40 stations.',office:'Monitor the kitchenette and the main entrance. Review marked locations with the site contact.'};
const sample=k=>normalize({...Planner.example(k),scope:SAMPLE[k],source:'Fictional example',demo:true});
const blank=()=>normalize({title:'Untitled site',area:'Floor plan',width:48,depth:30,objects:[],pins:[],assumptions:[],source:'Manual'});
const tools=[['select','Select','MousePointer2'],['pin','Device','MapPinPlus'],['row','Row','GripHorizontal'],['wall','Wall','VectorSquare'],['object','Shape','Box'],['pan','Pan','Hand']];
const $v={plan:false,angle:-16,pitch:52,zoom:1,panX:0,panY:0};
let m=blank(),all=[],proposals=[],active='',editing='',tab='items',tool='select',selection=null,group='',device='Monitor',count=4,shape='room',first=null,hover=null,ai=false,aiChoice=false,localMsg='',lastCam=null;
let undo=[],redo=[],reference=null,refOpacity=.52,firstFrame=0,toTimer,opening=false,busy=false,photos=[],uploadJob,hostPending=new Map(),rev=0,draftText='',draftTitle='',fromProposal=false;
const STORE='ps3d.v1',store=(()=>{try{const a=localStorage;return a}catch{return null}})();
let lastSaved=0,dirty=false,relocating=null;
function toast(msg){clearTimeout(toTimer);const t=el('toast');t.hidden=false;t.textContent=msg;toTimer=setTimeout(()=>t.hidden=true,3800)}
function show(title,content,lock=false){
 modal.innerHTML='<div class="mhead row between"><h2 id="modalTitle">'+esc(title)+'</h2>'+(lock?'':btn('cancel','','X','ghost icon','aria-label="Close"'))+'</div><div class="mbody stack">'+content+'<div hidden id="err" role="alert" class="error"></div></div>';if(!modal.open)modal.showModal();modal.scrollTop=0;
}
function alertMsg(e){let msg=e?.message||String(e);if(modal.open&&el('err')){el('err').hidden=false;el('err').textContent=msg;el('err').scrollIntoView({block:'nearest'})}else toast(msg)}
function hide(){modal.close();modal.innerHTML='';photos=[]}
function wait(label){busy=true;show(label,'<p>Keep this window open.</p>',true)}
function persist(){
 if(embedded){el('saveState').textContent='In proposal editor';return true}
 try{
  if(!store)throw Error();
  const old=JSON.parse(store.getItem(STORE)||'null');
  if(old?.stamp&&old.stamp!==lastSaved)throw Error('A newer session is open. Download this map before reloading.');
  const stamp=id();store.setItem(STORE,JSON.stringify({stamp,all,proposals,current:m.id,active,editing}));lastSaved=stamp;
  el('saveState').textContent='Saved here';return true;
 }catch(e){el('saveState').textContent='In memory only';if(!localMsg){localMsg=e.message.startsWith('A newer')?e.message:'Storage unavailable. Save an editable copy from Maps.';toast(localMsg)}return false}
}
function sync(){
 const i=all.findIndex(t=>t.id===m.id),saved=structuredClone(m);saved._time=Date.now();saved._linked=active;saved._editing=editing;
 if(i===-1)all.unshift(saved);else all[i]=saved;
 all.sort((a,b)=>b._time-a._time);return persist()
}
function checkpoint(){undo.push(structuredClone(m));if(undo.length>45)undo.shift();redo=[];rev++}
function changed(keep=false){if(!keep)m.verified=false;rev++;sync();refresh()}
function apply(next,keep=false){const candidate=normalize(next);checkpoint();m=candidate;changed(keep)}
function history(back){const a=back?undo:redo,b=back?redo:undo;if(!a.length)return;b.push(structuredClone(m));m=a.pop();rev++;selection=first=hover=null;group='';sync();refresh()}
function resetCamera(plan=false){Object.assign($v,{plan,angle:m.angle,pitch:m.pitch,panX:0,panY:0,zoom:1});first=hover=null}
function openMap(obj,{pid='',mid='',save=true,ref=null,plan=false}={}){
 const next=normalize(obj);
 cancelMotion();chain=[];relocating=null;dirty=false;revisionTarget=null;revisionDraft='';m=next;active=pid;editing=mid;rev++;reference=ref;group='';tool='select';tab='items';selection=null;undo=[];redo=[];draftText='';first=hover=null;
 main.className='';resetCamera(plan);if(save)sync();refresh();hide();firstFrame=reduce.matches?0:performance.now();schedule()
}
function newDrawing(obj,ref=null,plan=false){
 if(embedded&&editing&&m.id!==obj.id)throw Error('Close this edit and use New map from the proposal to add another area.');
 const proposal=proposals.find(p=>p.id===active);if(draftTitle)obj.title=draftTitle;else if(proposal&&obj.title==='Untitled site')obj.title=proposal.title;
 openMap(obj,{pid:active,ref,plan});if(!obj.objects.length&&!obj.pins.length){switchTool('wall');toast('Tap corners to draw, or press E to type your layout.')}
}
function byId(){if(!selection)return null;return m[selection.list][selection.i]}
function details(){
 show('Map details',field('title','Site or business',m.title,'maxlength="120"')+field('ar','Area or floor',m.area,'maxlength="120"')+'<div class="grid">'+numField('width','Width in feet',m.width,8)+numField('depth','Depth in feet',m.depth,8)+'</div><p>Resizing scales the whole layout. Recheck positions after changing proportions.</p>'+area('scope','Customer-facing scope',m.scope,4,1800)+btn('saveDetails','Save changes','Check','primary'))
}
function updateDetails(){
 if(!val('title')||!val('ar'))throw Error('Enter the site and area names.');
 const w=num('width'),d=num('depth'),next=w===m.width&&d===m.depth?structuredClone(m):resize(m,w,d);
 Object.assign(next,{title:val('title'),area:val('ar'),scope:val('scope')});apply(next);hide();resetCamera($v.plan);schedule()
}
function setPick(list,i,update=true){
 selection=list?{list,i}:null;first=hover=null;if(list){tab='items';tool='select';main.className=''}
 if(update)refresh();
}
function inspect(){
 const p=byId();if(!p)return '';
 const isPin=selection.list==='pins';
 const material=isPin?field('type','Point type',p.type,'list="types" maxlength="80"')+area('where','Location on customer PDF',p.where,2)+
 '<label>Internal service group'+sel('grp',[['','All services'],['A','Group A'],['B','Group B']],p.group)+'</label>'+area('note','Private field instructions',p.note,2,1500):
 '<label>Shape'+sel('kind',MapScene.kinds.map(k=>[k,cap(k)]),p.kind)+'</label>'+field('label','Label',p.label,'maxlength="120"')+'<div class="grid">'+numField('w','Width (ft)',p.w,.01,3000)+numField('d','Depth (ft)',p.d,.01,3000)+'</div>'+numField('angle','Rotation (°)',p.angle,-360,360);
 return '<div class="row between"><h3>'+(isPin?'Point ':'Shape ')+pretty(selection.i+1)+'</h3>'+btn('clear','Back to list','List','ghost')+'</div>'+material+
 '<div class="grid">'+numField('xx','X from left (ft)',p.x,0,m.width)+numField('yy','Y from top (ft)',p.y,0,m.depth)+'</div>'+
 btn('editSave','Apply changes','Check','primary full')+
 (isPin?btn('relocate','Move to a spot on the map','MapPinPlus'):'')+btn('discard','Discard edits','','ghost')+'<div class="row fill">'+btn('dup','Duplicate','Copy')+btn('delete','Delete','Trash2','danger')+'</div><p>Coordinates refer to the center of the point or shape in Plan view.</p>'
}
function editSave(){
 const p=byId();if(!p)return;
 let t={...p,x:num('xx'),y:num('yy')};
 if(selection.list==='pins'){
  if(!val('type'))throw Error('Enter a device type.');
  Object.assign(t,{type:val('type'),where:val('where'),note:val('note'),group:val('grp')})
 }else{
  Object.assign(t,{kind:val('kind'),w:num('w'),d:num('d'),label:val('label'),angle:num('angle')});
  const u=fit({...t},m);if(Math.hypot(t.x-u.x,t.y-u.y)>.01)throw Error('Part of this shape would be outside the site. Adjust the position or size.');
 }
 checkpoint();Object.assign(p,t);changed();toast('Saved')
}
function duplicate(){
 const p=byId(),ls=selection.list;if(m[ls].length>=(ls==='pins'?500:300))throw Error('Map capacity reached.');
 const copy={...p,id:id()};copy.x=limit(p.x+Math.min(4,m.width*.05)*(p.x>m.width*.6?-1:1),0,m.width);
 if(ls==='objects')fit(copy,m);checkpoint();m[ls].push(copy);selection.i=m[ls].length-1;changed()
}
function remove(){
 if(!selection)return;checkpoint();m[selection.list].splice(selection.i,1);selection=null;group='';changed()
}
function listPanel(){
 const chips=MapScene.colors(m);
 if(selection&&byId())return inspect();
 const choices=m.pins.some(p=>p.group)?'<div class="tabs">'+['','A','B'].map(k=>btn('group',k?'Group '+k:'All','',group===k?'on':'','data-v="'+k+'"')).join('')+'</div>':'';
 const visible=m.pins.map((p,i)=>({...p,i})).filter(p=>!group||p.group===group);
 return '<div class="row between"><h3>Placements ('+visible.length+')</h3>'+btn('manual','Add','Plus','ghost')+'</div>'+
 '<div class="agent"><textarea id="command" placeholder="Place four monitors along the back wall…" aria-label="Describe device locations" rows="3" maxlength="6000">'+esc(draftText)+'</textarea><div class="row between">'+(ai?btn('mode',aiChoice?'Claude':'Quick sketch','WandSparkles','ghost'):'<small>Quick sketch</small>')+btn('locate','Place','MapPinPlus','primary')+'</div></div>'+choices+
 (visible.length?'<div class="list">'+visible.map(p=>'<button class="action" data-a="pickPin" data-v="'+p.i+'"><span class="num" style="--dot:'+chips.get(p.type)+'">'+pretty(p.i+1)+'</span><div><strong>'+esc(p.type)+'</strong><small>'+esc(p.where||fmt(p.x)+' × '+fmt(p.y)+' ft')+'</small></div>'+esc(p.group) + '</button>').join('')+'</div>':'<p>Tap Device to drop a point or Row to distribute a count between two positions.</p>')
}
function buildPanel(){
 return '<div class="row between"><h3>Layout ('+m.objects.length+')</h3>'+btn('details','Dimensions','Ruler','ghost')+'</div>'+
 '<div class="grid">'+btn('tool','Draw walls','VectorSquare','','data-v="wall"')+btn('tool','Add shape','Box','','data-v="object"')+'</div>'+
 (reference?'<label>Tracing opacity<input type="range" min="0" max="1" step=".05" id="opacity" value="'+refOpacity+'"></label><p>This plan is a temporary guide. Trace the features you want in the PDF.</p>':'')+
 '<div class="list">'+act('traceplan','Trace a floor plan','Add an image or PDF page as a guide.','FileImage')+act('new','Describe another area','Text, room photos or a blank map.','WandSparkles')+'</div>'+
 '<div class="list">'+m.objects.map((o,i)=>act('pickObj',o.label||cap(o.kind)+' '+pretty(i+1),fmt(o.w)+' × '+fmt(o.d)+' ft · '+fmt(o.angle)+'°','Box',i)).join('')+'</div>'
}
function outputPanel(){
 return '<h3>Proposal views</h3><p>The PDF includes a 3D overview, a plan, an alternate angle and a numbered location index.</p>'+
 btn('camera','Use current 3D angle','Scan')+btn('present','Present map','Play')+btn('details','Edit scope and site','Pencil')+
 '<div class="list sub">'+act('done','Attach to proposal','Choose the current or an earlier proposal.','FilePlus2')+act('pdf','Customer PDF','Map and public descriptions.','FileDown')+act('field','Operations PDF','Includes private notes and service groups.','ClipboardList')+'</div>'+
 '<div class="stack tight sub"><h3>Review</h3><p>'+esc(m.source)+' · '+esc(m.area)+'</p>'+m.assumptions.map(a=>'<p>'+esc(a)+'</p>').join('')+'</div>'
}
function panel(){
 dirty=false;
 el('paneltabs').innerHTML=[['items','Devices'],['build','Layout'],['output','Output']].map(([k,l])=>btn('tab',l,'',k===tab?'on':'','data-v="'+k+'"')).join('')+btn('fold','',main.className==='focus'?'PanelLeftOpen':'PanelLeftClose','icon','aria-label="Toggle panel"');
 el('panel').innerHTML='<div class="stack">'+(tab==='items'?listPanel():tab==='build'?buildPanel():outputPanel())+'</div>';
 el('panel').scrollTop=0
}
function toolbar(){
 el('toolstrip').innerHTML=tools.map(([k,l,i])=>btn('tool',l,i,k===tool?'on':'','data-v="'+k+'"')).join('');
 const cmd=el('shelf');
 cmd.innerHTML=tool==='movePin'?btn('end','Cancel move','X'):['pin','row'].includes(tool)?'<input aria-label="Device type" id="dev" list="types" value="'+esc(device)+'" maxlength="80">'+(tool==='row'?'<input type="number" aria-label="Quantity" id="count" min="2" max="500" value="'+count+'">':'')+btn('end','Finish','Check'):
 tool==='wall'?btn('closewall','Close outline','VectorSquare')+btn('end','Finish','Check'):
 tool==='object'?sel('shape',MapScene.kinds.map(k=>[k,cap(k)]),shape)+btn('end','Finish','Check'):'';
 el('view').style.cursor=tool==='pan'||(tool==='select'&&!$v.plan)?'grab':tool==='select'?'default':'crosshair';
 document.querySelectorAll('[data-a="undo"]').forEach(b=>b.disabled=!undo.length);
 document.querySelectorAll('[data-a="redo"]').forEach(b=>b.disabled=!redo.length);
 el('cam2').classList.toggle('on',$v.plan);el('cam3').classList.toggle('on',!$v.plan);
 hints()
}
function hints(){
 const hints={movePin:'Tap a new location for point '+pretty((relocating??0)+1),wall:first?'Next corner · double-click to finish':'Select the first corner',pin:'Tap to place a device',row:first?'Choose the end of the row':'Choose the start of the row',object:first?'Choose the opposite corner':'Select one corner of the shape'};
 el('heads').innerHTML=hints[tool]?'<span>'+hints[tool]+'</span>':'';
 el('status').innerHTML='<span>'+fmt(m.width)+' × '+fmt(m.depth)+' ft</span><span>'+($v.plan?'Drag to move · pinch or scroll to zoom':'Drag to orbit · pinch or scroll to zoom')+'</span>'
}
function refresh(){
 el('site').innerHTML='<span>'+esc(m.title)+'</span>'+icon('Pencil');
 el('meta').innerHTML='<span>'+esc(m.area)+'</span><b class="tag '+(m.verified?'ok':'')+'">'+(m.demo?'Example':m.verified?'Reviewed':'Draft')+'</b>'+(active?'<span>Linked draft</span>':'');
 const palette=MapScene.colors(m);
 el('legend').innerHTML=[...palette].slice(0,4).map(([k,c])=>'<span><i class="dot" style="--dot:'+c+'"></i>'+esc(k.slice(0,22))+' · '+m.pins.filter(p=>p.type===k&&(!group||p.group===group)).length+'</span>').join('');
 toolbar();panel();schedule()
}
// Coordinates in the camera live in CSS pixels. Only backing-store pixels vary
// with display density. Render at most once per display callback, stop at rest.
let gest=null,chain=[],inertia=null,animated=null,fineAt=0,pt=new Map(),raf=0,pr=1,lastDraw=0,quality=1,stageW=0,stageH=0;
function cameraAt(v,W,H){return {...v,panX:v.panX*W,panY:v.panY*H}}
function schedule(){if(!raf)raf=requestAnimationFrame(paint)}
function moving(){fineAt=performance.now()+105;schedule()}
function paint(t){
 raf=0;
 if(!el('presenter').hidden){paintShow(t);return}
 if(!stageW||!stageH)return;
 if(inertia){const dt=limit(t-inertia.t,0,42);inertia.t=t;
   $v.angle+=inertia.v*dt;inertia.v*=Math.exp(-dt/165);
   if(Math.abs(inertia.v)<.002||reduce.matches)inertia=null;else fineAt=t+60;
 }
 if(animated){
   const f=limit((t-animated.start)/animated.ms,0,1),ease=1-(1-f)**3;
   for(const k of ['angle','pitch','zoom','panX','panY'])$v[k]=animated.a[k]+(animated.b[k]-animated.a[k])*ease;
   if(f===1){$v.plan=animated.b.plan;animated=null;toolbar()}else fineAt=t+28;
 }
 const motion=t<fineAt,start=performance.now();
 const maxRatio=Math.min(devicePixelRatio||1,2.4,Math.sqrt(3200000/(stageW*stageH)));
 const newPr=motion?Math.min(maxRatio,quality):maxRatio;
 const w=Math.max(1,Math.round(stageW*newPr)),h=Math.max(1,Math.round(stageH*newPr));pr=w/stageW;
 if(view.width!==w||view.height!==h){view.width=w;view.height=h}
 const opt=cameraAt($v,w,h);opt.unit=pr;opt.group=group;opt.moving=motion;opt.reference=reference;opt.alpha=refOpacity;
 if(selection)opt[selection.list==='objects'?'object':'pin']=selection.i;
 if(firstFrame){opt.reveal=(t-firstFrame)/740;if(opt.reveal>=1)firstFrame=0}
 lastCam=MapScene.draw(view,m,opt);
 if(first){
  const q=view.getContext('2d'),p=lastCam.point(first.x,first.y);
  q.strokeStyle='#69dbff';q.fillStyle='#93eaff';q.lineWidth=2*pr;q.beginPath();q.arc(...p,4.5*pr,0,Math.PI*2);q.fill();
  if(hover){
   q.setLineDash([5*pr,3*pr]);q.beginPath();q.moveTo(...p);
   if(tool==='object'){q.lineTo(...lastCam.point(hover.x,first.y));q.lineTo(...lastCam.point(hover.x,hover.y));q.lineTo(...lastCam.point(first.x,hover.y));q.closePath()}
   else q.lineTo(...lastCam.point(hover.x,hover.y));q.stroke();q.setLineDash([]);
   const len=Math.hypot(first.x-hover.x,first.y-hover.y);
   if(len>.1){q.font='bold '+(14*pr)+'px Inter, sans-serif';q.textAlign='center';q.fillText(fmt(len)+' ft',...lastCam.point((hover.x+first.x)/2,(hover.y+first.y)/2,1.5))}
  }
 }
 if(motion&&performance.now()-start>20)quality=Math.max(.7,quality-.15);else if(!motion)quality=Math.min(1.25,quality+.1);
 lastDraw=t;
 if(firstFrame||motion||inertia||animated)schedule();
}
new ResizeObserver(()=>{const r=view.getBoundingClientRect();stageW=r.width;stageH=r.height;schedule()}).observe(view);
function cancelMotion(){if(animated)Object.assign($v,animated.b);inertia=animated=null;firstFrame=0}
function orient(plan,reset=false){
 cancelMotion();const a={...$v},b={...$v,plan,angle:plan?0:m.angle,pitch:plan?90:m.pitch,zoom:1,panX:0,panY:0};
 if($v.plan){a.angle=0;a.pitch=90}
 a.angle=b.angle+((a.angle-b.angle)%360+540)%360-180;
 if(reduce.matches||reset){Object.assign($v,b)}else{animated={a,b,start:performance.now(),ms:340};$v.plan=false}
 toolbar();schedule()
}
function switchTool(t){
 relocating=null;cancelMotion();first=hover=selection=null;chain=[];tool=t;group='';
 if(['object','wall','row','pin','movePin'].includes(t)){
   if(!$v.plan)resetCamera(true);
   if(media.matches)main.className='focus';
 }
 if(t==='object'||t==='wall')tab='build';if(t==='pin'||t==='row')tab='items';
 refresh()
}
const coords=e=>{const rect=view.getBoundingClientRect();return {x:e.clientX-rect.left,y:e.clientY-rect.top}};
const lens=()=>MapScene.lens(m,stageW,stageH,cameraAt($v,stageW,stageH));
function pointAt(p,lock=false){
 const a=lens().floor(p.x,p.y);if(!lock&&(a.x<-.25||a.y<-.25||a.x>m.width+.25||a.y>m.depth+.25))return null;
 return {x:round(limit(a.x,0,m.width)),y:round(limit(a.y,0,m.depth))}
}
function zoom(z,x=stageW/2,y=stageH/2){
 if(!stageW||!stageH)return;
 const k=lens().floor(x,y);$v.zoom=limit(z,.55,20);
 const loc=lens().point(k.x,k.y);$v.panX+=(x-loc[0])/stageW;$v.panY+=(y-loc[1])/stageH;bound();moving()
}
function bound(){$v.panX=limit($v.panX,-.485*$v.zoom,.485*$v.zoom);$v.panY=limit($v.panY,-.485*$v.zoom,.485*$v.zoom)}
function hit(p,touch){
 let near=Infinity,hit=null;
 for(const mk of lastCam?.marks||[]){const d=Math.hypot(mk.x/pr-p.x,mk.y/pr-p.y);if(d<Math.max(mk.r/pr+4,touch?21:13)&&d<near){near=d;hit={list:'pins',i:mk.i}}}
 if(hit||!$v.plan)return hit;
 const {x,y}=lens().floor(p.x,p.y);let score=Infinity;
 for(let i=m.objects.length-1;i>=0;i--){const o=m.objects[i],a=o.angle*Math.PI/180,dx=x-o.x,dy=y-o.y;
 const rx=Math.abs(dx*Math.cos(a)+dy*Math.sin(a)),ry=Math.abs(dy*Math.cos(a)-dx*Math.sin(a)),pad=(touch?7:3)/lens().sc;
 if(rx<o.w/2+pad&&ry<o.d/2+pad&&o.w*o.d<score){hit={list:'objects',i};score=o.w*o.d}}
 return hit
}
function addRow(p1,p2,n){
 const pins=line(m,p1,p2,n,device||'Monitor','',group);
 if(check({...m,pins:m.pins.concat(pins)}).some(v=>v.includes('shares')))throw Error('Move the point slightly. That location is already taken.');
 checkpoint();m.pins.push(...pins);first=hover=null;changed();
}
function edge(p1,p2){
 const dx=p2.x-p1.x,dy=p2.y-p1.y,len=Math.hypot(dx,dy);if(len<.08)throw Error('Choose a second corner farther away.');
 if(m.objects.length===300)throw Error('Use a second map for additional shapes.');
 const thick=Math.max(.06,Math.min(m.width,m.depth)*.012),o={id:id(),kind:'wall',label:'',x:(p1.x+p2.x)/2,y:(p1.y+p2.y)/2,w:len,d:thick,angle:Math.atan2(dy,dx)*180/Math.PI};
 try{fit(o,m)}catch{o.w-=thick*2;fit(o,m)}
 checkpoint();m.objects.push(o);return o
}
function place(p,double=false){
 if(double&&tool==='wall'){switchTool('select');return}
 if(!p)return toast('Choose a spot inside the site.');
 if(tool==='movePin'&&relocating!==null){
  const i=relocating,prev=m.pins[i];if(!prev){switchTool('select');return}
  const test={...m,pins:m.pins.map((x,k)=>i===k?{...x,...p}:x)};
  const err=check(test);if(err.length)throw Error(err[0]);
  checkpoint();Object.assign(prev,p);m.verified=false;relocating=null;sync();setPick('pins',i);toast('Moved point '+pretty(i+1)+'. Check its location text.');return
 }
 if(tool==='pin'||tool==='row'){device=val('dev')||'Monitor';if(tool==='row'){count=num('count');if(!Number.isInteger(count)||count<2||count>500-m.pins.length)throw Error('Set a whole count within the remaining capacity.')}
  if(tool==='pin')return addRow(p,p,1);
 }
 if(!first){first=p;if(tool==='wall')chain=[p];hints();schedule();return}
 if(tool==='row')return addRow(first,p,count);
 if(tool==='wall'){
  if(chain.length>2&&Math.hypot(p.x-chain[0].x,p.y-chain[0].y)<10/lens().sc)return finishWall();
  edge(first,p);first=p;chain.push(p);hover=null;changed();return
 }
 if(tool==='object'){
   if(m.objects.length>=300)throw Error('Map capacity reached.');
   const w=Math.abs(p.x-first.x),d=Math.abs(p.y-first.y);
   if(Math.min(w,d)<.06)throw Error('Choose the opposite corner of a rectangle.');
   checkpoint();m.objects.push({id:id(),kind:shape,x:(first.x+p.x)/2,y:(first.y+p.y)/2,w,d,angle:0,label:shape==='room'?'Room':''});
   first=hover=null;changed()
 }
}
function finishWall(){if(chain.length<3)throw Error('Choose at least three corners.');edge(first,chain[0]);switchTool('select');changed()}
const dist=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y),mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
function pinch(){
 const [a,b]=[...pt.values()];if(!a||!b)return;
 if(gest?.moved&&gest.hit&&gest.snapshot){m=gest.snapshot;selection=null;panel()}
 gest={pinch:true,dist:dist(a,b)||1,mid:mid(a,b)};
}
view.addEventListener('pointerdown',e=>{
 if(e.button!==0&&e.button!==1&&e.button!==2)return;
 if(dirty)try{editSave()}catch(err){alertMsg(err);return}
 view.setPointerCapture(e.pointerId);const pos=coords(e);
 pt.set(e.pointerId,pos);cancelMotion();
 if(pt.size>1)return pinch();
 const target=tool==='select'&&!e.shiftKey&&e.button===0?hit(pos,e.pointerType==='touch'):null;
 const moveable=target&&($v.plan||target.list==='pins');
 gest={origin:pos,last:pos,lastTime:performance.now(),touch:e.pointerType==='touch',hit:target,moveable,world:pointAt(pos,true),v:0,
 pan:e.shiftKey||e.button!==0||tool==='pan',moved:false};
});
view.addEventListener('pointermove',e=>{
 const p=coords(e);if(!pt.has(e.pointerId)){if(first){hover=pointAt(p,true);schedule()}return}
 pt.set(e.pointerId,p);if(!gest)return;
 if(gest.pinch){
   if(pt.size<2)return;const [a,b]=[...pt.values()],n=mid(a,b),d=dist(a,b);
   zoom($v.zoom*d/gest.dist,gest.mid.x,gest.mid.y);$v.panX+=(n.x-gest.mid.x)/stageW;$v.panY+=(n.y-gest.mid.y)/stageH;
   gest.mid=n;gest.dist=d||1;bound();return
 }
 if(!gest.moved&&dist(p,gest.origin)<(gest.touch?6:3))return;
 const dx=p.x-gest.last.x,dy=p.y-gest.last.y,t=performance.now();
 if(!gest.moved&&gest.moveable){gest.snapshot=structuredClone(m);selection=gest.hit}
 gest.moved=true;view.classList.add('drag');
 if(gest.moveable){
  const at=pointAt(p,true),obj=byId(),base=gest.snapshot[selection.list][selection.i];
  obj.x=round(limit(base.x+at.x-gest.world.x,0,m.width));obj.y=round(limit(base.y+at.y-gest.world.y,0,m.depth));
  if(selection.list==='objects'){try{fit(obj,m)}catch{}}
 }else if(gest.pan||$v.plan){
  $v.panX+=dx/stageW;$v.panY+=dy/stageH;bound()
 }else{
  const da=dx*154/stageW;$v.angle=($v.angle+da)%360;$v.pitch=limit($v.pitch+dy*76/stageH,25,80);
  gest.v=.68*gest.v+.32*da/Math.max(5,t-gest.lastTime);
 }
 gest.last=p;gest.lastTime=t;moving()
});
let prevTap=null;
function pointerEnd(e,canceled){
 if(!pt.has(e.pointerId))return;pt.delete(e.pointerId);view.classList.remove('drag');
 const g=gest;if(!g)return;if(!pt.size)gest=null;
 try{
  if(g.pinch){moving();return}
  if(canceled){if(g.snapshot){m=g.snapshot;selection=null;panel()}schedule();return}
  if(g.moved){
   if(g.snapshot){
    undo.push(g.snapshot);if(undo.length>45)undo.shift();redo=[];tab='items';if(selection.list==='pins'&&byId().where)toast('Point moved. Check its location text.');
    changed()
   }else if(!g.pan&&!$v.plan&&Math.abs(g.v)>.01&&performance.now()-g.lastTime<70&&!reduce.matches)inertia={v:limit(g.v,-.38,.38),t:performance.now()};
   moving();return
  }
  if(g.pan)return;
  if(tool==='select'){if(g.hit)setPick(g.hit.list,g.hit.i);else setPick(null);return}
  const t=performance.now(),dbl=prevTap&&t-prevTap.t<350&&dist(g.origin,prevTap.p)<7;
  prevTap={p:g.origin,t};place(pointAt(g.origin),dbl)
 }catch(err){alertMsg(err)}
}
view.addEventListener('pointerup',e=>pointerEnd(e,false));view.addEventListener('pointercancel',e=>pointerEnd(e,true));view.addEventListener('lostpointercapture',e=>pointerEnd(e,true));
view.addEventListener('contextmenu',e=>e.preventDefault());view.addEventListener('wheel',e=>{e.preventDefault();cancelMotion();const p=coords(e);zoom($v.zoom*Math.exp(-limit(e.deltaY,-130,130)*(e.ctrlKey?.009:.0026)),p.x,p.y)},{passive:false});
function library(){
 show('Maps','<div class="row fill">'+btn('new','New map','Plus','primary')+btn('load','Open file','FolderOpen')+'</div>'+btn('json','Save editable copy','Download')+'<p>Editable files include private instructions. Keep them internal.</p>'+
 (embedded?'':'<div class="stack tight"><div class="smallcap">On this device</div>'+all.map((v,i)=>act('openLocal',v.title,v.area+' · '+v.pins.length+' points','Map',i)).join('')+'</div>'+
 '<div class="stack tight sub"><div class="smallcap">Fictional examples</div>'+act('example','Mariner Works','Receiving suite · 3 point types','Warehouse','works')+act('example','Velaire Hotel','Lobby bar · 6 floor drains','Building2','hotel')+act('example','Northline Demo Packaging','80 stations · two routes','Warehouse','warehouse')+act('example','Meridian Works','Office suite · 3 devices','Grid2x2','office')+'</div>'))
}
function newDialog(pid=''){
 if(embedded&&editing)throw Error('Finish the current map. Reopen the proposal to add a new area.');
 draftTitle=proposals.find(t=>t.id===pid)?.title||'';fromProposal=pid;photos=[];draftText='';
 show('Create a map',field('siteName','Site name',draftTitle,'maxlength="120" placeholder="Business or property"')+
 '<div class="stack case tight"><div class="row between"><h3>Describe the site</h3><b class="tag '+(ai?'ok':'')+'">'+(ai?'Claude available':'Quick sketch')+'</b></div>'+
 '<textarea id="brief" rows="4" maxlength="6000" placeholder="A 60 × 40 ft clinic, entrance on the left, front desk and two monitors along the back wall."></textarea>'+
 '<div class="thumbs" id="thumbs"></div><div class="row">'+btn('photo','Room photos','ImagePlus')+btn('capture','Take photo','Scan')+'</div>'+
 '<p>'+(ai?'Claude receives only this description and selected photos. Verify scale, hidden areas and placements.':'Quick sketch uses local rules. Trace a photo here or connect Claude through the included server for automatic photo drafts.')+'</p>'+
 '<div class="row fill">'+btn('draftLocal','Quick sketch','WandSparkles',ai?'':'primary')+btn('draftAI','Draw with Claude','WandSparkles','primary',ai?'':'disabled')+'</div><small class="deskHint">⌘ / Ctrl + Enter runs '+(ai?'Claude':'Quick sketch')+'. Press E in the editor to type changes.</small><div id="traceAction" hidden>'+btn('trace','Trace photo on this device','Scan','full')+'</div></div>'+
 '<div class="list">'+act('blank','Blank site','Draw the perimeter and place your own devices.','VectorSquare')+act('traceNew','Trace a plan','Use an image or a page from a PDF.','FileImage')+'</div>');
 if(!media.matches||matchMedia('(any-pointer:fine)').matches)el('brief').focus({preventScroll:true});
}
function upload(accept,fn,multiple=false,capture=false){
 const file=el('upload');file.value='';file.accept=accept;file.multiple=multiple;if(capture)file.setAttribute('capture','environment');else file.removeAttribute('capture');
 file.onchange=async()=>{if(file.files.length)try{await fn([...file.files])}catch(e){alertMsg(e)}};file.click()
}
function thumbs(){
 el('thumbs').innerHTML=photos.map((p,i)=>'<div class="thumb"><img alt="Room view '+(i+1)+'" src="'+p+'">'+btn('rmPhoto','','X','icon','data-v="'+i+'" aria-label="Remove photo"')+'</div>').join('');
 el('traceAction').hidden=!photos.length;document.querySelector('[data-a="draftLocal"]').disabled=!!photos.length
}
async function addPhotos(arr){
 if(photos.length+arr.length>4)throw Error('Choose up to four photos.');
 for(const f of arr){const im=await PlanImage.read(f,1);if(!el('thumbs'))return;if(im.url.length>4194327)throw Error('Choose a smaller photo.');photos.push(im.url);thumbs()}
}
function choosePlan(fresh){
 draftTitle=fresh?val('siteName'):m.title;
 upload('image/*,application/pdf',async([file])=>{
   const first=await PlanImage.read(file);
   const start=async n=>{
     const page=n===1?first:await PlanImage.read(file,n),img=new Image();img.src=page.url;await img.decode();
     if(fresh){
       const k=60/Math.max(page.width,page.height),base=blank();base.width=Math.max(8,fmt(page.width*k));base.depth=Math.max(8,fmt(page.height*k));
       base.source='Traced plan';base.assumptions=['Confirm the dimensions of the full reference page, including its margins. Only drawn features print.'];
       active=fromProposal;editing='';newDrawing(base,img,true)
     }else{reference=img;resetCamera(true);tab='build';refresh();hide()}
     toast('Trace the walls in Plan view. The reference stays in this session only.')
   };
   if(first.pages===1)return start(1);
   uploadJob=start;show('Choose a floor',numField('pagen','Plan page (1 to '+first.pages+')',1,1,first.pages)+btn('readPage','Use this page','Check','primary'))
 })
}
function request(kind,payload){
 return new Promise((resolve,reject)=>{
  const requestId=id(),timeout=setTimeout(()=>{hostPending.delete(requestId);reject(Error('The proposal editor did not respond. Reopen the draft to verify its state.'))},165000);
  hostPending.set(requestId,{resolve,reject,timeout,kind});parent.postMessage({kind,requestId,...payload},location.origin)
 })
}
async function online(input){
 if(!ai)throw Error('Open the editor in Proposal Studio or launch the included map server first.');
 if(embedded)return await request('ps:generate',{input});
 const r=await fetch('/api/map',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(input)});
 if(!(r.headers.get('content-type')||'').includes('application/json'))throw Error('The map server is unavailable.');
 const value=await r.json();if(!r.ok)throw Error(value.error||'Claude could not draft that map.');return value
}
async function create(ask){
 const text=val('brief'),pictures=photos.slice();draftTitle=val('siteName');
 if(!text&&!photos.length)throw Error('Describe the site or choose a room photo.');
 if(!ask&&photos.length)throw Error('Choose Trace photo or Draw with Claude.');
 if(ask){busy=true;el('modal').querySelectorAll('input,button,textarea').forEach(t=>{t.dataset.lock=t.disabled?'1':'0';t.disabled=true});const b=$('[data-a="draftAI"]');b.textContent='Drawing…';b.disabled=true;}
 try{
   let obj;
   if(ask)obj=(await online({mode:'draft',text,images:pictures})).map;
   else {
    const lines=text.split(/[;\r\n]+/).map(s=>s.trim()).filter(Boolean);
    // One keyboard submission can specify a blank site followed by exact commands.
    if(/^blank\b/i.test(lines[0])&&lines.length>1){
      const base=normalize(Planner.draft(lines.shift()));
      obj=MapCommands.run(base,lines.join('\n'));obj.area='Floor plan';
    }else obj=Planner.draft(text);
   }
   obj.source=ask?(pictures.length?'Claude · photo':'Claude · text'):'Quick sketch';
   const review=normalize(obj);active=fromProposal;editing='';newDrawing(review);
   if(review.assumptions.length){tab='items';panel();toast('Draft created. Review assumptions under Output.')}
 }finally{busy=false;el('modal').querySelectorAll('[data-lock]').forEach(t=>{t.disabled=t.dataset.lock==='1';delete t.dataset.lock});const b=$('[data-a="draftAI"]');if(b){b.textContent='Draw with Claude';b.disabled=!ai}}
}
let proposed=null;
async function locate(){
 const text=val('command');if(!text)throw Error('Describe how many devices and where they go.');
 if(/\b(?:move|relocate|delete|remove|rotate|resize|rename|label|shift|reposition|outline|draw|build|split|change)\b|\d\s*,\s*\d/i.test(text)){
  revisionDraft=text;draftText='';revMode=aiChoice&&ai?'ai':'exact';editByText();return previewEdit();
 }
 const version=rev;
 let pins;
 if(aiChoice&&ai){
   wait('Finding positions…');
   try{const geometry={width:m.width,depth:m.depth,objects:m.objects,pins:m.pins.map(({type,x,y,group})=>({type,x,y,group}))};
     pins=(await online({mode:'place',text,images:[],map:geometry})).pins
   }finally{busy=false;hide()}
 }else pins=Planner.place(m,text);
 if(rev!==version)throw Error('Map changed. Try that placement again.');
 if(!pins?.length)throw Error('Try “four monitors along the left wall” or tap Device to choose each spot.');
 proposed=normalize({...m,pins:m.pins.concat(pins)});
 const issues=check(proposed);if(issues.length)throw Error(issues[0]);
 show('Check '+pins.length+' new '+(pins.length===1?'point':'points'),'<canvas id="proposed" style="width:100%;border-radius:10px" width="940" height="510"></canvas><p>'+esc([...new Set(pins.map(p=>p.type))].join(' · '))+' · '+esc(text.slice(0,220))+'</p>'+btn('acceptPins','Add to map','Check','primary'));
 MapScene.draw(el('proposed'),proposed,{plan:true})
}
// Imported proposal originals live apart from geometry. Always compose a fresh
// copy from the original, never from the last PDF produced by this editor.
const originals=new Map();
async function dbFile(key,bytes){
 if(originals.has(key)&&!bytes)return originals.get(key);
 if(bytes)originals.set(key,bytes);
 return new Promise((ok,no)=>{
  if(!window.indexedDB)return no(Error('This browser has no PDF storage.'));
  const req=indexedDB.open('PSMapFiles',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('files');
  req.onerror=()=>no(Error('PDF storage unavailable.'));
  req.onsuccess=()=>{
   const db=req.result,tx=db.transaction('files',bytes?'readwrite':'readonly'),bucket=tx.objectStore('files');
   const op=bytes?bucket.put(bytes,key):bucket.get(key);tx.oncomplete=()=>{db.close();ok(op.result)};tx.onabort=()=>{db.close();no(Error('Could not save that PDF locally.'))}
  }
 })
}
const fname=x=>x.replace(/[^\p{L}\d]+/gu,'-').replace(/^-|-$/g,'').slice(0,75)||'Map';
function download(blob,name){
 const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),120000);
}
let readyFile=null;
async function makePdf(maps,field=false,proposal=null){
 for(const map of maps){const issues=check(map);if(issues.length)throw Error(map.area+' · '+issues[0])}
 const base=proposal?.original?await dbFile(proposal.id):undefined;
 if(proposal?.original&&!base)throw Error('The original proposal PDF is unavailable here. Import the original again.');
 const bytes=await MapPDF.create({maps,base,field,proposalTitle:proposal?.title||maps[0].title,render:MapScene.render});
 const name=fname(proposal?.title||maps[0].title)+'-'+(field?'Internal-Field-Guide':base?'Proposal-with-Maps':'Placement-Plan')+'.pdf';
 readyFile={bytes,name};return name
}
async function exportPDF(field=false,p=null){
 if(field&&p)throw Error('A field guide cannot be added to a customer PDF.');
 wait('Rendering map views…');
 try{
  await new Promise(r=>setTimeout(r,35));
  const name=await makePdf(p?p.maps:[m],field,p);
  show('PDF ready','<p>'+esc(name)+'</p>'+btn('download','Download PDF','FileDown','primary')+
  (field?'<p>Internal use only. This version includes private notes.</p>':'<p>Includes the placement views and customer locations. Private point notes and source photos are excluded.</p>'))
 }catch(e){hide();throw e}finally{busy=false}
}
function importProposal(then){
 upload('application/pdf',async([f])=>{
  if(f.size>40*1024*1024)throw Error('Use an unsigned PDF up to 40 MB.');
  const bytes=new Uint8Array(await f.arrayBuffer());
  try{const b=await PDFLib.PDFDocument.load(bytes,{updateMetadata:false});if(!b.getPageCount())throw Error()}catch{throw Error('Choose a readable, unlocked proposal PDF.')}
  const p={id:id(),title:f.name.replace(/\.pdf$/i,''),original:true,updated:Date.now(),revision:1,maps:[]};
  try{await dbFile(p.id,bytes)}catch{toast('PDF held for this session only. Download your finished copy.')}
  proposals.unshift(p);persist();if(then)done(p.id);else proposalPage(p)
 })
}
function listProposals(){
 const intro=embedded?'Writable commercial drafts':'Local proposal list · PDF imports stay on this device.';
 show('Proposals','<p>'+intro+'</p>'+(!embedded?btn('importProposal','Import proposal PDF','FilePlus2','primary'):'')+'<div class="list">'+proposals.map((p,i)=>act('proposal',p.title,(i?'':'Most recent · ')+p.maps.length+' maps'+(p.demo?' · Example':''),'FileText',i)).join('')+'</div>');
}
let currentProposal=null;
function proposalPage(p){
 currentProposal=p;
 show(p.title,'<p>'+(p.demo?'Fictional draft · Export creates a standalone map appendix.':p.original?'Imported PDF · The original stays unchanged.':'Commercial draft')+'</p>'+
 btn('fromDraft','Create placement map','MapPinPlus','primary')+'<div class="list">'+p.maps.map((map,i)=>act('linkedMap',map.area,map.pins.length+' points · '+(map.verified?'Reviewed':'Draft'),'Map',i)).join('')+'</div>'+
 (p.maps.length&&!embedded?btn('bundle',p.original?'Download proposal with maps':'Export map appendix','FileDown'):'')+
 btn('proposals','All proposals','FileStack','ghost'))
}
let destination='',choice=null;
function done(pid=''){
 const errors=check(m);if(errors.length)throw Error(errors[0]);
 destination=pid||active||proposals[0]?.id||'';
 const target=proposals.find(p=>p.id===destination);
 const opts=proposals.map((p,i)=>[p.id,(active===p.id?'Current · ':i===0?'Most recent · ':'')+p.title+(p.demo?' (example)':'')]);
 const flags=m.assumptions.map(t=>'<p>'+esc(t)+'</p>').join('');
 show('Finish map','<div class="case stack tight"><h3>'+esc(m.title)+' · '+esc(m.area)+'</h3><p>'+m.pins.length+' points · '+m.objects.length+' shapes · 3 views</p>'+flags+'</div>'+
 (opts.length?'<label>Attach to proposal'+sel('destination',opts,destination)+'</label><p id="destnote"></p>':'<p>No editable proposals available.</p>')+
 (!embedded?btn('importAttach','Choose a proposal PDF','FilePlus2'):'')+
 '<label class="safety"><input type="checkbox" id="verified" '+(m.verified?'checked':'')+'>I reviewed the layout, positions and customer text. Clear this to keep the map labeled as a draft.</label>'+
 (target?btn('attach','Attach map','Check','primary'):'')+
 btn('pdf','Export map PDF only','Download')+'<p>Source images, service groups and private point notes stay out of the customer PDF.</p>');
 if(target)destinationNote()
}
function destinationNote(){
 const p=proposals.find(i=>i.id===val('destination'));if(!p)return;destination=p.id;
 el('destnote').textContent=(p.id===active&&editing?'Update the current map on ':'Add a new map to ')+p.title+'.'+(p.demo?' Example draft.':'');
 $('[data-a="attach"]').textContent=p.original?'Attach and build proposal PDF':editing&&p.id===active?'Update attached map':'Attach map'
}
async function attach(){
 const p=proposals.find(t=>t.id===destination);if(!p)throw Error('Choose a proposal.');
 const map=normalize({...m,verified:el('verified').checked});const matchId=active===p.id?editing:'';
 if(embedded){
  if(matchId)map.id=matchId;else map.id=id();
  const ctl=$('[data-a="attach"]');const label=ctl.textContent;ctl.textContent='Saving…';ctl.disabled=true;
  busy=true;try{await request('ps:attach',{proposalId:p.id,expectedRevision:p.revision,map});hide();parent.postMessage({kind:'ps:close'},location.origin)}
  finally{busy=false;ctl.disabled=false;ctl.textContent=label}return
 }
 const {draft,copy}=saveProposal(p,map,matchId);let name;
 if(p.original){wait('Adding views to the proposal…');try{name=await makePdf(draft.maps,false,draft)}catch(e){hide();throw e}finally{busy=false}}
 proposals=[draft,...proposals.filter(t=>t.id!==p.id)];active=p.id;editing=copy.id;m.verified=copy.verified;const saved=sync();refresh();currentProposal=draft;
 show(saved?'Map attached':'Attached for this session','<p>'+esc(draft.title)+' · '+draft.maps.length+' attached '+(draft.maps.length===1?'map':'maps')+'.</p>'+
 (name?btn('download','Download proposal PDF','FileDown','primary'):btn('bundle','Export map appendix','FileDown','primary'))+btn('showDraft','View proposal','FileText')+btn('cancel','Back to map','','ghost'))
}
let showIndex=0,showStart=0;
const sequence=['hero','plan','reverse','routes'];
function present(index=0){
 const host=el('presenter');showIndex=index%4;host.hidden=false;main.inert=true;$('header').inert=true;cancelMotion();
 const mode=sequence[showIndex],count=m.pins.length;
 const noun=new Set(m.pins.map(t=>t.type)).size===1&&count?m.pins[0].type.toLowerCase():'placement';
 const headline=(count===0?'Site layout':(count<11?['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten'][count]:count)+' '+noun+(count===1||noun.endsWith('s')?'':'s'))+'.';
 const title=[headline,'Placement plan.','Another angle.','Field handoff.'][showIndex];
 const txt=mode==='routes'?[...new Set(m.pins.map(p=>p.group||'All'))].map(k=>(k==='All'?'All services':'Group '+k)+' · '+m.pins.filter(p=>(p.group||'All')===k).length).join('   /   '):m.scope||m.title;
 host.innerHTML='<canvas id="movie"></canvas><div class="showbar"><h3>Proposal Studio</h3><div class="row">'+btn('full','','Fullscreen','icon','aria-label="Toggle full screen"')+btn('stop','','X','icon','aria-label="Exit presentation"')+'</div></div><div id="sceneCopy"><div class="smallcap">'+esc(m.area.slice(0,47))+'</div><h1>'+esc(title.slice(0,49))+'</h1><p>'+esc(txt.length>142?txt.slice(0,138)+'…':txt)+'</p><hr></div><div class="showbar"><small>'+esc(m.title.slice(0,36))+' · '+(m.demo?'Fictional example':m.verified?'Reviewed':'Draft')+'</small><div class="row">'+btn('replay','','RotateCcw','icon','aria-label="Replay"')+btn('next',showIndex===3?'Overview':'Next view')+'</div></div>';
 showStart=performance.now();schedule()
}
function paintShow(t){
 const c=el('movie');if(!c)return;
 const rect=c.getBoundingClientRect(),r=Math.min(2,devicePixelRatio||1),k=reduce.matches?1:limit((t-showStart)/1250,0,1),v=sequence[showIndex];
 const w=Math.round(rect.width*r),h=Math.round(rect.height*r);if(!w||!h)return;
 if(c.width!==w||c.height!==h){c.width=w;c.height=h}
 const cam={angle:m.angle+(v==='reverse'?154:0)-3*(1-k)**3,pitch:v==='reverse'?56:m.pitch,plan:v==='plan'||v==='routes',theater:v==='hero',reveal:k,zoom:1-(1-k)**3*.045};
 MapScene.draw(c,m,cam);if(k<1)schedule()
}
function stopShow(){el('presenter').hidden=true;main.inert=false;$('header').inert=false;if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});schedule()}
window.addEventListener('resize',schedule);
window.addEventListener('message',e=>{
 if(!embedded||e.origin!==location.origin||e.source!==parent||!e.data)return;const d=e.data;
 if(d.kind==='ps:init'&&!opening){
  opening=true;ai=aiChoice=d.ai;proposals=d.proposals;active=d.proposalId||'';editing=d.mapId||'';$('.new').hidden=!!editing;
  try{const chosen=proposals.find(x=>x.id===active),obj=chosen?.maps.find(v=>v.id===editing);
    if(editing&&!obj)throw Error('Reopen the map from the current proposal.');
    openMap(obj||blank(),{pid:active,mid:editing,save:false});
    if(!obj)newDialog(active);
  }catch(error){alertMsg(error)}
 }
 const entry=hostPending.get(d.requestId);
 if(!entry||d.kind!==(entry.kind==='ps:attach'?'ps:saved':'ps:result'))return;
 clearTimeout(entry.timeout);hostPending.delete(d.requestId);if(d.error)entry.reject(Error(d.error));else entry.resolve(d.result)
});
// Keyboard-first drawing. Every change is previewed and saved as a single undo step.
let revisionDraft='',revMode='',revisionTarget=null;
const examples=[
 'move device 1 right 2 ft',
 'add bait station at 10,14',
 'wall from 3,4 to 40,4',
 'add room Office at 20,18 size 16x10',
 'row of 5 monitors from 5,2 to 40,2',
 'outline 1,1 38,1 38,20 22,20 22,29 1,29',
 'remove device 2'
];
function editByText(){
 revMode=revMode||(ai?'ai':'exact');
 const aiMode=ai&&revMode==='ai';
 const landmark=m.objects.find(o=>o.label&&o.kind==='door');
 const localHints=m.pins.length&&landmark?['Move device 1 beside the '+landmark.label,...examples]:examples;
 const hints=aiMode?['Move point 3 beside the closest door. Keep the other points fixed.','Split the back office into two rooms with a connecting door.','Add two monitors beside the receiving entrance.']:localHints;
 show('Type changes',
 '<p>'+esc(m.area)+' · '+fmt(m.width)+' × '+fmt(m.depth)+' ft · '+m.pins.length+' points · '+m.objects.length+' shapes</p>'+
 (ai?'<div class="tabs">'+btn('editMode','Claude','',''+(aiMode?'on':''),'data-v="ai"')+btn('editMode','Exact commands','',aiMode?'':'on','data-v="exact"')+'</div>':'')+
 '<label>'+(aiMode?'Describe what you want to change':'Enter a command or one per line')+'<textarea aria-label="Map changes" id="directions" maxlength="6000" rows="4" spellcheck="false" placeholder="'+esc(hints[0])+'">'+esc(revisionDraft)+'</textarea></label>'+
 '<div class="row between">'+btn('previewEdit','Preview changes','Scan','primary')+'<small>⌘ / Ctrl + Enter</small></div>'+
 (aiMode?'<p>Claude receives the geometry, shape labels, device types and instructions. Check the preview before applying it.</p>':'<p>Use feet from the top left, across then down. Shapes use their center. These commands run on this device.</p>')+
 '<canvas id="beforeEdit" width="960" height="460" aria-label="Current overhead map"></canvas>'+
 '<div class="smallcap">Examples</div><div class="hintlist">'+hints.map(t=>btn('useExample',t,'','', 'data-v="'+esc(t)+'"')).join('')+'</div>'+
 '<details><summary>Device and shape numbers</summary><div class="ids">'+[...m.pins.map((p,i)=>'Device '+(i+1)+' · '+p.type+' · '+fmt(p.x)+', '+fmt(p.y)),...m.objects.map((o,i)=>'Shape '+(i+1)+' · '+(o.label||o.kind)+' · '+fmt(o.x)+', '+fmt(o.y))].map(t=>'<p>'+esc(t)+'</p>').join('')+'</div></details>');
 MapScene.draw(el('beforeEdit'),m,{plan:true});el('directions').focus();el('directions').setSelectionRange(revisionDraft.length,revisionDraft.length);
}
function revisedMap(result){
 const used=new Set(),pins=result.pins.map(p=>{
   if(!Number.isInteger(p.originalIndex)||p.originalIndex<0||p.originalIndex>m.pins.length||p.originalIndex&&used.has(p.originalIndex))throw Error('Check the device numbers and retry.');
   const old=m.pins[p.originalIndex-1];if(!old)return {...p,id:id(),note:''};
   used.add(p.originalIndex);
   const moved=old.x!==p.x||old.y!==p.y;
   return {...p,id:old.id,note:old.note,where:p.where||(!moved?old.where:'')};
 });
 const objects=result.objects.map((o,i)=>({...o,id:m.objects[i]?.id||id()}));
 return {...m,width:result.width,depth:result.depth,objects,pins,source:'Claude · revision',assumptions:[...new Set(['Verify revised positions and labels on site.',...result.assumptions,...m.assumptions])]};
}
async function previewEdit(){
 revisionDraft=val('directions');
 if(!revisionDraft)throw Error('Enter a change first.');
 const aiMode=ai&&revMode==='ai',version=rev;
 let candidate;
 if(aiMode){
   busy=true;wait('Revising with Claude…');
   try{
    const map={width:m.width,depth:m.depth,objects:m.objects.map(({kind,x,y,w,d,angle,label})=>({kind,x,y,w,d,angle,label})),pins:m.pins.map(({type,x,y,group})=>({type,x,y,group}))};
    candidate=revisedMap((await online({mode:'revise',text:revisionDraft,images:[],map})).map);
   }catch(error){editByText();throw error}finally{busy=false}
 }else candidate=MapCommands.run(structuredClone(m),revisionDraft);
 try{
  if(version!==rev)throw Error('The map changed while working. Preview again.');
  const draft=normalize({...candidate,verified:false});
  const problems=check(draft);if(problems.length)throw Error(problems[0]);
  const after=new Set(draft.pins.map(t=>t.id)),before=new Set(m.pins.map(t=>t.id));
  const dropped=m.pins.filter(p=>!after.has(p.id)).length;
  const added=draft.pins.filter(p=>!before.has(p.id)).length;
  const moved=draft.pins.filter(p=>m.pins.some(t=>t.id===p.id&&(p.x!==t.x||p.y!==t.y))).length;
  const label=draft.objects.length+' shapes · '+draft.pins.length+' points · '+draft.width+' × '+draft.depth+' ft';
  revisionTarget={draft,version};
  show('Review changes','<p>'+esc(label)+'</p><canvas id="afterEdit" width="1200" height="660" aria-label="Proposed plan"></canvas>'+
   '<div class="row between">'+btn('adjustEdit','Revise','Pencil')+btn('applyEdit','Apply changes','Check','primary')+'</div>'+
   '<p>'+esc(added+' added · '+moved+' moved · '+dropped+' removed')+'</p>'+
   (dropped?'<p class="warn">Removing a point also removes its private instructions. Undo restores both.</p>':'')+
   (aiMode?draft.assumptions.slice(0,5).map(t=>'<p>'+esc(t)+'</p>').join(''):'')+
   '<p>Check location text for moved points. ⌘ / Ctrl + Enter applies this preview.</p>');
  MapScene.draw(el('afterEdit'),draft,{plan:true});el('modal').querySelector('[data-a="applyEdit"]').focus({preventScroll:true});
 }catch(error){if(!el('directions'))editByText();throw error}
}
function applyEdit(){
 if(!revisionTarget||revisionTarget.version!==rev)throw Error('The drawing changed. Preview again.');
 const {draft}=revisionTarget;revisionTarget=null;revisionDraft='';
 const resized=m.width!==draft.width||m.depth!==draft.depth;
 switchTool('select');tab='items';main.className='';hide();apply(draft);
 if(resized)resetCamera($v.plan);
 el('view').focus({preventScroll:true});toast('Map updated. Undo reverses the entire change.');
}
function shortcut(e){
 if(busy||e.isComposing||e.repeat||!el('presenter').hidden||e.composedPath().some(t=>t?.tagName==='DIALOG'&&t!==modal))return;
 if(modal.open){
   if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){
    const action=el('directions')?'previewEdit':el('afterEdit')?'applyEdit':el('brief')?(ai?'draftAI':'draftLocal'):el('newWidth')?'makeBlank':null;
    if(action){e.preventDefault();dispatch(action)}
   }
   return
 }
 if(e.target.id==='command'&&(e.metaKey||e.ctrlKey)&&e.key==='Enter'){e.preventDefault();dispatch('locate');return}
 if(e.target.closest?.('input,textarea,select,[contenteditable]')||e.ctrlKey||e.metaKey||e.altKey)return;
 const action=({e:'textEdit',n:'new',d:'done','2':'plan','3':'3d',p:'present',f:'fit'})[e.key.toLowerCase()];
 if(action){e.preventDefault();dispatch(action)}
}
document.addEventListener('keydown',shortcut);

async function action(a,v,b){
 if(busy)return;
 if(dirty&&!['editSave','delete','discard','exit','exitConfirmed','cancel'].includes(a))editSave();
 if(relocating!==null&&['undo','redo','done','tab','manual','present','new','details'].includes(a))switchTool('select');
 switch(a){
 case 'textEdit':editByText();break;
 case 'editMode':revisionDraft=val('directions');revMode=v;editByText();break;
 case 'useExample':{const field=el('directions');field.value=field.value.trim()?field.value.trim()+'\n'+v:v;field.focus();field.selectionStart=field.selectionEnd=field.value.length;break}
 case 'previewEdit':await previewEdit();break;
 case 'adjustEdit':editByText();break;
 case 'applyEdit':applyEdit();break;
 case 'exit':
   if(dirty||undo.length||(!editing&&(m.objects.length||m.pins.length)))show('Leave the map?','<p>Your changes have not been attached yet. Choose Done to save them to a proposal.</p>'+btn('cancel','Keep editing','Pencil','primary')+btn('exitConfirmed','Discard and close','X','danger'));
   else parent.postMessage({kind:'ps:close'},location.origin);break;
 case 'exitConfirmed':parent.postMessage({kind:'ps:close'},location.origin);break;
 case 'new':
   if(embedded&&(undo.length||m.objects.length||m.pins.length))show('Start another map?','<p>Starting over will discard this unlinked draft. Choose Done first to keep it.</p>'+btn('cancel','Keep editing','Pencil','primary')+btn('restart','Start over','Plus','danger'));
   else newDialog(embedded?active:'');break;
 case 'restart':newDialog(active);break;
 case 'details':details();break;
 case 'saveDetails':updateDetails();break;
 case 'cancel':hide();break;
 case 'library':library();break;
 case 'proposals':listProposals();break;
 case 'proposal':proposalPage(proposals[+v]);break;
 case 'importProposal':importProposal(false);break;
 case 'importAttach':importProposal(true);break;
 case 'fromDraft':newDialog(currentProposal.id);break;
 case 'linkedMap':{
  const obj=currentProposal.maps[+v];
  if(embedded&&(editing!==obj.id||active!==currentProposal.id))throw Error('To edit this attached map, open it directly in its proposal.');
  openMap(obj,{pid:currentProposal.id,mid:obj.id});break
 }
 case 'showDraft':proposalPage(currentProposal);break;
 case 'bundle':await exportPDF(false,currentProposal);break;
 case 'openLocal':{const x=all[+v];openMap(x,{pid:x._linked,mid:x._editing});break}
 case 'example':openMap(sample(v));break;
 case 'blank':{
  draftTitle=val('siteName');show('Start with a blank site',field('newTitle','Site',draftTitle,'placeholder="Site name" maxlength="120"')+field('newArea','Area','Floor plan','maxlength="120"')+
   '<div class="grid">'+numField('newWidth','Width in feet',60,8)+numField('newDepth','Depth in feet',40,8)+'</div><p>Draw connected walls in any direction. Leave gaps for openings. Add rooms, fixtures and points anywhere on the site.</p>'+btn('makeBlank','Draw outline','Pencil','primary'));break
 }
 case 'makeBlank':{const base=blank();base.width=num('newWidth');base.depth=num('newDepth');draftTitle=val('newTitle');base.area=val('newArea');active=fromProposal;editing='';newDrawing(base,null,true);break}
 case 'photo':case 'capture':upload('image/*',addPhotos,a==='photo',a==='capture');break;
 case 'rmPhoto':photos.splice(+v,1);thumbs();break;
 case 'trace':{
  draftTitle=val('siteName');const photo=photos[0];modal.close();
  PhotoTrace.open(photo,{onAccept:obj=>{active=fromProposal;editing='';newDrawing({...obj,source:'Photo trace'},null,true)},onCancel:()=>modal.showModal()});break
 }
 case 'traceplan':choosePlan(false);break;
 case 'traceNew':choosePlan(true);break;
 case 'readPage':await uploadJob(num('pagen'));break;
 case 'draftLocal':case 'draftAI':await create(a==='draftAI');break;
 case 'editSave':editSave();break;
 case 'discard':panel();break;
 case 'relocate':{const i=selection.i;switchTool('movePin');relocating=i;hints();break}
 case 'dup':duplicate();break;
 case 'delete':remove();break;
 case 'clear':selection=null;refresh();break;
 case 'pickPin':case 'pickObj':setPick(a==='pickPin'?'pins':'objects',+v);break;
 case 'manual':switchTool('pin');break;
 case 'tool':switchTool(v);break;
 case 'end':switchTool('select');main.className='';panel();break;
 case 'closewall':finishWall();break;
 case 'group':group=v;selection=null;refresh();break;
 case 'tab':tab=v;selection=null;main.className=media.matches&&main.className!=='expanded'?'expanded':'';panel();schedule();break;
 case 'fold':main.className=main.className==='focus'?'':'focus';panel();break;
 case 'undo':case 'redo':if(tool==='wall')switchTool('select');chain=[];history(a==='undo');break;
 case 'fit':orient($v.plan);break;
 case 'in':case 'out':zoom($v.zoom*(a==='in'?1.3:1/1.3));break;
 case '3d':case 'plan':switchTool('select');orient(a==='plan');break;
 case 'mode':aiChoice=!aiChoice;panel();break;
 case 'locate':await locate();break;
 case 'acceptPins':if(proposed){draftText='';group='';apply(proposed);proposed=null;hide()}break;
 case 'camera':if($v.plan)throw Error('Select 3D and rotate the site first.');apply({...m,angle:$v.angle,pitch:limit($v.pitch,25,80)},true);toast('Angle saved for the PDF and presentation.');break;
 case 'present':present();break;
 case 'stop':stopShow();break;
 case 'replay':present(showIndex);break;
 case 'next':present(showIndex+1);break;
 case 'full':if(document.fullscreenElement)await document.exitFullscreen();else if(el('presenter').requestFullscreen)await el('presenter').requestFullscreen();else toast('Full screen is unavailable in this browser.');break;
 case 'done':done();break;
 case 'attach':await attach();break;
 case 'pdf':if(el('verified')){m.verified=el('verified').checked;sync();refresh()}await exportPDF(false);break;
 case 'field':await exportPDF(true);break;
 case 'download':download(new Blob([readyFile.bytes],{type:'application/pdf'}),readyFile.name);break;
 case 'json':download(new Blob([JSON.stringify(m,null,2)],{type:'application/json'}),fname(m.title+' '+m.area)+'.json');break;
 case 'load':upload('.json,application/json',async([f])=>{if(f.size>5000000)throw Error('Choose a smaller map file.');if(embedded&&editing)throw Error('Open a new map to import this file.');const x=normalize(JSON.parse(await f.text()));x.id=id();x.verified=false;openMap(x,{pid:embedded?active:''})});break;
 }
}
function dispatch(a,v,b){action(a,v,b).catch(alertMsg)}
document.addEventListener('click',e=>{
 const b=e.target.closest('button[data-a]');if(b&&!b.disabled)dispatch(b.dataset.a,b.dataset.v,b)
});
document.addEventListener('input',e=>{
 const t=e.target;
 if(t.closest('#panel')&&byId()&&['INPUT','TEXTAREA','SELECT'].includes(t.tagName))dirty=true;
 if(t.id==='directions')revisionDraft=t.value;
 if(t.id==='dev')device=t.value;if(t.id==='count')count=Number(t.value);if(t.id==='shape')shape=t.value;
 if(t.id==='command')draftText=t.value;if(t.id==='opacity'){refOpacity=Number(t.value);schedule()}
});
document.addEventListener('change',e=>{if(e.target.id==='destination')destinationNote()});
modal.addEventListener('cancel',e=>{if(busy)e.preventDefault();else photos=[]});
document.addEventListener('keydown',e=>{
 if(modal.open||busy||e.target.closest?.('input,textarea,select')||e.target.tagName==='BUTTON'&&e.code==='Space'||e.composedPath().some(t=>t?.tagName==='DIALOG'))return;
 if(!el('presenter').hidden){
   if(['ArrowRight','Space','ArrowLeft','KeyR','Escape'].includes(e.code)){e.preventDefault();if(e.code==='Escape')stopShow();else present(showIndex+(e.code==='KeyR'?0:e.code==='ArrowLeft'?3:1))}
   return
 }
 if(e.defaultPrevented)return;
 if(dirty&&e.code==='Escape'){panel();return}
 if(dirty&&['KeyZ','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.code))try{editSave()}catch(err){alertMsg(err);return}
 if((e.metaKey||e.ctrlKey)&&e.code==='KeyZ'){e.preventDefault();switchTool('select');history(!e.shiftKey);return}
 if(e.code==='Escape'){switchTool('select');main.className='';panel()}
 if(!selection&&e.code.startsWith('Arrow')&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
   e.preventDefault();cancelMotion();
   const dx=Number(e.code==='ArrowRight')-Number(e.code==='ArrowLeft'),dy=Number(e.code==='ArrowDown')-Number(e.code==='ArrowUp');
   if($v.plan||e.shiftKey){$v.panX+=dx*.05;$v.panY+=dy*.05;bound()}else{$v.angle+=dx*6;$v.pitch=limit($v.pitch+dy*4,25,80)}
   moving();return
 }
 if(['+','=','-'].includes(e.key)&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();cancelMotion();zoom($v.zoom*(e.key==='-'?1/1.24:1.24));return}
 if(selection&&['Backspace','Delete'].includes(e.code)){e.preventDefault();remove()}
 if(selection&&e.code.startsWith('Arrow')){
   const p=byId(),k=e.shiftKey?1:.1,delta=({ArrowLeft:[-k,0],ArrowRight:[k,0],ArrowDown:[0,k],ArrowUp:[0,-k]})[e.code];
   if(!delta)return;e.preventDefault();const n={...p,x:round(limit(p.x+delta[0],0,m.width)),y:round(limit(p.y+delta[1],0,m.depth))};
   try{if(n.kind)fit(n,m);checkpoint();Object.assign(p,n);changed()}catch(err){alertMsg(err)}
 }
});
document.querySelectorAll('[data-i]').forEach(b=>{const label=b.textContent;if(label)b.setAttribute('aria-label',label);b.innerHTML=icon(b.dataset.i)+(label?'<span>'+esc(label)+'</span>':'')});
function start(){
 if(embedded){
   el('exit').hidden=false;el('files').hidden=true;$('.new').hidden=!!editing;
   parent.postMessage({kind:'ps:ready'},location.origin);setTimeout(()=>{if(!opening)show('Proposal editor unavailable','<p>Close and reopen the map from your proposal.</p>',true)},9000);return
 }
 let data;try{
   data=JSON.parse(store?.getItem(STORE)||'null');if(data?.all?.length){
    all=data.all;proposals=data.proposals||[];lastSaved=data.stamp;
    openMap(all.find(o=>o.id===data.current)||all[0],{pid:data.active,mid:data.editing,save:false});el('saveState').textContent='Saved here'
   }
 }catch{data=null;localMsg='Could not restore the last draft. Import an editable copy.'}
 if(!data?.all?.length){
  proposals=['Mariner Works','Meridian Works','Northline Demo Packaging','Velaire Hotel'].map((title,i)=>({title,demo:true,id:id(),updated:Date.now()-i*60000,maps:[],revision:1}));
  openMap(sample('works'))
 }
 if(['127.0.0.1','localhost','[::1]'].includes(location.hostname)||window.PS_MAP_API===true)fetch('/api/status').then(r=>r.json()).then(info=>{if(info.configured===true){ai=aiChoice=true;if(!modal.open&&!selection&&tab==='items')panel()}}).catch(()=>{});
}
start();
})();
