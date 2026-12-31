/* The guide: what every symbol and word means, and the seven stops of the tour. The map draws the same symbols, see marks.js. */
window.FieldGuide=(()=>{
 'use strict';
 const {btn,ico,ic,esc,state,shape}=V;
 /* [screen, what it points at, title, what to do]. Every stop is a control the rep uses afterwards. */
 const steps=[
  ['radar','.feedTop','Find a business','Type a name, an address or a ZIP. The list and the map follow with every letter. Scan territory asks the city’s public records for what is new. This tour uses a Detroit permit from the captured records.'],
  ['radar','#detail','Decide why to call','The card says what happened, when, and a question that fits. Evidence opens the original record. Call plan adds who to ask for.'],
  ['site','.switch','Orient yourself','Orbit turns the site, Plan puts north up, Aerial shows an older photograph. The orange line is the parcel, the blue area is what the buildings cover. Drag to move, pinch or scroll to come closer.'],
  ['facts','.sizes','Check the square footage','Space in use, building, footprint and land are four different things. Tap them to see every number with its source. Confirm the area to service with the operator.'],
  ['contacts','.contactGroup','Find a way in','Published business channels come first, each with its source. Names further down hold a public role. Ask who approves service, a title doesn’t prove it.'],
  ['walk','.sheet .step','Plan the walkthrough','Check off the steps while you walk and write down only what you saw yourself. Notes and checkmarks stay on this device, also after a reload. Print brief takes them along.'],
  ['sources','#facts .sources','Verify the evidence','Every statement leads back to a record and its date. Refresh asks the public records again, free of charge. Then the site is yours: look up the next address.']
 ];
 const line=(symbol,label,body)=>'<div class="keyLine">'+symbol+'<div><b>'+label+'</b><p>'+body+'</p></div></div>';
 const parts={
  map:()=>'<h3>Map key</h3><div class="keyGrid">'+
   line(Marks.tag('hot',44),'85–100, high priority','A dot with a ring around it. Red.')+
   line(Marks.tag('warm',44),'70–84, next group','A plain dot. Amber.')+
   line(Marks.tag('cool',44),'Below 70','An open circle. Blue.')+
   line(Marks.tag('chosen',44),'Your selection','White corners. The card and the row show the same record.')+
   line(Marks.tag('group',44),'Several close together','The number says how many, the ring how they are divided. Tap it to come closer.')+
   line(Marks.tag('saved',44),'Saved','A small flag. You find it again under Saved.')+
   line(Marks.tag('fresh',44),'New or changed','A small cross. Different since your last scan.')+
   line(Marks.tag('report',44),'Place with agency reports','A diamond. Switch it on with Reports on the map.')+
   line(Marks.tag('report-approx',44),'Approximate location','Dashed. The point was matched from the address and isn’t in the record.')+
   line(ic('MapPin',22),'No map position','Only in the list. It is never shown at a head office instead.')+'</div>'+
   '<h3>On the site</h3><div class="keyGrid">'+
   line('<i class="parcelKey"></i>','Parcel, the orange line','The boundary from the assessor’s map. Shared yards and service limits need a question.')+
   line('<i class="footprintKey"></i>','Building footprint, the blue area','Ground coverage, not floor area. Several stories or buildings change the number.')+
   line(ic('Rotate3D',22),'Orbit','The site from the side. Buildings stay flat, because no record says how tall they are.')+
   line(ic('Navigation',22),'Plan','From above, north is always up.')+
   line(ic('Camera',22),'Aerial','A historical photograph with its date, if the agency tells it. Today it may look different.')+
   line(ic('LocateFixed',22),'Approximate address','A dashed circle. The point is on the right block, not at the door.')+'</div>'+
   '<h3>The number</h3><p>Potential value and timing count 35% each, service fit 30%. It says what to look at first. It isn’t a chance of winning and says nothing about a pest problem.</p>',
  brief:()=>'<h3>Reading a brief</h3>'+
   line(shape('documented',22),'On record','A public source says it. Check the date and who is there today.')+
   line(shape('inferred',22),'Inferred','Worked out from records, or an estimate with ≈. Ask for plans before you rely on it.')+
   line(shape('unknown',22),'Verify on site','Nobody has published it. It is a question for your walk, not a finding. A missing record rules nothing out.')+
   '<h3>Dates</h3>'+
   line(ic('Clock3',22),'Captured or scanned','Captured records have one fixed day. Scan territory asks the free sources again and says when. If one doesn’t answer, its earlier records stay with their earlier date.')+
   line(ic('Layers',22),'Data sources','What was asked, what answered, and what each source leaves out.')+
   '<h3>People</h3>'+
   line(ic('Phone',22),'Site or organization','A site channel belongs to this address. An organization channel may serve many.')+
   line(ic('UserRound',22),'Possible decision makers','Named in public in a business role. A title doesn’t prove the authority to buy. Suggested roles are who to ask for when nobody is named.')+
   '<h3>Fresh facts, and your own</h3>'+
   line(ic('RefreshCcw',22),'A fresh brief','Sources, then Refresh, asks the public records again. Research looks on the web with your own AI account, only when you tap it. What was found before stays until something better is there.')+
   line(ic('ListChecks',22),'Your observations','Walkthrough keeps your notes and checkmarks for every site on this device. They never go into a search. Review for a proposal shows them to you before anything is added.'),
  reports:help=>'<h3>Reading reports</h3>'+(help||'<p>Reports & bids searches inspections, sanitation codes, surveys, fines, capacity and purchasing notices. Compare the date, the correction and any later report before you ask about it.</p>')
 };
 const names={map:'Map key',brief:'Reading a brief',reports:'Reports &amp; bids'};
 /** The guide's page. part says what is open first, help is the desk's own text. */
 function key(part='map',help=''){
  return '<div class="guideTabs tabs">'+Object.entries(names).map(([k,t])=>'<button type="button" data-a="guidePart" data-v="'+k+'" class="'+(k===part?'active':'')+'" aria-pressed="'+(k===part)+'">'+t+'</button>').join('')+'</div>'+
   '<div class="tourStart"><div><b>Quick tour</b><p>From a permit to an inspection plan in seven stops, with a real public record. Your own work stays as it is.</p></div>'+btn('startTour','Start','CirclePlay','primary')+'</div>'+
   Object.keys(parts).map(k=>'<div class="guidePart" '+(k===part?'':'hidden')+'>'+parts[k](help)+'</div>').join('');
 }
 function card(i){
  const step=steps[i];
  return '<div class="line"><span class="caps">Quick tour · '+(i+1)+' of '+steps.length+'</span>'+ico('endTour','Exit tour','X','quiet')+'</div><div class="tourTicks" aria-hidden="true">'+steps.map((_,j)=>'<i class="'+(j<=i?'passed':'')+'"></i>').join('')+'</div><h2 id="dialogTitle">'+esc(step[2])+'</h2><p>'+esc(step[3])+'</p><div class="line">'+(i?btn('prevTour','Back','','quiet'):btn('endTour','Skip','','quiet'))+btn(i===steps.length-1?'endTour':'nextTour',i===steps.length-1?'Finish':'Next','','primary')+'</div>';
 }
 return {key,card,steps};
})();
