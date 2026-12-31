/* Contextual, keyboard-accessible guide. No keys, background searches or sample
   customers. Hosts can start here or reopen it at any point. */
window.FieldGuide=(()=>{
 const {btn,ico,ic,esc}=V;
 const steps=[
  ['radar','.feedTop','Find a business','Scan territory checks public records. Filter by business, street or ZIP. For this tour, we’ll use the captured Detroit permit for C.F. Burger Creamery.'],
  ['radar','#detail','Decide why to call','Read the alteration permit under Evidence. Open Call plan for a relevant question. An alteration gives you a reason to ask how contractors enter the plant.'],
  ['site','.siteStage','Orient yourself','Open site brief from Radar or enter a commercial address. Drag to orbit. Choose Plan for north up or Aerial for historical imagery. Orange shows the parcel. Blue shows the building outline.'],
  ['facts','.glance','Check the square footage','Select the size to compare the assessor’s floor area with the footprint and land. Verify the space this customer uses before estimating service.'],
  ['contacts','.contactGroup','Find a way in','Select Contacts for published business channels. Check the source under each name. Ask Quality who approves service. With Claude connected, Research contacts & size checks the address again.'],
  ['walk','.sheet .step','Plan the walkthrough','Open Inspection plan to check the contractor route and delivery doors. Record only what you observe. Copy the notes or print the brief before leaving.'],
  ['sources','.facts section p','Verify the evidence','Sources shows the original records and any coverage gaps. Refresh address checks public records. Print brief includes current notes and the site outline when Site plan is selected.']
 ];
 function key(){
  const row=(symbol,label,body)=>'<div class="keyLine">'+symbol+'<div><b>'+label+'</b><p>'+body+'</p></div></div>';
  return '<div class="tourStart"><div><b>From permit to inspection plan</b><p>Explore a public Detroit record in seven steps. Your work stays in place.</p></div>'+btn('startTour','Quick tour','CirclePlay','primary')+'</div>'+
  '<div class="guideBlock"><h3>Map key</h3><div class="ratings"><b><i class="dot hot"></i>85–100</b><b><i class="dot warm"></i>70–84</b><b><i class="dot cool"></i>Below 70</b></div><p>Red marks high priority, amber marks the next group and blue marks lower scores. The pulsing ring is your selection. Some records lack coordinates and appear only in the list.</p><p>Potential value and timing count 35% each, service fit 30%. The score helps you prioritize research.</p>'+
  row(ic('Pin'),'Saved opportunity','Pin it to this browser. Choose Saved to find it again.')+
  row('<i class="parcelKey"></i>','Parcel boundary','The orange outline follows assessor data. Confirm shared space and service limits.')+
  row('<i class="footprintKey"></i>','Building footprint','Blue marks ground coverage. It can differ from the floor area across multiple buildings or stories.')+'</div>'+
  '<div class="guideBlock"><h3>Reading the brief</h3>'+
  row(ic('FileCheck2'),'On record','The field links to a public source. Check dates and current occupancy.')+
  row(ic('Ruler'),'Inferred or ≈','An interpretation or estimate. Ask for measured plans before quoting.')+
  row(ic('CircleDashed'),'Verify on site','Open questions belong on your walkthrough. A missing record cannot rule out a condition.')+
  row(ic('Waypoints'),'Contacts and decision makers','Site channels serve the location. Organization channels may serve multiple sites. Confirm job titles and purchasing authority. Suggested roles are questions for the operator.')+
  row(ic('FileCheck2'),'Reports & bids','Search inspections, sanitation codes, surveys, fines, capacity and notices. Use the report guide to check corrections, sources and deadline status.')+
  row(ic('Clock3'),'Captured or scanned','Captured records have a fixed date. Scan territory refreshes connected sources on demand. Open Data sources for partial results and unavailable feeds.')+
  '</div>'+btn('startTour','Start quick tour','CirclePlay','stretch')
 }
 function card(i){
  const step=steps[i];
  return '<div class="line"><span class="caps">Quick tour · '+(i+1)+' of '+steps.length+'</span>'+ico('endTour','Exit tour','X','quiet')+'</div><div class="tourTicks">'+steps.map((_,j)=>'<i class="'+(j<=i?'passed':'')+'"></i>').join('')+'</div><h2 id="dialogTitle">'+esc(step[2])+'</h2><p>'+esc(step[3])+'</p><div class="line">'+(i?btn('prevTour','Back','','quiet'):btn('endTour','Skip','','quiet'))+btn(i===steps.length-1?'endTour':'nextTour',i===steps.length-1?'Finish':'Next','','primary')+'</div>'
 }
 return {key,card,steps}
})();
