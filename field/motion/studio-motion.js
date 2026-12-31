/* Proposal Studio. Optional presentation only. No requests, timers or global observers.
   Call within a commercial root. Load with defer or import this file for side effects. */
(() => {
  'use strict';
  const NS='http://www.w3.org/2000/svg';
  const running=new WeakMap();
  const enabled=el=>el?.closest?.('[data-ps-surface]')?.dataset.psSurface==='commercial';
  const allowed=()=>!matchMedia('(prefers-reduced-motion: reduce)').matches &&
    !matchMedia('print').matches && typeof Element.prototype.animate==='function';
  const make=(el,cls,tag='span')=>{
    const x=document.createElement(tag);
    x.className=cls; x.setAttribute('aria-hidden','true'); el.appendChild(x); return x;
  };
  function plate(el) {
    const svg=document.createElementNS(NS,'svg');
    svg.dataset.psmPart='ink'; svg.setAttribute('viewBox','0 0 1983 793');
    svg.setAttribute('aria-hidden','true'); el.append(svg);
    return svg;
  }
  function line(svg,d,w=1,alpha=.5,color='#ecf4ff'){
    const p=document.createElementNS(NS,'path');
    Object.entries({d,fill:'none',stroke:color,'stroke-width':w,opacity:alpha}).forEach(([k,v])=>p.setAttribute(k,v));
    svg.appendChild(p);return p;
  }
  // Perspective grid underneath artwork. Never derived from customer or parcel data.
  function ground(el){
    const svg=plate(el);
    svg.style.maskImage='radial-gradient(ellipse 53% 27% at 51% 69%,#000 28%,transparent 100%)';
    let d='';
    for(let i=-9;i<=9;i++)d+='M0 '+(650+i*42)+'l1983 -155';
    for(let i=-10;i<18;i++)d+='M'+(i*102)+' 380l860 385';
    line(svg,d,1.65,.34,'#f64453');
    line(svg,'M95 552a893 146 -3 1 0 1786 -94a893 146 -3 1 0 -1786 94',2,.75,'#ff2945');
  }
  // Artwork-specific drafting paths. Do not apply these paths to an arbitrary site photograph.
  function structure(el){
    const s=plate(el);
    function face(a,b,c,d,n,m,bold){
      const mix=(p,q,t)=>p.map((v,i)=>Math.round(v*(1-t)+q[i]*t));
      let h='',v='';
      for(let i=1;i<n;i++)v+='M'+mix(a,b,i/n)+'L'+mix(d,c,i/n);
      for(let i=1;i<m;i++)h+='M'+mix(a,d,i/m)+'L'+mix(b,c,i/m);
      line(s,'M'+a+'L'+b+'L'+c+'L'+d+'Z',bold?2.8:1.8,bold ? .84:.4);
      line(s,v,1.1,bold ? .58:.3); line(s,h,1.4,bold ? .63:.44);
    }
    face([1414,238],[1754,207],[1899,264],[1414,298],12,6,false);
    face([1414,297],[1899,263],[1899,498],[1414,545],18,9,true);
    face([987,225],[1414,200],[1414,542],[988,586],14,13,true);
    face([759,177],[1178,147],[1414,200],[988,225],14,7,false);
    face([760,179],[988,225],[988,586],[763,520],9,13,true);
    face([364,356],[966,317],[966,583],[364,628],21,10,true);
    face([148,283],[759,244],[965,316],[364,356],16,8,false);
    face([149,283],[364,356],[364,628],[149,524],8,10,true);
    face([1116,426],[1434,404],[1590,443],[1271,465],11,6,true);
    for(let i=0;i<4;i++){
      const y=i*78;
      line(s,'M990 '+(311+y)+'l421 -28m0 17l487 -38l-139 -50l-344 23',2.5,.72);
      line(s,'M1411 '+(300+y)+'l-103 -40l451 -48',1,.5);
    }
    line(s,'M1271 466v147h21V465M1537 449v131h16V449M972 156v-30l153 -9 61 12v29l-169 13 -45 -15M1420 550l480 -52M990 226v355',2.5,.77);
  }
  const noop=()=>{};
  function model(host,src){
    if(!enabled(host) || host.querySelector('.psm-model'))return noop;
    const wrap=make(host,'psm-model','div');wrap.hidden=true;
    ground(wrap);
    const photo=make(wrap,'psm-cut','img');photo.alt='';photo.dataset.psmPart='body';
    const wire=make(wrap,'','span');wire.dataset.psmPart='draft';
    const gray=make(wire,'','img');gray.alt='';structure(wire);
    const beam=make(wrap,'psm-beam');
    make(wrap,'psm-reg');make(wrap,'psm-mark').textContent='Illustrative model';
    let stopped=false, animations=[];
    const mq=matchMedia('(prefers-reduced-motion: reduce)');
    const stop=()=>{animations.forEach(a=>a.cancel());animations=[];};
    const destroy=()=>{stopped=true;stop();mq.removeEventListener?.('change',stop);wrap.remove();};
    mq.addEventListener?.('change',stop);
    function ready(){
      if(stopped||!enabled(host)){destroy();return;}
      wrap.hidden=false;
      if(!allowed()||document.hidden)return;
      const opts={duration:1160,easing:'cubic-bezier(.2,.74,.22,1)'};
      const pair=(el,prop,start,finish)=>animations.push(el.animate([{[prop]:start},{[prop]:finish}],opts));
      pair(photo,'clipPath','polygon(0 0,108% 0,102% 100%,0 100%)','polygon(0 0,61% 0,55% 100%,0 100%)');
      pair(wire,'clipPath','polygon(108% 0,109% 0,109% 100%,102% 100%)','polygon(61% 0,109% 0,109% 100%,55% 100%)');
      pair(beam,'transform','translateX(733.33%) skewX(-8.53deg)','translateX(-50%) skewX(-8.53deg)');
      animations.push(beam.animate([{opacity:0},{opacity:1,offset:.14},{opacity:.83}],{duration:1160}));
    }
    const waitFor=img=>new Promise((yes,no)=>{img.onload=yes;img.onerror=no;img.src=src;});
    Promise.all([waitFor(photo),waitFor(gray)]).then(ready,destroy);
    return destroy;
  }
  function once(el,child,frames,ms) {
    if(!enabled(el)||!allowed()||!el.isConnected||document.hidden)return noop;
    running.get(el)?.();
    const node=child?make(el,child):el;
    const a=node.animate(frames,{duration:ms,easing:'cubic-bezier(.2,.7,.3,1)'});
    const mq=matchMedia('(prefers-reduced-motion: reduce)');
    const clean=()=> {
      if(running.get(el)!==cancel)return;
      running.delete(el);mq.removeEventListener?.('change',cancel);
      for(const event of events) el.removeEventListener(event,cancel,true);
      if(child)node.remove();
    };
    const cancel=()=>{a.cancel();clean()};
    const events=['pointerdown','wheel','keydown'];
    running.set(el,cancel);mq.addEventListener?.('change',cancel);
    for(const event of events)el.addEventListener(event,cancel,{capture:true,passive:true});
    a.finished.then(clean,clean);return cancel;
  }
  function select(pin,panel){
    const a=once(pin,'psm-frame',[{opacity:0,transform:'translate(-50%,-50%) scale(1.75)'},{opacity:1,offset:.42},{opacity:.95,offset:.76},{opacity:0,transform:'translate(-50%,-50%) scale(.95)'}],440);
    const b=once(panel,null,[{boxShadow:'inset 3px 0 0 #ff3655, inset 22px 0 24px -20px #ff36554a'},{boxShadow:'inset 3px 0 0 #ff365500, inset 22px 0 24px -20px #ff365500'}],410);
    return ()=>{a();b()};
  }
  function sweep(layer){
    if(!layer?.matches('.psiCad,.psGeoPins'))return noop;
    return once(layer,'psm-light',[{opacity:0,transform:'translateX(-100%)'},{opacity:.9,offset:.19},{opacity:.7,offset:.64},{opacity:0,transform:'translateX(400%)'}],620);
  }
  if(!window.PSCommercialMotion)window.PSCommercialMotion=Object.freeze({model,select,sweep});
})();
