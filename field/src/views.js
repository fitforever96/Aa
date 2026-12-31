/* UI fragments shared by both views. Dynamic labels are escaped, only HTTPS sources can be opened. */
window.V=(()=>{
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const ic=(n,z=17)=>'<svg class="ic" width="'+z+'" height="'+z+'" aria-hidden="true" viewBox="0 0 24 24"><use href="#i'+n+'"/></svg>';
 const radar=(z=23)=>'<svg width="'+z+'" height="'+z+'" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.2" aria-hidden="true"><path d="M27 9A13 13 0 1 1 22 4.45M23 13A8 8 0 1 1 19 8.6M16 16L27 5"/><circle cx="16" cy="16" r="2" fill="currentColor"/><circle cx="8" cy="22" r="1.9" stroke="none" fill="currentColor"/></svg>';
 const btn=(act,label,icon,cls='',data='')=>'<button type="button" data-a="'+act+'" data-v="'+esc(data)+'" class="'+cls+'">'+(icon==='Radar'?radar(19):icon?ic(icon):'')+label+'</button>';
 const ico=(act,title,n,cls='',v='')=>'<button type="button" data-a="'+act+'" data-v="'+esc(v)+'" class="icon '+cls+'" title="'+esc(title)+'" aria-label="'+esc(title)+'">'+ic(n,18)+'</button>';
 const fmt=(d,year=false)=>/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))?new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:year?'numeric':undefined,timeZone:'UTC'}):'Undated';
 function sourceList(list){
  let html='';
  for(const s of list||[]){let url;try{url=new URL(s.url);if(url.protocol!=='https:'||url.username||url.password)continue}catch{continue}
   html+='<a href="'+esc(url.href)+'" target="_blank" rel="noreferrer noopener">'+ic('FileText',17)+'<span><b>'+esc(s.title||url.hostname)+'</b><small>'+esc(url.hostname)+(s.date?' · '+fmt(s.date,true):'')+'</small></span>'+ic('Square',11)+'</a>'
  }
  return '<div class="sources">'+(html||'<p>No public record for this item yet.</p>')+'</div>'
 }
 const catI={construction:'Building2',inspection:'ClipboardCheck',acquisition:'Tag',opening:'House',management:'Repeat',distribution:'Boxes',expansion:'Warehouse',bid:'FileCheck2'};
 const fieldI={building:'Ruler',boundary:'VectorSquare',environment:'Layers',water:'CircleDot',docks:'Warehouse',waste:'Trash2',operations:'Boxes',people:'Waypoints',history:'ClipboardList',locations:'MapPinned'};
 const badge={documented:'On record',unknown:'Verify on site',inferred:'Inferred'};
 const color=n=>n>=85?'hot':n>=70?'warm':'cool';
 function ring(n){
  return '<span class="ring '+color(n)+'"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="21"/><circle class="arc" cx="24" cy="24" r="21" pathLength="100" stroke-dasharray="'+n+' 100"/></svg><b>'+n+'</b></span>'
 }
 return {esc,ic,btn,ico,fmt,sourceList,catI,fieldI,badge,color,ring,radar};
})();
