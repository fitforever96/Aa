// Run with node --test tests/insight.cjs. No browser, network, credentials or paid searches.
// Load the same scripts and published Detroit record captures used by the standalone build.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ui = vm.createContext({URL,URLSearchParams});
ui.window=ui;
for(const name of ['records','secondary','cadastre','domain','area','directory','insight','views','contacts']){
  const file=path.join(__dirname,'..','src',name+'.js');
  vm.runInContext(fs.readFileSync(file,'utf8'),ui,{filename:file});
}
const {Records,Secondary,Cadastre,Domain,PSDirectory,PSArea,Insight,ContactUI}=ui;
const leads=Domain.group([...Records.leads,...Secondary],Records.date,365);
const creamery='det-permit-BLD2026-01936', stadium='det-permit-BLD2026-00958';
const restaurant='det-inspection-51624735', factory='det-permit-BLD2026-00801';
const plant='mi-grounded-fort', hotel='mi-nomad-michigan-central';
const leadFor=id=>leads.find(l=>l.id===id);
const listed=id=>PSDirectory.find(d=>d.id===id);
const render=(lead,record,web)=>{
  const site=Insight.decorate(Domain.assemble(lead,record,web),lead);
  const p=Insight.profile(site,lead);
  const refs=new Map(site.sources.map((s,i)=>[s.url,i+1]));
  return {site,p,panel:ContactUI.panel(p,site,lead,{configured:true,ai:'Example AI'}),summary:ContactUI.overview(p),
    printed:ContactUI.print(p,refs),sizes:ContactUI.sizes(p,site),compact:ContactUI.compact(p,lead?.id)};
};
const view=id=>render(leadFor(id),Cadastre[id]);
// Semantic text/labels only. Visual layout and assistive-technology checks are separate.
const text=html=>html.replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/g,' ').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();

test('Every reviewed directory row joins a real captured lead and cites its evidence in the brief',()=>{
  assert.ok(PSDirectory.length>=8);
  assert.equal(new Set(PSDirectory.map(d=>d.id)).size,PSDirectory.length);
  for(const d of PSDirectory){
    const lead=leadFor(d.id);
    assert.ok(lead,d.id);
    assert.equal(Insight.entry(lead),d);
    const {site,p,panel,printed}=view(d.id);
    assert.equal(site.name,d.name);
    assert.equal(p.contacts.length,d.contacts.length);
    assert.equal(p.people.length,d.decisionMakers.length);
    assert.ok(p.roles.length>0&&p.roles.length<=3);
    assert.ok(p.refs.length>0);
    for(const r of [...p.contacts,...p.people,...p.areas]){
      assert.ok(r.sources.length>0);
      for(const src of r.sources){
        assert.equal(new URL(src.url).protocol,'https:');
        assert.ok(site.sources.some(s=>s.url===src.url));
      }
    }
    for(const person of p.people){
      assert.ok(text(panel).includes(person.name));
      assert.ok(text(printed).includes(person.name));
    }
    assert.doesNotMatch(panel+printed,/\b(?:undefined|null|NaN)\b/);
  }
});

test('A shared address, mismatched ID, changed suite, city or ZIP does not identify a tenant',()=>{
  const original=leadFor(restaurant);
  for(const other of [{...original,id:creamery},{...original,id:undefined},
    {...original,address:original.address.replace('MACK AVE','MACK AVE Suite 2')},
    {...original,address:original.address.replace('Detroit','Dearborn')},
    {...original,address:original.address.replace('48224','48228')}]){
    assert.equal(Insight.entry(other),undefined);
    const {p,panel}=render(other);
    assert.ok(!p.contacts.length&&!p.people.length);
    assert.doesNotMatch(panel,/Manda Taylor|313-767-3274/);
  }
  assert.equal(Insight.entry({...original,address:'17761 Mack Avenue, Detroit, Michigan 48224'}),listed(restaurant));
  assert.equal(Insight.matchesCompany(original,listed(creamery).name),false);
  assert.equal(Insight.matchesCompany(original,'Chick-fil-A'),true);
  assert.equal(Insight.matchesCompany(leadFor(stadium),'Detroit City FC'),true);
  assert.equal(Insight.matchesCompany(leadFor(stadium),listed(plant).name),false);
});

test('Creamery shows the published office, dated leadership context, copy labels and plain-text actions',()=>{
  const {site,p,panel,summary,printed,sizes,compact}=view(creamery);
  assert.equal(p.primary.sqft,75482);
  assert.ok(PSArea(site,leadFor(creamery)).some(a=>a.sqft===75482&&a.kind==='building'));
  assert.match(text(summary),/75,482 sq ft/);
  assert.match(text(summary),/313-584-4040/);
  assert.match(text(compact),/75,482 sq ft/);
  assert.match(text(sizes),/mapped footprints?/i);
  assert.ok(p.areas.some(a=>a.kind==='footprint'&&a.estimated));
  assert.match(text(sizes),/ground coverage/);
  assert.match(text(panel),/Possible decision makers/);
  assert.match(text(panel),/Tom Angott/);
  assert.match(text(panel),/2023/);
  assert.match(text(panel),/Confirm .*authority/);
  assert.match(text(panel),/Plant quality manager/);
  assert.match(panel,/href="tel:\+13135844040"/);
  assert.match(panel,/href="https:\/\/cfburger\.com\/contact\/"/);
  assert.match(panel,/aria-label="Copy Creamery office"/);
  assert.ok(panel.includes('aria-hidden="true"'));
  assert.match(text(printed),/75,482 sq ft \[\d+\]/);
  assert.match(text(printed),/purchasing authority/);
  assert.match(Insight.describe(p).join('\n'),/Confirm current authority/);
});

test('Tenant area leads the brief without replacing total building or land',()=>{
  const {p,panel,sizes,printed}=view(plant);
  assert.equal(p.primary.kind,'tenant');
  assert.equal(p.primary.sqft,50000);
  assert.equal(p.areas.filter(a=>a.kind==='tenant').length,1);
  assert.ok(p.areas.some(a=>a.kind==='building'&&a.sqft===145822));
  assert.equal(p.areas.some(a=>a.kind==='footprint'),false,'Conflicting outlines must be withheld');
  assert.ok(p.areas.some(a=>a.kind==='parcel'));
  assert.match(text(sizes),/50,000 sq ft/);
  assert.match(text(printed),/≈/);
  assert.match(panel,/href="mailto:info@groundedrvs\.com"/);
  assert.match(text(panel),/Organization/);
});

test('Announced sizes, demolition records, hotel rooms and parcel area do not become in-service floor area',()=>{
  const a=view(factory), b=view(stadium), c=view(hotel);
  assert.ok(!a.p.primary&&a.p.areas.some(v=>v.sqft===276000&&v.planned));
  assert.match(text(a.sizes),/Announced factory area/);
  assert.ok(b.site.retired&&!b.p.primary);
  assert.ok(b.p.areas.every(v=>v.kind==='parcel'));
  assert.match(text(b.sizes),/demolition/);
  assert.match(text(b.panel),/Detroit City FC/);
  assert.ok(!c.p.primary);
  assert.doesNotMatch(c.printed,/\b176 sq ft/);
});

test('Web-only institutional contacts, candidates and measurements use their evidence and keep roles distinct',()=>{
  // Use a published entry with the provider shape and no lead or directory join.
  const d=listed(plant);
  const web={address:d.address,name:d.name,researched:d.checked,contacts:d.contacts,
    decisionMakers:d.decisionMakers,suggestedRoles:d.suggestedRoles,areas:d.areas};
  const {site,p,panel,summary,printed}=render(null,null,web);
  assert.ok(!p.directory);
  assert.equal(p.contacts[0].origin,'Web research');
  assert.equal(p.people[0].origin,'Web research');
  assert.ok(p.roles.includes('Manufacturing operations manager'));
  assert.equal(p.primary.sqft,50000);
  assert.equal(site.fields.people.status,'documented');
  assert.match(text(summary),/50,000 sq ft/);
  assert.match(text(panel),/Web research/);
  assert.match(text(panel),/Sam Shapiro/);
  // The cost line names the AI the app has sent, and no other one.
  assert.match(text(panel),/Uses your own Example AI account/);
  assert.match(text(panel),/Only the public address is sent/);
  assert.doesNotMatch(text(panel),/Claude|OpenAI/);
  assert.match(text(printed),/Suggested roles/);
  assert.doesNotMatch(text(panel),/Public directory/);
});

test('What was found but not confirmed is shown as such, never as a contact, a number to call or something to copy',()=>{
  const d=listed(plant),source={title:'Example page',url:'https://example.org/team',date:'2026-05-02'};
  const web={address:d.address,name:d.name,researched:d.checked,contacts:[],decisionMakers:[],toCheck:[
    {what:'phone',text:'A page lists 313-722-0142 for the main office <b>of the group</b>.',value:'313-722-0142',source},
    {what:'person',text:'Robin Example is named as facilities lead.',source},{what:'size',text:'No source.',source:{title:'x',url:'http://insecure.example'}},{what:'phone',text:'',source}]};
  const {site,p,panel,summary}=render(null,null,web),printed=ContactUI.print(p,new Map(),site);
  assert.equal(p.contacts.length+p.people.length,0);
  assert.match(text(panel),/Found, not confirmed A page lists 313-722-0142/);assert.match(text(panel),/Check the page Web · example\.org · May 2, 2026/);assert.doesNotMatch(panel,/<b>of the group|insecure|No source\./);
  assert.doesNotMatch(panel,/tel:|copychannel/);assert.doesNotMatch(Insight.describe(p).join(' '),/313-722-0142|Robin/);
  assert.match(text(printed),/Found, not confirmed\. Check the page first\. A page lists 313-722-0142.*\(example\.org, May 2, 2026\)/);
  assert.match(text(ContactUI.overview(p,{site,lead:null,cap:{}})),/found, but not confirmed/);assert.doesNotMatch(summary,/tel:/);
});

test('Web duplicates, untrusted channels, invalid scope and absent citations are removed',()=>{
  const d=listed(creamery);
  const phone=d.contacts[0];
  const web={name:d.name,address:d.address,contacts:[
    {...phone,value:'+1 (313) 584-4040'}, {...phone,kind:'website',value:'javascript:alert(1)'},
    {...phone,kind:'email',value:'mailto:not-an-email'}, {...phone,value:'123'},
    {...phone,scope:'unrecognized',value:listed(restaurant).contacts[0].value},
    {...listed(stadium).contacts[1],sources:[{url:'http://invalid.invalid'}]}],
    decisionMakers:[...d.decisionMakers,{...listed(plant).decisionMakers[0],sources:[]}],
    areas:[{kind:'tenant',sqft:-1,sources:phone.sources},{kind:'building',sqft:50000,sources:[]}]};
  const {p,panel}=render(leadFor(creamery),Cadastre[creamery],web);
  assert.equal(p.contacts.length,d.contacts.length);
  assert.equal(p.people.length,d.decisionMakers.length);
  assert.equal(p.primary.sqft,75482);
  assert.doesNotMatch(panel,/javascript:|invalid\.invalid|Sam Shapiro|313-767-3274/);
});

test('Conflicting reported sizes remove the headline measurement and prompt verification',()=>{
  // Mutate one value in memory only to exercise the disagreement branch.
  const d=listed(creamery);
  const web={name:d.name,address:d.address,areas:[{kind:'building',sqft:75483,sources:d.contacts[0].sources}]};
  const {p,summary,sizes}=render(leadFor(creamery),Cadastre[creamery],web);
  assert.ok(p.conflict&&!p.primary);
  assert.match(text(summary),/Check sizes/);
  assert.match(text(sizes),/different floor areas/);
  assert.match(text(sizes),/75,482 sq ft/);
  assert.match(text(sizes),/75,483 sq ft/);
});

test('Bid handling suppresses direct outreach and keeps the solicitation route',()=>{
  const lead={...leadFor(creamery),category:'bid'};
  const {p,panel,compact,printed}=render(lead,Cadastre[creamery]);
  assert.ok(p.bid&&!p.people.length&&!p.contacts.length);
  assert.equal(p.roles.join(' '),'Contracting officer');
  assert.equal(compact,'');
  assert.match(text(panel),/original solicitation/);
  assert.match(text(printed),/official contact procedure/);
  assert.doesNotMatch(panel+printed,/tel:|mailto:|313-584-4040|Tom Angott/);
});

test('Unmatched lookups offer roles and uncertainty without inventing a named person, channel or size',()=>{
  const {p,site,summary}=render(null,null,{});
  const panel=ContactUI.panel(p,site,null,{configured:false});
  assert.ok(!p.primary&&!p.people.length&&!p.contacts.length);
  assert.match(text(panel),/No published phone/);
  assert.match(text(panel),/No named decision maker/);
  assert.match(text(panel),/Roles to ask for/);
  assert.match(text(summary),/Floor area unconfirmed/);
  assert.doesNotMatch(panel,/data-a="research"|mailto:|tel:/);
});
test('Other occupants, ambiguous identities and wrong suites cannot transfer web evidence',()=>{
 const d=listed(plant);
 const lead=leadFor(creamery);
 for(const other of [{...d,address:lead.address},{...d,name:lead.name},{...d,address:lead.address,name:'Commercial site'}]){
   const r=render(lead,Cadastre[creamery],other);
   assert.doesNotMatch(r.panel,/Sam Shapiro|groundedrvs/);
   assert.equal(r.p.primary.sqft,75482);
 }
});
