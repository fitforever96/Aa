/* UI fragments shared by both views. Dynamic labels are escaped, only HTTPS sources can be opened. */
window.V=(()=>{
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const ic=(n,z=17)=>'<svg class="ic" width="'+z+'" height="'+z+'" aria-hidden="true" viewBox="0 0 24 24"><use href="#i'+n+'"/></svg>';
 const radar=(z=23)=>'<svg width="'+z+'" height="'+z+'" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.2" aria-hidden="true"><path d="M27 9A13 13 0 1 1 22 4.45M23 13A8 8 0 1 1 19 8.6M16 16L27 5"/><circle cx="16" cy="16" r="2" fill="currentColor"/><circle cx="8" cy="22" r="1.9" stroke="none" fill="currentColor"/></svg>';
 const btn=(act,label,icon,cls='',data='')=>'<button type="button" data-a="'+act+'" data-v="'+esc(data)+'" class="'+cls+'">'+(icon==='Radar'?radar(19):icon?ic(icon):'')+label+'</button>';
 const ico=(act,title,n,cls='',v='')=>'<button type="button" data-a="'+act+'" data-v="'+esc(v)+'" class="icon '+cls+'" title="'+esc(title)+'" aria-label="'+esc(title)+'">'+ic(n,18)+'</button>';
 // One formatter for all rows. Making a new one for every date takes longer than drawing the row.
 const days=[false,true].map(year=>new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:year?'numeric':undefined,timeZone:'UTC'}));
 const fmt=(d,year=false)=>/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))?days[+!!year].format(new Date(d+'T12:00:00Z')):'Undated';
 /** Captured texts carry the city's parcel numbers with their dot at the end. Said in a sentence it goes. */
 const tidy=text=>String(text??'').replace(/(\bparcel \d{7,9})\.(?= )/gi,'$1');
 function sourceList(list){
  let html='';
  for(const s of list||[]){let url;try{url=new URL(s.url);if(url.protocol!=='https:'||url.username||url.password)continue}catch{continue}
   html+='<a href="'+esc(url.href)+'" target="_blank" rel="noreferrer noopener">'+ic('FileText',17)+'<span><b>'+esc(s.title||url.hostname)+'</b><small>'+esc(url.hostname)+(s.date?' · '+fmt(s.date,true):'')+'</small></span>'+ic('ArrowUpRight',14)+'</a>'
  }
  return '<div class="sources">'+(html||'<p>No public record for this item yet.</p>')+'</div>'
 }
 const catI={construction:'Building2',inspection:'ClipboardCheck',acquisition:'Tag',opening:'House',management:'Repeat',distribution:'Boxes',expansion:'Warehouse',bid:'FileCheck2'};
 const fieldI={building:'Ruler',boundary:'VectorSquare',environment:'Layers',water:'CircleDot',docks:'Warehouse',waste:'Trash2',operations:'Boxes',people:'Waypoints',history:'ClipboardList',locations:'MapPinned'};
 const badge={documented:'On record',unknown:'Verify on site',inferred:'Inferred'};
 // Three states, three shapes: a full circle with a check, a half circle, a circle of dashes. Nobody needs the colour to tell them apart.
 const shapes={documented:'<circle cx="8" cy="8" r="6.4" fill="currentColor"/><path d="m5.2 8.2 2 2 3.8-4.2" fill="none" stroke="#0d1117" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',inferred:'<circle cx="8" cy="8" r="5.9" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 2.1a5.9 5.9 0 0 0 0 11.8z" fill="currentColor"/>',unknown:'<circle cx="8" cy="8" r="5.9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2.6 2.03"/>'};
 const shape=(k,z=16)=>'<svg width="'+z+'" height="'+z+'" viewBox="0 0 16 16" aria-hidden="true">'+(shapes[k]||shapes.unknown)+'</svg>';
 const state=k=>'<span class="tag '+k+'">'+shape(k,14)+badge[k]+'</span>';
 const color=n=>n>=85?'hot':n>=70?'warm':'cool';
 function ring(n){
  return '<span class="ring '+color(n)+'"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="21.5"/><circle class="arc" cx="24" cy="24" r="21.5" pathLength="100" stroke-dasharray="'+n+' 100"/></svg><b>'+n+'</b></span>'
 }
 return {esc,tidy,ic,btn,ico,fmt,sourceList,catI,fieldI,badge,state,shape,color,ring,radar};
})();
