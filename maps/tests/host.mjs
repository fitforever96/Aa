// Import this module in the authenticated commercial proposal host. No persistence on load.
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const validId=v=>typeof v==='string'&&v.trim()!==''&&v.length<=160&&!/[\u0000-\u001f\u007f]/.test(v);
const id=()=>globalThis.crypto.randomUUID();
const kinds=new Set('wall door window room counter bar shelf rack table round chair desk sofa bed plant sink fridge crate column stairs parking tree machine conveyor car building'.split(' '));
const openContainers=new WeakSet();
class ReviewError extends Error {}
function check(ok,msg='Check map labels, dimensions and locations before attaching.'){
  if(!ok)throw new ReviewError(msg);
}
function plain(s,max,required=false){
  check(typeof s==='string'&&s.length<=max&&(!required||s.trim())&&!/[\x00-\x08\x0B\x0C\x0E-\x1F\u202A-\u202E\u2066-\u2069]/.test(s));
  return s;
}
function number(n,min,max){
  check(Number.isFinite(n)&&n>=min&&n<=max);
  return n;
}
function identity(v) {
  if(v.id==null)return {};
  check(validId(v.id));
  return {id:v.id};
}
function pin(p,dims,provider) {
  check(object(p));
  const item={type:plain(p.type,80,true),x:number(p.x,0,dims.width),y:number(p.y,0,dims.depth),group:plain(p.group??'',24)};
  if(provider)return item;
  return {...identity(p),...item,where:plain(p.where??'',512),note:plain(p.note??'',4000)};
}
function plan(v,provider=false) {
  check(object(v)&&Array.isArray(v.pins)&&v.pins.length<=500&&Array.isArray(v.objects)&&v.objects.length<=300);
  const m={width:number(v.width,8,2000),depth:number(v.depth,8,2000)};
  m.objects=Array.from(v.objects,o=>{
    check(object(o)&&kinds.has(o.kind));
    return {...(provider?{}:identity(o)),kind:o.kind,label:plain(o.label??'',120),
      x:number(o.x,0,m.width),y:number(o.y,0,m.depth),w:number(o.w,.01,3000),d:number(o.d,.01,3000),angle:number(o.angle??0,-360000,360000)};
  });
  m.pins=Array.from(v.pins,p=>pin(p,m,provider));
  if(provider)return m;
  const assumptions=v.assumptions??[];
  check(Array.isArray(assumptions)&&assumptions.length<=100);
  const clean={...identity(v),title:plain(v.title??'',240),area:plain(v.area??'',240),...m,
    scope:plain(v.scope??'',10000),verified:v.verified===true,demo:v.demo===true,
    assumptions:Array.from(assumptions,s=>plain(s,1000))};
  for(const k of ['pitch','angle']) if(v[k]!=null)clean[k]=number(v[k],-360000,360000);
  if(typeof v.source==='string'&&v.source.length<=120&&!/^(?:data:|https?:|blob:)/i.test(v.source))clean.source=plain(v.source,120);
  return clean;
}
// listProposals must already be scoped to authorized, writable commercial drafts.
// Also refuse records carrying explicit contradictory metadata.
function writable(p) {
  return object(p)&&!p.readOnly&&!p.locked&&!p.sold&&!p.archived&&!p.residential&&!p.isResidential&&
    p.writable!==false&&p.canEdit!==false&&p.commercial!==false&&
    (p.status==null||String(p.status).toLowerCase()==='draft')&&
    [p.segment,p.kind,p.lineOfBusiness,p.type].every(v=>v==null||String(v).toLowerCase()==='commercial');
}
async function snapshot(list) {
  const records=await list();
  check(Array.isArray(records),'Proposal list is unavailable.');
  const ids=new Set();
  return records.filter(writable).map(p=>{
    const updated=typeof p.updated==='string'?Date.parse(p.updated):p.updated;
    check(validId(p.id)&&!ids.has(p.id)&&Number.isFinite(updated)&&
      (validId(p.revision)||(Number.isSafeInteger(p.revision)&&p.revision>=0)),
      'Check draft IDs, revision values and modification times.');
    ids.add(p.id);
    check(Array.isArray(p.maps??[]));
    const maps=Array.from(p.maps??[],m=>plan(m));
    check(maps.every(m=>validId(m.id))&&new Set(maps.map(m=>m.id)).size===maps.length,'Each saved map needs a unique ID in its proposal.');
    return {id:p.id,title:plain(p.title,320,true),updated,revision:p.revision,maps};
  }).sort((a,b)=>b.updated-a.updated);
}
function forProvider(input) {
  check(object(input)&&['draft','place','revise'].includes(input.mode),'Choose a draft, revision or device request.');
  const {mode,images=[]}=input;
  const text=plain(input.text??'',6000);
  check(Array.isArray(images)&&images.length<=4&&images.every(s=>typeof s==='string'&&s.startsWith('data:image/jpeg;base64,')&&s.length<=4194327),'Choose up to four JPEGs under 3 MiB each.');
  if(mode==='revise')check(text.trim()&&images.length===0,'Describe the changes without photos.');
  return {mode,text,images:images.slice(),...(mode!=='draft'?{map:plan(input.map,true)}:{})};
}
function aiResult(data,input) {
  check(object(data));
  if(input.mode==='revise'){
    const m=plan(data.map,true),seen=new Set(),items=data.map.assumptions;
    check(Array.isArray(items)&&items.length<=30);
    m.assumptions=Array.from(items,s=>plain(s,280,true));
    m.pins=m.pins.map((p,i)=>{
      const {originalIndex:n,where}=data.map.pins[i];
      check(Number.isSafeInteger(n)&&n>=0&&n<=input.map.pins.length&&(!n||!seen.has(n)),'The edit contains an invalid marker reference.');
      if(n)seen.add(n);
      check(['','A','B'].includes(p.group));
      const old=input.map.pins[n-1],same=old&&old.x===p.x&&old.y===p.y;
      return {...p,originalIndex:n,where:same?'':plain(where,240,true)};
    });
    return {map:m};
  }
  if(input.mode==='draft'){
    const m=plan(data.map);
    m.verified=false;
    m.demo=false;
    delete m.id;
    m.pins.forEach(p=>{p.note='';});
    return {map:m};
  }
  check(Array.isArray(data.pins)&&data.pins.length>0&&data.pins.length+input.map.pins.length<=500);
  return {pins:Array.from(data.pins,p=>({...pin(p,input.map,false),note:''}))};
}

export async function openMapEditor({container,src='/maps/index.html',proposalId,mapId,listProposals,save,close,generate}){
  const target=new URL(src,window.location.href);
  const origin=window.location.origin;
  target.searchParams.set('ps','1');
  check(['https:','http:'].includes(target.protocol)&&target.origin===origin&&!target.username&&!target.password,
    'The map editor must be served from the application origin.');
  check(container instanceof HTMLElement&&container.ownerDocument===document&&typeof save==='function'&&typeof listProposals==='function','Check the map container and host callbacks.');
  check(!openContainers.has(container),'A map editor is already open here.');
  openContainers.add(container);
  let proposals;
  try{
    proposals=await snapshot(listProposals);
    const active=proposals.find(p=>p.id===proposalId);
    check(proposalId==null||active,'Open a writable commercial draft.');
    check(mapId==null||active?.maps.some(m=>m.id===mapId),'This map is missing from the selected draft.');
  }catch(error){openContainers.delete(container);throw error;}
  const frame=document.createElement('iframe');
  frame.title='Proposal Studio placement editor';
  frame.referrerPolicy='no-referrer';
  frame.style.cssText='display:block;width:100%;height:100%;border:0;background:#090c11';
  frame.src=target.href;
  let disposed=false,ready=false,saved=false,busy=false;
  const requests=new Set();
  function cleanup(){
    if(disposed)return;
    disposed=true;
    window.removeEventListener('message',receive);
    frame.remove();
    openContainers.delete(container);
  }
  const send=message=>{if(!disposed)frame.contentWindow?.postMessage(message,origin);};
  const ai=typeof generate==='function';
  async function attach(msg) {
    const proposal=proposals.find(p=>p.id===msg.proposalId);
    const conflict='This draft changed or is no longer writable. Reopen the editor before attaching.';
    check(proposal&&proposal.revision===msg.expectedRevision,conflict);
    const map=plan(msg.map);
    const current=(await snapshot(listProposals)).find(p=>p.id===proposal.id);
    check(!disposed&&current&&current.revision===proposal.revision,conflict);
    const editing=proposalId===proposal.id&&mapId!=null;
    if(editing){
      check(current.maps.some(m=>m.id===mapId)&&map.id===mapId,conflict);
    }else if(!map.id||proposals.some(p=>p.maps.some(m=>m.id===map.id))||current.maps.some(m=>m.id===map.id)){
      map.id=id();
    }
    // The store must compare-and-swap atomically. The fresh read alone cannot prevent races.
    const result=await save({proposalId:proposal.id,expectedRevision:proposal.revision,map});
    check(result!==false&&result?.ok!==false,conflict);
    saved=true;
  }
  async function receive(event){
    if(disposed||event.origin!==origin||!event.source||event.source!==frame.contentWindow||!object(event.data))return;
    const msg=event.data;
    if(msg.kind==='ps:ready'){
      if(saved||busy)return;
      ready=true;
      send({kind:'ps:init',proposals,proposalId,mapId,ai});
      return;
    }
    if(!ready)return;
    if(msg.kind==='ps:close'){
      cleanup();
      if(typeof close==='function')close();
      return;
    }
    const saving=msg.kind==='ps:attach';
    const requestId=msg.requestId;
    if((!saving&&msg.kind!=='ps:generate')||!validId(requestId)||requests.has(requestId))return;
    requests.add(requestId);
    const reply={kind:saving?'ps:saved':'ps:result',requestId};
    if(saved||busy){
      send({...reply,error:saved?'Map already attached. Reopen the editor to make more changes.':'Wait for the current request to finish.'});
      return;
    }
    busy=true;
    try{
      if(saving)await attach(msg);
      else{
        check(ai,'Online maps are unavailable in this workspace.');
        const input=forProvider(msg.input);
        reply.result=aiResult(await generate(input),input);
      }
    }catch(error) {
      reply.error=error instanceof ReviewError?error.message:(saving?'Unable to save. Reopen the current draft and try again.':'Map request failed. Check the connection or simplify your request.');
    }finally{busy=false;}
    send(reply);
  }
  window.addEventListener('message',receive);
  try{container.appendChild(frame);}catch(error){cleanup();throw error;}
  return cleanup;
}

export async function appendMaps(base,maps,proposalTitle,field=false){
  check(Array.isArray(maps)&&typeof field==='boolean','Check the map list and PDF audience.');
  if(!maps.length)return base;
  check(typeof globalThis.MapPDF?.create==='function'&&typeof globalThis.MapScene?.render==='function','Load PDF and scene modules in the host before rendering.');
  return globalThis.MapPDF.create({maps,base,proposalTitle,field,render:globalThis.MapScene.render});
}
