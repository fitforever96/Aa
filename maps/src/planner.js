/* Local schematic drafts. No inference service, photo interpretation or measured survey.
   North = top. Coordinates and dimensions in feet; positive angles clockwise. */
(function (root) {
  'use strict';
  const round=n=>Math.round(n*1000)/1000, limit=(x,min,max)=>Math.max(min,Math.min(x,max));
  const clean=s=>String(s||'').replace(/[\u0000-\u001f]/g,' ').trim();
  const nums='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
  const tens='_.__.twenty.thirty.forty.fifty.sixty.seventy.eighty.ninety'.split('.');
  const digits=s=>s.toLowerCase().replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[ -](one|two|three|four|five|six|seven|eight|nine))?\b/g,(_,a,b)=>tens.indexOf(a)*10+(b?nums.indexOf(b):0))
    .replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)\b/g,m=>nums.indexOf(m)).replace(/\b(a|[1-9]) hundred(?: and)?(?: ([0-9]{1,2})\b)?/g,(_,a,b)=>(a==='a'?100:+a*100)+Number(b||0));
  const across=(count,fn)=>{for(let i=0;i<count;i++)fn((i+.5)/count,i);};
  const quantity=(n,initial=1)=>n?(/^(a|an)$/i.test(n)?1:Number(n)):initial;

  // Draw in the template's own coordinates. Sizes adapt to the entered footprint.
  function draw(key, width, depth, text) {
    const [u,v]=plans[key], sx=width/u,sy=depth/v, objects=[];
    const add=(kind,x,y,w,d,label='',angle=0)=>{
      const side=angle%180!==0;
      const dx=round(x*sx),dy=round(y*sy);
      const ow=Math.min(round(w*sx),round(2*Math.min(dx,width-dx)-.002)),
            od=Math.min(round(d*sy),round(2*Math.min(dy,depth-dy)-.002));
      if(ow<.01||od<.01||objects.length>=300)return;
      objects.push({kind,x:dx,y:dy,w:side?od:ow,d:side?ow:od,angle,label});
    };
    const barStool=(x,y)=>add('chair',x,y,1.45,1.45,'Bar stool');
    const plant=(x,y)=>add('plant',x,y,1.7,1.7,'Planter');
    const table=(x,y)=>{add('round',x,y,3.8,3.8,'Dining table');add('chair',x,y-3.1,2.45,2.15,'Seat');add('chair',x,y+3.1,2.45,2.15,'Seat',180);};
    const wall=(x1,y1,x2,y2)=>add('wall',(x1+x2)/2,(y1+y2)/2,Math.abs(x2-x1)||.32,Math.abs(y2-y1)||.32,'Partition');
    const count=(re,fallback,max)=>{let m=text.match(re);return m?limit(+m[1],0,max):fallback;};
    const edge=(which,items)=>{
      const vertical=which==='east'||which==='west', end=vertical?v:u;
      let s=0;
      function piece(start,finish,kind='wall',label=''){
        const c=(start+finish)/2;
        if(finish<=start)return;
        if(vertical)add(kind,which==='east'?u-.2:.2,c,.4,finish-start,label,90);
        else add(kind,c,which==='south'?v-.2:.2,finish-start,.4,label);
      }
      for(const [a,b,k,l] of items){piece(s,a);piece(a,b,k,l);s=b;}
      // Leave the front edge open for the oblique customer view.
      if(which!=='south')piece(s,end);
    };
    if(!['site','campus','blank'].includes(key)){
      const doorSide=text.match(/\b(?:entrance|door|entry|exit)(?:way)?\s+(?:on|at|to|along|in)\s+(?:the\s+)?(east|west|north|south|left|right|back|front)\b/)?.[1]
        ||text.match(/\b(east|west|north|south|left|right|back|front)\s+(?:wall\s+)?(?:entry|entrance|door|exit)\b/)?.[1];
      const side=({right:'east',left:'west',back:'north',front:'south'})[doorSide]||doorSide||'east';
      for(const which of ['north','west','east','south']){
        const vertical=['west','east'].includes(which),end=vertical?v:u;
        const pieces=which===side&&!/\bno doors?\b/.test(text)?[[end*.78,end*.78+Math.min(4,end*.15),'door','Entrance']]:[];
        if(which==='north'&&['hotel','office','retail','lobby','dining'].includes(key)&&side!=='north')pieces.unshift([u*.69,u*.965,'window','Glazing']);
        if(which==='south'&&pieces.length)pieces.unshift([0,pieces[0][0],'window','Front glazing']);
        edge(which,pieces);
      }
    }
    switch(key){
      case 'hotel': {
        add('shelf',16.5,1.9,31,2.3,'Back bar');
        add('bar',16.8,12.8,31,3.3,'Lobby bar');
        const n=count(/(\d+)\s+(?:bar )?stools?\b/,11,18);
        across(n,f=>barStool(1.3+f*31,15.95));
        const nt=count(/(\d+)\s+(?:round )?tables?\b/,4,4);
        for(let i=0;i<nt;i++)table(i%2?44:37,i<2?6.1:16.8);
        plant(33.5,1.75);plant(40.5,1.75);plant(46.5,22.45);
        break;
      }
      case 'site':{
        add('building',119,56.5,188,69,'Distribution hall');
        across(9,(f,i)=>{const x=33+f*172;add('parking',x,109,18,16,'Loading apron');if(i%3!==1)add('car',x-3,109,7,15,'Delivery van')});
        across(5,f=>add('tree',6,8+f*103,8,8,'Tree'));
        across(6,(f,i)=>{add('parking',231,7+f*105,15,16,'Staff parking');if(i%2===0)add('car',231,7+f*105,13,7,'Car',90);});
        break;
      }
      case 'warehouse':{
        const n=count(/(\d+)\s+(?:(?:rows? of |storage |pallet )*)(?:racks?|shelves|shelving)\b/,6,12);
        across(n,(f,i)=>{const x=12+f*116;add('rack',x,30,Math.min(9,62/n),40,'Rack '+(i+1))});
        across(4,(f,i)=>{const x=7+f*112;add('door',x,79,15,1.3,'Loading dock '+(i+1));add('crate',x+2,62,7,6,'Pallet');add('crate',x-5,68,6,5,'Pallet')});
        add('room',145,14,18,20,'Office');add('stairs',145,37,12,16,'Stairs');
        add('counter',138,65,18,5,'Dispatch');
        break;
      }
      case 'office':{
        wall(20,0,20,12);wall(20,16,20,29);wall(0,17,15.5,17);
        add('table',10,8.6,10,4.5,'Conference table');
        for(const x of [6.5,10,13.5])for(const y of [4.7,12.5])add('chair',x,y,2.2,2.2,'Seat',y>10?180:0);
        add('sink',5,19,7,3,'Break room sink');add('fridge',11,19,3.3,3,'Refrigerator');
        add('counter',9,27.7,13,2.8,'Coffee bar');
        across(4,f=>barStool(2.5+13*f,30.7));
        const desks=count(/(\d+)\s+(?:desks?|workstations?)\b/,6,36);
        const cols=desks<=6?3:Math.ceil(Math.sqrt(desks*1.5)),rows=desks<=6?2:Math.ceil(desks/cols);
        for(let i=0;i<desks;i++){
          const x=21.5+(i%cols+.5)*33/cols, y=1+(Math.floor(i/cols)+.4)*24/rows;
          add('desk',x,y,22.5/cols,6/rows,'Workstation');add('chair',x,y+7/rows,6.3/cols,4.2/rows,'Office chair',180);
        }
        add('sofa',27,30,8,3,'Lounge');add('round',35,30,3.5,3.5,'Side table');add('counter',48,28,11,3.4,'Reception');
        plant(57.6,2.5);plant(22,31);plant(16.5,33);
        break;
      }
      case 'kitchen':{
        add('sink',8,2.5,11,3.4,'Dish sink');add('counter',21.5,2.5,14,3.4,'Prep counter');
        add('machine',34,2.5,9,3.4,'Range');add('fridge',43,3.5,6,5,'Walk-in cooler');
        add('counter',17,12,26,4,'Prep island');add('shelf',42,13,6,10,'Dry storage');
        add('bar',18,22,29,3.4,'Service bar');add('fridge',42,23,6,5,'Refrigerator');
        break;
      }
      case 'dining': {
        add('bar',16,4,26,3,'Bar');across(8,f=>barStool(3+26*f,7.25));
        const n=count(/(\d+)\s+(?:round )?tables?\b/,10,15);
        for(let i=0;i<n;i++)table(6+i%5*10,14+Math.floor(i/5)*9.8);
        add('counter',43.5,5,9,3,'Host stand');plant(50,2);plant(33,5);
        break;
      }
      case 'retail':{
        const n=count(/(\d+)\s+(?:rows? of )?(?:shelves|aisles?|racks?)\b/,5,10);
        across(n,(f,i)=>add('shelf',6+f*52,15,Math.min(4,25/n),20,'Aisle '+(i+1)));
        across(3,(f,i)=>add('counter',6+f*34,32,7,3,'Checkout '+(i+1)));
        add('fridge',60.5,14,3,24,'Cooler',90);add('room',70,10,11,15,'Stockroom');add('desk',69,22,8,3,'Customer service');plant(43,34);
        break;
      }
      case 'lodging': {
        const n=count(/(\d+)\s+(?:guest |resident |patient )?rooms?\b/,8,20);
        const cols=Math.max(1,Math.ceil(n/2)),rw=76/cols;
        for(let i=0;i<n;i++){
          const x=2+(i%cols+.5)*rw,top=i<cols?1:31;
          add('room',x,top+9,rw-.5,18,'Room '+(101+i));add('bed',x,top+7,Math.min(6,rw*.56),9,'Bed');
          add('door',x,top+(i<cols?18:0),Math.min(3,rw*.35),.3,'Room '+(101+i)+' door');
        }
        break;
      }
      case 'factory':{
        for(const y of [18,46]){
          add('conveyor',61,y,66,5,'Production line');
          add('machine',17,y,15,15,'Feeder');add('machine',104,y,15,15,'Packing line');
          across(6,f=>add('column',25+f*68,y-8,1.8,1.8,'Column'));
        }
        across(6,f=>add('crate',8+f*80,64,8,5,'Pallet'));
        add('counter',105,65,15,4,'Dispatch');
        break;
      }
      case 'campus':{
        const n=count(/(\d+)\s+(?:detached )?(?:buildings?|structures?|blocks?)\b/,4,30);
        const cols=Math.max(1,Math.ceil(Math.sqrt(n*1.4))), rows=Math.ceil(n/cols);
        for(let i=0;i<n;i++){
          const x=16+(i%cols+.5)*210/cols,y=4+(Math.floor(i/cols)+.5)*110/rows;
          add('building',x,y,140/cols,64/rows,'Building '+(i+1));
        }
        across(6,f=>{add('parking',12+f*211,133,32,17,'Parking');add('car',10+f*211,133,7,15,'Car');add('tree',7,10+f*109,7,7,'Tree');add('tree',233,10+f*109,7,7,'Tree')});
        break;
      }
      case 'lobby':{
        add('counter',19,8,18,3.8,'Reception desk');add('chair',15,4.75,2,2,'Reception chair');add('chair',23,4.75,2,2,'Reception chair');
        add('sofa',9,19,9,3,'Waiting area');add('sofa',23,19,9,3,'Waiting area');add('round',16,19,3.5,3.5,'Side table');plant(3,3);plant(35,3);plant(31,19);break;
      }
      case 'room': {
        // Unknown businesses receive a shell. Only add fixtures the user mentions.
        const nouns=[
          ['shelf','shel(?:ves|ving|f)'],['bar','bars?'],['counter','counters?'],['desk','desks?'],['table','tables?'],['chair','chairs?'],
          ['sofa','(?:sofas?|couches)'],['sink','sinks?'],['fridge','(?:fridges?|refrigerators?)'],['machine','machines?'],['machine','washers?'],['machine','dryers?'],['machine','ovens?'],['machine','press(?:es)?'],
          ['rack','racks?'],['bed','beds?'],['column','columns?'],['room','rooms?'],['building','buildings?'],['crate','(?:crates?|boxes|pallets?)'],
          ['plant','(?:planters?|potted plants?)'],['conveyor','conveyors?'],['stairs','(?:steps|stairs|staircases?)'],['car','(?:vans?|cars?|trucks?)'],['tree','trees?']
        ];
        const parts=[];
        for(const [k,pattern] of nouns){
          const matched=text.match(new RegExp('(?:\\b(\\d+) +)?\\b('+pattern+')\\b'));
          if(!matched||k==='room'&&!matched[1])continue;
          const after=text.slice(matched.index+matched[0].length).split(/\band\b|[,.;]/)[0].trim();
          const before=text.slice(0,matched.index).split(/\band\b|[,.;]/).pop().trim();
          const side=cardinal(after+' '+before).match(/\b(north|south|west|east)\b/)?.[1];
          const label=({shelves:'shelf',shelving:'shelf',boxes:'box',presses:'press',press:'press',stairs:'stairs',steps:'steps',couches:'couch'})[matched[2]]||matched[2].replace(/s$/,'');
          across(Math.min(80,quantity(matched[1])),()=>parts.push({k,side,label:label[0].toUpperCase()+label.slice(1)}));
        }
        // Leave a clear circulation aisle around fixtures anchored to named walls.
        for(const side of ['north','south','west','east',undefined]){
          const fixtures=parts.filter(item=>item.side===side),n=fixtures.length;
          const cols=Math.max(1,Math.ceil(Math.sqrt(n*1.4))), rows=Math.max(1,Math.ceil(n/cols));
          const reserved=parts.some(item=>item.side),mx=reserved?8:1,my=reserved?7:1;
          fixtures.forEach(({k,label},i)=>{
            const t=(i+.5)/n;
            if(side==='north'||side==='south')add(k,2+36*t,side==='north'?3:25,Math.min(12,28/n),3,label);
            else if(side==='east'||side==='west')add(k,side==='west'?3:37,5+18*t,3,Math.min(9,14/n),label,90);
            else add(k,mx+(i%cols+.5)*(40-2*mx)/cols,my+(Math.floor(i/cols)+.5)*(28-2*my)/rows,Math.min(10,(40-2*mx)*.7/cols),Math.min(6,(28-2*my)*.62/rows),label);
          });
        }
        break;
      }
    }
    if(key==='hotel'&&/\b(?:bar (?:is )?(?:on|along|at) (?:the )?(?:right|east)|tables? (?:on|along|at) (?:the )?(?:left|west))\b/.test(text)){
      for(const o of objects)if(o.kind!=='wall'&&o.kind!=='window'&&o.kind!=='door')o.x=round(width-o.x);
    }
    return objects;
  }

  const plans={
    blank:[40,28,'Empty site'], site:[240,120,'Exterior perimeter'], campus:[240,150,'Site overview'], hotel:[48,24,'Lobby bar'],
    warehouse:[160,80,'Warehouse'], office:[60,36,'Office'], lodging:[80,50,'Resident rooms'], lobby:[38,26,'Reception'],
    kitchen:[48,30,'Kitchen'], dining:[54,40,'Dining room'], retail:[78,40,'Retail floor'], factory:[120,72,'Production floor'], room:[40,28,'Floor plan']
  };
  function classify(s){
    if(/\b(?:blank|empty (?:site|map|plan))\b/.test(s))return 'blank';
    if(/\b(?:campus|buildings|complex|parking lot|neighbou?rhood)\b/.test(s))return 'campus';
    if(/\b(?:warehouse|distribution|packaging|fulfil+ment|depot|storage facility)\b/.test(s))return /\b(?:outside|outdoor|external|exterior|perimeter)\b/.test(s)&&!/\b(?:racks?|shelves|aisles?)\b/.test(s)?'site':'warehouse';
    if(/\b(?:kitchen|dish pit|dishwashing|bakery|food prep|cafeteria)\b/.test(s))return 'kitchen';
    if(/\b(?:bar|pub|taproom|tavern|brewery)\b/.test(s))return 'hotel';
    if(/\b(?:office|offices|workstations|boardroom|headquarters)\b/.test(s))return 'office';
    if(/\b(?:lobby|reception|waiting room|clinic)\b/.test(s))return 'lobby';
    if(/\b(?:hotel|motel|hospital|apartments?|assisted living|multifamily|nursing home|dormitory)\b/.test(s))return 'lodging';
    if(/\b(?:restaurant|cafe|bistro|diner|dining|coffee shop|caf[ée])\b/.test(s))return 'dining';
    if(/\b(?:retail|shop|store|pharmacy|grocery|market|supermarket)\b/.test(s))return 'retail';
    if(/\b(?:production|conveyor|factory|plant|mill|manufacturing|industrial)\b/.test(s))return 'factory';
    return 'room';
  }

  const deviceTypes = [
    ["Floor drain", "(?:floor |trench |bar |kitchen )?drains?"],
    ["Insect light", "(?:(?:insect|fly|uv|ultraviolet) )?(?:light traps?|fly lights?)|(?:insect|uv|fly) lights?|ilts?"],
    ["Bait station", "(?:(?:exterior|interior|outdoor|outside|indoor|external|existing|rodent|rat|mouse|mice|tamper[- ]resistant|locked|secured|perimeter) )*(?:bait )?(?:stations?|bait boxes|bait box)|(?:ebs|rbs)"],
    ["Multi-catch trap", "(?:(?:tin ?cats?|multi[- ]?catch|multiple[- ]?catch|mct)(?: (?:mouse |rodent )?traps?)?)"],
    ["Snap trap", "(?:(?:mouse|rat|rodent) )?snap ?traps?"],
    ["Glue board", "(?:glue|sticky) (?:boards?|traps?)"],
    ["Pheromone trap", "pheromone (?:traps?|monitors?)"],
    ["Insect monitor", "(?:insect|bug|roach|cockroach) (?:traps?|monitors?)"],
    ["Monitor", "(?:(?:rodent|pest|insect|mouse|rat|pheromone) )?(?:monitors?|detectors?|sensors?|monitoring devices?)"],
    ["Trap", "(?:(?:pest|rodent|mouse|mice|fly|rat|mechanical) )?traps?"],
    ["Exclusion point", "(?:entry|exclusion|access) points?"],
    ["Inspection point", "(?:service |inspection |check |control )?(?:points?|locations?)|checkpoints?|devices?|markers?|pins?"]
  ];
  const matcher = new RegExp('\\b(?:(\\d+|a|an)\\s*(?:x\\s+|new\\s+|additional\\s+|more\\s+|existing\\s+)?)?('+deviceTypes.map(x=>x[1]).join('|')+')\\b','gi');
  const nameOf=s=>deviceTypes.find(([,p])=>new RegExp('^(?:'+p+')$','i').test(s))?.[0]||'Inspection point';
  const corners={
    'northwest':[0,0],'northeast':[1,0],'southwest':[0,1],'southeast':[1,1]
  };
  const cardinal=s=>s.replace(/\b(?:rear|back|top)\b/g,'north').replace(/\b(?:front|bottom)\b/g,'south')
    .replace(/\bleft\b/g,'west').replace(/\bright\b/g,'east').replace(/(north|south)[ -]+(east|west)/g,'$1$2')
    .replace(/(west|east)[ -]+(north|south)/g,'$2$1').replace(/\b(nw|ne|sw|se)\b/g,m=>({nw:'northwest',ne:'northeast',sw:'southwest',se:'southeast'})[m]);
  const sideName=side=>side[0].toUpperCase()+side.slice(1);
  const bounds=o=>{
    const a=(o.angle||0)*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a));
    const dx=(o.w*c+o.d*s)/2,dy=(o.w*s+o.d*c)/2;
    return {left:o.x-dx,right:o.x+dx,top:o.y-dy,bottom:o.y+dy};
  };
  function anchorFor(objects,s){
    const aliases={
      door:'entrance|entry|exit|doors?|doorway|dock|gate',sink:'sinks?|wash basin',bar:'bar|pub',counter:'counter|register|checkout|island',
      fridge:'fridge|freezer|refrigerator|cooler',shelf:'shelf|shelves|shelving|aisle',rack:'rack|pallets?',desk:'desk|workstation',
      table:'table|tables',round:'round table|tables?',sofa:'sofa|couch',machine:'machine|range|oven',window:'windows?|glass',stairs:'staircase|stairs',building:'building',column:'column|post|pillar',conveyor:'conveyor|line'
    };
    const matches=objects.filter(o=>o.label&&o.label.length>2&&s.includes(o.label.toLowerCase())).sort((a,b)=>b.label.length-a.label.length);
    const named=matches.find(o=>o.kind!=='room')||matches[0];
    const kind=named?.kind||Object.keys(aliases).find(k=>new RegExp('\\b(?:'+aliases[k]+')\\b','i').test(s));
    if(!kind)return [];
    let anchors=objects.filter(o=>o.kind===kind);
    if(!anchors.length&&kind==='table')anchors=objects.filter(o=>o.kind==='round');
    if(kind==='door'&&/\bdocks?\b/.test(s))anchors=anchors.filter(o=>/dock/i.test(o.label));
    else if(kind==='door'&&/\b(?:entrance|entry|exit)\b/.test(s)&&anchors.some(o=>o.label==='Entrance'))anchors=anchors.filter(o=>o.label==='Entrance');
    if(/\b(?:every|each|all)\b/.test(s))return anchors;
    if(named)return [named];
    if(/\b(?:right|east)\b/.test(s))anchors.sort((a,b)=>b.x-a.x);
    if(/\b(?:left|west)\b/.test(s))anchors.sort((a,b)=>a.x-b.x);
    if(/\b(?:rear|north|top)\b/.test(s))anchors.sort((a,b)=>a.y-b.y);
    if(/\b(?:front|south|bottom)\b/.test(s))anchors.sort((a,b)=>b.y-a.y);
    return anchors.slice(0,1);
  }
  function space(map,pins,ideal,permitObject=false){
    const {width:W,depth:D}=map, min=Math.min(W,D),pad=min*.023;
    const clamp=p=>({x:round(limit(p.x,pad,W-pad)),y:round(limit(p.y,pad,D-pad))}), center=clamp(ideal);
    const test=p=>!pins.some(q=>Math.hypot(q.x-p.x,q.y-p.y)<min*.027)
      &&(permitObject||!map.objects.some(o=>{
        if(o.kind==='room'||o.kind==='parking')return false;
        const {left,right,top,bottom}=bounds(o);
        return p.x>left-min*.008&&p.x<right+min*.008&&p.y>top-min*.008&&p.y<bottom+min*.008;
      }));
    if(test(center))return center;
    // Prefer a short slide over a point concealed by furniture.
    for(let step=1;step<=10;step++){
      for(let j=0;j<16;j++){
        const a=j*Math.PI/8, r=min*.022*step;
        const p=clamp({x:center.x+r*Math.cos(a),y:center.y+r*Math.sin(a)});
        if(test(p))return p;
      }
    }
    // Fall back to a compact offset for very dense diagrams.
    for(let i=0;i<501;i++){
      const p=clamp({x:center.x+min*.003*(i%23-11),y:center.y+min*.003*(Math.floor(i/23)-11)});
      if(!pins.some(q=>Math.abs(q.x-p.x)+Math.abs(q.y-p.y)<.015))return p;
    }
    return null;
  }
  function around(map,n,add){
    const W=map.width,D=map.depth,buildings=map.objects.filter(o=>o.kind==='building'),bldg=buildings.length===1?buildings[0]:null;
    const m=Math.min(W,D)*.06;
    let x1=m,x2=W-m,y1=m,y2=D-m;
    if(bldg){
      const b=bounds(bldg),pad=Math.min(W,D)*.05;
      x1=Math.max(m,b.left-pad);x2=Math.min(W-m,b.right+pad);y1=Math.max(m,b.top-2.65*pad);y2=Math.min(D-m,b.bottom+pad);
    }
    const w=x2-x1,d=y2-y1;
    const nh=Math.max(1,Math.min(Math.floor(n*.5)-1,Math.round(n*w/(w+d)*.5)));
    const nv=Math.floor(n*.5)-nh;
    const pos=(a,b,k,name)=>across(k,(f,i)=>add(a[0]+f*(b[0]-a[0]),a[1]+f*(b[1]-a[1]),name+' perimeter',i+1));
    if(n<=4){[[x1,y1,'Northwest'],[x2,y2,'Southeast'],[x2,y1,'Northeast'],[x1,y2,'Southwest']].slice(0,n).forEach(([x,y,label])=>add(x,y,label+' corner'));return;}
    const tl=[x1,y1],tr=[x2,y1],br=[x2,y2],bl=[x1,y2];
    pos(tl,tr,nh,'North');pos(tr,br,nv,'East');pos(br,bl,nh+n%2,'South');pos(bl,tl,nv,'West');
  }
  function place(map,text){
    let raw=digits(String(text||'').slice(0,10000).replace(/[\r\n]+/g,'; '));
    if(/\b(?:move|delete|remove|reposition|relocate|replace|change|subtract|reduce)\b/.test(raw))return [];
    // "Four traps by the door and two along the back" shares one device noun.
    raw=raw.replace(/\b(and|plus|,)\s+(\d+)\s+(?:more )?(along|on|beside|near|under|by|around|in|at|behind|next to)\b/g,(match,join,n,rel,at)=>{
      const prev=Array.from(raw.slice(0,at).matchAll(matcher)).pop();
      return prev?join+' '+n+' '+prev[2]+' '+rel:match;
    });
    const matches=Array.from(raw.matchAll(matcher));
    // A leading total may introduce its own breakdown. Don't add it twice.
    const totals=new Set();
    for(let i=0;i<matches.length-1;i++){
      const m=matches[i],next=matches[i+1];
      if(!m[1]||!next[1]||!/^\s*(?:total\s*)?[,:(–-]\s*$/.test(raw.slice(m.index+m[0].length,next.index)))continue;
      let sum=0;
      for(let j=i+1;j<matches.length;j++){
        const part=matches[j];
        if(!part[1]||nameOf(part[2])!==nameOf(m[2])||sum>quantity(m[1]))break;
        sum+=quantity(part[1]);
        if(sum===quantity(m[1])&&j>i+1){totals.add(i);break;}
      }
    }
    const pins=[], all=[...(map.pins||[])], W=map.width,D=map.depth;
    if(!W||!D||!Array.isArray(map.objects))return pins;
    const gap=Math.min(W,D)*.06;
    for(let k=0;k<matches.length;k++){
      if(totals.has(k))continue;
      const m=matches[k],type=nameOf(m[2]);
      const start=k?matches[k-1].index+matches[k-1][0].length:0;
      const prefix=raw.slice(start,m.index).split(/[,.;\n]|\b(?:and|also|plus|with)\b/).pop().trim();
      if(/\b(?:no|without|skip|except|avoid|omit|don['’]?t|do not|exclude|zero)\b/.test(prefix))continue;
      if(/^stations?$/.test(m[2])&&!m[1]&&/\b(?:gas|service|charging|work|prep|hand.?washing|sanitation|fuel|train|subway|rail|bus|wash|fire|police|nursing|nurses?)\b/.test(prefix))continue;
      if(/\b(?:staff only|private notes?|internal notes?|confidential)\b/.test(raw.slice(0,m.index).split(/[;.\n]/).pop()))continue;
      if(!m[1]&&/\b(?:where are|how many|where should|are there|what|which|some|multiple|few|several)\b/.test(prefix))continue;
      if(k>0&&/\b(?:near|behind|under|next to|by|around|between|above|beside|at)\s*(?:the)?$/i.test(prefix)&&!m[1])continue;
      const next=matches[k+1]?.index||raw.length;
      let loc=raw.slice(m.index+m[0].length,next).split(/[;\n]|\.(?:\s|$)|\b(?:also|plus)\b/)[0]
        .replace(/[\s.,:]+$/g,'').replace(/\b(?:and |then )?(?:put|add|place|install|set|include|position|mark|map|show|draw|route|with|and|then)\s*$/,'').replace(/[\s.,:]+$/g,'').trim();
      if(!loc&&/\b(?:by|along|on|behind|under|at|around|near|in|beside|wall|perimeter)\b/.test(prefix))loc=prefix.replace(/\b(?:put|add|place|install|set|include|position|mark|map|show|draw)\b/g,'').trim();
      if(!m[1]&&/\b(?:points?|locations?|pins?|markers?|devices?|stations?)\b/.test(m[2])&&!loc&&!/\b(?:put|add|place|mark|install)\b/.test(prefix))continue;
      if(!/\b(?:at|x|coordinates?)\s*\(?\s*\d/.test(loc))loc=loc.split(/,|\b(?:also|then|and a|including|featuring|with|plus|private|notes?|internal|password|code|cost|price|quote|labor|profit|technician|access code)\b|[#$@]/)[0].trim();
      if(/\b(?:behind|beneath|under|beside|near|by|along)\s+it\b/.test(loc)){
        const recent=raw.slice(0,m.index).match(/\b(bar|counter|door|sink|rack|fridge|desk|shelf)\b/g)?.pop();
        if(recent)loc=loc.replace(/\bit\b/, 'the '+recent);
      }
      if(!loc&&/\b(?:perimeter|exterior|outside)\b/.test(m[2]))loc='around the perimeter';
      const group=((loc+' '+prefix).match(/\b(?:group|route|rotation)\s+([ab])\b/)?.[1]||'').toUpperCase();
      loc=loc.replace(/\b(?:in |on |for )?(?:group|route|rotation)\s+[ab]\b/g,'').trim();
      const named=anchorFor(map.objects,loc), norm=cardinal(loc),corner=norm.match(/\b(northeast|northwest|southeast|southwest)\b/)?.[1];
      const edge=norm.match(/\b(east|west|north|south)\b/)?.[1];
      const edges=[...new Set(norm.match(/\b(east|west|north|south)\b/g)||[])];
      const chosenCorners=[...new Set(norm.match(/\b(northeast|northwest|southeast|southwest)\b/g)||[])];
      const isRing=/\b(?:perimeter|all sides|all walls|every wall|around|all 4 walls|exterior|outside)\b/.test(loc)||!loc&&type==='Bait station';
      let count=quantity(m[1]);
      const every=/\b(?:every|each)\b/.test(loc);
      if(every&&/\b(?:corners?|walls?)\b/.test(loc)&&!edge&&!corner)count*=4;
      if(every&&edges.length>1)count*=edges.length;
      if(every&&chosenCorners.length>1)count*=chosenCorners.length;
      const eachSide=/\b(?:either|each|both|every)\s+sides?\b/.test(loc)&&named.length;
      if(eachSide&&!/\bboth sides\b/.test(loc))count*=2;
      if(eachSide&&count===1)count=2;
      if(!Number.isSafeInteger(count)||count<1)continue;
      if(count*Math.max(1,named.length)+all.length>500)return [];
      const pclear=loc.replace(/^\s*[,.:]+\s*/,'').replace(/^\s*[-•]\s*/,'').replace(/\s+/g,' ');
      let index=0;
      const add=(x,y,where,local,permit=false)=>{
        if(all.length>=500)return;
        const p=space(map,all,{x,y},permit);if(!p)return;
        const context=pclear?sideName(pclear):where;
        const unique=(count>1||named.length>1);
        const short=(isRing||edges.length>1||chosenCorners.length>1)&&where&&!named.length?where:
          named.length>1&&where?where:context;
        const pin={type,...p,where:short.slice(0,100)+(unique?' · '+(++index):''),note:'',group};
        all.push(pin);pins.push(pin);
      };
      const xy=loc.match(/(?:^|\b(?:at|x|coordinates?)\s*)\(?\s*(\d+(?:\.\d+)?)\s*(?:,\s*(?:y\s*)?|x\s+)(\d+(?:\.\d+)?)\s*\)?/);
      if(xy&&count===1){
        if(+xy[1]>W||+xy[2]>D||all.some(p=>p.x===+xy[1]&&p.y===+xy[2]))continue;
        if(all.length<500){const pin={type,x:+xy[1],y:+xy[2],where:'Plan position '+xy[1]+', '+xy[2]+' ft',note:'',group};all.push(pin);pins.push(pin);}
      }else if(corner){
        across(count,(f,i)=>{
          const current=chosenCorners[i%chosenCorners.length], [a,b]=corners[current];
          add(a?W-gap:gap,b?D-gap*(.5+f):gap*(.5+f),sideName(current)+' corner');
        });
      }else if(isRing&&(!named.length||named[0].kind==='building')&&!edge){
        around(map,count,add);
      }else if(named.length){
        for(const o of named){
          if(all.length>=500)break;
          const b=bounds(o),under=/\b(?:under|beneath|inside|within|on top)\b/.test(loc), vertical=b.bottom-b.top>b.right-b.left;
          let side=edge||(/\bbehind\b/.test(loc)?'north':vertical?(o.x>W/2?'west':'east'):'south');
          const pad=o.kind==='bar'&&side==='north'?Math.min(b.top*.46,gap*3.58):gap*1.35;
          if(side==='north'&&b.top<pad)side='south';
          if(side==='south'&&D-b.bottom<pad)side='north';
          if(side==='west'&&b.left<pad)side='east';
          if(side==='east'&&W-b.right<pad)side='west';
          const alongX=side==='north'||side==='south';
          const span=alongX?b.right-b.left:b.bottom-b.top;
          across(count,(f,i)=>{
            const u=eachSide?(i%2===0?-1:1)*(span/2+gap*(.6+Math.floor(i/2))):(f-.5)*Math.max(span,Math.min(count*gap,D*.7));
            const x=alongX?o.x+u:under?o.x:side==='west'?b.left-pad:b.right+pad;
            const y=!alongX?o.y+u:under?o.y:side==='north'?b.top-pad:b.bottom+pad;
            add(x,y,'Near '+(o.label||o.kind),i+1,under);
          });
        }
      }else if(edge){
        for(let i=0;i<edges.length;i++){
          const side=edges[i],vertical=side==='east'||side==='west', n=Math.floor(count/edges.length)+(i<count%edges.length?1:0);
          across(n,f=>add(vertical?(side==='east'?W-gap:gap):gap/2+f*(W-gap),vertical?gap/2+f*(D-gap):side==='north'?gap:D-gap,sideName(side)+' wall'));
        }
      }else if(/\b(?:corners?|all sides|each wall)\b/.test(loc)){
        around(map,count,add);
      }else{
        const rows=Math.max(1,Math.round(Math.sqrt(count*D/W/2))),cols=Math.ceil(count/rows);
        for(let i=0;i<count;i++){
          const x=(i%cols+.5)/Math.min(cols,count-Math.floor(i/cols)*cols), y=(Math.floor(i/cols)+.5)/rows;
          add(W*x,D*y,'Proposed location');
        }
      }
    }
    if(/\b(?:groups?|rotations?|routes?)\s+a\s*(?:and|&|\/|,)\s*b\b|\b(?:two|2) equal (?:groups|routes|rotations)\b/.test(raw)&&pins.every(p=>!p.group)){
      pins.forEach((p,i)=>{p.group=i<Math.ceil(pins.length/2)?'A':'B';});
    }
    return pins;
  }

  function dimensions(s,key){
    const [dw,dd]=plans[key],m=s.match(/(?:^|[^\d.])(\d+(?:\.\d+)?)\s*(?:[- ]?(?:foot|feet|ft\.?|['’]|m(?:eters?|etres?)?))?\s*(?:wide\s*)?[- ]?(?:by|[×x*])[- ]?\s*(\d+(?:\.\d+)?)\s*(?:[- ]?(foot|feet|ft\.?|['’]|m(?:eters?|etres?)?\b))?/);
    let dims;
    if(m){
      const mult=/m(?:eters?|etres?)?\b/.test(m[0])?3.28084:1;
      dims=[round(+m[1]*mult),round(+m[2]*mult)];
    }else{
      const width=s.match(/\b(\d+(?:\.\d+)?)\s*(?:feet|ft|['’])?\s*wide\b/),depth=s.match(/\b(\d+(?:\.\d+)?)\s*(?:feet|ft|['’])?\s*(?:long|deep)\b/);
      if(width&&depth)dims=[+width[1],+depth[1]];
    }
    if(dims&&dims.every(x=>x>=8&&x<=2000))return {width:dims[0],depth:dims[1],assumptions:[],span:m?.[0]};
    const sqft=s.match(/\b([\d,]+)\s*(?:square |sq\.?\s*)(?:feet|ft|foot)\b/);
    if(sqft){
      const a=Number(sqft[1].replace(/,/g,'')),width=round(Math.sqrt(a*dw/dd)),depth=round(a/width);
      if(width>=8&&depth>=8&&width<=2000&&depth<=2000)return {width,depth,assumptions:['Aspect ratio estimated from the area. Confirm both dimensions.']};
    }
    return {width:dw,depth:dd,span:m?.[0],assumptions:[dims?'Dimensions outside the supported range. Confirm the default footprint.':'Footprint estimated. Confirm width and depth.']};
  }
  function make(key,title,area,text){
    const {width,depth,assumptions,span}=dimensions(text,key);
    // Don't interpret '20 x 30 room' as a request for thirty rooms.
    if(span)text=text.replace(span,/^\d/.test(span)?' ':span[0]+' ');
    const map={title,area,width,depth,objects:draw(key,width,depth,text),pins:[],assumptions};
    if(map.objects.length)assumptions.push('Schematic layout. Confirm walls, access and fixtures on site.');
    map.pins=place(map,text);
    if(map.pins.length)assumptions.push('Check quantities and exact positions before approval.');
    return map;
  }
  function draft(text){
    const source=clean(String(text||'').replace(/[\r\n]+/g,'; ')).slice(0,10000),s=digits(source),key=classify(s);
    const name=source.match(/\b(?:named|called|(?:business|customer|site|name|account)\s*[:=])\s*["“]?([^\n,.;"”]{1,65})/i)?.[1]?.split(/\s+(?:with|measuring|that|is|has|containing)\s+/i)[0]?.trim()
      ||source.match(/["“]([^"”]{1,65})["”]/)?.[1]||'Untitled site';
    return make(key,name,plans[key][2],s);
  }
  function example(kind){
    let m;
    if(kind==='works'){
      // A complete mixed-use example, assembled only from editable primitives.
      const objects=[],pins=[];
      const add=(kind,x,y,w,d,label='',angle=0)=>objects.push({kind,x,y,w,d,label,angle});
      const wall=(x,y,l,angle=0,kind='wall',label='')=>add(kind,x,y,l,.42,label,angle);
      wall(24, .3, 47.6);wall(60,.3,24,0,'window','North windows');
      wall(.3,20,39.6,90);wall(71.7,19.8,39.6,90);
      wall(47,9,17.4,90);wall(47,32,15.5,90);
      wall(59.3,21,24.6);wall(54,39.7,14);wall(68.5,39.7,6.5);
      wall(63.2,39.7,4.4,0,'door','Staff entrance');
      wall(3,39.7,5.6);wall(11,39.7,10,0,'door','Receiving door');
      wall(23.5,39.7,15);wall(36,39.7,10,0,'door','Dispatch door');wall(44,39.7,6);
      add('room',23.6,20,46,39,'Receiving');add('room',59.4,10.6,23.6,20,'Break room');
      add('room',59.4,30.3,23.6,18,'Office');
      for(let j=0;j<3;j++){
        add('rack',11+j*12,14.4,18,4.3,'Pallet rack '+(j+1),90);
        for(let i=0;i<=j;i++)add('crate',18+j*9+(i%2)*3.2,29.7+Math.floor(i/2)*3.3,3,3,'Shipping crate');
      }
      add('counter',55,3,12,3.6,'Counter');add('sink',63.7,3,4.8,3.5,'Sink');add('fridge',68.2,3,3.5,3.8,'Refrigerator');
      add('table',59,13,9,4.2,'Lunch table');
      for(const x of [56,59,62])for(const y of [9.6,16.4])add('chair',x,y,2.1,2.1,'Chair',y>13?180:0);
      for(const x of [53.3,63]){add('desk',x,28.1,7.4,3.4,'Desk');add('chair',x,31.2,2.8,2.6,'Task chair',180)}
      add('plant',69.3,24,2.5,2.5,'Planter');add('shelf',53,38.4,8,1.7,'Files');
      function pin(type,x,y,where,note){pins.push({type,x,y,where,note,group:''})}
      pin('Multi-catch trap',4.4,38.1,'Receiving door, left side','Keep the dock approach clear.');
      pin('Multi-catch trap',42.5,38.1,'Dispatch door, right side','Confirm the door clears the trap.');
      pin('Multi-catch trap',1.3,7,'West wall beside the first rack','Check access with the dock lead.');
      pin('Insect monitor',45.7,6,'East end of the storage aisle','Check behind the end guard.');
      pin('Insect monitor',66.3,5.5,'Between sink and refrigerator','Confirm cabinet access.');
      pin('Inspection point',67.1,38.3,'Staff entrance, hinge side','Inspect the door sweep with the site lead.');
      m={title:'Mariner Works',area:'Receiving suite',width:72,depth:40,angle:-15,pitch:53,objects,pins};
    }else if(kind==='warehouse'){
      m=make('site','Northline Demo Packaging','Exterior perimeter','80 bait stations around the perimeter');
      m.pins.forEach((p,i)=>{p.group=i<40?'A':'B';p.note='Confirm the correct route before servicing.';});
    }else if(kind==='office'){
      m=make('office','Meridian Works','Office suite','two monitors by the sink and one trap near the entrance');
    }else{
      m=make('hotel','Velaire Hotel','Lobby bar','6 floor drains behind the bar');
      m.pins.forEach((p,i)=>{p.note='Position '+(i+1)+' from the left on the plan.';});
    }
    m.assumptions=['Fictional example. Positions and dimensions are illustrative.'];
    return m;
  }
  root.Planner=Object.freeze({draft,place,example});
})(globalThis);
