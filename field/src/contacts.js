/* People, channels and sizes of a site. The brief, the call plan and the printed page all take them from here. */
window.ContactUI=(()=>{
'use strict';
const {esc,btn,ic,fmt,ico}=V;
const {scopes,pretty,cleanPhone}=Insight;
const title=t=>'<div class="caps">'+esc(t)+'</div>';
function cite(r){
 const s=r.sources[0],url=new URL(s.url);
 return '<a class="cite" href="'+esc(url.href)+'" rel="noreferrer noopener" target="_blank" title="'+esc(s.title)+'">'+(r.origin==='Web research'?'Web · ':'')+esc(url.hostname.replace(/^www\./,''))+(s.date?' · '+esc(fmt(s.date,true)):'')+ic('ArrowUpRight',13)+'</a>';
}
const areaNote=p=>p.conflict?'Sources disagree on floor area. Check both records.':p.primary?p.primary.label:'Floor area unconfirmed';
const hrefOf=c=>c.kind==='phone'?'tel:+1'+cleanPhone(c.value):c.kind==='email'?'mailto:'+c.value:c.value;
const target=c=>c.kind==='website'?' target="_blank" rel="noreferrer noopener"':'';
/** Found on a page, but not in words that confirm it. Shown as text to read, never as something to tap, copy or count as a contact. */
const loose=site=>(Array.isArray(site?.toCheck)?site.toCheck:[]).filter(x=>typeof x?.text==='string'&&x.text.trim()&&x.source&&Insight.sources([x.source]).length).slice(0,8);
function toCheck(site){
 const list=loose(site);if(!list.length)return '';
 return '<div class="toCheck">'+title('Found, not confirmed')+list.map(x=>'<div><p>'+esc(x.text)+'</p><span class="tag inferred">'+V.shape('inferred',14)+'Check the page</span>'+cite({origin:'Web research',sources:Insight.sources([x.source])})+'</div>').join('')+'<small>The pages name these without tying them to this site in so many words. Read the page before you use one.</small></div>';
}
const costLine=cap=>'<small class="cost">'+esc(cap.cost?.brief||'Uses your own '+(cap.ai||'AI')+' account. Only the public address is sent.')+'</small>';
const icons={phone:'Phone',email:'Mail',website:'Globe'};
/** The brief in five answers, in the order a rep needs them on the way to the door. */
function overview(p,{site=null,lead=null,cap={},done=[],open=[]}={}){
 const best=p.contacts.find(c=>c.kind==='phone')||p.contacts.find(c=>c.kind==='email')||p.contacts[0],at=p.contacts.indexOf(best),part=(n,q,html)=>'<section class="answer"><h3><i>'+n+'</i>'+q+'</h3>'+html+'</section>',one=p.people[0];
 const who='<b class="big1">'+esc(p.roles[0]||'Site manager')+'</b>'+(p.roles.length>1?'<p>Otherwise '+p.roles.slice(1).map(esc).join(' or ')+'.</p>':'')+
  (one?'<p>Named in public: <b>'+esc(one.name)+'</b>, '+esc(one.role)+'. '+cite(one)+'</p><small>Confirm that this is still the role, and who approves service.</small>':p.bid?'<p>Use only the channel the notice names.</p>':'<small>No name is confirmed. Ask for the role.</small>')+
  (p.people.length>1?btn('section',(p.people.length-1)+' more '+(p.people.length===2?'name':'names'),'','miniLink','contacts'):'');
 const how=best?'<div class="channelRow"><a class="big1" href="'+esc(hrefOf(best))+'"'+target(best)+'>'+esc(best.kind==='website'?'Contact page':best.value)+'</a>'+ico('copychannel','Copy '+best.label,'Copy','quiet',at)+'</div><p>'+esc(scopes[best.scope]+' · '+best.label)+'. '+cite(best)+'</p>'+(p.contacts.length>1?btn('section',(p.contacts.length-1)+' more '+(p.contacts.length===2?'channel':'channels'),'','miniLink','contacts'):'')
  :'<p>'+(p.bid?'The contact is in the original solicitation.':'No published phone, inbox or page is on record yet.')+'</p>'+(loose(site).length?'<p>'+btn('section','Something was found, but not confirmed','ArrowUpRight','miniLink','contacts')+'</p>':'')+(cap.configured&&!p.bid?'<div class="actions">'+btn('research',esc('Research contacts & size'),'WandSparkles')+'</div>'+costLine(cap):'');
 const row=(kind,name)=>{
  const all=p.areas.filter(a=>a.kind===kind),main=p.primary?.kind===kind;
  return '<span class="'+(all.length?main?'main':'':'none')+'"><span>'+name+'</span><b>'+(all.length?kind===clash?'Check sizes':esc(pretty(all[0])):'Not on record')+'</b></span>';
 },clash=p.conflict?(p.areas.find(a=>!a.planned&&(a.kind==='tenant'||a.kind==='building'))||{}).kind:'';
 const size='<button type="button" class="sizes" data-a="areas" aria-label="Square footage: compare the measurements">'+row('tenant','Space this business uses')+row('building','Building floor area')+row('footprint','Footprint on the ground')+row('parcel','Land')+'</button><small>'+esc(areaNote(p))+'. Four different things, none of them is the area to service.</small>';
 const first=site?.strategy?.length?'<ul class="firstSteps">'+site.strategy.slice(0,3).map(t=>'<li class="'+(done.includes(t.title)?'did':'')+'"><i></i><span><b>'+esc(t.title)+'</b><small>'+esc(t.detail)+'</small></span></li>').join('')+'</ul><div class="actions">'+btn('walk','Open the inspection plan','ListChecks')+'</div>':'';
 const left=open.length?'<ul class="openList">'+open.slice(0,4).map(([,name,text])=>'<li>'+V.shape('unknown')+'<span><b>'+esc(name)+'.</b> '+esc(text)+'</span></li>').join('')+'</ul>'+(open.length>4?'<small>And '+(open.length-4)+' more under All ten records.</small>':''):'<p>All ten records have a source. Check their dates.</p>';
 return '<div class="answers glance">'+part(1,'Who to ask for',who)+part(2,'How to reach them',how)+part(3,'How large it is',size)+(first?part(4,'What to inspect first',first)+part(5,'What still needs checking',left):'')+'</div>';
}
function sizes(p,site){
 return (p.conflict?'<p class="warn">Sources report different floor areas. Verify the current plans before quoting.</p>':'')+
 (!p.primary&&!p.conflict?'<p>'+esc(site.retired?'A demolition record makes the previous building size unreliable. Ask for the plans of the replacement building.':'No confirmed floor area was found. Ask the operator for a current floor plan.')+'</p>':'')+
 p.areas.map(a=>'<div class="sizeRow"><div class="line"><b>'+esc(a.label)+'</b><strong>'+esc(pretty(a))+'</strong></div>'+cite(a)+'</div>').join('')+
 '<p>The footprint measures ground coverage. Parcel area measures land. An ≈ marks an estimate from the mapped outline. Confirm with the operator which space is in use and which part gets service before you estimate anything.</p>';
}
function contact(c,i){
 const direct=c.kind!=='website';
 return '<div class="contactLine"><span class="badgeIc">'+ic(icons[c.kind]||'Globe',17)+'</span><div><small>'+esc(scopes[c.scope]+' · '+c.label)+'</small><a class="contactAction" href="'+esc(hrefOf(c))+'"'+target(c)+'>'+esc(direct?c.value:'Open contact page')+'</a>'+cite(c)+'</div>'+ico('copychannel','Copy '+c.label,'Copy','quiet',i)+'</div>';
}
function people(p){
 return (p.people.length?p.people.map(c=>'<div class="person"><span class="monogram" aria-hidden="true">'+esc(c.name.split(/\s+/).map(w=>w[0]).slice(0,2).join(''))+'</span><div><b>'+esc(c.name)+'</b><span>'+esc(c.role)+' · '+esc(scopes[c.scope])+'</span>'+cite(c)+'</div></div>').join(''):'<p>No named decision maker confirmed. Ask for the role below.</p>')+
 (p.people.length?'<small>Listed in public in this role. Confirm each person’s current role and authority to approve service.</small>':'');
}
function panel(p,site,lead,cap){
 if(p.bid)return '<section class="stack"><h3>Procurement contact</h3><p>Use the contact and question procedure in the original solicitation. Check all amendments before reaching out.</p>'+V.sourceList(lead.sources)+'</section>';
 return '<section class="contactPane stack"><div class="line"><h3>Business contacts</h3>'+btn('copyprofile','Copy brief','Copy','miniLink')+'</div>'+
 (p.directory||site.researched?'<small>'+[p.directory&&'Public directory, reviewed by hand '+fmt(p.directory.checked,true),site.researched&&'Web research '+fmt(site.researched,true)].filter(Boolean).map(esc).join(' · ')+'</small>':'')+
 (p.contacts.length?'<div class="contactGroup">'+p.contacts.map(contact).join('')+'</div>':'<div class="contactGroup"><p>No published phone, shared inbox or contact page matched this record.</p></div>')+toCheck(site)+
 '<div class="peopleGroup">'+title('Possible decision makers')+people(p)+'</div>'+
 '<div class="askBox">'+title('Roles to ask for')+'<b>'+esc(p.roles.join('  ·  '))+'</b><p>Who manages pest prevention for this location, and does someone else approve the agreement?</p></div>'+
 (cap.configured?'<div class="research">'+btn('research',esc('Research contacts & size'),'WandSparkles','stretch')+costLine(cap)+'</div>':(!p.contacts.length?'<small>Connect your AI in Settings to research this address on the web.</small>':''))+
 '<div class="line">'+btn('areas','Square footage','Ruler','miniLink')+(lead&&lead.category!=='facility'?btn('call','Call plan','ClipboardList','sm',lead.id):'')+'</div></section>';
}
function compact(p,id){
 if(p.bid)return '';
 const c=p.contacts.find(c=>c.kind==='phone')||p.contacts[0];
 return '<div class="callCard"><div><b>'+esc(c?c.kind==='website'?'Contact page available':c.value:'No published channel yet')+'</b>'+(c?'<small>'+esc(scopes[c.scope]+' · '+c.label)+'</small>':'')+'<small>'+esc(p.primary?pretty(p.primary)+' · '+p.primary.label:areaNote(p))+'</small></div>'+btn('contacts','Contacts','Waypoints','sm',id)+'</div>';
}
function print(p,refs,site){
 const line=(a,text)=>'<article>'+esc(text)+' '+a.sources.map(x=>refs.get(x.url)?'['+refs.get(x.url)+']':'').join(' ')+'</article>';
 return (p.bid?'<h2>Procurement</h2><p>Use only the solicitation’s official contact procedure.</p>':'<h2>Who to ask for</h2><p>Suggested roles: '+esc(p.roles.join(', '))+'. Confirm current responsibility and purchasing authority.</p>'+
 p.people.map(c=>line(c,'Listed in public: '+c.name+' · '+c.role+' · '+scopes[c.scope]+(c.sources[0].date?' · '+fmt(c.sources[0].date,true):''))).join('')+
 '<h2>How to reach them</h2>'+(p.contacts.map(c=>line(c,scopes[c.scope]+' · '+c.label+' · '+c.value)).join('')||'<p>No published business channel confirmed.</p>')+
 (loose(site).length?'<h3>Found, not confirmed. Check the page first.</h3>'+loose(site).map(x=>'<article>'+esc(x.text)+' ('+esc(new URL(x.source.url).hostname.replace(/^www\./,''))+(x.source.date?', '+esc(fmt(x.source.date,true)):'')+')</article>').join(''):''))+
 '<h2>How large it is</h2>'+(!p.primary?'<p>'+esc(areaNote(p))+'</p>':'')+p.areas.map(a=>line(a,a.label+' · '+pretty(a))).join('')+'<p>Confirm which space is in use. ≈ marks an estimate. Land and footprint are not floor area.</p>';
}
return {overview,sizes,panel,compact,print};
})();
