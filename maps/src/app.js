'use strict';
(()=>{
const $=sel=>document.querySelector(sel),el=id=>document.getElementById(id),view=el('view'),modal=el('modal'),main=$('main');
const {normalize,fit,check,id,limit,round,line,resize}=Model;
const icon=n=>'<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><use href="#i'+n+'"/></svg>';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(a,t,i='',cls='',attrs='')=>'<button data-a="'+a+'" class="'+cls+'" '+attrs+'>'+(i?icon(i):'')+esc(t)+'</button>';
const act=(a,t,sub,ic='Map',arg='',sel=false)=>'<button class="action '+(sel?'selected':'')+'" data-a="'+a+'" data-v="'+esc(arg)+'">'+(ic?icon(ic):'')+'<div><strong>'+esc(t)+'</strong><small>'+esc(sub)+'</small></div>' + '</button>';
const field=(k,t,value='',attrs='')=>'<label>'+esc(t)+'<input id="'+k+'" value="'+esc(value)+'" '+attrs+'></label>';
const numField=(k,t,n,min=0,max=2000)=>field(k,t,round(n),'type="number" inputmode="decimal" step="any" min="'+min+'" max="'+max+'"');
const area=(k,t,v,rows=2,max=240)=>'<label>'+esc(t)+'<textarea id="'+k+'" rows="'+rows+'" maxlength="'+max+'">'+esc(v)+'</textarea></label>';
const sel=(k,opts,value,attrs='')=>'<select id="'+k+'" '+attrs+'>'+opts.map(t=>{let [v,s]=Array.isArray(t)?t:[t,t];return '<option value="'+esc(v)+'" '+(v===value?' selected':'')+'>'+esc(s)+'</option>'}).join('')+'</select>';
const val=k=>el(k)?.value.trim()||'',num=k=>{const n=Number(val(k));if(!val(k)||!el(k).checkValidity()||!Number.isFinite(n)){el(k)?.focus();throw Error('Check the highlighted number and its allowed range.')}return n};
// A phone: the panel makes room for the map while something is being drawn.
const media=matchMedia('(max-width:860px),(max-height:540px)'),reduce=matchMedia('(prefers-reduced-motion:reduce)');
// What runs a sheet from the keyboard, in the words of this computer.
const MAC=/^(?:Mac|iP)/.test(navigator.platform||''),GO=MAC?'⌘ Return':'Ctrl + Enter';
const pretty=n=>(''+n).padStart(2,'0'),cap=t=>t.charAt(0).toUpperCase()+t.slice(1),fmt=n=>Math.round(n*100)/100,many=(n,one,more=one+'s')=>n+' '+(n===1?one:more);
const blank=()=>normalize({title:'Untitled site',area:'Floor plan',width:48,depth:30,objects:[],pins:[],assumptions:[],source:'Manual'});
const tools=[['select','Select','MousePointer2','V'],['pin','Device','MapPinPlus','A'],['row','Row','GripHorizontal','R'],['wall','Wall','VectorSquare','W'],['object','Shape','Box','S'],['pan','Pan','Hand','H']];
const inside=Frame.inside,{Stopped}=Frame;

let m=blank(),proposals=[],active='',editing='',tab='items',tool='select',selection=null,group='',device='Monitor',count=4,shape='room';
// first: where a wall, a row or a shape starts. hover: where it would go now. chain: the corners of the walls drawn so far.
let first=null,hover=null,chain=[],cursor=null,relocating=null;
let undo=[],redo=[],rev=0,dirty=false,busy=false,opening=false,base=null;
let ai=false,aiName='',reference=null,refOpacity=.52,photos=[],uploadJob=null,brief='',draftText='',draftTitle='',fromProposal='';

/* ───── Small parts of the page ───── */
let toTimer=0;
function toast(msg){
 // A sheet lies above everything, so what has to be said then is said in it.
 const t=modal.open&&el('note')||el('toast');clearTimeout(toTimer);el('toast').hidden=true;t.hidden=false;t.textContent=msg;toTimer=setTimeout(()=>t.hidden=true,3800+msg.length*22)
}
/** For screen readers only: what a key or a tap has just done on the map. */
const say=t=>{el('say').textContent=t};
const state=t=>{el('saveState').textContent=t};
/** A way to find a control again after its part of the page was written anew. */
const mark=x=>!x||x===document.body?null:x.id?'#'+CSS.escape(x.id):x.dataset?.a?'[data-a="'+x.dataset.a+'"]'+(x.dataset.v===undefined?'':'[data-v="'+CSS.escape(x.dataset.v)+'"]'):null;
const shown=x=>!!x&&!x.disabled&&x.getClientRects().length>0;
/** New contents for a part of the page. The keyboard stays where it was. */
function write(node,html,otherwise){
 const at=document.activeElement,mine=node.contains(at)&&at!==node,key=mine?mark(at):null;
 node.innerHTML=html;node.querySelectorAll('[data-rove]').forEach(rove);if(node.matches('[data-rove]'))rove(node);
 if(!mine)return;
 const same=key&&node.querySelector(key);(shown(same)?same:otherwise?.()||view).focus({preventScroll:true});
}
/** Tools, tabs and lists are one stop for the Tab key. Arrow keys move inside them. */
function rove(box){
 const all=[...box.querySelectorAll('button:not(:disabled)')],on=all.find(b=>b.matches('.on,.selected'))||all[0];
 for(const b of all)b.tabIndex=b===on?0:-1;
}
function rovingKey(e){
 const box=e.target.closest?.('[data-rove]');if(!box||e.target.tagName!=='BUTTON')return false;
 const all=[...box.querySelectorAll('button:not(:disabled)')].filter(shown),i=all.indexOf(e.target);
 let to=({ArrowRight:i+1,ArrowDown:i+1,ArrowLeft:i-1,ArrowUp:i-1,Home:0,End:all.length-1})[e.key];
 if(to===undefined&&/^\d$/.test(e.key)&&box.dataset.rove==='list'){
  // Typing a number in the list goes to that device.
  typed=e.timeStamp-typedAt<900?typed+e.key:e.key;typedAt=e.timeStamp;to=all.findIndex(b=>b.dataset.v===String(Number(typed)-1));if(to<0)to=i;
 }
 if(to===undefined)return false;
 to=(to+all.length)%all.length;all.forEach((b,k)=>b.tabIndex=k===to?0:-1);all[to].focus();all[to].scrollIntoView({block:'nearest'});return true;
}
let typed='',typedAt=0;

/* ───── Sheets ───── */
let opener=null;
function show(title,content,{lock=false}={}){
 if(!modal.open)opener=mark(document.activeElement);
 modal.innerHTML='<div class="mhead row between"><h2 id="modalTitle" tabindex="-1">'+esc(title)+'</h2>'+(lock?'':btn('cancel','','X','ghost icon','aria-label="Close"'))+'</div><div class="mbody stack">'+content+'<p hidden id="note" role="status" class="note"></p><div hidden id="err" role="alert" class="error"></div></div>';
 modal.dataset.lock=lock?'1':'';if(!modal.open)modal.showModal();modal.scrollTop=0;modal.querySelectorAll('[data-rove]').forEach(rove);
 // On glass a sheet opens without the keyboard. The first stop of the Tab key is its first control.
 (modal.querySelector('[data-first]')||el('modalTitle')).focus({preventScroll:true});
}
function hide(to){
 if(modal.open)modal.close();modal.innerHTML='';photos=[];
 const back=to||opener&&document.querySelector(opener);opener=null;(shown(back)?back:view).focus({preventScroll:true});
}
function alertMsg(e){const msg=e?.message||String(e);if(modal.open&&el('err')){el('err').hidden=false;el('err').textContent=msg;el('err').scrollIntoView({block:'nearest'})}else toast(msg)}
function wait(label){busy=true;show(label,'<div class="working"></div><p>Keep this window open.</p>',{lock:true})}

/* ───── Changing the map ─────
   A map is never changed in place, so a step back only needs the map from before. */
function sync(){if(home)home.save();else keepSoon()}
function commit(next){undo.push(m);if(undo.length>60)undo.shift();redo=[];m=next;rev++}
/** The same map with one thing changed. */
const having=(list,i,patch)=>({...m,verified:false,[list]:m[list].map((x,k)=>k===i?{...x,...patch}:x)});
function apply(next){commit(normalize(next));sync();refresh()}
function history(back){
 const from=back?undo:redo,to=back?redo:undo;if(!from.length)return false;
 to.push(m);m=from.pop();rev++;
 if(selection&&!m[selection.list][selection.i])selection=null;
 first=hover=null;group='';camera.home(m.angle,m.pitch);sync();refresh();say(back?'Undone':'Done again');return true;
}
/** Takes back the last step, corner by corner while walls are being drawn. */
function step(back){
 if(back&&tool==='wall'&&chain.length){
  chain.pop();const at=chain.at(-1)||null;if(at)history(true);first=at;if(at)cursor=cursor&&{...at};refresh();return;
 }
 if(tool!=='select')take('select');if(!history(back))toast(back?'Nothing to undo':'Nothing to redo');
}
/** Whether there is something to lose. base is the mark of the map as the app has it. */
const unsaved=()=>Keep.print(m)!==base;
let keeping=0,kept=true;
const keepSoon=()=>{clearTimeout(keeping);keeping=setTimeout(keepNow,250)};
function keepNow(){
 clearTimeout(keeping);keeping=0;if(!inside||!opening||found||base===null)return;
 if(!unsaved()){Keep.drop(active,editing);state(editing?'As in the proposal':'');return}
 kept=Keep.save(active,editing,m,base);
 state(kept?'Not attached yet · kept on this device':'Not attached yet');
 if(!kept&&!warned){warned=true;toast('This device has no room to keep the drawing. Attach it before you close the map.')}
}
let warned=false;

/* ───── Opening and starting ───── */
function openMap(obj,{pid='',mid='',save=true,ref=null,plan=false}={}){
 const next=normalize(obj);
 m=next;active=pid;editing=mid;rev++;reference=ref;group='';tool='select';tab='items';selection=null;undo=[];redo=[];draftText='';revisionTarget=null;revisionDraft='';
 first=hover=cursor=relocating=null;chain=[];dirty=false;main.className='';
 measure();camera.open(plan,m.angle,m.pitch);if(modal.open)hide(view);if(save)sync();refresh();reveal=motionOff?0:-1;draw();
}
function newDrawing(obj,ref=null,plan=false){
 if(inside&&editing)throw Error('Close this map first, then add another one from the proposal.');
 const proposal=proposals.find(p=>p.id===active);if(draftTitle)obj.title=draftTitle;else if(proposal&&obj.title==='Untitled site')obj.title=proposal.title;
 openMap(obj,{pid:active,ref,plan});brief='';if(!obj.objects.length&&!obj.pins.length)take('wall');
}

/* ───── Site ───── */
function details(){
 show('Map details',field('title','Site or business',m.title,'maxlength="120"')+field('ar','Area or floor',m.area,'maxlength="120"')+'<div class="grid">'+numField('width','Width in feet',m.width,8)+numField('depth','Depth in feet',m.depth,8)+'</div><p>A new size stretches the whole layout. Check the positions afterwards.</p>'+area('scope','What the customer reads about this map',m.scope,4,1800)+btn('saveDetails','Save changes','Check','primary'))
}
function updateDetails(){
 if(!val('title')||!val('ar'))throw Error('Enter the site and area names.');
 const w=num('width'),d=num('depth'),resized=w!==m.width||d!==m.depth;
 apply({...(resized?resize(m,w,d):m),title:val('title'),area:val('ar'),scope:val('scope'),verified:false});hide();if(resized)camera.look(camera.plan,true);draw();
}

/* ───── One thing on the map ───── */
const picked=()=>selection&&m[selection.list][selection.i]||null;
const named=s=>(s.list==='pins'?'Point ':'Shape ')+pretty(s.i+1);
let fromList=false;
function setPick(list,i,byKeys=false){
 fromList=byKeys==='list';selection=list?{list,i}:null;first=hover=cursor=null;if(list){tab='items';tool='select';if(media.matches)main.className=''}
 refresh();
 if(byKeys&&selection){view.focus({preventScroll:true});intoView(picked());const p=picked();say(named(selection)+', '+(p.type||p.label||p.kind)+', '+fmt(p.x)+' by '+fmt(p.y)+' feet. Arrow keys move it, Return edits it.')}
}
function inspect(){
 const p=picked(),isPin=selection.list==='pins';
 const material=isPin?field('type','What it is',p.type,'list="types" maxlength="80"')+area('where','Where it is, as the customer reads it',p.where,2)+
 '<label>Service group (internal)'+sel('grp',[['','All services'],['A','Group A'],['B','Group B']],p.group)+'</label>'+area('note','Notes for the technician (private)',p.note,2,1500):
 '<label>Shape'+sel('kind',MapScene.kinds.map(k=>[k,cap(k)]),p.kind)+'</label>'+field('label','Name',p.label,'maxlength="120"')+'<div class="grid">'+numField('w','Width in feet',p.w,.01,3000)+numField('d','Depth in feet',p.d,.01,3000)+'</div>'+numField('angle','Turned by degrees',p.angle,-360,360);
 return '<div class="row between"><h3>'+named(selection)+'</h3>'+btn('clear','Back to list','List','ghost')+'</div>'+material+
 '<div class="grid">'+numField('xx','Feet from the left',p.x,0,m.width)+numField('yy','Feet from the top',p.y,0,m.depth)+'</div>'+
 '<div class="row fill">'+btn('editSave','Apply','Check','primary')+btn('discard','Discard','','','id="discard"')+'</div>'+
 btn('relocate','Move to a spot on the map','MapPinPlus')+'<div class="row fill">'+btn('dup','Duplicate','Copy')+btn('delete','Delete','Trash2','danger')+'</div>'
}
function editSave(){
 const p=picked();if(!p)return;
 let t={...p,x:num('xx'),y:num('yy')};
 if(selection.list==='pins'){
  if(!val('type'))throw Error('Enter what the device is.');
  Object.assign(t,{type:val('type'),where:val('where'),note:val('note'),group:val('grp')})
 }else{
  Object.assign(t,{kind:val('kind'),w:num('w'),d:num('d'),label:val('label'),angle:num('angle')});
  const u=fit({...t},m);if(Math.hypot(t.x-u.x,t.y-u.y)>.01)throw Error('Part of this shape would be outside the site. Change the position or the size.');
 }
 dirty=false;apply(having(selection.list,selection.i,t));toast('Changed')
}
function duplicate(){
 const p=picked(),list=selection.list;if(m[list].length>=(list==='pins'?500:300))throw Error('This map is full. Use a second map for more.');
 const copy={...p,id:id()};copy.x=round(limit(p.x+Math.min(4,m.width*.05)*(p.x>m.width*.6?-1:1),0,m.width));
 if(list==='objects')fit(copy,m);commit({...m,verified:false,[list]:[...m[list],copy]});selection={list,i:m[list].length-1};sync();refresh();toast('Duplicated. Move it to its place.')
}
function remove(){
 if(!selection)return;const {list,i}=selection,name=named(selection);
 commit({...m,verified:false,[list]:m[list].filter((_,k)=>k!==i)});selection=null;group='';dirty=false;sync();refresh();
 toast(name+' deleted. Undo brings it back.');
}

/* ───── The panel ───── */
function listPanel(){
 if(picked())return inspect();
 const palette=MapScene.signals(m),local=btn('locateLocal','Quick sketch','WandSparkles',ai?'ghost':'primary');
 const choices=m.pins.some(p=>p.group)?'<div class="tabs" data-rove="tabs">'+['','A','B'].map(k=>btn('group',k?'Group '+k:'All','',group===k?'on':'','data-v="'+k+'" aria-pressed="'+(group===k)+'"')).join('')+'</div>':'';
 const visible=m.pins.map((p,i)=>({...p,i})).filter(p=>!group||p.group===group);
 return '<div class="row between"><h3>Placements ('+visible.length+')</h3>'+btn('manual','Add','Plus','ghost')+'</div>'+
 '<div class="agent"><textarea id="command" placeholder="Place four monitors along the back wall…" aria-label="Describe where devices go" rows="2" maxlength="6000">'+esc(draftText)+'</textarea><div class="row between">'+
 (ai?local+btn('locate','Place with '+aiName,'MapPinPlus','primary'):'<small>Works on this device</small>'+local)+'</div></div>'+choices+
 (visible.length?'<div class="list" data-rove="list" role="group" aria-label="Placements">'+visible.map(p=>'<button class="action" data-a="pickPin" data-v="'+p.i+'"><span class="num" style="--dot:'+palette.get(p.type)+'">'+pretty(p.i+1)+'</span><div><strong>'+esc(p.type)+'</strong><small>'+esc(p.where||fmt(p.x)+' × '+fmt(p.y)+' ft')+'</small></div>'+(p.group?'<b class="tag">'+p.group+'</b>':'')+'</button>').join('')+'</div>':'<p>No devices yet. Choose Device to set one, or Row for several between two spots.</p>')
}
function buildPanel(){
 return '<div class="row between"><h3>Layout ('+m.objects.length+')</h3>'+btn('details','Size and names','Ruler','ghost')+'</div>'+
 '<div class="grid">'+btn('tool','Draw walls','VectorSquare','','data-v="wall"')+btn('tool','Add shape','Box','','data-v="object"')+'</div>'+
 (reference?'<label>Plan under the drawing<input type="range" min="0" max="1" step=".05" id="opacity" value="'+refOpacity+'"></label><p>It only helps you trace and is never saved or printed.</p>':'')+
 '<div class="list">'+act('traceplan','Trace a floor plan','Put an image or a PDF page under the drawing.','FileImage')+'</div>'+
 (m.objects.length?'<div class="list" data-rove="list" role="group" aria-label="Shapes">'+m.objects.map((o,i)=>act('pickObj',o.label||cap(o.kind)+' '+pretty(i+1),fmt(o.w)+' × '+fmt(o.d)+' ft · '+fmt(o.angle)+'°','Box',i)).join('')+'</div>':'')
}
function outputPanel(){
 return '<h3>Pages for the customer</h3><p>A 3D overview, the plan, a view from the other side and a numbered list of locations.</p>'+
 btn('camera','Use the 3D angle I see now','Scan')+btn('present','Present map','Play')+btn('details','Edit names and text','Pencil')+
 '<div class="list sub">'+act('done','Attach to a proposal','The one you have open, the last one or an earlier one.','FilePlus2')+act('pdf','Map as a PDF','Only this map, without private notes.','FileDown')+(home?act('field','Operations PDF','Includes private notes and service groups.','ClipboardList'):'')+'</div>'+
 '<div class="stack tight sub"><h3>To check on site</h3><p>'+esc(m.source)+' · '+esc(m.area)+'</p>'+m.assumptions.map(a=>'<p>'+esc(a)+'</p>').join('')+'</div>'+btn('help','Keys, gestures and licenses','','ghost')
}
let panelOf='';
function panel(){
 dirty=false;const folded=main.className==='focus';
 write(el('paneltabs'),'<div class="tablist" data-rove="tabs">'+[['items','Devices'],['build','Layout'],['output','Output']].map(([k,l])=>btn('tab',l,'',k===tab?'on':'','data-v="'+k+'" aria-pressed="'+(k===tab)+'"')).join('')+'</div>'+btn('fold','',folded?'PanelLeftOpen':'PanelLeftClose','icon','aria-label="'+(folded?'Show the panel':'Hide the panel')+'" aria-expanded="'+!folded+'"'));
 const box=el('panel'),now=tab+(picked()?selection.list+selection.i:''),keep=now===panelOf?box.scrollTop:0;panelOf=now;
 write(box,'<div class="stack">'+(tab==='items'?listPanel():tab==='build'?buildPanel():outputPanel())+'</div>',()=>box.querySelector('[data-rove="list"] [tabindex="0"]'));
 box.scrollTop=keep;el('discard')&&(el('discard').hidden=true);
}
function toolbar(){
 write(el('toolstrip'),tools.map(([k,l,i,key])=>btn('tool',l,i,k===tool?'on':'','data-v="'+k+'" aria-pressed="'+(k===tool)+'" aria-keyshortcuts="'+key+'" title="'+l+' ('+key+')"')).join(''));
 const types='list="types" autocomplete="off"',label=(t,x)=>'<label><span>'+t+'</span>'+x+'</label>';
 write(el('shelf'),tool==='move'?btn('end','Cancel move','X'):['pin','row'].includes(tool)?'<input aria-label="What it is" id="dev" '+types+' value="'+esc(device)+'" maxlength="80">'+(tool==='row'?label('How many','<input type="number" inputmode="numeric" id="count" min="2" max="500" value="'+count+'">'):'')+btn('end','Finish','Check'):
 tool==='wall'?btn('closewall','Close outline','VectorSquare','',chain.length<3?'disabled':'')+btn('end','Finish','Check'):
 tool==='object'?sel('shape',MapScene.kinds.map(k=>[k,cap(k)]),shape,'aria-label="Shape"')+btn('end','Finish','Check'):'',()=>view);
 view.style.cursor=tool==='pan'?'grab':tool==='select'?'':'crosshair';view.classList.toggle('turns',tool==='select'&&!camera.plan);
 document.querySelectorAll('[data-a="undo"]').forEach(b=>b.disabled=!undo.length&&!(tool==='wall'&&chain.length));
 document.querySelectorAll('[data-a="redo"]').forEach(b=>b.disabled=!redo.length);
 for(const [k,on] of [['cam2',camera.plan],['cam3',!camera.plan]]){el(k).classList.toggle('on',on);el(k).setAttribute('aria-pressed',on)}
 rove($('.segment'));hints()
}
function hints(){
 const spot=cursor?fmt(cursor.x)+', '+fmt(cursor.y)+' ft · ':'';
 const words=cursor?{move:'Return puts '+(relocating?named(relocating).toLowerCase():'it')+' here',wall:first?'Return sets the next corner'+(chain.length>2?', C closes the outline':''):'Return sets the first corner',pin:'Return sets a device',row:first?'Return ends the row here':'Return starts the row here',object:first?'Return sets the opposite corner':'Return sets one corner'}:
 {move:'Tap the new spot for '+(relocating?named(relocating).toLowerCase():'it'),wall:first?'Tap the next corner':'Tap the first corner',pin:'Tap where the device goes',row:first?'Tap where the row ends':'Tap where the row starts',object:first?'Tap the opposite corner':'Tap one corner of the shape'};
 const text=words[tool]?spot+words[tool]:'';
 if(el('heads').textContent!==text)el('heads').innerHTML=text?'<span>'+esc(text)+'</span>':'';
 const p=picked(),left=p?named(selection)+' · '+fmt(p.x)+', '+fmt(p.y)+' ft':fmt(m.width)+' × '+fmt(m.depth)+' ft';
 el('status').innerHTML='<span>'+left+'</span><span>'+(camera.plan?'Drag to move':'Drag to turn')+' · pinch or wheel to zoom</span>';
}
function refresh(){
 write(el('site'),'<span>'+esc(m.title)+'</span>'+icon('Pencil'));view.setAttribute('aria-label','Map of '+m.title+', '+m.area+'. '+many(m.pins.length,'device')+', '+many(m.objects.length,'shape')+'.');
 el('meta').innerHTML='<span>'+esc(m.area)+'</span><b class="tag '+(m.verified?'ok':'')+'">'+(m.demo?'Example':m.verified?'Checked':'Draft')+'</b>';
 const palette=[...MapScene.signals(m)],of=k=>m.pins.reduce((n,p)=>n+(p.type===k&&(!group||p.group===group)),0);
 el('legend').innerHTML=palette.slice(0,4).map(([k,c])=>'<span><i class="dot" style="--dot:'+c+'"></i>'+esc(k.slice(0,22))+' · '+of(k)+'</span>').join('')+(palette.length>4?'<span>+ '+(palette.length-4)+' more</span>':'');
 toolbar();panel();draw()
}

/* ───── The picture ─────
   The model is drawn only on demand. A separate, pointer-transparent layer
   animates at rest, with the same projection and a single clock across views. */
const atmosphere=MapAtmosphere(()=>draw());
let motionOff=reduce.matches;
function motionControls(){
 const label=motionOff?'Play map motion':'Pause map motion';
 for(const button of document.querySelectorAll('[data-a=mapMotion]')){
  button.title=label;button.setAttribute('aria-label',label);button.classList.toggle('paused',motionOff);
  button.innerHTML=motionOff?icon('Play'):'<svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><path d="M8 5v14M16 5v14" stroke-width="3"/></svg>';
 }
}
function motion(off){
 motionOff=off;atmosphere.pause(off);motionControls();
 if(off){reveal=0;showStart=-2000;camera.settle()}
 if(!atmosphere.active||el('presenter').hidden)draw();
}
reduce.addEventListener('change',e=>motion(e.matches));
let onScreen=true;
const visibleMap=()=>atmosphere.sleep(document.hidden||modal.open||!onScreen);
if(typeof IntersectionObserver!=='undefined')new IntersectionObserver(([entry])=>{
 onScreen=entry.isIntersecting;visibleMap();
}).observe(document.body);
document.addEventListener('visibilitychange',visibleMap);
new MutationObserver(visibleMap).observe(modal,{attributes:true,attributeFilter:['open']});
atmosphere.pause(motionOff);motionControls();visibleMap();
let raf=0,last=0,stageW=0,stageH=0,pr=1,marks=[],reveal=0,calmAt=0,stale=true,fine=false,shine=1;
/** What the renderer remembers of the site from one frame to the next. */
const picture={};
const camera=Camera({lens:v=>MapScene.lens(m,stageW||1,stageH||1,v),stage:()=>[stageW||1,stageH||1],still:()=>motionOff});
/** Looks after the hands and the camera with the next picture. draw() also asks for a new picture when neither has moved. */
const wake=()=>{if(!raf)raf=requestAnimationFrame(frame)},draw=()=>{stale=true;wake()};
const lens=()=>MapScene.lens(m,stageW,stageH,camera.view());
/** Fewer pixels while things move, just as few as this device needs to keep up. What a picture costs is measured to the end of
    its painting. A device that paints beside the page only shows it by late frames, so those count too. */
const pace={part:1,cost:0,n:0,easy:0,late:0,seen:0,tried:0,
 ratio(best){return Math.min(best,Math.max(.8,Math.min(best,2)*this.part))},
 /** load: how much of the site was painted for this picture. 1 is all that is on the stage, 0 a picture that was only moved. */
 painted(ms,load){
  if(!this.moving||(!load&&ms<12))return;
  if(load)ms/=Math.max(1,load);
  this.cost=this.n++?this.cost*.5+ms*.5:ms;if(this.n<2)return;
  if(this.cost>12&&this.part>.3){this.part=Math.max(.3,this.part*Math.max(.45,Math.sqrt(8.5/this.cost)));this.n=this.easy=this.late=this.seen=0}
  // Whatever slowed the device down is over.
  else if(this.cost>5.5)this.easy=0;
  else if(++this.easy>45&&this.part<1&&this.tried>=0){this.part=Math.min(1,this.part*1.25);this.n=this.easy=0}
 },
 shown(ms){
  if(ms>250||this.tried<0||this.cost>9)return;
  this.late+=ms;if(++this.seen<10)return;
  const now=this.late/this.seen;this.late=this.seen=0;
  // A screen with 30 pictures a second, as an iPhone has to save power, gets no faster with fewer pixels.
  if(this.tried&&now>this.tried*.92){this.part=Math.min(1,this.part/.7);this.tried=-1;return}
  if(now>24&&this.part>.4){this.tried=now;this.part*=.7}else this.tried=0;
 }};
const paintDone=new MessageChannel();let from=0;paintDone.port1.onmessage=e=>pace.painted(performance.now()-from,e.data);
function frame(t){
 raf=0;from=performance.now();
 if(!el('presenter').hidden){paintShow(t);return}
 if(!stageW||!stageH)return;
 const ms=last&&t-last<200?t-last:16,touched=gestures.apply(),moving=camera.step(Math.min(ms,48))||touched;
 last=t;
 if(moving){if(calmAt>t)pace.shown(ms);calmAt=t+120}
 const rough=calmAt>t||gestures.held||!!reveal;pace.moving=rough;
 // Nothing new to show, except once more in full detail when everything has come to rest.
 if(!moving&&!stale&&!reveal){if(rough){wake();return}if(fine)return}
 stale=false;fine=!rough;
 // Hundreds of lights are the most work of all. A device that can hardly keep up does without them while things move.
 shine=limit(shine+(rough&&pace.part<.8?-ms/100:ms/200),0,1);
 const best=Math.min(devicePixelRatio||1,3,Math.sqrt(6e6/(stageW*stageH))),want=rough?pace.ratio(best):best;
 const w=Math.max(1,Math.round(stageW*want)),h=Math.max(1,Math.round(stageH*want));pr=w/stageW;
 if(view.width!==w||view.height!==h){view.width=w;view.height=h}
 // On whole pixels, so that a picture which only moves is as sharp as a new one.
 const v=camera.view(),opt={...v,panX:Math.round(v.panX*pr),panY:Math.round(v.panY*pr),live:true,spatial:true,unit:pr,lod:rough&&pr<1.2?9:5,moving:rough,group,reference,alpha:refOpacity,
  keep:carried&&selection.list==='objects'?null:picture,stretch:rough&&pace.part<1?.09:0,shine};
 if(selection)opt[selection.list==='objects'?'object':'pin']=selection.i;
 if(reveal){if(reveal<0)reveal=t;opt.reveal=(t-reveal)/740;if(opt.reveal>=1){reveal=0;delete opt.reveal}}
 const cam=MapScene.draw(view,m,opt);marks=cam.marks;
 if(first||cursor)overlay(view.getContext('2d'),cam);
 if(rough||tool!=='select')atmosphere.reset();
 else atmosphere.mount(el('lights'),m,cam,pr,stageW,stageH,selection);
 paintDone.port2.postMessage(cam.load);
 if(reveal||!camera.resting||rough)wake();else if(shine<1)draw();
}
/** What is being drawn right now: from where, to where, how long, and the cross that the arrow keys move. */
function overlay(q,cam){
 const to=cursor||hover,at=p=>cam.point(p.x,p.y);
 q.save();q.lineWidth=2*pr;q.lineCap='round';q.strokeStyle='#69dbff';q.fillStyle='#93eaff';
 const dot=(p,r=4.5)=>{q.beginPath();q.arc(...at(p),r*pr,0,Math.PI*2);q.fill()};
 if(first){
  dot(first);
  if(tool==='wall'&&chain.length>2){q.globalAlpha=.55;dot(chain[0],6);q.globalAlpha=1}
  if(to){
   q.setLineDash([5*pr,4*pr]);q.beginPath();q.moveTo(...at(first));
   if(tool==='object'){q.lineTo(...at({x:to.x,y:first.y}));q.lineTo(...at(to));q.lineTo(...at({x:first.x,y:to.y}));q.closePath()}else q.lineTo(...at(to));
   q.stroke();q.setLineDash([]);
   if(tool==='row')for(let i=1,n=Math.min(count,500);i<n;i++)dot({x:first.x+(to.x-first.x)*i/(n-1),y:first.y+(to.y-first.y)*i/(n-1)},3.4);
   const w=Math.abs(to.x-first.x),d=Math.abs(to.y-first.y),text=tool==='object'?fmt(w)+' × '+fmt(d)+' ft':fmt(Math.hypot(w,d))+' ft';
   if(w+d>.1){
    const [x,y]=at({x:(to.x+first.x)/2,y:(to.y+first.y)/2});q.font='bold '+13*pr+'px Inter, sans-serif';q.textAlign='center';q.textBaseline='middle';
    const wide=q.measureText(text).width/2+7*pr;q.fillStyle='#0b131ce0';q.fillRect(x-wide,y-24*pr,2*wide,20*pr);q.fillStyle='#c9f3ff';q.fillText(text,x,y-14*pr);
   }
  }
 }
 if(cursor){
  const [x,y]=at(cursor),r=15*pr;q.lineWidth=1.6*pr;q.strokeStyle='#ffffff';
  q.beginPath();for(const [a,b] of [[1,0],[-1,0],[0,1],[0,-1]]){q.moveTo(x+a*r*.35,y+b*r*.35);q.lineTo(x+a*r,y+b*r)}q.stroke();
  q.strokeStyle='#69dbff';q.beginPath();q.arc(x,y,r*.62,0,Math.PI*2);q.stroke();
 }
 q.restore();
}
/** Keys can be faster than the first picture, so the stage is also measured when a map opens. Until it has a size, nothing may depend on it. */
function measure(){const r=view.getBoundingClientRect();if(r.width>0&&r.height>0){stageW=r.width;stageH=r.height}return stageW>0&&stageH>0}
/** So many pixels on the screen, in feet on the site. */
const feet=px=>stageW>0&&stageH>0?px/lens().sc:0;
new ResizeObserver(()=>{
 if(!measure())return;const g=el('ground'),k=Math.min(devicePixelRatio||1,2);g.width=Math.round(stageW*k);g.height=Math.round(stageH*k);MapScene.backdrop(g,true);
 // In the same moment, or the old picture would show stretched for one frame.
 cancelAnimationFrame(raf);raf=0;stale=true;frame(performance.now());
}).observe(view);
document.fonts?.ready.then(draw);

/* ───── Hands on the map ───── */
function pointAt(p,lock=false){
 const a=lens().floor(p.x,p.y);if(!Number.isFinite(a.x)||!Number.isFinite(a.y))return null;
 if(!lock&&(a.x<-.25||a.y<-.25||a.x>m.width+.25||a.y>m.depth+.25))return null;
 return {x:round(limit(a.x,0,m.width)),y:round(limit(a.y,0,m.depth))}
}
/** A corner almost straight across or below from the last or the first one is meant to be exactly so. */
function straight(p){
 if(tool!=='wall'||!first||!p)return p;
 const near=feet(9);p={...p};
 for(const a of [first,chain[0]]){if(!a)continue;if(Math.abs(p.x-a.x)<near)p.x=a.x;if(Math.abs(p.y-a.y)<near)p.y=a.y}
 return p;
}
/** What is under a finger or the pointer. A finger needs more room. */
function find(p){
 const glass=p.type!=='mouse';let near=Infinity,found=null;
 for(const k of marks){const d=Math.hypot(k.x/pr-p.x,k.y/pr-p.y);if(d<Math.max(k.r/pr+4,glass?22:13)&&d<near){near=d;found={list:'pins',i:k.i}}}
 if(found||!camera.plan)return found||atmosphere.pick(p);
 const L=lens(),{x,y}=L.floor(p.x,p.y),pad=(glass?7:3)/L.sc;let score=Infinity;
 m.objects.forEach((o,i)=>{const a=o.angle*Math.PI/180,dx=x-o.x,dy=y-o.y,rx=Math.abs(dx*Math.cos(a)+dy*Math.sin(a)),ry=Math.abs(dy*Math.cos(a)-dx*Math.sin(a));
  if(rx<o.w/2+pad&&ry<o.d/2+pad&&o.w*o.d<score){found={list:'objects',i};score=o.w*o.d}});
 return found
}
let carried=null,prevTap=null;
const gestures=Gestures(view,camera,{
 wake,hit:p=>tool==='select'?find(p):null,hand:()=>tool==='pan',
 // A paused camera applies wheel zoom immediately, without a spring step to request a repaint.
 press(){if(motionOff)draw();if(dirty)try{editSave()}catch(err){alertMsg(err);return false}return true},
 hover(p){
  if(!p){atmosphere.point(null);if(hover){hover=null;draw()}view.classList.remove('over');return}
  if(tool==='select'){const found=find(p);atmosphere.point(found);view.classList.toggle('over',!!found);return}
  if(cursor){cursor=null;hints()}
  if(first){hover=straight(pointAt(p,true));draw()}
 },
 tap(p,found){
  cursor=null;
  try{
   if(tool==='pan')return;
   if(tool==='select'){if(found)setPick(found.list,found.i);else if(selection)setPick(null);return}
   const t=performance.now(),twice=prevTap&&t-prevTap.t<350&&Math.hypot(p.x-prevTap.x,p.y-prevTap.y)<9;prevTap={...p,t};
   if(twice&&tool==='wall'){take('select');return}
   place(straight(pointAt(p)))
  }catch(err){alertMsg(err)}
 },
 /** The mouse carries what it grabs. A finger only what was tapped before, so moving the plan never moves a device by accident. */
 lift(found,p){
  const mine=selection&&selection.list===found.list&&selection.i===found.i;
  if(tool!=='select'||(found.list==='objects'&&!camera.plan)||(p.type!=='mouse'&&!mine))return false;
  const item={...m[found.list][found.i]};
  carried={before:m,item,from:{x:item.x,y:item.y},grip:pointAt(p,true),selection};
  m={...m,verified:false,[found.list]:m[found.list].map((x,i)=>i===found.i?item:x)};selection=found;return true
 },
 carry(p){
  const {item,from,grip}=carried,at=pointAt(p,true);if(!at)return;
  item.x=round(limit(from.x+at.x-grip.x,0,m.width));item.y=round(limit(from.y+at.y-grip.y,0,m.depth));
  if(selection.list==='objects')try{fit(item,m)}catch{}
  hints();
 },
 drop(){
  const {before,item,from}=carried;carried=null;
  if(item.x===from.x&&item.y===from.y){m=before;refresh();return}
  const next=m;m=before;commit(next);tab='items';sync();refresh();
  if(selection.list==='pins'&&item.where)toast('Point moved. Check the words for its place.');
 },
 revert(){if(!carried)return;m=carried.before;selection=carried.selection;carried=null;refresh()}
});

function take(t,byKeys=false){
 relocating=first=hover=cursor=null;chain=[];if(t!=='select')selection=null;tool=t;group='';
 if(['object','wall','row','pin','move'].includes(t)){if(!camera.plan)camera.look(true);if(media.matches)main.className='focus'}
 if(t==='object'||t==='wall')tab='build';if(t==='pin'||t==='row')tab='items';
 if(byKeys&&['object','wall','row','pin'].includes(t))cursor=middleOfStage();
 refresh();view.focus({preventScroll:true});
}
function addRow(p1,p2,n){
 const pins=line(m,p1,p2,n,device||'Monitor','',group);
 if(check({...m,pins:m.pins.concat(pins)}).some(v=>v.includes('shares')))throw Error('There is a device in that spot already. Choose one next to it.');
 commit({...m,verified:false,pins:[...m.pins,...pins]});first=hover=null;sync();refresh();
 say(n===1?'Device '+pretty(m.pins.length)+' set at '+fmt(p1.x)+', '+fmt(p1.y)+' feet':n+' devices set');
}
function edge(p1,p2){
 const dx=p2.x-p1.x,dy=p2.y-p1.y,len=Math.hypot(dx,dy);if(len<.08)throw Error('Choose a corner farther away.');
 if(m.objects.length>=300)throw Error('This map is full. Use a second map for more.');
 const thick=Math.max(.06,Math.min(m.width,m.depth)*.012),o={id:id(),kind:'wall',label:'',x:(p1.x+p2.x)/2,y:(p1.y+p2.y)/2,w:len,d:thick,angle:Math.atan2(dy,dx)*180/Math.PI};
 try{fit(o,m)}catch{o.w-=thick*2;fit(o,m)}
 commit({...m,verified:false,objects:[...m.objects,o]})
}
function place(p){
 if(!p)return toast('Choose a spot inside the site.');
 if(tool==='move'&&relocating){
  const to=relocating,{list,i}=to,item=m[list][i];if(!item){take('select');return}
  const moved={...item,...p};if(list==='objects')fit(moved,m);
  const next=having(list,i,moved);if(list==='pins'){const err=check(next);if(err.length)throw Error(err[0])}
  commit(next);take('select');sync();setPick(list,i);say(named(to)+' moved to '+fmt(moved.x)+', '+fmt(moved.y)+' feet');toast(named(to)+' moved.'+(item.where?' Check the words for its place.':''));return
 }
 if(tool==='pin'||tool==='row'){device=val('dev')||'Monitor';if(tool==='row'){count=num('count');if(!Number.isInteger(count)||count<2||count>500-m.pins.length)throw Error('Enter how many, at least two.')}
  if(tool==='pin')return addRow(p,p,1);
 }
 if(!first){first=p;if(tool==='wall')chain=[p];toolbar();draw();say('Starts at '+fmt(p.x)+', '+fmt(p.y)+' feet');return}
 if(tool==='row')return addRow(first,p,count);
 if(tool==='wall'){
  if(chain.length>2&&Math.hypot(p.x-chain[0].x,p.y-chain[0].y)<Math.max(feet(12),.01))return finishWall();
  edge(first,p);first=p;chain.push(p);hover=null;sync();refresh();say('Corner '+chain.length+' at '+fmt(p.x)+', '+fmt(p.y)+' feet');return
 }
 if(tool==='object'){
  if(m.objects.length>=300)throw Error('This map is full. Use a second map for more.');
  const w=round(Math.abs(p.x-first.x)),d=round(Math.abs(p.y-first.y));
  if(Math.min(w,d)<.06)throw Error('Choose the opposite corner, farther away.');
  commit({...m,verified:false,objects:[...m.objects,{id:id(),kind:shape,x:round((first.x+p.x)/2),y:round((first.y+p.y)/2),w,d,angle:0,label:shape==='room'?'Room':''}]});
  first=hover=null;sync();refresh();say(cap(shape)+' of '+fmt(w)+' by '+fmt(d)+' feet added')
 }
}
function finishWall(){if(chain.length<3)throw Error('Set at least three corners first.');edge(first,chain[0]);sync();take('select');say('Outline closed')}

/* ───── Without a pointer ─────
   Arrow keys move a cross over the site, and Return does there what a tap would do. */
const middleOfStage=()=>{const p=lens().floor(stageW/2,stageH/2),at=(v,most)=>Math.round(limit(Number.isFinite(v)?v:most/2,0,most));return {x:at(p.x,m.width),y:at(p.y,m.depth)}};
/** Moves the picture when something would be hidden behind the edge of the stage. */
function intoView(p){
 if(!(stageW>0&&stageH>0))return;
 const [x,y]=lens().point(p.x,p.y),pad=54,dx=x<pad?pad-x:x>stageW-pad?stageW-pad-x:0,dy=y<pad?pad-y:y>stageH-pad?stageH-pad-y:0;
 if(dx||dy)camera.nudge(0,0,dx/stageW,dy/stageH);
}
function arrow(e){
 const dx=(e.key==='ArrowRight')-(e.key==='ArrowLeft'),dy=(e.key==='ArrowDown')-(e.key==='ArrowUp');
 if(['wall','pin','row','object','move'].includes(tool)){
  const by=e.shiftKey?5:1;cursor??=first?{...first}:middleOfStage();
  // On whole feet, whatever the cross started from.
  const go=(v,d)=>d?limit(d>0?Math.floor(v/by+1e-6)*by+by:Math.ceil(v/by-1e-6)*by-by,0,Infinity):v;
  cursor={x:round(Math.min(go(cursor.x,dx),m.width)),y:round(Math.min(go(cursor.y,dy),m.depth))};hover=null;intoView(cursor);hints();draw();return;
 }
 const p=picked();
 if(p){
  const k=e.shiftKey?1:.1,n={...p,x:round(limit(p.x+dx*k,0,m.width)),y:round(limit(p.y+dy*k,0,m.depth))};
  if(n.kind)fit(n,m);
  // One step back undoes a whole walk with the arrow keys.
  const next=having(selection.list,selection.i,n);if(e.timeStamp-walked<900&&undo.length&&walkedRev===rev){m=next;rev++}else commit(next);
  walked=e.timeStamp;walkedRev=rev;sync();intoView(n);panelSoon();draw();return;
 }
 if(camera.plan||e.shiftKey)camera.nudge(0,0,-dx*.09,-dy*.09);else camera.nudge(dx*7,dy*5);
 draw();
}
let walked=0,walkedRev=-1,soon=0;
/** The fields follow when the arrow keys rest. */
function panelSoon(){hints();clearTimeout(soon);soon=setTimeout(()=>{refresh();const p=picked();if(p)say(fmt(p.x)+' by '+fmt(p.y)+' feet')},180)}
function next(by,list){
 const all=m[list],free=i=>list==='objects'||!group||all[i].group===group;if(!all.some((_,i)=>free(i)))return toast(list==='pins'?'There are no devices yet.':'There are no shapes yet.');
 let i=selection?.list===list?selection.i:by>0?-1:all.length;do i=(i+by+all.length)%all.length;while(!free(i));
 setPick(list,i,true);
}
/** Leaves the innermost thing first: a line that was begun, the tool, then the selection. */
function escape(){
 if(first&&tool!=='wall'){first=hover=null;refresh();return}
 if(tool!=='select'){const back=relocating;take('select');if(media.matches)main.className='';if(back)setPick(back.list,back.i);else panel();return}
 if(selection){
  const {list,i}=selection;selection=null;tab=list==='pins'?'items':'build';refresh();
  // Back to where it was picked: to its line in the list, or to the map.
  const row=fromList&&el('panel').querySelector('[data-v="'+i+'"][data-a^="pick"]');(row||view).focus({preventScroll:!row});return
 }
 view.focus({preventScroll:true});
}
/** Keys that do something wherever the focus is, except in a field. */
const LETTERS={e:'textEdit',n:'new',d:'done',p:'present',f:'fit','2':'plan','3':'3d','?':'help',l:'list',v:'take:select',a:'take:pin',r:'take:row',w:'take:wall',s:'take:object',h:'take:pan',c:'closewall'};
document.addEventListener('keydown',e=>{
 if(e.isComposing)return;
 const cmd=e.metaKey||e.ctrlKey,own=e.composedPath().some(t=>t?.tagName==='DIALOG'&&t!==modal);if(own)return;
 if(busy){if(e.key==='Escape'&&asking){e.preventDefault();stopAsking()}return}
 if(modal.open){
  if(cmd&&e.key==='Enter'){const go=modal.querySelector('[data-go]:not(:disabled)');if(go){e.preventDefault();dispatch(go.dataset.a,go.dataset.v)}}
  else if(e.key==='ArrowDown'&&e.target.id==='find'){const r=[...modal.querySelectorAll('.pick:not([hidden]) input')];(r.find(x=>x.checked)||r[0])?.focus();e.preventDefault()}
  else if(rovingKey(e))e.preventDefault();
  return
 }
 if(!el('presenter').hidden){
  const to=({ArrowRight:1,' ':1,Enter:1,ArrowLeft:3,r:0,R:0})[e.key];if(e.target.tagName==='BUTTON'&&(e.key===' '||e.key==='Enter'))return;
  if(e.key==='Escape'){e.preventDefault();stopShow()}else if(to!==undefined&&!cmd&&!e.altKey){e.preventDefault();present(showIndex+to)}
  return
 }
 const typing=e.target.closest?.('input,textarea,select,[contenteditable]');
 if(typing){
  if(e.key==='Enter'&&(cmd||e.target.tagName==='INPUT')&&e.target.closest('#panel')&&picked()){e.preventDefault();if(dirty)attempt(editSave)}
  else if(e.target.id==='command'&&cmd&&e.key==='Enter'){e.preventDefault();dispatch('locate')}
  // Leaving a field keeps what was typed. Discard is a button, and undo works too.
  else if(e.key==='Escape'){e.preventDefault();attempt(()=>{if(dirty)editSave();view.focus({preventScroll:true})})}
  else if(e.key==='Enter'&&e.target.closest('#shelf')){e.preventDefault();view.focus({preventScroll:true})}
  return
 }
 if(cmd&&!e.altKey&&(e.key==='z'||e.key==='Z'||(!MAC&&e.key==='y'))){e.preventDefault();dispatch(e.shiftKey||e.key==='y'?'redo':'undo');return}
 if(cmd||e.altKey)return;
 if(rovingKey(e)){e.preventDefault();return}
 const onButton=!!e.target.closest?.('button,a,summary');
 if(e.key.startsWith('Arrow')){e.preventDefault();attempt(()=>arrow(e));return}
 if((e.key==='Enter'||e.key===' ')&&!onButton){
  e.preventDefault();if(e.repeat)return;
  if(tool!=='select'&&tool!=='pan')attempt(()=>{cursor??=middleOfStage();place({...cursor});draw()});
  else if(selection){const f=el('panel').querySelector(selection.list==='pins'?'#where':'#label');f?.focus();f?.select?.()}
  return
 }
 if(e.key==='Escape'){e.preventDefault();escape();return}
 if(e.key==='+'||e.key==='='||e.key==='-'){e.preventDefault();const at=cursor||picked(),[x,y]=at?lens().point(at.x,at.y):[stageW/2,stageH/2];camera.zoom(e.key==='-'?1/1.3:1.3,x,y,true);draw();return}
 if(e.key==='PageDown'||e.key==='PageUp'){e.preventDefault();next(e.key==='PageDown'?1:-1,e.shiftKey?'objects':'pins');return}
 if(e.key==='Backspace'||e.key==='Delete'){e.preventDefault();if(tool==='wall'&&chain.length)step(true);else if(selection)remove();return}
 const what=LETTERS[e.key.length===1?e.key.toLowerCase():e.key];if(!what||e.repeat)return;
 if(what==='closewall'&&tool!=='wall')return;
 e.preventDefault();if(what.startsWith('take:'))attempt(()=>{if(dirty)editSave();take(what.slice(5),true)});else dispatch(what);
});
const attempt=f=>{try{f()}catch(e){alertMsg(e)}};

/* ───── A new map ───── */
/** again: back after a request that failed, with everything still filled in. */
function newDialog(pid='',again=false){
 if(inside&&editing)throw Error('Close this map first, then add another one from the proposal.');
 if(!again){draftTitle=proposals.find(t=>t.id===pid)?.title||'';brief=''}
 fromProposal=pid;
 const keys=t=>'<small class="deskHint">'+t+'</small>';
 show('New map',field('siteName','Site name',draftTitle,'maxlength="120" placeholder="Business or property"')+
 '<div class="stack case tight"><h3>Describe the site</h3>'+
 '<textarea id="brief" rows="4" maxlength="6000" aria-label="Describe the site" placeholder="A 60 × 40 ft clinic, entrance on the left, front desk and two monitors along the back wall.">'+esc(brief)+'</textarea>'+
 '<div class="thumbs" id="thumbs"></div><div class="row">'+btn('photo','Room photos','ImagePlus')+btn('capture','Take photo','Scan','camera')+'</div>'+
 (ai?'<p>'+esc(aiName)+' gets these words and photos and nothing else. Its drawing is an estimate to check on site.</p><div class="row fill">'+btn('draftLocal','Quick sketch','WandSparkles')+btn('draftAI','Draw with '+aiName,'WandSparkles','primary','data-go')+'</div>'+keys(GO+' asks '+esc(aiName)+'. A quick sketch is a typical layout made on this device.'):
 '<p>A quick sketch is a typical layout, made on this device from a few words. '+(home?'For free descriptions and photos, connect an AI.':'To have an AI draw from your own words or photos, connect it in the app’s Settings.')+'</p>'+btn('draftLocal','Quick sketch','WandSparkles','primary','data-go')+keys(GO+' makes the sketch.'))+
 '<div id="traceAction" hidden>'+btn('trace','Trace the first photo by hand','Scan','full')+'</div></div>'+
 '<div class="list">'+act('blank','Blank site','Draw the walls yourself, by hand or with the keyboard.','VectorSquare')+act('traceNew','Trace a plan','Put an image or a PDF page under your drawing.','FileImage')+'</div>');
 thumbs();if(matchMedia('(any-pointer:fine)').matches)el('brief').focus({preventScroll:true});
}
function upload(accept,fn,multiple=false,capture=false){
 const file=el('upload');file.value='';file.accept=accept;file.multiple=multiple;if(capture)file.setAttribute('capture','environment');else file.removeAttribute('capture');
 file.onchange=async()=>{if(file.files.length)try{await fn([...file.files])}catch(e){alertMsg(e)}};file.click()
}
function thumbs(){
 if(!el('thumbs'))return;
 write(el('thumbs'),photos.map((p,i)=>'<div class="thumb"><img alt="Room photo '+(i+1)+'" src="'+p+'">'+btn('rmPhoto','','X','icon','data-v="'+i+'" aria-label="Remove photo '+(i+1)+'"')+'</div>').join(''),()=>modal.querySelector('[data-a="photo"]'));
 el('traceAction').hidden=!photos.length;const local=modal.querySelector('[data-a="draftLocal"]');local.disabled=!!photos.length;local.title=photos.length?'A quick sketch can’t use photos':'';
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
       base.source='Traced plan';base.assumptions=['Confirm the size of the whole traced page, with its margins. Only what is drawn is printed.'];
       active=fromProposal;editing='';newDrawing(base,img,true)
     }else{reference=img;camera.look(true,true);tab='build';hide(view);refresh()}
     toast('Trace the walls. The plan below is only a guide and is not saved.')
   };
   if(first.pages===1)return start(1);
   uploadJob=start;show('Which page?',numField('pagen','Page, 1 to '+first.pages,1,1,first.pages)+btn('readPage','Use this page','Check','primary','data-go'))
 })
}

/* ───── The connected AI ─────
   An answer is looked at before it changes anything. A request that fails, runs out of time or is stopped leaves the map as it
   was, and nothing on this device ever answers in its place. */
let asking=null;
async function online(input,title){
 if(!ai)throw Error('No AI is connected. Connect one in the app’s Settings.');
 show(title,'<div class="working"></div><p>This can take a minute or two. Your map stays as it is until you use the answer.</p><div class="row between"><small id="clock">0:00</small>'+btn('stop','Stop','X','','data-first')+'</div>',{lock:true});
 const from=Date.now(),clock=setInterval(()=>{const s=Math.round((Date.now()-from)/1000);if(el('clock'))el('clock').textContent=Math.floor(s/60)+':'+pretty(s%60)},1000);
 busy=true;const call=asking={};
 try{return await (home?home.ask(input,new Promise((_,no)=>call.no=no)):Frame.generate(input))}
 finally{clearInterval(clock);busy=false;asking=null}
}
function stopAsking(){if(home)asking?.no(new Stopped('Stopped. Your map is unchanged.'));else Frame.stop()}
/** Back to where the request came from, with the words still there. */
function failed(e,again){again();if(e instanceof Stopped)toast(e.message);else throw e}

async function create(ask){
 brief=val('brief');const pictures=photos.slice();draftTitle=val('siteName');let obj;
 if(!brief&&!pictures.length)throw Error(ask?'Describe the site or add a photo first.':'Describe the site in a few words first.');
 if(ask){
  try{obj=(await online({mode:'draft',text:brief,images:pictures},aiName+' is drawing the site')).map}catch(e){return failed(e,()=>{photos=pictures;newDialog(fromProposal,true)})}
  obj={...obj,source:aiName+(pictures.length?' · photo':' · text')};
 }else{
  if(pictures.length)throw Error('A quick sketch can’t use photos. Trace the photo, or remove it.');
  const lines=brief.split(/[;\r\n]+/).map(s=>s.trim()).filter(Boolean);
  // One keyboard submission can specify a blank site followed by exact commands.
  if(/^blank\b/i.test(lines[0])&&lines.length>1){obj=MapCommands.run(normalize(Planner.draft(lines.shift())),lines.join('\n'));obj.area='Floor plan'}
  else obj=Planner.draft(brief);
  obj.source='Quick sketch';
 }
 const ready=normalize(obj);active=fromProposal;editing='';newDrawing(ready);
 if(ready.assumptions.length)toast(ask?aiName+' drew an estimate. What to check is listed under Output.':'Sketch made. What to check is listed under Output.')
}
let proposed=null;
async function locate(ask){
 const text=val('command');if(!text)throw Error('Describe how many devices and where they go.');
 if(/\b(?:move|relocate|delete|remove|rotate|resize|rename|label|shift|reposition|outline|draw|build|split|change)\b|\d\s*,\s*\d/i.test(text)){
  revisionDraft=text;draftText='';revMode=ask&&ai?'ai':'exact';editByText();return previewEdit();
 }
 const version=rev;let pins;
 if(ask&&ai){
  const map={width:m.width,depth:m.depth,objects:m.objects.map(({kind,x,y,w,d,angle,label})=>({kind,x,y,w,d,angle,label})),pins:m.pins.map(({type,x,y,group})=>({type,x,y,group}))};
  try{pins=(await online({mode:'place',text,images:[],map},aiName+' is finding the spots')).pins}catch(e){return failed(e,()=>hide(el('command')))}
 }else pins=Planner.place(m,text);
 if(rev!==version)throw Error('The map has changed. Try again.');
 if(!pins?.length)throw Error('Try “four monitors along the left wall”, or choose Device and set each one yourself.');
 proposed=normalize({...m,pins:m.pins.concat(pins)});
 const issues=check(proposed);if(issues.length){if(modal.open)hide(el('command'));throw Error(issues[0])}
 show('Check '+many(pins.length,'new device'),'<canvas id="proposed" class="preview" width="1200" height="660" aria-label="The map with the new devices"></canvas><p>'+esc([...new Set(pins.map(p=>p.type))].join(' · '))+' · '+esc(text.slice(0,220))+'</p><div class="row fill">'+btn('cancel','Not now')+btn('acceptPins','Add to map','Check','primary','data-go data-first')+'</div>');
 MapScene.draw(el('proposed'),proposed,{plan:true})
}

/* ───── PDF of this map alone ───── */
const fname=x=>x.replace(/[^\p{L}\d]+/gu,'-').replace(/^-|-$/g,'').slice(0,75)||'Map';
/** On a phone the share sheet saves, prints or sends the file. Elsewhere it is downloaded. */
async function download(blob,name){
 const file=new File([blob],name,{type:blob.type});
 if(matchMedia('(pointer:coarse)').matches&&navigator.canShare?.({files:[file]}))try{await navigator.share({files:[file]});return}catch(e){if(e?.name==='AbortError')return}
 const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),120000);
}
let readyFile=null;
/** Loads a large part of the editor when it is needed. The standalone form already has it. */
const part=window.loadPart=(file,name)=>window[name]?Promise.resolve():new Promise((ok,no)=>{
 const s=document.createElement('script');s.src=file;s.onload=()=>ok();s.onerror=()=>{s.remove();no(Error('This part of the editor is not on this device yet. Go online once and try again.'))};document.head.append(s)
});
async function makePdf(maps,field,proposal,label){
 for(const map of maps){const issues=check(map);if(issues.length)throw Error(map.area+' · '+issues[0])}
 wait(label);
 try{
  await part('pdf.js','MapPDF');await new Promise(r=>setTimeout(r,35));
  const base=proposal?.original?await home.file(proposal.id):undefined;
  if(proposal?.original&&!base)throw Error('The original proposal PDF is unavailable here. Import the original again.');
  const bytes=await MapPDF.create({maps,base,field,proposalTitle:proposal?.title||maps[0].title,render:MapScene.render});
  const name=fname(proposal?.title||maps[0].title)+'-'+(field?'Internal-Field-Guide':base?'Proposal-with-Maps':'Placement-Plan')+'.pdf';
  readyFile={bytes,name};return name
 }catch(e){hide();throw e}finally{busy=false}
}
async function exportPDF(field=false,p=null){
 if(field&&p)throw Error('A field guide cannot be added to a customer PDF.');
 const name=await makePdf(p?p.maps:[m],field,p,'Making the pages…');
 show('PDF ready','<p>'+esc(name)+'</p>'+btn('download','Save the PDF','FileDown','primary','data-go data-first')+
 (field?'<p>Internal use only. It includes the private notes.</p>':'<p>Private notes, service groups and photos are not in it.</p>'))
}

/* ───── Done ───── */
let destination='';
const when=t=>{const d=new Date(t),days=Math.floor((new Date().setHours(0,0,0,0)-new Date(t).setHours(0,0,0,0))/864e5);return days<=0?'today':days===1?'yesterday':d.toLocaleDateString('en-US',{month:'short',day:'numeric',...(d.getFullYear()===new Date().getFullYear()?{}:{year:'numeric'})})};
function done(pid=''){
 const errors=check(m);if(errors.length)throw Error(errors[0]);
 destination=[pid,active,proposals[0]?.id].find(x=>x&&proposals.some(p=>p.id===x))||'';
 const recent=[...proposals].sort((a,b)=>b.updated-a.updated)[0]?.id,order=[...proposals].sort((a,b)=>(b.id===active)-(a.id===active)||b.updated-a.updated);
 const row=p=>'<label class="pick" data-find="'+esc(p.title.toLowerCase())+'"><input type="radio" name="destination" value="'+esc(p.id)+'" '+(p.id===destination?'checked':'')+'><span><strong>'+esc(p.title)+'</strong><small>'+[p.id===active?'Current':p.id===recent?'Most recent':'',p.demo?'example':'changed '+when(p.updated),p.maps.length?many(p.maps.length,'map'):'no maps yet'].filter(Boolean).join(' · ')+'</small></span></label>';
 const flags=m.verified?'':m.assumptions.slice(0,4).map(t=>'<li>'+esc(t)+'</li>').join('');
 show('Attach the map','<p><b>'+esc(m.title)+' · '+esc(m.area)+'</b><br>'+many(m.pins.length,'device')+' · '+many(m.objects.length,'shape')+'</p>'+
 (order.length?'<fieldset><legend>Which proposal does it belong to?</legend>'+(order.length>6?'<input id="find" type="search" placeholder="Find one of '+order.length+' proposals" aria-label="Find a proposal" autocomplete="off">':'')+'<div class="picks" id="destination">'+order.map(row).join('')+'<p id="none" hidden>No open proposal has that name.</p></div></fieldset><p id="destnote" class="note" role="status"></p>':
 '<p class="note">There is no open proposal to attach it to. '+(home?'':'Your drawing stays on this device. Start or reopen a proposal, then open a map from it.')+'</p>')+
 (home?btn('importAttach','Choose a proposal PDF','FilePlus2'):'')+
 '<label class="safety"><input type="checkbox" id="verified" '+(m.verified?'checked':'')+'><span>I checked the sizes, the positions and the names.<small>Without this the pages say that it is a conceptual layout.</small></span></label>'+(flags?'<ul class="flags">'+flags+'</ul>':'')+
 (order.length?btn('attach','','Check','primary','data-go'):'')+btn('pdf','Save the map as a PDF only','Download','ghost'));
 if(destination)destinationNote();modal.querySelector('.pick input:checked')?.focus({preventScroll:true});
}
/** One sentence that says what will happen, and a button that names the proposal. */
function destinationNote(){
 const p=proposals.find(i=>i.id===destination);if(!p)return;
 const same=!!editing&&p.id===active,old=same&&p.maps.find(x=>x.id===editing),others=p.maps.length;
 el('destnote').innerHTML=same?'<b>Replaces</b> the map you opened, “'+esc(old?.area||m.area)+'”.'+(others>1?' The other '+many(others-1,'map')+' of this proposal stay'+(others===2?'s':'')+' as '+(others===2?'it is':'they are')+'.':''):
 '<b>Adds</b> a '+(editing?'copy of this map':'new map')+' to '+esc(p.title)+'.'+(others?' Its '+many(others,'map')+' '+(others===1?'stays as it is':'stay as they are')+'.':'')+(editing?' The map you opened stays as it was.':'');
 const b=$('[data-a="attach"]');b.innerHTML=icon('Check')+'<span>'+esc(p.original?'Attach and build proposal PDF':(same?'Update the map in ':'Attach to ')+p.title)+'</span>';
}
function findProposal(){
 const words=val('find').toLowerCase().split(/\s+/).filter(Boolean);let n=0;
 for(const r of modal.querySelectorAll('.pick')){const on=words.every(w=>r.dataset.find.includes(w));r.hidden=!on;n+=on}
 el('none').hidden=!!n;
}
async function attach(){
 const p=proposals.find(t=>t.id===destination);if(!p)throw Error('Choose a proposal.');
 const map=normalize({...m,verified:el('verified').checked}),matchId=active===p.id?editing:'';
 if(home)return home.attach(p,map,matchId);
 map.id=matchId||id();
 const b=$('[data-a="attach"]'),label=b.innerHTML;b.textContent='Saving…';b.disabled=true;keepNow();busy=true;
 try{await Frame.attach({proposalId:p.id,expectedRevision:p.revision,map})}
 catch(e){throw Error(e.message.replace(/([^.!?])$/,'$1.')+' '+(kept?'Your drawing is kept on this device. Try again, choose another proposal, or close the map and open it again to go on from here.':'Your drawing is still open here. Try again or choose another proposal.'))}
 finally{busy=false;b.disabled=false;b.innerHTML=label}
 // Only now is the copy on this device no longer needed.
 clearTimeout(keeping);Keep.drop(active,editing);base=null;hide();Frame.close();
}

/* ───── Leaving, and coming back to an unfinished drawing ───── */
function leave(){
 if(dirty)editSave();
 if(!inside||!opening||!unsaved())return Frame.close();
 keepNow();
 show('Close this map?','<p>This drawing is not in a proposal yet.'+(kept?' You can close it and go on later: it stays on this device and is offered when you open this map again.':'')+'</p><div class="stack tight">'+btn('cancel','Go on drawing','Pencil','primary','data-first')+(kept?btn('leaveKept','Close and keep it for later','Check'):'')+btn('leaveLost','Discard the drawing','Trash2','danger')+'</div>');
}
let found=null;
function offer(d){
 found=d;const saved=!d.stray&&editing?proposals.find(p=>p.id===active)?.maps.find(x=>x.id===editing):null,moved=saved&&Keep.print(normalize(saved))!==d.base;
 const at=new Date(d.at),time=(when(d.at)==='today'?'today':when(d.at)==='yesterday'?'yesterday':'on '+when(d.at))+' at '+at.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
 show('Go on with your drawing?','<p>You left <b>'+esc(d.map.title)+' · '+esc(d.map.area)+'</b> '+time+' before it was attached: '+many(d.map.pins.length,'device')+', '+many(d.map.objects.length,'shape')+'.</p>'+
 (d.stray?'<p>It was made for a proposal that is not open any more.</p>':'')+(moved?'<p class="warn">The map in the proposal was changed after that. If you go on and attach yours, it replaces that one.</p>':'')+
 '<canvas id="left" class="preview" width="1000" height="520" aria-label="The drawing you left"></canvas>'+
 '<div class="stack tight">'+btn('goOn','Go on with it','Pencil','primary','data-go data-first')+btn('forget',saved?'Discard it and open the saved map':'Discard it and start new','Trash2','danger')+'</div>',{lock:true});
 MapScene.draw(el('left'),d.map,{plan:true});
}
function goOn(){
 const d=found;found=null;hide(view);
 openMap(d.map,{pid:active,mid:editing,save:false});keepNow();if(d.stray)Keep.dropKey(d.key);keepSoon();
}
const ask=e=>{if(inside&&opening&&base!==null&&unsaved()){e.preventDefault();e.returnValue=''}};
window.addEventListener('beforeunload',ask);
window.addEventListener('pagehide',keepNow);
document.addEventListener('visibilitychange',()=>{if(document.hidden)keepNow()});
// Another window on the same proposal may have attached or discarded its own drawing, and this one's copy with it.
window.addEventListener('storage',e=>{if(e.key===Keep.key(active,editing)&&!e.newValue)keepSoon()});

/* ───── Present ───── */
let showIndex=0,showStart=0;
const sequence=['hero','plan','reverse','routes'];
function present(index=0){
 atmosphere.reset();
 const host=el('presenter');if(host.hidden)opener=mark(document.activeElement);showIndex=index%4;host.hidden=false;main.inert=true;$('header').inert=true;camera.settle();
 const mode=sequence[showIndex],count=m.pins.length;
 const noun=new Set(m.pins.map(t=>t.type)).size===1&&count?m.pins[0].type.toLowerCase():'placement';
 const headline=(count===0?'Site layout':(count<11?['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten'][count]:count)+' '+noun+(count===1||noun.endsWith('s')?'':'s'))+'.';
 const title=[headline,'Placement plan.','Another angle.','Service routes.'][showIndex];
 const txt=mode==='routes'?[...new Set(m.pins.map(p=>p.group||'All'))].map(k=>(k==='All'?'All services':'Group '+k)+' · '+m.pins.filter(p=>(p.group||'All')===k).length).join('   /   '):m.scope||m.title;
 write(host,'<canvas id="movieGround"></canvas><canvas id="movie" role="img" aria-label="'+esc(title+' '+m.area)+'"></canvas><canvas id="movieLights" aria-hidden="true"></canvas><div class="showbar"><h3>Proposal Studio</h3><div class="row">'+btn('mapMotion','','','icon')+btn('full','','Fullscreen','icon','aria-label="Full screen"')+btn('stop','','X','icon','aria-label="End the presentation"')+'</div></div><div id="sceneCopy"><div class="smallcap">'+esc(m.area.slice(0,47))+'</div><h1>'+esc(title.slice(0,49))+'</h1><p>'+esc(txt.length>142?txt.slice(0,138)+'…':txt)+'</p><hr></div><div class="showbar"><small>'+esc(m.title.slice(0,36))+' · '+(m.demo?'Fictional example':m.verified?'Checked':'Conceptual layout')+'</small><div class="row">'+btn('replay','','RotateCcw','icon','aria-label="Play this view again"')+btn('next',showIndex===3?'Overview':'Next view')+'</div></div>');
 if(!host.contains(document.activeElement))host.querySelector('[data-a="next"]').focus({preventScroll:true});
 motionControls();
 const movie=el('movie'),probe=(e,lock)=>{
  const p=atmosphere.pick({x:e.offsetX,y:e.offsetY,type:e.pointerType||'mouse'});
  atmosphere.point(p,lock);movie.style.cursor=p?'pointer':'';
 };
 movie.addEventListener('pointermove',e=>probe(e,false));
 movie.addEventListener('pointerleave',()=>atmosphere.point(null));
 movie.addEventListener('pointerup',e=>probe(e,true));
 showStart=performance.now();draw()
}
function paintShow(t){
 const c=el('movie');if(!c)return;
 const rect=c.getBoundingClientRect(),r=Math.min(2,devicePixelRatio||1,Math.sqrt(2600000/(rect.width*rect.height)))*atmosphere.sharpness(m),k=motionOff?1:limit((t-showStart)/1250,0,1),v=sequence[showIndex];
 const w=Math.round(rect.width*r),h=Math.round(rect.height*r);if(!w||!h)return;
 if(c.width!==w||c.height!==h){c.width=w;c.height=h;const g=el('movieGround');g.width=w;g.height=h;MapScene.backdrop(g,true)}
 const cam={angle:m.angle+(v==='reverse'?154:0)-3*(1-k)**3,pitch:v==='reverse'?56:m.pitch,plan:v==='plan'||v==='routes',theater:v==='hero',reveal:k<1?k:null,zoom:1-(1-k)**3*.045};
 const render=pose=>MapScene.draw(c,m,{...pose,live:true,spatial:true,orbit:!cam.plan,moving:k<1,unit:r,lod:m.objects.length>90?5:0});
 if(k<1){render(cam);draw()}
 else atmosphere.mount(el('movieLights'),m,null,r,rect.width,rect.height,null,{view:cam,render});
}
function stopShow(){atmosphere.reset();el('presenter').hidden=true;main.inert=false;$('header').inert=false;if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});const back=opener&&document.querySelector(opener);opener=null;(shown(back)?back:view).focus({preventScroll:true});draw()}

/* ───── Changes in words ─────
   Every change is shown first and undone in one step. */
let revisionDraft='',revMode='',revisionTarget=null;
const examples=['move device 1 right 2 ft','move devices 1 to 5 down 2 ft','add bait station at 10,14','wall from 3,4 to 40,4','add room Office at 20,18 size 16x10','row of 5 monitors from 5,2 to 40,2','outline 1,1 38,1 38,20 22,20 22,29 1,29','remove device 2'];
function editByText(){
 revMode=ai?revMode||'ai':'exact';
 const free=revMode==='ai',landmark=m.objects.find(o=>o.label&&o.kind==='door');
 const hints=free?['Move point 3 beside the closest door. Keep the other points where they are.','Split the back office into two rooms with a door between them.','Add two monitors beside the receiving entrance.']:m.pins.length&&landmark?['Move device 1 beside the '+landmark.label,...examples]:examples;
 show('Type changes',
 (ai?'<div class="tabs" data-rove="tabs">'+btn('editMode',aiName,'',free?'on':'','data-v="ai" aria-pressed="'+free+'"')+btn('editMode','Typed commands','',free?'':'on','data-v="exact" aria-pressed="'+!free+'"')+'</div>':'')+
 '<label>'+(free?'Describe the change in your own words':'Commands, one on each line')+'<textarea id="directions" maxlength="6000" rows="4" spellcheck="'+free+'" data-first placeholder="'+esc(hints[0])+'">'+esc(revisionDraft)+'</textarea></label>'+
 '<div class="row between"><small class="deskHint">'+GO+'</small>'+btn('previewEdit',free?'Ask '+aiName:'Show the change','Scan','primary','data-go')+'</div>'+
 '<p>'+(free?esc(aiName)+' gets the drawing, the names on it and your words. Private notes stay here. You see the change before it is made.':'Feet from the top left corner, across and then down. Shapes are placed by their middle. Commands run on this device.'+(ai||home?'':' To describe a change in your own words, connect an AI in the app’s Settings.'))+'</p>'+
 '<canvas id="beforeEdit" class="preview" width="1200" height="600" aria-label="The plan now"></canvas>'+
 '<div class="smallcap">Examples</div><div class="hintlist">'+hints.map(t=>btn('useExample',t,'','','data-v="'+esc(t)+'"')).join('')+'</div>'+
 '<details><summary>Numbers of devices and shapes</summary><div class="ids">'+[...m.pins.map((p,i)=>'Device '+(i+1)+' · '+p.type+' · '+fmt(p.x)+', '+fmt(p.y)),...m.objects.map((o,i)=>'Shape '+(i+1)+' · '+(o.label||o.kind)+' · '+fmt(o.x)+', '+fmt(o.y))].map(t=>'<p>'+esc(t)+'</p>').join('')+'</div></details>');
 MapScene.draw(el('beforeEdit'),m,{plan:true});el('directions').setSelectionRange(revisionDraft.length,revisionDraft.length);
}
function revisedMap(result){
 const used=new Set(),pins=result.pins.map(p=>{
   if(!Number.isInteger(p.originalIndex)||p.originalIndex<0||p.originalIndex>m.pins.length||p.originalIndex&&used.has(p.originalIndex))throw Error('The answer mixed up the device numbers. Nothing was changed. Try again.');
   const old=m.pins[p.originalIndex-1];if(!old)return {...p,id:id(),note:''};
   used.add(p.originalIndex);
   const moved=old.x!==p.x||old.y!==p.y;
   return {...p,id:old.id,note:old.note,where:p.where||(!moved?old.where:'')};
 });
 const objects=result.objects.map((o,i)=>({...o,id:m.objects[i]?.id||id()}));
 return {...m,width:result.width,depth:result.depth,objects,pins,source:aiName+' · change',assumptions:[...new Set(['Check the changed positions and names on site.',...result.assumptions,...m.assumptions])]};
}
async function previewEdit(){
 if(el('directions'))revisionDraft=val('directions');
 if(!revisionDraft)throw Error('Enter a change first.');
 const free=ai&&revMode==='ai',version=rev;let candidate;
 if(free){
   const map={width:m.width,depth:m.depth,objects:m.objects.map(({kind,x,y,w,d,angle,label})=>({kind,x,y,w,d,angle,label})),pins:m.pins.map(({type,x,y,group})=>({type,x,y,group}))};
   try{candidate=revisedMap((await online({mode:'revise',text:revisionDraft,images:[],map},aiName+' is working on the change')).map)}catch(e){return failed(e,editByText)}
 }else candidate=MapCommands.run(m,revisionDraft);
 try{
  if(version!==rev)throw Error('The map has changed in the meantime. Show the change again.');
  const draft=normalize({...candidate,verified:false}),problems=check(draft);if(problems.length)throw Error(problems[0]);
  const after=new Set(draft.pins.map(t=>t.id)),before=new Map(m.pins.map(t=>[t.id,t]));
  const dropped=m.pins.filter(p=>!after.has(p.id)).length,added=draft.pins.filter(p=>!before.has(p.id)).length;
  const moved=draft.pins.filter(p=>{const t=before.get(p.id);return t&&(p.x!==t.x||p.y!==t.y)}).length,shapes=draft.objects.length-m.objects.length;
  const what=[added&&many(added,'device')+' added',moved&&many(moved,'device')+' moved',dropped&&many(dropped,'device')+' removed',shapes&&many(Math.abs(shapes),'shape')+(shapes>0?' added':' removed')].filter(Boolean).join(' · ')||'No device moves';
  revisionTarget={draft,version};
  show('Check the change','<p><b>'+esc(what)+'</b><br>'+many(draft.pins.length,'device')+' · '+many(draft.objects.length,'shape')+' · '+fmt(draft.width)+' × '+fmt(draft.depth)+' ft</p><canvas id="afterEdit" class="preview" width="1200" height="660" aria-label="The plan with the change"></canvas>'+
   (dropped?'<p class="warn">'+(dropped===1?'The removed device takes its private note along':'The removed devices take their private notes along')+'. Undo brings both back.</p>':'')+
   (free?draft.assumptions.slice(0,5).map(t=>'<p>'+esc(t)+'</p>').join(''):'')+(moved?'<p>Check the words for the places of moved devices.</p>':'')+
   '<div class="row between">'+btn('adjustEdit','Change the words','Pencil')+btn('applyEdit','Make the change','Check','primary','data-go data-first')+'</div><small class="deskHint">'+GO+' makes the change.</small>');
  MapScene.draw(el('afterEdit'),draft,{plan:true});
 }catch(error){if(!el('directions'))editByText();throw error}
}
function applyEdit(){
 if(!revisionTarget||revisionTarget.version!==rev)throw Error('The map has changed in the meantime. Show the change again.');
 const {draft}=revisionTarget;revisionTarget=null;revisionDraft='';
 const resized=m.width!==draft.width||m.depth!==draft.depth;
 tool='select';selection=null;first=cursor=null;chain=[];tab='items';main.className='';hide();apply(draft);
 if(resized)camera.look(camera.plan,true);
 toast('Changed. Undo takes the whole change back.');
}

/* ───── Keys and licenses ───── */
function help(){
 const k=t=>/^[A-Z][a-z]+ ?[a-z]*$/.test(t)&&t!=='Esc'?'<span>'+t+'</span>':t.split(' ').map(x=>x==='or'||x==='and'?' '+x+' ':'<kbd>'+esc(x)+'</kbd>').join(''),part=(title,rows)=>'<section><h3>'+title+'</h3><dl>'+rows.map(([a,b])=>'<div><dt>'+k(a)+'</dt><dd>'+b+'</dd></div>').join('')+'</dl></section>';
 const c=MAC?'⌘':'Ctrl',arrows='← ↑ ↓ →';
 const hands=part('On glass',[['One finger','Turns 3D, moves the plan'],['Two fingers','Move, pinch and turn'],['Tap','Picks a device, then drag it']])+part('Mouse and trackpad',[['Drag','Turns or moves, or carries a device'],['Two fingers','Move the site'],['Pinch','Zooms at the pointer, a wheel too']]),glass=matchMedia('(pointer:coarse)').matches;
 show('Keys and gestures','<div class="keys">'+(glass?hands:'')+part('Draw',[['W','Walls'],['A','A device'],['R','A row of devices'],['S','A shape'],[arrows,'Move the cross 1 ft, 5 ft with Shift'],['↵','Set a corner or a device there'],['C','Close the outline'],['⌫','Take back the last corner'],['Esc','Finish']])+
 part('Change',[['PgDn or PgUp','Next or last device, shapes with Shift'],['L','Go to the list, then type a number'],[arrows,'Move it 0.1 ft, 1 ft with Shift'],['↵','Edit its words'],['⌫','Delete it'],[c+' Z','Undo'],[MAC?'⇧ ⌘ Z':'Ctrl Y','Do it again']])+
 part('Look',[['2 or 3','Plan or 3D'],[arrows,'Turn, or move the plan'],['+ or -','Zoom'],['F','Show the whole site'],['P','Present']])+
 part('In words',[['E','Type changes'],[c+' ↵','Show the change, then make it'],['N','New map'],['D','Done']])+(glass?'':hands)+'</div>'+btn('notices','Fonts, icons and PDF tools in this editor','','ghost'));
}
const notices=()=>show('What this editor is made with','<pre class="notices" tabindex="0">'+esc(el('notices').content.textContent)+'</pre>'+btn('help','Back to the keys','ArrowLeft'));

/* ───── What every control does ───── */
async function action(a,v){
 if(a==='stop'&&asking)return stopAsking();
 if(a==='mapMotion')return motion(!motionOff);
 if(busy)return;
 if(dirty&&!['editSave','delete','discard','exit','leaveKept','leaveLost','cancel'].includes(a))editSave();
 if(tool==='move'&&['undo','redo','done','tab','manual','present','new','details','textEdit'].includes(a))take('select');
 switch(a){
 case 'textEdit':editByText();break;
 case 'editMode':revisionDraft=val('directions');revMode=v;editByText();break;
 case 'useExample':{const f=el('directions');f.value=f.value.trim()?f.value.trim()+'\n'+v:v;revisionDraft=f.value;f.focus();f.selectionStart=f.selectionEnd=f.value.length;break}
 case 'previewEdit':await previewEdit();break;
 case 'adjustEdit':editByText();break;
 case 'applyEdit':applyEdit();break;
 case 'exit':leave();break;
 case 'leaveKept':base=null;hide();Frame.close();break;
 case 'leaveLost':clearTimeout(keeping);Keep.drop(active,editing);base=null;hide();Frame.close();break;
 case 'goOn':goOn();break;
 case 'forget':Keep.dropKey(found.key);found=null;hide(view);if(!editing)newDialog(active);break;
 case 'new':
   if(inside&&(m.objects.length||m.pins.length))show('Start again?','<p>This drawing is not in a proposal yet. Choose Done first if you want to keep it.</p><div class="stack tight">'+btn('cancel','Go on drawing','Pencil','primary','data-first')+btn('restart','Discard it and start again','Trash2','danger')+'</div>');
   else newDialog(inside?active:'');break;
 case 'restart':newDialog(active);break;
 case 'details':details();break;
 case 'saveDetails':updateDetails();break;
 case 'cancel':hide();break;
 case 'help':help();break;
 case 'notices':notices();break;
 case 'list':if(tool!=='select')take('select');selection=null;if(tab==='output')tab='items';main.className=media.matches?'expanded':'';refresh();(el('panel').querySelector('[data-rove="list"] [tabindex="0"]')||el('panel').querySelector('button')).focus();break;
 case 'blank':{
  draftTitle=val('siteName');brief=val('brief');show('Blank site',field('newTitle','Site',draftTitle,'placeholder="Site name" maxlength="120"')+field('newArea','Area','Floor plan','maxlength="120"')+
   '<div class="grid">'+numField('newWidth','Width in feet',60,8)+numField('newDepth','Depth in feet',40,8)+'</div><p>Draw walls in any direction and leave gaps for openings. Rooms, fixtures and devices go anywhere on the site.</p>'+btn('makeBlank','Draw the walls','Pencil','primary','data-go'));el('newWidth').focus({preventScroll:true});break
 }
 case 'makeBlank':{const base=blank();base.width=num('newWidth');base.depth=num('newDepth');draftTitle=val('newTitle');base.area=val('newArea');active=fromProposal;editing='';newDrawing(base,null,true);break}
 case 'photo':case 'capture':brief=val('brief');upload('image/*',addPhotos,a==='photo',a==='capture');break;
 case 'rmPhoto':photos.splice(+v,1);thumbs();break;
 case 'trace':{
  draftTitle=val('siteName');brief=val('brief');const photo=photos[0];modal.close();
  PhotoTrace.open(photo,{onAccept:obj=>{active=fromProposal;editing='';newDrawing({...obj,source:'Traced photo'},null,true)},onCancel:()=>modal.showModal()});break
 }
 case 'traceplan':choosePlan(false);break;
 case 'traceNew':choosePlan(true);break;
 case 'readPage':await uploadJob(num('pagen'));break;
 case 'draftLocal':case 'draftAI':await create(a==='draftAI');break;
 case 'editSave':editSave();break;
 case 'discard':panel();break;
 case 'relocate':{const to=selection,p=picked();take('move');relocating=to;if(keyed)cursor={x:p.x,y:p.y};selection=to;hints();draw();break}
 case 'dup':duplicate();break;
 case 'delete':remove();break;
 case 'clear':escape();break;
 case 'pickPin':case 'pickObj':setPick(a==='pickPin'?'pins':'objects',+v,'list');break;
 case 'manual':take('pin',keyed);break;
 case 'tool':take(v,keyed);break;
 case 'end':take('select');main.className='';panel();break;
 case 'closewall':finishWall();break;
 case 'group':group=v;selection=null;refresh();break;
 case 'tab':{const same=tab===v&&!selection;tab=v;selection=null;main.className=media.matches&&(main.className!=='expanded'||!same)?'expanded':'';panel();hints();draw();break}
 case 'fold':main.className=main.className==='focus'?'':'focus';panel();break;
 case 'undo':case 'redo':step(a==='undo');break;
 case 'fit':camera.look(camera.plan,true);draw();break;
 case 'in':case 'out':camera.zoom(a==='in'?1.4:1/1.4,stageW/2,stageH/2,true);draw();break;
 case '3d':case 'plan':{const above=a==='plan';if(!above&&tool!=='select'&&tool!=='pan')take('select');camera.look(above);toolbar();draw();break}
 case 'locate':case 'locateLocal':await locate(a==='locate'&&ai);break;
 case 'acceptPins':if(proposed){draftText='';group='';const next=proposed;proposed=null;hide();apply(next)}break;
 case 'camera':{if(camera.plan)throw Error('Choose 3D and turn the site first.');const c=camera.view();apply({...m,angle:round(((c.angle+180)%360+360)%360-180),pitch:round(limit(c.pitch,25,80))});camera.home(m.angle,m.pitch);toast('The PDF and the presentation use this angle now.');break}
 case 'present':present();break;
 case 'stop':stopShow();break;
 case 'replay':present(showIndex);break;
 case 'next':present(showIndex+1);break;
 case 'full':if(document.fullscreenElement)await document.exitFullscreen();else if(el('presenter').requestFullscreen)await el('presenter').requestFullscreen();else toast('This browser has no full screen.');break;
 case 'done':done();break;
 case 'attach':await attach();break;
 case 'pdf':if(el('verified')&&m.verified!==el('verified').checked){m={...m,verified:el('verified').checked};sync();refresh()}await exportPDF(false);break;
 case 'download':await download(new Blob([readyFile.bytes],{type:'application/pdf'}),readyFile.name);break;
 default:await home?.actions[a]?.(v);
 }
}
/** Whether the last control was used from the keyboard. Then the cross is there at once. */
let keyed=false;
function dispatch(a,v){action(a,v).catch(alertMsg)}
document.addEventListener('click',e=>{
 const b=e.target.closest('button[data-a]');if(b&&!b.disabled){keyed=e.detail===0;dispatch(b.dataset.a,b.dataset.v)}
});
document.addEventListener('input',e=>{
 const t=e.target;
 if(t.closest('#panel')&&picked()&&['INPUT','TEXTAREA','SELECT'].includes(t.tagName)){dirty=true;el('discard').hidden=false}
 if(t.id==='directions')revisionDraft=t.value;
 if(t.id==='dev')device=t.value;if(t.id==='count')count=Number(t.value);if(t.id==='shape')shape=t.value;
 if(t.id==='command')draftText=t.value;if(t.id==='opacity'){refOpacity=Number(t.value);draw()}
 if(t.id==='find')findProposal();if(t.id==='brief')brief=t.value;
});
document.addEventListener('change',e=>{if(e.target.name==='destination'){destination=e.target.value;destinationNote()}});
modal.addEventListener('cancel',e=>{e.preventDefault();if(asking)stopAsking();else if(found)goOn();else if(!busy&&!modal.dataset.lock)hide()});
// Nothing but the map itself is zoomed by a pinch, and the page never moves.
document.addEventListener('gesturestart',e=>e.preventDefault());
document.addEventListener('wheel',e=>{if(e.ctrlKey||e.metaKey)e.preventDefault()},{passive:false});

/** Room for the notch and the home bar. Only the page around the frame knows them for sure, and it may have left that room already. */
function edges(){
 try{
  const w=inside?parent:window,d=w.document,p=d.createElement('div'),f=inside?frameElement.getBoundingClientRect():{top:0,left:0,right:innerWidth,bottom:innerHeight};
  p.style.cssText='position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  d.body.append(p);const s=w.getComputedStyle(p),n=k=>parseFloat(s[k])||0,to=document.documentElement.style;
  for(const [k,v] of [['--t',n('paddingTop')-f.top],['--r',n('paddingRight')-(w.innerWidth-f.right)],['--b',n('paddingBottom')-(w.innerHeight-f.bottom)],['--l',n('paddingLeft')-f.left]])to.setProperty(k,Math.max(0,v)+'px');
  p.remove();
 }catch{}
}
edges();window.addEventListener('resize',edges);
/** The part of the window that can be seen. An iPhone lays its keyboard over the page, and only the window around this frame knows how far. */
function room(){
 let above=0,below=0;
 try{
  const v=(inside?parent:window).visualViewport,f=inside?frameElement.getBoundingClientRect():{top:0,bottom:innerHeight};
  if(v&&v.scale<1.02){below=Math.max(0,f.bottom-v.offsetTop-v.height);above=below>60?Math.max(0,v.offsetTop-f.top):0}
 }catch{}
 const s=document.documentElement.style;s.setProperty('--below',(below>60?below:0)+'px');s.setProperty('--above',above+'px');document.body.classList.toggle('keyboard',below>60);
 // iOS also pushes a page up that cannot be scrolled.
 if(scrollX||scrollY)scrollTo(0,0);
 if(below>60)requestAnimationFrame(()=>{const at=document.activeElement;if(at?.matches('input,textarea,select'))at.scrollIntoView({block:'nearest'})});
}
try{const v=(inside?parent:window).visualViewport;v?.addEventListener('resize',room);v?.addEventListener('scroll',room);window.addEventListener('pagehide',()=>{v?.removeEventListener('resize',room);v?.removeEventListener('scroll',room)})}catch{}
document.addEventListener('focusin',()=>setTimeout(room,350));

document.querySelectorAll('[data-i]').forEach(b=>{const label=b.textContent;if(label)b.setAttribute('aria-label',label);b.innerHTML=icon(b.dataset.i)+(label?'<span>'+esc(label)+'</span>':'')});
// What the editor lends to its standalone form. The app's editor is built without that file.
const home=window.Standalone?.({
 get map(){return m},get proposals(){return proposals},set proposals(v){proposals=v},get active(){return active},get editing(){return editing},
 btn,act,esc,show,toast,state,upload,download,done,newDialog,exportPDF,fileName:fname,open:openMap,
 pdf:makePdf,
 attached(list,pid,copy){proposals=list;active=pid;editing=copy.id;m={...m,verified:copy.verified};refresh()},
 connect(name){ai=true;aiName=name;if(!modal.open&&!selection&&tab==='items')panel()}
});
function start(){
 if(home)return home.start();
 // Opened by itself there is no proposal to draw for, only the way back to the app.
 if(!inside){el('alone').hidden=false;$('#alone a').href=location.pathname.replace(/\/map-editor.*/,'/');document.querySelectorAll('header,main').forEach(x=>x.remove());return}
 el('exit').hidden=false;
 const silent=setTimeout(()=>show('The map could not be opened','<p>Close it and open it again from your proposal.</p>'+btn('exit','Close','X','primary'),{lock:true}),9000);
 Frame.ready(d=>{
  clearTimeout(silent);opening=true;ai=d.ai===true;aiName=ai?String(d.aiName||'AI'):'';proposals=d.proposals;active=d.proposalId||'';editing=d.mapId||'';$('.new').hidden=!!editing;
  if(modal.open)hide(view);window.focus();
  attempt(()=>{
   const saved=editing?proposals.find(x=>x.id===active)?.maps.find(v=>v.id===editing):null;
   if(editing&&!saved)throw Error('This map is no longer in the proposal. Close it and open the proposal again.');
   const start=saved||blank();openMap(start,{pid:active,mid:editing,save:false});base=Keep.print(m);keepSoon();
   const left=Keep.find(active,editing,proposals.map(p=>p.id));
   if(left&&Keep.print(left.map)!==base)offer(left);else if(!saved)newDialog(active);
  });
 });
}
start();
})();
