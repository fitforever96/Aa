/* Shared presentation for Radar call plans and Autonomous Site Intelligence. */
window.ContactUI=(()=>{
'use strict';
const {esc,btn,ic,fmt,ico}=V;
const {scopes,pretty,cleanPhone}=Insight;
const title=(t)=>'<div class="caps">'+esc(t)+'</div>';
function cite(r){
 const s=r.sources[0],url=new URL(s.url);
 return '<a class="cite" href="'+esc(url.href)+'" rel="noreferrer noopener" target="_blank" title="'+esc(s.title)+'">'+(r.origin==='Web research'?'Web · ':'')+esc(url.hostname.replace(/^www\./,''))+(s.date?' · '+esc(fmt(s.date,true)):'')+ic('ArrowUpRight',13)+'</a>';
}
const areaNote=p=>p.conflict?'Sources disagree on floor area. Check both records.':p.primary?p.primary.label:'Floor area unconfirmed';
function overview(p){
 let c=p.contacts.find(c=>c.kind==='phone')||p.contacts[0];
 const headline=c?c.kind==='website'?'Contact page':c.value:p.roles[0]||'Find a contact';
 return '<div class="glance">'+btn('areas','<span class="metric"><span class="measure">'+(p.primary?esc(pretty(p.primary)):(p.conflict?'Check sizes':'Verify size'))+'</span><small>'+esc(areaNote(p))+'</small></span>'+ic('ChevronRight'),'','metricButton')+
 btn('section','<span class="metric"><span class="channelName">'+esc(headline)+'</span><small>'+esc(c?scopes[c.scope]+' · '+c.label:'Suggested role')+'</small></span>'+ic('ChevronRight'),'','metricButton','contacts')+'</div>';
}
function sizes(p,site){
 return (p.conflict?'<p class="warn">Sources report different floor areas. Verify the current plans before quoting.</p>':'')+
 (!p.primary&&!p.conflict?'<p>'+esc(site.retired?'A demolition record makes the previous building size unreliable. Ask for the replacement building plans.':'No confirmed floor area was found. Ask the operator for a current floor plan.')+'</p>':'')+
 p.areas.map(a=>'<div class="sizeRow"><div class="line"><b>'+esc(a.label)+'</b><strong>'+esc(pretty(a))+'</strong></div>'+cite(a)+'</div>').join('')+
 '<p>Confirm the occupied and serviceable space with the operator. The footprint measures ground coverage. Parcel area measures land. An ≈ marks an estimate.</p>'
}
function contact(c,i){
 const phone=c.kind==='phone',email=c.kind==='email';
 const link=phone?'tel:+1'+cleanPhone(c.value):email?'mailto:'+c.value:c.value;
 return '<div class="contactLine"><div><small>'+esc(scopes[c.scope]+' · '+c.label)+'</small><a class="contactAction" href="'+esc(link)+'"'+(!email&&!phone?' target="_blank" rel="noreferrer noopener"':'')+'>'+esc(phone||email?c.value:'Open contact page')+ic('ArrowUpRight',15)+'</a>'+cite(c)+'</div>'+ico('copychannel','Copy '+c.label,'Copy','quiet',i)+'</div>';
}
function people(p){
 return (p.people.length?p.people.map(c=>'<div class="person"><span class="monogram" aria-hidden="true">'+esc(c.name.split(/\s+/).map(w=>w[0]).slice(0,2).join(''))+'</span><div><b>'+esc(c.name)+'</b><span>'+esc(c.role)+' · '+esc(scopes[c.scope])+'</span>'+cite(c)+'</div></div>').join(''):'<p>No named decision maker confirmed. Ask for the role below.</p>')+
 (p.people.length?'<small>Confirm each person’s current role and authority to approve service.</small>':'');
}
function panel(p,site,lead,cap){
 if(p.bid)return '<section class="stack"><h3>Procurement contact</h3><p>Use the contact and question procedure in the original solicitation. Check all amendments before reaching out.</p>'+V.sourceList(lead.sources)+'</section>';
 return '<section class="contactPane stack"><div class="line"><h3>Business contacts</h3>'+btn('copyprofile','Copy brief','Copy','miniLink')+'</div>'+
 (p.directory?'<small>Public directory · Manually reviewed '+esc(fmt(p.directory.checked,true))+'</small>':'')+
 (site.researched?'<small>Web research · '+esc(fmt(site.researched,true))+'</small>':'')+
 (p.contacts.length?'<div class="contactGroup">'+p.contacts.map(contact).join('')+'</div>':'<p>No published phone, shared inbox or contact page matched this record.</p>')+
 (cap.configured?'<div class="research">'+btn('research','Research contacts & size','WandSparkles','stretch')+'<small>Uses paid Claude web search for this address.</small></div>':(!p.contacts.length?'<small>Connect Claude web research through the server to search this address.</small>':''))+
 '<div class="peopleGroup">'+title('Possible decision makers')+people(p)+'</div>'+
 '<div class="ask">'+title('Roles to ask for')+'<b>'+esc(p.roles.join('  ·  '))+'</b><p>Who manages pest prevention for this location, and does someone else approve the agreement?</p></div>'+
 '<div class="line">'+btn('areas','Square footage','Ruler','miniLink')+(lead?btn('call','Call plan','ClipboardList','sm',lead.id):'')+'</div></section>'
}
function compact(p,id){
 if(p.bid)return '';
 const c=p.contacts.find(c=>c.kind==='phone')||p.contacts[0];
 return '<div class="callCard"><div>'+title('Property & contacts')+'<b>'+esc(p.primary?pretty(p.primary)+' · '+p.primary.label:areaNote(p))+'</b>'+(c?'<small>'+esc(scopes[c.scope]+' · '+(c.kind==='website'?'Contact page available':c.value))+'</small>':'')+'</div>'+btn('contacts','Contacts','Waypoints','sm',id)+'</div>'
}
function print(p,refs){
 const line=(a,text)=>'<article>'+esc(text)+' '+a.sources.map(x=>refs.get(x.url)?'['+refs.get(x.url)+']':'').join(' ')+'</article>';
 return '<h2>Square footage</h2>'+(!p.primary?'<p>'+esc(areaNote(p))+'</p>':'')+p.areas.map(a=>line(a,a.label+' · '+pretty(a))).join('')+
 '<p>Confirm occupied space. ≈ indicates an estimate. Land and footprint measure different areas.</p>'+
 (p.bid?'<h2>Procurement</h2><p>Use only the solicitation’s official contact procedure.</p>':'<h2>Business contacts</h2>'+
 (p.contacts.map(c=>line(c,scopes[c.scope]+' · '+c.label+' · '+c.value)).join('')||'<p>No published business channel confirmed.</p>')+
 '<h2>Possible decision makers</h2>'+p.people.map(c=>line(c,c.name+' · '+c.role+' · '+scopes[c.scope]+(c.sources[0].date?' · '+fmt(c.sources[0].date,true):''))).join('')+'<p>Suggested roles · '+esc(p.roles.join(', '))+'. Confirm current responsibility and purchasing authority.</p>')
}
return {overview,sizes,panel,compact,print};
})();
