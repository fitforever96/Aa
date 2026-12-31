/* Fingers, pen, mouse, trackpad and wheel on the map. Whatever arrives between two frames is put together and used once,
   right before the picture is drawn.

   One finger, a pen or the mouse turns the 3D view, moves the plan, or carries a point. Two fingers move, zoom and turn.
   On a trackpad two fingers move and a pinch zooms at the pointer. A wheel zooms. */
(function(root){
 'use strict';
 // How far a finger may slip and still be a tap.
 const SLACK={touch:9,pen:5,mouse:3},KEEP=90,FRESH=55;
 const away=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y),middle=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
 const MAC=/^(?:Mac|iP)/.test(navigator.platform||'');

 /** ed: what the editor does with it. wake asks for the next frame, and apply is called in it. */
 root.Gestures=function(view,camera,ed){
  // owed: the camera has moved since the last picture, by fingers that were gone before the next one.
  const down=new Map();let g=null,fresh=false,over=null,wheel=null,owed=false;
  const spot=e=>{const r=view.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top,type:e.pointerType||'mouse'}};
  const start=(id,p,more)=>({id,type:p.type,from:{...p},last:{...p},moved:false,track:[],...more});

  view.addEventListener('pointerdown',e=>{
   if(e.button>2||down.size>1||!ed.press())return;
   const p=spot(e);camera.stop();
   try{view.setPointerCapture(e.pointerId)}catch{}
   down.set(e.pointerId,p);over=null;ed.hover(null);
   if(down.size===2){
    if(g?.item)ed.revert();
    const [a,b]=[...down.values()];g={pinch:true,a:{...a},b:{...b},twist:0};return;
   }
   g=start(e.pointerId,p,{hand:e.shiftKey||e.button!==0,found:e.shiftKey||e.button?null:ed.hit(p),track:[[e.timeStamp,p.x,p.y]]});
  });
  view.addEventListener('pointermove',e=>{
   const p=down.get(e.pointerId);
   if(!p){if(!down.size){over=spot(e);ed.wake()}return}
   Object.assign(p,spot(e));fresh=true;
   if(g?.id===e.pointerId){
    g.track.push([e.timeStamp,p.x,p.y]);
    while(g.track.length>2&&e.timeStamp-g.track[0][0]>KEEP)g.track.shift();
   }
   ed.wake();
  });
  view.addEventListener('pointerleave',()=>{over=null;if(!down.size)ed.hover(null)});

  /** Everything since the last frame, once. Tells whether the picture has changed. */
  function apply(){
   let moved=owed;owed=false;
   if(wheel){const w=wheel;wheel=null;if(w.x||w.y)camera.move(w.x,w.y);if(w.by!==1)camera.zoom(w.by,w.at.x,w.at.y);moved=true}
   if(squeeze){const s=squeeze;squeeze=null;camera.pinch(s.at,s.at,s.by,s.turn);moved=true}
   if(over){ed.hover(over);over=null}
   if(!fresh||!g)return moved;
   fresh=false;
   if(g.pinch){
    if(down.size<2)return moved;
    const [p,q]=[...down.values()],{a,b}=g,was=away(a,b)||1,is=away(p,q)||1;
    let turn=0;
    if(!camera.plan&&Math.min(was,is)>44){
     turn=(((Math.atan2(q.y-p.y,q.x-p.x)-Math.atan2(b.y-a.y,b.x-a.x))*180/Math.PI)%360+540)%360-180;
     // Fingers never pinch in a perfectly straight line. The site turns once they clearly do.
     g.twist+=turn;if(!g.turning){if(Math.abs(g.twist)<7)turn=0;else g.turning=true}
    }
    camera.pinch(middle(a,b),middle(p,q),is/was,turn);g.a={...p};g.b={...q};return true;
   }
   const p=down.get(g.id);if(!p)return moved;
   if(!g.moved){
    const far=away(p,g.from),slack=SLACK[g.type];if(far<slack)return moved;
    // It starts where the slack ends, not where the pointer has got to by now. So nothing jumps, and nothing is lost when a picture comes late.
    const k=slack/far,start={...p,x:g.from.x+(p.x-g.from.x)*k,y:g.from.y+(p.y-g.from.y)*k};
    g.moved=true;g.last=start;view.classList.add('drag');
    g.item=!g.hand&&!ed.hand()&&!!g.found&&ed.lift(g.found,start);
   }
   const dx=p.x-g.last.x,dy=p.y-g.last.y;g.last={...p};
   if(g.item)ed.carry(p);
   else if(turns(g))camera.turn(...degrees(dx,dy));
   else camera.move(dx,dy);
   return true;
  }
  const turns=g=>!g.hand&&!ed.hand()&&!camera.plan;
  const degrees=(x,y)=>[x*154/view.clientWidth,y*76/view.clientHeight];

  function end(e,lost){
   const p=down.get(e.pointerId);if(!p)return;
   if(!lost){Object.assign(p,spot(e));fresh=true;owed=apply()}
   down.delete(e.pointerId);const was=g;
   if(was?.pinch){
    // The finger that stays longer starts again, and only after a clear movement.
    const rest=[...down][0];g=rest?start(rest[0],rest[1],{after:true}):null;ed.wake();return;
   }
   if(was?.id!==e.pointerId)return;
   g=null;view.classList.remove('drag');
   if(was.item){if(lost)ed.revert();else ed.drop()}
   else if(was.moved&&!lost){
    const t=was.track,first=t[0],last=t.at(-1),ms=last?last[0]-first[0]:0;
    if(ms>12&&e.timeStamp-last[0]<FRESH){
     const turn=turns(was),vx=(last[1]-first[1])/ms,vy=(last[2]-first[2])/ms;
     camera.flick(...(turn?degrees(vx,vy):[vx,vy]),turn);
    }
   }else if(!was.moved&&!lost&&!was.hand&&!was.after)ed.tap(was.from,was.found);
   ed.wake();
  }
  view.addEventListener('pointerup',e=>end(e,false));
  view.addEventListener('pointercancel',e=>end(e,true));
  view.addEventListener('lostpointercapture',e=>end(e,true));
  view.addEventListener('contextmenu',e=>e.preventDefault());

  /** A wheel turns in clicks of a fixed size: 120 on Windows, a multiple of 12 with an uneven rest on a Mac. A trackpad sends many
      small steps, also sideways. The first step decides for the whole movement. */
  let last=-1e4,clicks=false;
  function byWheel(e){
   if(e.timeStamp-last>250){
    const n=Math.abs(e.wheelDeltaY||0);
    clicks=e.deltaMode!==0||(!e.deltaX&&n>0&&(MAC?n%12===0&&e.deltaY*4%1!==0:n%120===0));
   }
   last=e.timeStamp;return clicks;
  }
  view.addEventListener('wheel',e=>{
   e.preventDefault();if(down.size||!ed.press())return;
   const at=spot(e),line=e.deltaMode===1?16:e.deltaMode===2?view.clientHeight:1,dx=e.deltaX*line,dy=e.deltaY*line;
   camera.stop();
   const pinching=e.ctrlKey||e.metaKey,wheels=byWheel(e);
   if(wheels){camera.zoom(Math.exp(-Math.max(-160,Math.min(160,dy))*.0026),at.x,at.y,true);ed.wake();return}
   wheel??={x:0,y:0,by:1};wheel.at=at;
   if(pinching)wheel.by*=Math.exp(-Math.max(-60,Math.min(60,dy))*.0105);else{wheel.x-=dx;wheel.y-=dy}
   ed.wake();
  },{passive:false});

  // Safari reports a pinch on a trackpad in its own way. On glass it sends the same events next to the fingers themselves.
  let pinch=null,squeeze=null;
  const own=e=>{e.preventDefault();return !down.size};
  view.addEventListener('gesturestart',e=>{if(own(e)&&ed.press()){camera.stop();pinch={scale:1,turn:0,off:0}}});
  view.addEventListener('gesturechange',e=>{
   if(!own(e)||!pinch)return;
   const at=spot(e),turn=e.rotation-pinch.turn;pinch.turn=e.rotation;pinch.off+=turn;
   squeeze??={by:1,turn:0};squeeze.at=at;squeeze.by*=e.scale/pinch.scale;if(!camera.plan&&Math.abs(pinch.off)>7)squeeze.turn+=turn;pinch.scale=e.scale;ed.wake();
  });
  view.addEventListener('gestureend',e=>{own(e);pinch=null});

  return {apply,get held(){return !!g?.moved||!!g?.pinch||!!pinch}};
 };
})(globalThis);
