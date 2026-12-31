/* One-image calibration on a visible rectangular patch of floor. The photograph
   stays in this dialog. Only object footprints and map coordinates are exported. */
(function(root){
  'use strict';
  const engine=typeof MapEngine!=='undefined'?MapEngine:
    typeof module==='object'&&module.exports?require('./projection.js'):null;
  const rounded=n=>Math.round(n*1000)/1000;
  const inUnit=n=>Number.isFinite(n)&&n>=0&&n<=1;
  const fit=n=>Math.min(1,Math.max(0,n));
  const kinds=['counter','bar','rack','shelf','machine','desk','table','round','chair','bed','sofa','sink','fridge','column','plant','crate','stairs','wall','door','window','room','parking','car','tree','conveyor','building'];
  const labels={bar:'Bar',round:'Round table',shelf:'Shelving',fridge:'Refrigerator',rack:'Storage rack',room:'Zone'};
  const caption=k=>labels[k]||k[0].toUpperCase()+k.slice(1);
  const value=(s,max=80)=>String(s||'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,max);
  const reject=msg=>{throw new RangeError(msg)};
  function check(c){
    if(!Array.isArray(c)||c.length!==4||c.some(p=>!Array.isArray(p)||p.length!==2||!p.every(inUnit)))reject('Mark four corners inside the photo.');
    if(c[0][0]>=c[1][0]||c[3][0]>=c[2][0]||c[0][1]+c[1][1]>=c[2][1]+c[3][1])
      reject('Start at the back left and continue clockwise. Use Undo to correct a corner.');
    for(let i=0;i<4;i++){
      const [x,y]=c[i],[u,v]=c[(i+1)%4],[s,t]=c[(i+2)%4];
      if((u-x)*(t-y)-(v-y)*(s-x)<.0025||Math.hypot(x-u,y-v)<.025)
        reject('Select a larger rectangle with four distinct corners in clockwise order.');
    }
    engine.project(c,{x:.5,y:.5});
    return c;
  }
  function dimensions(width,depth){
    if(![width,depth].every(n=>Number.isFinite(n)&&n>=8&&n<=2000))
      reject('Enter both dimensions in feet, from 8 to 2,000.');
    return {width,depth};
  }
  function floor(c,p){
    if(!inUnit(p.x)||!inUnit(p.y))reject('Choose a point inside the photo.');
    const q=engine.unproject(check(c),p);
    if(!inUnit(q.x)||!inUnit(q.y))reject('Choose a point inside the blue floor outline.');
    return q;
  }
  function box(a,b,width,depth){
    dimensions(width,depth);
    if(![a.x,a.y,b.x,b.y].every(inUnit))reject('Keep the fixture inside the floor outline.');
    const x1=Math.min(a.x,b.x)*width,x2=Math.max(a.x,b.x)*width;
    const y1=Math.min(a.y,b.y)*depth,y2=Math.max(a.y,b.y)*depth;
    if(x2-x1<.05||y2-y1<.05)reject('Select the diagonally opposite floor corner of the fixture.');
    const x=rounded((x1+x2)/2), y=rounded((y1+y2)/2);
    const w=rounded(Math.min(x2-x1,2*x,2*(width-x))-.001);
    const d=rounded(Math.min(y2-y1,2*y,2*(depth-y))-.001);
    return {x,y,w,d,angle:0};
  }
  function output({width,depth,title,area,walls,items}) {
    dimensions(width,depth);
    const objects=[],pins=[];
    if(walls){
      objects.push({kind:'wall',x:width/2,y:.1,w:width,d:.2,angle:0,label:''});
      for(const x of [.1,width-.1])objects.push({kind:'wall',x,y:depth/2,w:depth,d:.2,angle:90,label:''});
    }
    for(const item of items){
      if(item.kind==='pin'){
        const {x,y}=item.a;
        if(!inUnit(x)||!inUnit(y))reject('Place devices within the outline.');
        const type=value(item.type)||'Monitor',where=value(item.where,180)||'Location '+(pins.length+1);
        const p={type,x:Math.min(width,rounded(x*width)),y:Math.min(depth,rounded(y*depth)),where,note:'',group:''};
        if(pins.some(q=>q.x===p.x&&q.y===p.y))reject('A marker is already here. Choose a nearby point.');
        pins.push(p);
      }else{
        if(!kinds.includes(item.kind))reject('Select a valid fixture.');
        objects.push({kind:item.kind,...box(item.a,item.b,width,depth),label:value(item.label)||caption(item.kind)});
      }
    }
    if(objects.length>300||pins.length>500)reject('A map supports 300 objects and 500 locations. Start a second area for the rest.');
    return {title:value(title)||'Untitled site',area:value(area)||'Photo survey',width,depth,objects,pins,
      assumptions:['Manual photo trace using a flat rectangular floor and user-supplied dimensions. Verify the location of each point on site.',
        'Perspective and lens distortion can affect accuracy. Unseen areas are excluded.']};
  }
  if(typeof module==='object'&&module.exports)module.exports={check,dimensions,floor,box,output};
  const css=`
    :host{all:initial;color-scheme:dark}
    *{box-sizing:border-box}
    [hidden]{display:none!important}
    dialog{position:fixed;inset:0;margin:auto;padding:0;width:min(1180px,96vw);max-width:none;max-height:96vh;max-height:96dvh;border:1px solid #364351;border-radius:19px;background:#11161c;color:#f9fafc;box-shadow:0 30px 90px #000a;overflow:auto;overscroll-behavior:contain;font:14px/1.45 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
    dialog::backdrop{background:#030609d9;backdrop-filter:blur(8px)}
    button,input,select{font:inherit;min-width:0;min-height:43px;border:1px solid #35414c;border-radius:9px;padding:9px 12px;color:#fff;background:#1d2530}
    button{cursor:pointer;font-weight:600;transition:background .15s,border-color .15s;touch-action:manipulation}
    button:hover:enabled{border-color:#9eacbb;background:#293848}
    button:disabled{cursor:default;opacity:.42}
    button.primary{background:#f41b42;border-color:#ff405d}
    button.primary:hover:enabled{background:#dc1036;border-color:#ff627a}
    button[aria-pressed=true]{background:#42202d;border-color:#ff4564;box-shadow:inset 0 -2px #f41b42}
    button:focus-visible,input:focus,select:focus,#stage:focus-visible{outline:2px solid #96dcff;outline-offset:3px}
    input,select{display:block;width:100%;background:#0b1016;margin-top:5px;font-size:16px}
    input::placeholder{color:#8291a2}
    input:read-only{color:#b7c6d9;border-color:#27313b}
    label{display:block;color:#d8e1ec;font-weight:500;font-size:13px}
    label.check{display:flex;align-items:center;gap:10px;font-size:13px}
    input[type=checkbox]{accent-color:#f41b42;margin:0;min-height:0;flex:none;width:18px;height:18px}
    header,footer,.row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
    header,footer{justify-content:space-between;padding:15px 20px}
    header{border-bottom:1px solid #28313b}
    footer{border-top:1px solid #28313b}
    .row>*{flex:1}
    h2,h3,p{margin:0}
    h2{font-size:20px;letter-spacing:-.45px}
    h3{font-size:20px;font-weight:650;letter-spacing:-.5px;line-height:1.22}
    small,p{font-size:13px;color:#b5c2d1}
    .tag{color:#a7cce4;text-transform:uppercase;letter-spacing:1.7px;font-size:10px;font-weight:700}
    .tag:before{content:"";display:inline-block;width:14px;height:2px;background:#ff3155;vertical-align:middle;margin-right:8px}
    main{display:grid;grid-template-columns:minmax(0,1fr) 307px}
    section{display:grid;grid-template-rows:minmax(0,1fr) auto;background:#090e14;min-width:0}
    #viewport{position:relative;height:clamp(240px,56vh,650px);display:flex;align-items:center;justify-content:center;padding:14px;min-width:0}
    #stage{position:relative;cursor:crosshair;touch-action:manipulation;user-select:none;-webkit-user-select:none;outline:none;max-width:100%;max-height:100%;overflow:hidden;border-radius:6px}
    #stage img,#stage svg{display:block;position:absolute;width:100%;height:100%;inset:0;pointer-events:none;user-select:none}
    #stage svg{overflow:visible}
    #pins span{position:absolute;display:grid;place-items:center;transform:translate(-50%,-50%);width:24px;height:24px;border-radius:50%;font-weight:700;font-size:11px;box-shadow:0 1px 7px #08121bb0,0 0 12px #ff244c88;background:#da143c;color:#fff;border:1.5px solid white;pointer-events:none}
    #pins span.corner{background:#153749;border:2px solid #a3ebff;box-shadow:0 0 6px #001728}
    #pins span.first{background:#12877b;border:2px solid #baffe9;box-shadow:0 0 6px #001728}
    aside{display:flex;flex-direction:column;gap:13px;padding:20px 20px 15px;min-width:0;border-left:1px solid #28313b}
    fieldset{border:none;min-width:0;margin:0;padding:0;display:grid;gap:12px}
    #status{display:flex;justify-content:space-between;padding:12px 18px;border-top:1px solid #24313d;gap:10px;align-items:center}
    #counts{color:#a4d8ef;font-size:12px;font-variant-numeric:tabular-nums}
    #message{color:#ffbd9e}
    .actions{display:flex;gap:8px}
    .quiet{background:none;border-color:#36424e}
    .muted{color:#95a6b9;max-width:640px}
    #mini{display:block;height:104px;max-width:100%;margin:auto;background:#0c131b;border:1px solid #42586a;border-radius:3px}
    @media(max-width:760px){
      main{grid-template-columns:1fr}#viewport{height:clamp(180px,39vh,430px);padding:6px}
      header,footer,aside{padding:12px 14px;gap:9px}
      dialog{border-radius:13px}aside{border-left:none;display:grid;grid-template-columns:1fr}
      #status{padding:8px 12px;flex-wrap:wrap}
      #mini{display:none}h2,h3{font-size:18px}
      button{min-height:44px}footer .actions{width:100%}footer button{flex:1}
    }`;
  const markup=`
    <dialog aria-labelledby="trace-title">
      <header>
        <div><div class="tag">Manual mapping</div><h2 id="trace-title">Trace a room photo</h2></div>
        <button id="cancel" class="quiet" type="button">Cancel</button>
      </header>
      <main>
        <section>
          <div id="viewport">
            <div id="stage" role="application" tabindex="0" aria-label="Room photograph. Tap to mark. Keyboard users can move the crosshair with arrow keys and press Enter.">
              <img draggable="false" alt="Room to map">
              <svg id="lines" aria-hidden="true" viewBox="0 0 1000 1000" preserveAspectRatio="none"></svg>
              <div id="pins" aria-hidden="true"></div>
            </div>
          </div>
          <div id="status">
            <div id="counts" role="status"></div>
            <div class="actions"><button id="undo" class="quiet">Undo</button><button id="reset" class="quiet">Reset</button></div>
          </div>
        </section>
        <aside>
          <div class="tag" id="step">Step 1 of 2</div>
          <h3 id="hint" aria-live="polite"></h3>
          <p role="alert" id="message" hidden></p>
          <fieldset id="measure">
            <p>Choose four visible corners of one flat rectangular floor. Start at the back left and work clockwise. If a corner is hidden, retake the photo or use a smaller visible rectangle.</p>
            <div class="row">
              <label>Width (ft)<input id="width" type="number" min="8" max="2000" step="any" inputmode="decimal" placeholder="Left to right"></label>
              <label>Depth (ft)<input id="depth" type="number" min="8" max="2000" step="any" inputmode="decimal" placeholder="Back to front"></label>
            </div>
            <p>Use known dimensions, 8 to 2,000 feet. The image alone cannot establish scale.</p>
            <label>Area name<input id="area" maxlength="80" placeholder="e.g. Prep room"></label>
            <label class="check"><input type="checkbox" id="walls">Include back and side walls</label>
          </fieldset>
          <fieldset id="annotate" hidden>
            <div class="row"><button id="pin" aria-pressed="true">Marker</button><button id="object" aria-pressed="false">Fixture</button></div>
            <label id="typeLabel">Device or service point<input id="type" list="devices" maxlength="80" value="Monitor" autocomplete="off"></label>
            <datalist id="devices"><option>Monitor</option><option>Floor drain</option><option>Bait station</option><option>Insect light</option><option>Trap</option><option>Snap trap</option><option>Inspection point</option></datalist>
            <label id="objLabel" hidden>Fixture<select id="kind"></select></label>
            <label><span id="labelText">Public location</span><input maxlength="180" id="where" placeholder="e.g. Behind bar"></label>
            <p id="guide"></p>
            <svg id="mini" aria-label="Overhead plan preview" role="img"></svg>
          </fieldset>
        </aside>
      </main>
      <footer>
        <small class="muted">Manual trace only. This tool keeps the photo on this device and saves only the drawing.</small>
        <div class="actions"><button id="back" class="quiet" hidden>Adjust floor</button><button id="accept" class="primary">Set floor</button></div>
      </footer>
    </dialog>`;
  function open(dataUrl,{onAccept=()=>{},onCancel=()=>{}}={}){
    const host=document.createElement('div'), shadow=host.attachShadow({mode:'open'});
    shadow.innerHTML='<style>'+css+'</style>'+markup;
    const $=id=>shadow.getElementById(id), dlg=shadow.querySelector('dialog'),img=shadow.querySelector('img');
    const c=[],items=[],titles=['back left','back right','front right','front left'];
    let marked=false, mode='pin', pending=null, crosshair=null, closed=false, ready=false, confirmReset=false, previous=null;
    function close(data){
      if(closed)return;
      closed=true;
      observer?.disconnect();
      window.removeEventListener('resize',resize);
      dlg.close();host.remove();img.removeAttribute('src');
      if(data)onAccept(data);else onCancel();
    }
    function resize(){
      if(!ready||closed)return;
      const vp=$('viewport'), W=vp.clientWidth-28,H=vp.clientHeight-28;
      const scale=Math.min(W/img.naturalWidth,H/img.naturalHeight);
      $('stage').style.width=Math.max(1,img.naturalWidth*scale)+'px';
      $('stage').style.height=Math.max(1,img.naturalHeight*scale)+'px';
    }
    function error(msg=''){
      $('message').textContent=msg;$('message').hidden=!msg;
    }
    function resetLabel(){
      confirmReset=false;$('reset').textContent='Reset';
    }
    const dims=()=>dimensions(+$('width').value,+$('depth').value);
    const data=()=>({...dims(),area:$('area').value,walls:$('walls').checked,items});
    const svg=(target,tag,attr)=>{
      const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for(const [name,val] of Object.entries(attr))node.setAttribute(name,val);
      target.appendChild(node);
    };
    const line=(target,points,stroke,fill='none',width=1.25,tag='polyline')=>svg(target,tag,{
      points:points.map(p=>[p.x*1000,p.y*1000].join(',')).join(' '),stroke,fill,'stroke-width':width,
      'vector-effect':'non-scaling-stroke','stroke-linejoin':'round'
    });
    function point(p,label,cls){
      const node=document.createElement('span');node.textContent=label;node.className=cls;
      node.style.left=fit(p.x)*100+'%';node.style.top=fit(p.y)*100+'%';
      $('pins').appendChild(node);
    }
    const project=p=>engine.project(c,p);
    function draw(){
      const screen=$('lines'), mini=$('mini'), pts=c.map(([x,y])=>({x,y}));
      screen.replaceChildren();mini.replaceChildren();$('pins').replaceChildren();
      if(c.length>1)line(screen,pts,'#a3e7ff',c.length===4?'#58ccff19':'none',2,c.length===4?'polygon':'polyline');
      if(c.length===4){
        for(let i=1;i<5;i++){
          line(screen,[project({x:0,y:i/5}),project({x:1,y:i/5})],'#a6e7ff88','none',.8);
          line(screen,[project({x:i/5,y:0}),project({x:i/5,y:1})],'#a6e7ff88','none',.8);
        }
      }
      pts.forEach((p,i)=>point(p,i+1,'corner'));
      if(marked){
        const {width,depth}=dims();
        mini.setAttribute('viewBox','0 0 '+width+' '+depth);
        mini.style.width=Math.min(244,104*width/depth)+'px';
        mini.style.height=Math.min(104,244*depth/width)+'px';
        let n=0;
        for(const item of items){
          if(item.kind==='pin')continue;
          const {a,b}=item;
          line(screen,[a,{x:b.x,y:a.y},b,{x:a.x,y:b.y}].map(project),'#8df0d7','#31c8ac40',1.5,'polygon');
          svg(mini,'rect',{x:Math.min(a.x,b.x)*width,y:Math.min(a.y,b.y)*depth,
            width:Math.abs(a.x-b.x)*width,height:Math.abs(a.y-b.y)*depth,fill:'#396272',stroke:'#8ee9ff',
            'stroke-width':.8,'vector-effect':'non-scaling-stroke'});
        }
        for(const item of items){
          if(item.kind!=='pin')continue;
          point(project(item.a),++n,'');
          svg(mini,'circle',{cx:item.a.x*width,cy:item.a.y*depth,r:Math.max(depth/104,width/244)*3.1,
            fill:'#fa2455',stroke:'#ffc6cf','stroke-width':.8,'vector-effect':'non-scaling-stroke'});
        }
      }
      if(pending)point(project(pending),'1','first');
      if(crosshair){
        const {x,y}=crosshair;
        line(screen,[{x:0,y},{x:1,y}],'#fff');line(screen,[{x,y:0},{x,y:1}],'#fff');
      }
    }
    function update(){
      const device=mode==='pin', count=items.filter(i=>i.kind==='pin').length,fixtures=items.length-count;
      $('measure').hidden=marked;$('annotate').hidden=!marked;$('back').hidden=!marked;
      $('step').textContent=marked?'Step 2 of 2':'Step 1 of 2';
      $('hint').textContent=marked?(device?'Tap the floor below a device':pending?'Tap the opposite corner':'Tap a fixture’s floor corner'):
        c.length===4?'Check the floor outline':'Mark the '+titles[c.length]+' corner';
      $('counts').textContent=marked?count+' marker'+(count===1?'':'s')+' · '+fixtures+' fixture'+(fixtures===1?'':'s')+' · '+$('width').value+' × '+$('depth').value+' ft':c.length+' of 4 floor corners';
      $('pin').setAttribute('aria-pressed',device);$('object').setAttribute('aria-pressed',!device);
      $('objLabel').hidden=device;$('typeLabel').hidden=!device;
      $('labelText').textContent=device?'Public location':'Public fixture label';
      $('where').placeholder=device?'e.g. Behind the bar':caption($('kind').value);
      $('guide').textContent=device?'Tap each location on the floor plane. For wall-mounted equipment, mark the point directly below it.':
        'Choose opposite corners of the base on the floor. Footprints follow the room axes. Adjust rotation later in the editor.';
      $('undo').disabled=!ready||!(marked?(items.length||pending):c.length);
      $('reset').disabled=!ready||!c.length;
      $('accept').textContent=marked?'Use drawing':'Set floor';
      $('accept').disabled=!ready||c.length!==4||!!pending;
      $('kind').disabled=!!pending;
      $('back').disabled=!!pending;
      draw();
    }
    function pick(p){
      if(!ready||closed)return;
      resetLabel();error();
      try{
        if(!marked){
          if(c.length===4)reject('Choose Set floor or Undo to correct a corner.');
          if(c.some(([x,y])=>Math.hypot(x-p.x,y-p.y)<.025))reject('Choose a different corner.');
          if(c.length===3)check([...c,[p.x,p.y]]);
          c.push([p.x,p.y]);
        }else{
          const a=floor(c,p);
          if(mode==='object'&&!pending){pending=a;update();return;}
          const obj=mode==='pin'?{kind:'pin',a,type:$('type').value,where:$('where').value}:
            {kind:$('kind').value,a:pending,b:a,label:$('where').value};
          output({...data(),items:[...items,obj]});
          items.push(obj);pending=null;
          if(mode==='object')$('where').value='';
        }
        update();
      }catch(e){error(e.message);}
    }
    $('stage').onclick=e=>{
      const r=$('stage').getBoundingClientRect();if(!r.width||!r.height)return;
      crosshair=null;
      pick({x:fit((e.clientX-r.left)/r.width),y:fit((e.clientY-r.top)/r.height)});
    };
    $('stage').onkeydown=e=>{
      if(!ready||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter',' '].includes(e.key))return;
      e.preventDefault();e.stopPropagation();
      crosshair=crosshair||{x:.5,y:.5};
      const step=e.shiftKey ? .05 : .005;
      if(e.key==='Enter'||e.key===' '){pick({...crosshair});return;}
      crosshair.x=fit(crosshair.x+step*((e.key==='ArrowRight')-(e.key==='ArrowLeft')));
      crosshair.y=fit(crosshair.y+step*((e.key==='ArrowDown')-(e.key==='ArrowUp')));
      draw();
    };
    $('accept').onclick=()=>{
      if(marked){
        if(!items.length&&!$('walls').checked){error('Add a marker or fixture first. To draw only the room, select Adjust floor and include the walls.');return;}
        let result;
        try{result=output(data())}catch(e){error(e.message);return;}
        close(result);return;
      }
      try{
        check(c);dims();
        if(previous){
          // Retain source pixel positions while changing the calibration.
          const reproject=p=>floor(c,engine.project(previous,p));
          const patched=items.map(item=>item.kind==='pin'?{...item,a:reproject(item.a)}:{...item,a:reproject(item.a),b:reproject(item.b)});
          output({...data(),items:patched});
          items.splice(0,items.length,...patched);
          previous=null;
        }
      }catch(e){error(previous?'The revised floor does not contain all existing marks. Adjust the outline or reset the drawing.':e.message);return;}
      marked=true;crosshair=null;resetLabel();error();update();
    };
    $('cancel').onclick=()=>close();
    dlg.oncancel=e=>{e.preventDefault();close();};
    dlg.addEventListener('keydown',e=>e.stopPropagation());
    $('undo').onclick=()=>{
      if(pending)pending=null;
      else if(marked)items.pop();else c.pop();
      resetLabel();error();update();
    };
    $('reset').onclick=()=>{
      if(!confirmReset&&items.length){
        confirmReset=true;$('reset').textContent='Clear drawing';error('Clear all fixtures, markers and corners? Select Clear drawing to confirm.');return;
      }
      c.length=items.length=0;marked=false;previous=null;pending=null;crosshair=null;resetLabel();error();update();
    };
    $('back').onclick=()=>{
      if(items.length)previous=c.map(p=>p.slice());
      marked=false;resetLabel();error();update();
    };
    for(const name of ['pin','object'])$(name).onclick=()=>{
      if(name!==mode){mode=name;pending=null;$('where').value='';}
      resetLabel();error();update();
    };
    for(const kind of kinds)$('kind').append(new Option(caption(kind),kind));
    $('kind').onchange=()=>{resetLabel();error();update();};
    img.onload=()=>{if(!closed){ready=true;resize();update();}};
    img.onerror=()=>{if(!closed)error('Could not open the photograph. Try a JPEG, PNG or WebP image.');};
    const observer=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;
    document.body.appendChild(host);dlg.showModal();update();
    observer?.observe($('viewport'));window.addEventListener('resize',resize);
    if(typeof dataUrl==='string'&&/^data:image\/(?:jpe?g|png|webp|avif);base64,/i.test(dataUrl))img.src=dataUrl;
    else img.onerror();
    return {cancel:()=>close()};
  }
  root.PhotoTrace=Object.freeze({open});
})(globalThis);
