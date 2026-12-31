(function(root){
'use strict';
const categories={
 construction:'Commercial construction',opening:'New openings',inspection:'Health inspections',acquisition:'Property sales',expansion:'Manufacturing expansion',bid:'Public bids',management:'Management changes',distribution:'Distribution centers'
};
const titles={building:'Building dimensions',boundary:'Parcel boundary',environment:'Surroundings',water:'Nearby water',docks:'Loading docks',waste:'Waste handling',operations:'Business operations',people:'Staff & responsibilities',history:'Inspection history',locations:'Related locations'};
const questions={
 building:'Request the current floor plan and confirm the area in scope.',boundary:'Confirm parcel limits and responsibility for shared areas.',environment:'Check adjoining land uses and routes to exterior openings.',water:'Look for drainage, retention areas and standing water on the walk.',docks:'Locate delivery doors and ask how goods enter the building.',waste:'Confirm dumpster placement, pickup schedule and cleaning responsibilities.',operations:'Confirm occupancy, shift patterns and sensitive activities.',people:'Ask who owns the facilities contract and who approves changes.',history:'Request any relevant inspection records and completed corrective actions.',locations:'Ask if any other facilities use the same purchasing team.'
};
const stamp='2026-12-31',delta=(a,b)=>Math.round((Date.parse(a)-Date.parse(b))/864e5);
function today(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Detroit'}).format(new Date())}
function scored(a){return Math.round(a.value*.35+a.timing*.35+a.fit*.30)}
const stadiumSources=[
 {title:'Detroit City FC • Stadium hospitality agreement',date:'2026-10-29',url:'https://www.detcityfc.com/news/2026/10/29/detroit-city-football-club-selects-ovg-hospitality-as-exclusive-food-and-beverage-provider-for-alumnifi-field/'},
 {title:'City of Detroit • Stadium project and site address',url:'https://pub-detroitmi.escribemeetings.com/filestream.ashx?DocumentId=247383#page=31'}
];
const creamerySources=[
 {title:'Federal milk marketing orders • Plant and handler list',url:'https://www.malouisville.com/linkeddocs/PlantHandlerList.pdf#page=5'},
 {title:'C.F. Burger Creamery • Detroit operations',url:'https://cfburger.com/about/'}
];
function enhance(a){
 if(a.id==='det-permit-BLD2026-01936'&&a.address.startsWith('8101 Greenfield'))return {...a,name:'C.F. Burger Creamery',
  event:'Detroit issued an alteration permit on December 22 at the plant address listed for C.F. Burger Creamery. The permit does not specify which production areas are affected.',
  reason:'Ask Quality how they will protect dairy production while contractors move materials through the plant.',
  opener:'Will the work at Greenfield change how contractors or deliveries reach production? I’d like to walk that route with Quality before the work starts.',
  role:'Plant quality manager',sources:[...a.sources,...creamerySources]};
 if(a.id!=='det-permit-BLD2026-00958'||!a.address.startsWith('2401 20th'))return {...a};
 return {...a,name:'AlumniFi Field',event:'Detroit issued a foundation permit on December 29. Detroit City FC selected OVG Hospitality for food and beverage operations at the planned 15,000 seat stadium.',
 reason:'Ask who will approve the route from receiving to concessions before the service areas are finished.',role:'Venue operations director',opener:'How are the stadium team and OVG dividing responsibility for pest prevention between the delivery bays and the concession stands?',
 sources:[...a.sources,...stadiumSources],value:98,fit:96};
}
function group(raw,asOf,limit){
 const byId=new Map();
 for(let item of raw){
  if(!item?.id||!item.name||!Object.hasOwn(categories,item.category)||!item.sources?.length||![item.value,item.timing,item.fit].every(n=>Number.isFinite(n)&&n>=0&&n<=100))continue;
  const age=delta(asOf,item.date);
  if(!Number.isFinite(age)||age<0||age>=limit||item.category==='bid'&&!(item.deadline>asOf))continue;
  if(!byId.has(item.id)||byId.get(item.id).date<item.date)byId.set(item.id,enhance(item));
 }
 for(const l of byId.values()){
  const known=root.Insight?.entry(l);
  if(known){l.name=known.name;l.sources=root.Insight.sources([...l.sources,...known.contacts.flatMap(c=>c.sources)])}
 }
 return [...byId.values()].sort((a,b)=>scored(b)-scored(a)||b.date.localeCompare(a.date)||a.name.localeCompare(b.name));
}
function walk(l,s){
 if(l?.id==='det-permit-BLD2026-01936')return [
  {title:'Confirm the alteration scope',detail:'Review the permit with Quality. Ask what will change, whether production will continue and which areas visitors can enter.'},
  {title:'Trace the contractor route',detail:'Ask for a current floor plan. Identify any temporary openings and agree on who checks them after each shift.'},
  {title:'Walk a dairy delivery',detail:'Follow the receiving route with staff. Check door seals, staging and how incoming packaging is inspected.'},
  {title:'Review sanitation and waste',detail:'Ask how wash water and dairy residues are managed. Verify collection points, drainage and pickup schedules with sanitation.'},
  {title:'Plan the return to service',detail:'Ask Quality which records they need at turnover. Agree on a joint review of the affected areas before work ends.'}
 ];
 const stadium=l?.id==='det-permit-BLD2026-00958';
 const reason=l?.event||s.fields.operations.text||'';
 const food=l?.category==='inspection'||/kitchen|deli|bakery|food|restaurant|creamery/i.test((l?.name||'')+' '+reason);
 const work=l?.category==='construction',sale=l?.category==='acquisition';
 const area=String(s.fields.building.text||'').match(/[\d,]+(?:\.\d+)?\s*(?:sq\.?\s*ft\.?|square feet)/i)?.[0];
 const steps=[
   [stadium?'Align the two operators':sale?'Confirm who took control':work?'Confirm the work phase':'Get permission and scope',stadium?'Ask the club and OVG who approves each service area. Request a plan review if site access is restricted.':sale?'Verify the current manager, service agreement and transfer date. Ask which responsibilities stayed with tenants.':work?'Ask the project lead what is built, what is changing and whether an escorted walk is allowed. Use the plans if access is restricted.':'Meet the site lead. Confirm the current tenant, occupied areas and any limits on access.'],
   ['Trace the perimeter',s.fields.boundary.status==='documented'?'Compare the parcel outline to the service area. Mark shared spaces and who maintains each exterior edge.':'Confirm the service limits with the site lead. Record adjoining uses, standing water and gaps at exterior doors.'],
   [stadium?'Follow the concession route':food?'Follow a delivery':area?'Check the footprint':'Follow material movement',stadium?'Trace the proposed receiving route to concession stands. Mark door thresholds and shared service corridors on the plans.':food?'Walk from receiving to storage with the operator. Record where packaging waits, which doors stand open and who checks deliveries.':area?'Reconcile the recorded '+area+' with the area actually in scope. Walk receiving doors and check utility entries.':'Ask how deliveries arrive. Check accessible thresholds, utility entries and the path to storage.'],
   [stadium?'Plan for event turnover':food?'Walk the closing routine':'Confirm waste handling',stadium?'Ask where concession waste waits after events, who clears it and how service vehicles reach the collection area.':food?'Review food waste, cleaning responsibilities and where refuse waits before pickup. Ask for recent corrective action records.':'Verify where waste is staged, pickup frequency and who cleans the enclosure. Note any shared responsibility.'],
   ['Agree on next steps','Separate observed conditions from open questions. Confirm the decision maker, priority areas and next review date.']
 ];
 return steps.map(([title,detail])=>({title,detail}))
}
function assemble(lead,record,extra){
 const rec=root.PSArea?.checked(record)||record||{};
 const web=root.Insight?root.Insight.acceptWeb(lead,extra):extra||{};
 const site={...web,...rec,id:lead?.id||rec.id||web.id||'address',address:lead?.address||rec.address||web.address,name:lead?.name||[web.name,rec.name].find(n=>n&&n!=='Commercial site')||'Commercial site',fields:{},sources:[...(lead?.sources||[]),...(rec.sources||[]),...(web.sources||[])]};
 if(lead&&Number.isFinite(lead.lat)&&Number.isFinite(lead.lon)){site.lat=lead.lat;site.lon=lead.lon}
 for(const [k,t] of Object.entries(questions)){
  const items=[rec.fields?.[k],web.fields?.[k]];
  site.fields[k]=items.find(f=>f?.status==='documented'&&f.sources?.length)||items.find(f=>f?.status==='inferred'&&f.sources?.length)||items.find(f=>f?.status==='unknown'&&f.text&&Array.isArray(f.sources))||{text:t,status:'unknown',sources:[]};
 }
 if(/demoli(shed|tion)/i.test([rec.fields?.history?.text,rec.fields?.building?.text].join(' '))){
   site.retired=true;site.footprints=[];site.fields.building={status:'unknown',text:'A city record reports demolition. Request current drawings before estimating area.',sources:(rec.fields?.history?.sources||[])};
 }
 const put=(key,text,sources)=>site.fields[key]={text,status:'documented',sources};
 if(lead?.category==='inspection')put('history',lead.event,lead.sources);
 if(lead?.id==='det-permit-BLD2026-00958'){
   site.footprints=[];site.retired=true;
   site.fields.building={status:'unknown',text:'A city record reports demolition. Request current drawings for the new stadium before estimating area.',sources:(rec.fields?.history?.sources||[])};
   put('operations','Detroit City FC plans a 15,000 seat stadium for spring 2028. OVG Hospitality was named exclusive food and beverage provider.',stadiumSources);
   put('people','The club and OVG are parties to the hospitality agreement. The person responsible for pest management contracts still needs confirmation.',stadiumSources);
 }else if(lead?.id==='det-permit-BLD2026-01936'){
    put('operations','C.F. Burger Creamery produces dairy products in Detroit. The federal plant list places the creamery at this address. Confirm which areas are included in the work.',creamerySources);
 }else if(lead?.provider==='Published announcements')put('operations',lead.event,lead.sources);
 site.strategy=lead?.category==='facility'&&rec.strategy?.length>1?rec.strategy:web.strategy?.length>1?web.strategy:!lead&&rec.strategy?.length>1?rec.strategy:walk(lead,site);
 site.sources=[...new Map([...site.sources,...Object.values(site.fields).flatMap(f=>f.sources||[])].filter(s=>s?.url).map(s=>[s.url,s])).values()];
 return site;
}
root.Domain={categories,titles,questions,stamp,today,scored,group,assemble};
})(window);
