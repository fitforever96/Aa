/* The quick tour. It borrows the screen: the rep's place, results, filters, notes and scroll position are put aside before
   the first stop and are back after the last one. It asks nobody anything and pays for nothing. */
window.Tour=w=>{
 'use strict';
 const $=q=>document.querySelector(q),modal=$('#modal'),SAMPLE='det-permit-BLD2026-01936';
 let run=null;
 function start(){
  if(run)return;
  const lead=Domain.group([...Records.leads,...Secondary],Domain.stamp,90).find(l=>l.id===SAMPLE);
  if(!lead)return w.problem('The record for the tour is missing. The map key explains the same controls.');
  modal.close();
  const page=document.scrollingElement;
  // Leaving the page first lets every tool note where its map and its list are.
  run={i:0,view:w.view,top:page.scrollTop,list:$('#leads')?.scrollTop||0,facts:$('#facts')?.scrollTop||0,saw:{...w.radar.state},was:{...w.site.state},lead};
  w.touring=true;
  run.saw.camera=w.radar.camera?.()||run.saw.camera;
  run.site=Insight.decorate(Domain.assemble(lead,Cadastre[SAMPLE]),lead);
  w.radar.borrow(SAMPLE);
  modal.className='touring';modal.innerHTML='<div class="spot" aria-hidden="true"></div><div class="tourCard" role="document"></div>';modal.showModal();
  show(0);
 }
 function screen(step){
  if(step[0]==='radar'){w.radar.state.query=run.i?'8101 Greenfield':'';w.view='radar'}
  else Object.assign(w.site.state,{focus:run.site,lead:run.lead,query:run.lead.address,when:'Parcel record captured '+V.fmt(Domain.stamp,true),notes:[],scroll:0,mode:'orbit',tab:step[0]==='site'?'facts':step[0]});
  if(step[0]!=='radar')w.view='site';
  w.main();
 }
 function show(i){
  const step=FieldGuide.steps[i];if(!run||!step)return end();
  run.i=i;screen(step);
  const target=$(step[1])||w.app;document.querySelectorAll('.tourTarget').forEach(t=>t.classList.remove('tourTarget'));target.classList.add('tourTarget');
  const card=modal.querySelector('.tourCard');card.outerHTML='<div class="tourCard" role="document">'+FieldGuide.card(i)+'</div>';
  reveal(target);
  place();modal.querySelector('.primary')?.focus({preventScroll:true});requestAnimationFrame(place);setTimeout(place,380);
 }
 /** Brings the control into view in whatever it scrolls in, and moves nothing else. On a phone the card needs its half of the screen. */
 function reveal(target){
  const list=$('#leads'),box=[list,$('#facts')].find(b=>b?.contains(target)&&b.scrollHeight>b.clientHeight+1&&getComputedStyle(b).overflowY==='auto');
  if(list?.contains(target)&&$('#radar').classList.contains('sheeted'))w.radar.setSheet('full');
  if(box){const top=(box===list?target.previousElementSibling||target:target).getBoundingClientRect().top-box.getBoundingClientRect().top;box.scrollTop+=top-(box===list?0:16);return}
  if(document.documentElement.dataset.view==='radar')return;
  // The rows of tabs stay in place while the page scrolls, so the control has to come out below them.
  const above=$('#bar').offsetHeight+($('#facts')?.contains(target)?$('#siteTabs').offsetHeight:0);
  document.scrollingElement.scrollTop+=target.getBoundingClientRect().top-above-16;
 }
 /** The frame around the control, and the card where it covers least of it. */
 function place(){
  if(!run)return;
  const target=$('.tourTarget'),card=modal.querySelector('.tourCard'),spot=modal.querySelector('.spot');if(!target||!card)return;
  const r=target.getBoundingClientRect(),W=innerWidth,H=innerHeight,cw=card.offsetWidth,ch=card.offsetHeight,edge=12;
  const x=Math.max(8,r.left-6),y=Math.max(8,r.top-6),b={l:x,t:y,w:Math.min(W-8,r.right+6)-x,h:Math.min(H-8,r.bottom+6)-y};
  Object.assign(spot.style,{left:b.l+'px',top:b.t+'px',width:Math.max(20,b.w)+'px',height:Math.max(20,b.h)+'px'});
  const right=b.l+b.w,low=b.t+b.h,middle=Math.min(H-ch-edge,Math.max(edge,b.t+b.h/2-ch/2));
  const spots=[[b.l-cw-20,middle],[right+20,middle],[Math.min(W-cw-edge,Math.max(edge,b.l+b.w/2-cw/2)),low+18],[Math.min(W-cw-edge,Math.max(edge,b.l+b.w/2-cw/2)),b.t-ch-18]];
  const fits=([a,c])=>a>=edge&&a+cw<=W-edge&&c>=edge&&c+ch<=H-edge,[left,top]=spots.find(fits)||[Math.max(edge,(W-cw)/2),b.t+b.h/2>H/2?edge:H-ch-edge];
  card.style.transform='translate('+Math.round(left)+'px,'+Math.round(top)+'px)';
 }
 function end(){
  if(!run)return;
  const {view,top,saw,was,list,facts}=run;run=null;
  document.querySelectorAll('.tourTarget').forEach(t=>t.classList.remove('tourTarget'));
  modal.close();modal.className='';modal.innerHTML='';
  w.radar.giveBack(saw);Object.assign(w.site.state,was,{scroll:facts});w.radar.state.scroll=list||saw.scroll;w.view=view;w.main();
  // Not until the rep's own page is there again: drawing the sample must not count as something they did.
  w.touring=false;w.tell();w.tourOver();
  document.scrollingElement.scrollTop=top;$('[data-a=guide]')?.focus({preventScroll:true});
 }
 function key(e){
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();const i=run.i+(e.key==='ArrowRight'?1:-1);if(i>=0&&i<FieldGuide.steps.length)show(i)}
 }
 addEventListener('resize',place);
 return {start,end,key,go:by=>show(run.i+by),place};
};
