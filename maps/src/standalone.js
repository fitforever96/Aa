/* The editor by itself: maps and proposals kept in this browser, made-up examples, files in and out.
   The app has its own proposals, so nothing of this is in the app's editor. */
(function(root){
 'use strict';
 const STORE='ps3d.v1';
 root.Standalone=ed=>{
  const {id,normalize,saveProposal}=root.Model,{btn,act,show,toast}=ed;
  const store=(()=>{try{return localStorage}catch{return null}})();
  let all=[],lastSaved=0,warned='',current=null;

  function write(){
   try{
    if(!store)throw Error();
    const old=JSON.parse(store.getItem(STORE)||'null');
    if(old?.stamp&&old.stamp!==lastSaved)throw Error('A newer session is open. Download this map before reloading.');
    const stamp=id();store.setItem(STORE,JSON.stringify({stamp,all,proposals:ed.proposals,current:ed.map.id,active:ed.active,editing:ed.editing}));lastSaved=stamp;
    ed.state('Saved here');return true;
   }catch(e){ed.state('In memory only');if(!warned){warned=e.message.startsWith('A newer')?e.message:'Storage unavailable. Save an editable copy from Maps.';toast(warned)}return false}
  }
  function save(){
   const i=all.findIndex(t=>t.id===ed.map.id),saved=structuredClone(ed.map);saved._time=Date.now();saved._linked=ed.active;saved._editing=ed.editing;
   if(i===-1)all.unshift(saved);else all[i]=saved;
   all.sort((a,b)=>b._time-a._time);return write()
  }
  function library(){
   show('Maps','<div class="row fill">'+btn('new','New map','Plus','primary')+btn('load','Open file','FolderOpen')+'</div>'+btn('json','Save editable copy','Download')+'<p>Editable files include private instructions. Keep them internal.</p>'+
   '<div class="stack tight"><div class="smallcap">On this device</div>'+all.map((v,i)=>act('openLocal',v.title,v.area+' · '+v.pins.length+' points','Map',i)).join('')+'</div>'+
   '<div class="stack tight sub"><div class="smallcap">Fictional examples</div>'+act('example','Mariner Works','Receiving suite · 3 point types','Warehouse','works')+act('example','Velaire Hotel','Lobby bar · 6 floor drains','Building2','hotel')+act('example','Northline Demo Packaging','80 stations · two routes','Warehouse','warehouse')+act('example','Meridian Works','Office suite · 3 devices','Grid2x2','office')+'</div>')
  }

  // Imported proposal PDFs live apart from the drawings. A finished copy is always made from the original, never from the last copy.
  const originals=new Map();
  async function file(key,bytes){
   if(originals.has(key)&&!bytes)return originals.get(key);
   if(bytes)originals.set(key,bytes);
   return new Promise((ok,no)=>{
    if(!root.indexedDB)return no(Error('This browser has no PDF storage.'));
    const req=indexedDB.open('PSMapFiles',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('files');
    req.onerror=()=>no(Error('PDF storage unavailable.'));
    req.onsuccess=()=>{
     const db=req.result,tx=db.transaction('files',bytes?'readwrite':'readonly'),bucket=tx.objectStore('files');
     const op=bytes?bucket.put(bytes,key):bucket.get(key);tx.oncomplete=()=>{db.close();ok(op.result)};tx.onabort=()=>{db.close();no(Error('Could not save that PDF locally.'))}
    }
   })
  }
  function importProposal(attach){
   ed.upload('application/pdf',async([f])=>{
    if(f.size>40*1024*1024)throw Error('Use an unsigned PDF up to 40 MB.');
    const bytes=new Uint8Array(await f.arrayBuffer());
    try{const b=await root.PDFLib.PDFDocument.load(bytes,{updateMetadata:false});if(!b.getPageCount())throw Error()}catch{throw Error('Choose a readable, unlocked proposal PDF.')}
    const p={id:id(),title:f.name.replace(/\.pdf$/i,''),original:true,updated:Date.now(),revision:1,maps:[]};
    try{await file(p.id,bytes)}catch{toast('PDF held for this session only. Download your finished copy.')}
    ed.proposals=[p,...ed.proposals];write();if(attach)ed.done(p.id);else proposalPage(p)
   })
  }
  function listProposals(){
   show('Proposals','<p>Local proposal list · PDF imports stay on this device.</p>'+btn('importProposal','Import proposal PDF','FilePlus2','primary')+
   '<div class="list">'+ed.proposals.map((p,i)=>act('proposal',p.title,(i?'':'Most recent · ')+p.maps.length+' maps'+(p.demo?' · Example':''),'FileText',i)).join('')+'</div>');
  }
  function proposalPage(p){
   current=p;
   show(p.title,'<p>'+(p.demo?'Fictional draft · Export creates a standalone map appendix.':p.original?'Imported PDF · The original stays unchanged.':'Commercial draft')+'</p>'+
   btn('fromDraft','Create placement map','MapPinPlus','primary')+'<div class="list">'+p.maps.map((map,i)=>act('linkedMap',map.area,map.pins.length+' points · '+(map.verified?'Reviewed':'Draft'),'Map',i)).join('')+'</div>'+
   (p.maps.length?btn('bundle',p.original?'Download proposal with maps':'Export map appendix','FileDown'):'')+
   btn('proposals','All proposals','FileStack','ghost'))
  }
  async function attach(p,map,matchId){
   const {draft,copy}=saveProposal(p,map,matchId);let name;
   if(p.original)name=await ed.pdf(draft.maps,false,draft,'Adding views to the proposal…');
   ed.attached([draft,...ed.proposals.filter(t=>t.id!==p.id)],draft.id,copy);
   const saved=save();current=draft;
   show(saved?'Map attached':'Attached for this session','<p>'+ed.esc(draft.title)+' · '+draft.maps.length+' attached '+(draft.maps.length===1?'map':'maps')+'.</p>'+
   (name?btn('download','Download proposal PDF','FileDown','primary'):btn('bundle','Export map appendix','FileDown','primary'))+btn('showDraft','View proposal','FileText')+btn('cancel','Back to map','','ghost'))
  }

  // The included server for one user (server.mjs of the supplied package), when it is running.
  /** stopped rejects when the rep calls the request off. */
  const ask=(input,stopped)=>Promise.race([answer(input),stopped]);
  async function answer(input){
   const r=await fetch('/api/map',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(input)});
   if(!(r.headers.get('content-type')||'').includes('application/json'))throw Error('The map server is unavailable.');
   const value=await r.json();if(!r.ok)throw Error(value.error||'That map could not be drafted.');return value
  }
  function start(){
   let data;try{
    data=JSON.parse(store?.getItem(STORE)||'null');if(data?.all?.length){
     all=data.all;ed.proposals=data.proposals||[];lastSaved=data.stamp;
     ed.open(all.find(o=>o.id===data.current)||all[0],{pid:data.active,mid:data.editing,save:false});ed.state('Saved here')
    }
   }catch{data=null;warned='Could not restore the last draft. Import an editable copy.'}
   if(!data?.all?.length){
    ed.proposals=root.Examples.proposals.map((title,i)=>({title,demo:true,id:id(),updated:Date.now()-i*60000,maps:[],revision:1}));
    ed.open(root.Examples.map('works'))
   }
   if(['127.0.0.1','localhost','[::1]'].includes(location.hostname)||root.PS_MAP_API===true)fetch('/api/status').then(r=>r.json()).then(info=>{if(info.configured===true)ed.connect(info.name||'Claude')}).catch(()=>{});
  }

  const actions={
   library,
   proposals:listProposals,
   proposal:v=>proposalPage(ed.proposals[+v]),
   importProposal:()=>importProposal(false),
   importAttach:()=>importProposal(true),
   fromDraft:()=>ed.newDialog(current.id),
   linkedMap:v=>{const map=current.maps[+v];ed.open(map,{pid:current.id,mid:map.id})},
   showDraft:()=>proposalPage(current),
   bundle:()=>ed.exportPDF(false,current),
   field:()=>ed.exportPDF(true),
   openLocal:v=>{const x=all[+v];ed.open(x,{pid:x._linked,mid:x._editing})},
   example:v=>ed.open(root.Examples.map(v)),
   json:()=>ed.download(new Blob([JSON.stringify(ed.map,null,2)],{type:'application/json'}),ed.fileName(ed.map.title+' '+ed.map.area)+'.json'),
   load:()=>ed.upload('.json,application/json',async([f])=>{if(f.size>5000000)throw Error('Choose a smaller map file.');const x=normalize(JSON.parse(await f.text()));x.id=id();x.verified=false;ed.open(x)})
  };
  return {start,save,attach,ask,file,actions};
 };
})(globalThis);
