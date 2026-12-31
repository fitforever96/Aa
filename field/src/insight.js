/* Merge only by opportunity ID and exact, normalized street address. In
   particular, one named office in a shared building cannot label its tenants. */
(function(root){
'use strict';
const many=a=>Array.isArray(a)?a:[];
const norm=x=>String(x||'').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const addr=x=>norm(x).replace(/\b(?:street|avenue|road|boulevard|michigan)\b/g,k=>({street:'st',avenue:'ave',road:'rd',boulevard:'blvd',michigan:'mi'})[k]);
const rows=()=>many(root.PSDirectory);
const entry=lead=>lead&&rows().find(v=>lead.id===v.id&&addr(lead.address)===addr(v.address));
const validUrl=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!!u.hostname&&!u.username&&!u.password&&u.href}catch{return false}};
function sources(rows){
 const unique=new Map();
 for(const r of many(rows))if(validUrl(r?.url)&&!unique.has(r.url))unique.set(r.url,r);
 return [...unique.values()]
}
const labels={tenant:'Tenant space',building:'Building floor area',footprint:'Building footprint',parcel:'Parcel land'};
const scopes={site:'Site',organization:'Organization'};
const present=s=>typeof s==='string'&&s.trim()&&!/[<>\x00-\x1f]/.test(s);
const cleanPhone=v=>String(v).replace(/\D/g,'').replace(/^1(?=\d{10}$)/,'');
function channel(row){
 if(!present(row.value))return;
 const v=row.value.trim();
 if(row.kind==='website'&&validUrl(v))return v;
 if(row.kind==='phone'&&/^[+()0-9. -]{10,25}$/.test(v)&&/^[2-9]\d{2}[2-9]\d{6}$/.test(cleanPhone(v)))return v;
 if(row.kind==='email'&&/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(v))return v;
}
const company=x=>norm(x).replace(/\b(inc|co|corp|llc|company|corporation|ltd)\b/g,'').replace(/ /g,'');
function matchesCompany(lead,name){
 if(!lead||!name||name==='Commercial site')return true;
 const d=entry(lead), expected=d?.name||lead.name;
 if(!d&&/^.+ · \d/.test(expected))return true;
 return [expected,...many(d?.aliases)].some(n=>company(n)===company(name));
}
function acceptWeb(lead,web){
 if(!web)return {};
 if(lead&&(!matchesCompany(lead,web.name)||addr(lead.address)!==addr(web.address)))return {};
 if(web.name&&web.name!=='Commercial site')return web;
 return {...web,contacts:[],decisionMakers:[],suggestedRoles:[],areas:many(web.areas).filter(a=>a.kind!=='tenant')}
}
const uniq=(xs,key)=>{const out=new Map();for(const x of xs)if(!out.has(key(x)))out.set(key(x),x);return [...out.values()]};
function rolesFor(site,lead){
 if(lead?.category==='bid')return ['Contracting officer'];
 const text=[site.name,site.fields?.operations?.text,lead?.name,lead?.role].join(' ');
 const options=[
  [/plant|manufactur|quality|creamery|industrial/i,['Plant manager','Quality manager','Maintenance manager']],
  [/\bhospitals?\b|medical|clinic|healthcare/i,['Facilities director','Environmental services director']],
  [/venue|stadium|concession/i,['Venue operations director','Food and beverage manager']],
  [/hotel|hospitality|motel/i,['General manager','Director of engineering','Executive housekeeper']],
  [/warehouse|logistics|distribution|storage/i,['Warehouse manager','Facilities manager']],
  [/food|deli|restaurant|kitchen|cafe|bar\b/i,['General manager','Food safety manager']]
 ];
 const base=lead?.category==='inspection'?['General manager','Food safety manager']:options.find(([r])=>r.test(text))?.[1]||['Facilities manager','Property manager'];
 return uniq([...many(entry(lead)?.suggestedRoles),lead?.role,...many(site.suggestedRoles),...base].filter(r=>present(r)&&r.length<101&&!/@|\d/.test(r)),norm).slice(0,3)
}
function profile(site,lead){
 const d=entry(lead),bid=lead?.category==='bid';
 const profileRows=(name)=>[d,site].flatMap((v,i)=>many(v?.[name]).map(x=>({...x,origin:i?(x.label==='Published main number'&&site.fieldRecord?'CMS directory':'Web research'):'Public directory',checked:i?site.researched:d?.checked,sources:sources(x?.sources)}))).filter(x=>x.sources.length);
 const scoped=k=>profileRows(k).filter(x=>Object.hasOwn(scopes,x.scope));
 const contacts=bid?[]:uniq(scoped('contacts').filter(channel),r=>r.kind+' '+(r.kind==='phone'?cleanPhone(r.value):r.value.toLowerCase()));
 const people=bid?[]:uniq(scoped('decisionMakers').filter(x=>present(x.name)&&present(x.role)),r=>norm(r.name)+' '+norm(r.role));
 const allAreas=[...root.PSArea(site,lead),...many(site.archivedAreas),...profileRows('areas')].filter(x=>Object.hasOwn(labels,x.kind)&&Number.isSafeInteger(x.sqft)&&x.sqft>0&&(!site.retired||x.kind==='parcel'));
 const areas=uniq(allAreas.map(a=>({...a,label:a.label||labels[a.kind]})),x=>x.kind+' '+x.sqft).sort((a,b)=>Object.keys(labels).indexOf(a.kind)-Object.keys(labels).indexOf(b.kind));
 const primary=areas.find(a=>!a.planned&&(a.kind==='tenant'||a.kind==='building'));
 const conflict=areas.some(a=>!a.planned&&a.kind===primary?.kind&&a.sqft!==primary.sqft);
 return {contacts,people,areas,primary:conflict?null:primary,conflict,bid,roles:rolesFor(site,lead),directory:d,refs:sources([...contacts,...people,...areas].flatMap(x=>x.sources))}
}
function decorate(site,lead){
 const d=entry(lead);
 if(d)site.name=d.name;
 const p=profile(site,lead);
 site.sources=sources([...many(site.sources),...p.refs]);
 if(p.people.length&&site.fields.people.status==='unknown')site.fields.people={
  status:'documented',text:'Public sources list staff roles at this business. Open Contacts to review the names and dates. Confirm who can authorize service.',
  sources:sources(p.people.flatMap(x=>x.sources))
 };
 return site;
}
const pretty=a=>(a.estimated?'≈ ':'')+a.sqft.toLocaleString('en-US')+' sq ft';
const describe=p=>[...p.areas.map(a=>a.label+' · '+pretty(a)),...p.contacts.map(c=>c.label+' · '+scopes[c.scope]+' · '+c.value),...p.people.map(c=>c.name+' · '+c.role+' · '+scopes[c.scope]+' · Confirm current authority'), 'Suggested roles · '+p.roles.join(', ')];
root.Insight={acceptWeb,profile,decorate,entry,cleanPhone,scopes,labels,sources,pretty,matchesCompany,describe};
})(window);
