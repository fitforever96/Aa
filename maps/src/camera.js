/* The camera: where it looks now, where it is going, and how it gets there. It knows nothing of the page, so it is tested by itself.
   angle and pitch are degrees, x and y parts of the stage, so a turned phone keeps the same spot in view. From straight above it is the plan.

   A finger moves the camera at once. Buttons, keys and the two views only set a goal, and the camera swings there like a
   damped spring. Both add up, so any movement can be taken over at any moment and nothing ever jumps. */
(function(root){
 'use strict';
 const lim=(n,min,max)=>Math.min(max,Math.max(min,n)),AXES=['angle','pitch','size','x','y'];
 const LOW=25,HIGH=80,PLAN=90,NEAR=Math.log(20),FAR=Math.log(.55);
 const PULL=.018,REST={angle:.02,pitch:.02,size:.0006,x:.0002,y:.0002};

 /** lens(view): the scene's lens for this map. stage(): width and height in CSS pixels. still(): the rep wants no movement. */
 root.Camera=function({lens,stage,still=()=>false}){
  const now={angle:-16,pitch:52,size:0,x:0,y:0},goal={...now},speed={angle:0,pitch:0,size:0,x:0,y:0};
  // hold keeps a spot of the site under a spot of the stage. coast is what is left of a flick.
  let plan=false,home={angle:-16,pitch:52},hold=null,coast=null;

  const view=(v=now)=>{const [W,H]=stage();return {plan:v.pitch>PLAN-.01,angle:v.angle,pitch:v.pitch,zoom:Math.exp(v.size),panX:v.x*W,panY:v.y*H}};
  const bound=v=>{const far=.485*Math.exp(v.size);v.x=lim(v.x,-far,far);v.y=lim(v.y,-far,far)};
  const add=(x,y)=>{for(const v of [now,goal]){v.x+=x;v.y+=y;bound(v)}};
  const spot=(x,y)=>{const p=lens(view()).floor(x,y);return {x,y,u:p.x,v:p.y}};
  const keep=h=>{hold=h;speed.x=speed.y=0};
  /** Moves the picture so that this spot of the site is where it was, or where it should be. */
  function put(h){const [W,H]=stage(),[X,Y]=lens(view()).point(h.u,h.v);add((h.x-X)/W,(h.y-Y)/H)}
  function settle(){Object.assign(now,goal);for(const k of AXES)speed[k]=0;if(hold)put(hold);hold=coast=null}

  function step(ms){
   if(still()){settle();return false}
   let moving=false;
   if(coast){
    const c=coast,left=Math.exp(-ms/c.fade);
    if(c.turn)turn(c.x*ms,c.y*ms);else move(c.x*ms,c.y*ms);
    c.x*=left;c.y*=left;
    if(Math.hypot(c.x,c.y)<c.end)coast=null;moving=true;
   }
   const left=Math.exp(-PULL*ms);let swinging=false;
   for(const k of AXES){
    if(hold&&(k==='x'||k==='y'))continue;
    const off=now[k]-goal[k];if(!off&&!speed[k])continue;
    const c=speed[k]+PULL*off;
    now[k]=goal[k]+(off+c*ms)*left;speed[k]=(speed[k]-PULL*c*ms)*left;
    if(Math.abs(now[k]-goal[k])<REST[k]&&Math.abs(speed[k])<REST[k]*.05){now[k]=goal[k];speed[k]=0}else swinging=true;
   }
   if(hold){put(hold);goal.x=now.x;goal.y=now.y;if(!swinging)hold=null}
   return moving||swinging;
  }
  /** Around the middle of what is on the stage. The whole site turns around its own middle. */
  function turn(da,dp){
   const [W,H]=stage();let h=null;
   if(now.size>.03||Math.hypot(now.x,now.y)>.01){
    const l=lens(view()),p=l.floor(W/2,H/2),u=lim(p.x,0,l.w),v=lim(p.y,0,l.d),[x,y]=l.point(u,v);h={x,y,u,v};
   }
   // On its way down from the plan the camera may still be steeper than 3D ever is.
   now.pitch=lim(now.pitch+dp,LOW,Math.max(HIGH,now.pitch));goal.pitch=lim(goal.pitch+dp,LOW,HIGH);
   now.angle+=da;goal.angle+=da;
   if(h)put(h);
  }
  function move(dx,dy){const [W,H]=stage();if(hold){hold.x+=dx;hold.y+=dy}else add(dx/W,dy/H)}
  /** Closer or farther, with the spot under the pointer staying where it is. */
  function zoom(by,x,y,swing=false){
   const h=spot(x,y);
   goal.size=lim(goal.size+Math.log(by),FAR,NEAR);
   if(swing&&!still()){keep(h);return}
   now.size=goal.size;speed.size=0;hold=null;put(h);
  }
  /** Two fingers: from where they were to where they are. */
  function pinch(from,to,by,da){
   const h=spot(from.x,from.y);hold=null;
   for(const v of [now,goal]){v.size=lim(v.size+Math.log(by),FAR,NEAR);v.angle+=da}
   h.x=to.x;h.y=to.y;put(h);
  }
  /** Plan or 3D. A part of the site that was looked at closely stays in view; all shows the whole site. */
  function look(above,all=false){
   const [W,H]=stage();plan=above;coast=null;
   const to=above?0:home.angle;goal.angle=now.angle+((to-now.angle)%360+540)%360-180;goal.pitch=above?PLAN:home.pitch;
   if(all||goal.size<.05){goal.size=goal.x=goal.y=0;hold=null}else keep(spot(W/2,H/2));
   if(still())settle();
  }
  return {
   step,turn,move,zoom,pinch,look,view,settle,
   /** Starts anew for a map with this direction of view. */
   open(above,angle,pitch){home={angle,pitch};plan=above;hold=coast=null;Object.assign(goal,{angle:above?0:angle,pitch:above?PLAN:pitch,size:0,x:0,y:0});settle()},
   /** What a finger leaves behind when it lets go, in degrees or pixels for each millisecond. */
   flick(x,y,turning){const v=Math.hypot(x,y),most=turning?.42:3.2,f=v>most?most/v:1;if(v>(turning?.012:.09)&&!still())coast={x:x*f,y:y*f,turn:turning,fade:turning?210:260,end:turning?.0025:.02}},
   stop(){coast=null},
   /** Moves the goal by keys: the camera follows smoothly while a key is held down. */
   nudge(da,dp,dx=0,dy=0){coast=null;hold=null;goal.angle+=da;if(dp)goal.pitch=lim(goal.pitch+dp,LOW,HIGH);goal.x+=dx;goal.y+=dy;bound(goal);if(still())settle()},
   home(angle,pitch){home={angle,pitch}},
   get plan(){return plan},
   get resting(){return !coast&&!hold&&AXES.every(k=>now[k]===goal[k]&&!speed[k])}
  };
 };
})(globalThis);
