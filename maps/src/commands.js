/* Deterministic map edits. All commands run against one isolated working copy.
   Coordinates in feet. Lists are one-based and are renumbered after deletions. */
(function(root){
  'use strict';
  const num='(?:\\d+(?:\\.\\d+)?|\\.\\d+)';
  const unit="(?:\\s*(?:feet|ft|foot|['′]))?";
  const pair='\\(?\\s*('+num+')'+unit+'\\s*,\\s*('+num+')'+unit+'\\s*\\)?';
  const size='('+num+')'+unit+'\\s*(?:x|×|by)\\s*('+num+')'+unit;
  const re=s=>new RegExp('^'+s+'$','i');
  const words=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen','twenty'];
  const nOf=s=>/^\d+$/.test(s)?Number(s):words.indexOf(s.toLowerCase());
  const fail=msg=>{throw new Error(msg)};
  const clean=s=>s.trim().replace(/^["“]|["”]$/g,'').trim();
  const validAt=(m,x,y)=>{
    if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>m.width||y>m.depth)
      fail('Keep coordinates between 0,0 and '+m.width+','+m.depth+' feet.');
    return {x,y};
  };
  const title=s=>s.slice(0,1).toUpperCase()+s.slice(1);
  const singular=s=>{
    s=clean(s.replace(/^(?:an?|the)\s+/i,'').replace(/^device\s+(?=[A-Za-z])/i,''));
    const low=s.toLowerCase().replace(/(?:boxes|ies|s)$/i,m=>m==='boxes'?'box':m==='ies'?'y':'');
    const canonical={'ilt':'Insect light','insect light trap':'Insect light','bait station':'Bait station','station':'Bait station','floor drain':'Floor drain','drain':'Floor drain','monitor':'Monitor','pin':'Device','marker':'Device','snap trap':'Snap trap','insect monitor':'Insect monitor','trap':'Trap','ebs':'Bait station','multi-catch trap':'Multi-catch trap'};
    const name=canonical[low]||title(s.replace(/\b(trap|monitor|sensor|detector|station|drain|light|marker|pin|point|board|device)s$/i,'$1'));
    if(!name||name.length>80||/^(?:\d+\s|[-+]?\d+$)/.test(name))fail('Enter one device name or use a row with a quantity.');
    return name;
  };
  const target='(?:(?:the\\s+)?(device|point|pin|marker|shape|object|fixture|wall)\\s*)?(?:#\\s*)?(\\d+)';
  // Several at once: devices 1 to 5, 1-5, 1, 2 and 4. "Device 1 to 7,8" is one device and a place, so "to" needs the plural.
  const no='(?:#\\s*)?\\d+',several='(?:the\\s+)?(?:(device|point|pin|marker|shape|object|fixture|wall)s\\s*('+no+'(?:\\s*(?:to|through|-|–|,|&|,?\\s*and)\\s*'+no+')*)|(?:(device|point|pin|marker|shape|object|fixture|wall)\\s*)?('+no+'(?:\\s*(?:-|–|,|&|,?\\s*and)\\s*'+no+')+))';
  const shapeAliases={'zone':'room','area':'room','shelving':'shelf','desk':'desk','round table':'round','refrigerator':'fridge','couch':'sofa','pallet':'crate','van':'car','loading door':'door'};
  function objectName(raw){
    raw=raw.replace(/^(?:the|a|an)\s+/i,'').replace(/^shape\s+/i,'');
    const names=[...Object.keys(shapeAliases),...root.MapScene.kinds].sort((a,b)=>b.length-a.length);
    for(const name of names){
      if(raw.toLowerCase()===name||raw.toLowerCase().startsWith(name+' ')){
        const kind=Object.hasOwn(shapeAliases,name)?shapeAliases[name]:name;
        const label=clean(raw.slice(name.length).trim().replace(/^(?:called|named)\s+/i,''));
        if(label.length>120)fail('Limit fixture labels to 120 characters.');
        return {kind,label:label||title(name)};
      }
    }
    return null;
  }
  function getItem(m,kind,no){
    const shape=/^(?:shape|object|fixture|wall)$/i.test(kind||'');
    const list=shape?m.objects:m.pins;
    const i=Number(no)-1;
    if(!list[i]||(/^wall$/i.test(kind)&&list[i].kind!=='wall'))
      fail((shape?'Shape ':'Device ')+no+' does not exist. Check the current list.');
    return {list,i,item:list[i],shape};
  }
  /** The things a list of numbers means, each once and in the order of the map. */
  function getItems(m,kind,text){
    const picked=new Set();
    for(const part of text.split(/\s*(?:,\s*and\b|,|&|\band\b)\s*/i)){
      const [from,to=from]=(part.match(/\d+/g)||[]).map(Number);
      if(to<from||to-from>500)fail('Count upwards, for example devices 1 to 5.');
      for(let n=from;n<=to;n++)picked.add(n);
    }
    return [...picked].sort((a,b)=>a-b).map(n=>getItem(m,kind,n));
  }
  /** All devices, all shapes, or all of one name, such as all monitors. */
  function getAll(m,name){
    if(/^(?:devices?|points?|pins?|markers?)$/i.test(name))return m.pins.map((_,i)=>getItem(m,'device',i+1));
    if(/^(?:shapes?|objects?|fixtures?)$/i.test(name))return m.objects.map((_,i)=>getItem(m,'shape',i+1));
    const type=singular(name).toLowerCase(),kind=objectName(name.replace(/s$/i,''))?.kind;
    const pins=m.pins.flatMap((p,i)=>p.type.toLowerCase()===type?[getItem(m,'device',i+1)]:[]);
    return pins.length?pins:m.objects.flatMap((o,i)=>o.kind===kind?[getItem(m,'shape',i+1)]:[]);
  }
  const some=(list,name)=>list.length?list:fail('There is nothing called '+name+' on this map.');
  function checkShape(m,o){
    if(!Number.isFinite(o.w)||!Number.isFinite(o.d)||o.w<.01||o.d<.01||o.w>3000||o.d>3000)
      fail('Both shape dimensions must be between 0.01 and 3,000 feet.');
    const placed=root.Model.fit({...o},m);
    if(Math.hypot(placed.x-o.x,placed.y-o.y)>.001)
      fail('The shape extends past the floor. Move its center inward or reduce its size.');
    return o;
  }
  function wall(m,a,b){
    const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
    if(len<.08)fail('Choose two different wall endpoints at least 0.08 ft apart.');
    const d=Math.max(.06,Math.min(m.width,m.depth)*.012);
    // As with the editor, perimeter walls sit just inside the edge.
    const o={id:root.Model.id(),kind:'wall',label:'',x:(a.x+b.x)/2,y:(a.y+b.y)/2,w:len,d,angle:Math.atan2(dy,dx)*180/Math.PI};
    try{root.Model.fit(o,m)}catch{ o.w-=2*d;checkShape(m,root.Model.fit(o,m)); }
    m.objects.push(o);
  }
  function outline(m,points){
    const pts=[], parser=new RegExp(pair,'ig');
    let last=0;
    for(const p of points.matchAll(parser)){
      if(!/^(?:\s|,|->|→|to|and)*$/i.test(points.slice(last,p.index)))fail('Use coordinate pairs such as 1,1 38,1 38,20 1,20.');
      pts.push(validAt(m,+p[1],+p[2]));last=p.index+p[0].length;
    }
    if(points.slice(last).trim())fail('Check the last coordinate in the outline.');
    if(pts.length>1&&pts[0].x===pts.at(-1).x&&pts[0].y===pts.at(-1).y)pts.pop();
    if(pts.length<3||pts.length+m.objects.length>300)fail('Use at least three outline corners within the 300 shape limit.');
    const det=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
    const at=i=>pts[i%pts.length];
    let area=0;
    for(let i=0;i<pts.length;i++){
      const a=at(i),b=at(i+1);area+=a.x*b.y-b.x*a.y;
      for(let j=i+2;j<pts.length;j++){
        if(i===0&&j===pts.length-1)continue;
        const c=at(j),d=at(j+1);
        const overlap=['x','y'].every(axis=>Math.max(a[axis],b[axis])>=Math.min(c[axis],d[axis])&&Math.max(c[axis],d[axis])>=Math.min(a[axis],b[axis]));
        if(overlap&&det(a,b,c)*det(a,b,d)<=0&&det(c,d,a)*det(c,d,b)<=0)
          fail('The outline crosses itself. List corners in order around the site.');
      }
    }
    if(Math.abs(area)<.01)fail('The outline must enclose a floor area.');
    pts.forEach((p,i)=>wall(m,p,at(i+1)));
  }
  const byStep=dest=>dest.match(re('(left|right|up|down|west|east|north|south)\\s+(?:by\\s+)?('+num+')'+unit))||
    dest.match(re('('+num+')'+unit+'\\s+(?:to the )?(left|right|up|down|west|east|north|south)'));
  const toWhere=dest=>dest.replace(/^(?:to|at|by)\s+/i,'').replace(/^(?:the|position|point)\s+/i,'');
  function move(m,ref,dest){
    const {item,shape}=ref;
    let x=item.x,y=item.y,r;
    dest=toWhere(dest);
    if((r=dest.match(re(pair)))){x=+r[1];y=+r[2];}
    else if((r=byStep(dest))){
      const first=/^[a-z]/i.test(r[1]);
      const dir=r[first?1:2].toLowerCase(),n=+r[first?2:1];
      if(!(n>0&&Number.isFinite(n)))fail('Enter a positive distance.');
      if(['up','north'].includes(dir))y-=n;
      else if(['down','south'].includes(dir))y+=n;
      else if(['left','west'].includes(dir))x-=n;
      else x+=n;
      x=root.Model.round(x);y=root.Model.round(y);
    }else if(!shape&&/^(?:beside|behind|near|under|next to|by|in front of|along|inside)\b/i.test(dest)){
      const target=dest.replace(/^(?:beside|behind|near|under|next to|by|in front of|along|inside)\s+(?:the\s+)?/i,'').toLowerCase();
      const choices=m.objects.filter(o=>[o.label,o.kind].some(v=>v&&v.toLowerCase()===target));
      if(choices.length!==1)fail('Name one unique fixture from the list or enter coordinates.');
      const pos=root.Planner.place({...m,pins:m.pins.filter(p=>p.id!==item.id)},'one monitor '+dest);
      if(pos.length!==1||Math.hypot(pos[0].x-choices[0].x,pos[0].y-choices[0].y)>Math.hypot(choices[0].w,choices[0].d)/2+Math.max(m.width,m.depth)*.17)fail('Choose a more specific location or use coordinates.');
      item.x=pos[0].x;item.y=pos[0].y;item.where=pos[0].where;return;
    }else{
      const where=dest.toLowerCase().replace(/\b(front|bottom)\b/,'south').replace(/\b(top|back)\b/,'north')
        .replace(/\bleft\b/,'west').replace(/\bright\b/,'east').replace(/\b(corner|wall|edge|side)\b/,'').replace(/[\s-]+/g,'');
      if(!/^(?:north|south|east|west|(?:north|south)(?:east|west)|(?:east|west)(?:north|south)|nw|ne|sw|se|center|centre|middle)$/.test(where))fail('Use a destination like 16,18, left 2 ft, center or top left corner.');
      const place=({nw:'northwest',ne:'northeast',sw:'southwest',se:'southeast'})[where]||where;
      const a=shape?(item.angle||0)*Math.PI/180:0;
      const dx=shape?(Math.abs(Math.cos(a))*item.w+Math.abs(Math.sin(a))*item.d)/2:0;
      const dy=shape?(Math.abs(Math.sin(a))*item.w+Math.abs(Math.cos(a))*item.d)/2:0;
      x=place.includes('west')?dx:place.includes('east')?m.width-dx:m.width/2;
      y=place.includes('north')?dy:place.includes('south')?m.depth-dy:m.depth/2;
    }
    validAt(m,x,y);item.x=x;item.y=y;
    if(shape)checkShape(m,item);else item.where='';
  }
  function apply(m,s){
    let r;
    if((r=s.match(re('(?:delete|remove|erase)\\s+all\\s+(?:the\\s+)?(.+)')))){
      for(const {list,i} of some(getAll(m,r[1]),r[1]).reverse())list.splice(i,1);
      return;
    }
    if((r=s.match(re('(?:move|shift|slide)\\s+all\\s+(?:the\\s+)?(.+?)\\s+((?:(?:to\\s+the|by)\\s+)?(?:(?:left|right|up|down|west|east|north|south)\\s+(?:by\\s+)?'+num+unit+'|'+num+unit+'\\s+(?:to\\s+the\\s+)?(?:left|right|up|down|west|east|north|south)))')))){
      for(const ref of some(getAll(m,r[1]),r[1]))move(m,ref,r[2]);
      return;
    }
    if((r=s.match(re('(?:delete|remove|erase)\\s+'+several)))){
      const refs=getItems(m,r[1]||r[3],r[2]||r[4]);
      for(const {list,i} of refs.reverse())list.splice(i,1);
      return;
    }
    if((r=s.match(re('(?:move|relocate|shift|slide|reposition)\\s+'+several+'\\s+(.+)')))){
      const refs=getItems(m,r[1]||r[3],r[2]||r[4]);
      if(refs.length>1&&!byStep(toWhere(r[5])))fail('Say how far several of them go, for example move devices 1 to 5 down 2 ft.');
      for(const ref of refs)move(m,ref,r[5]);
      return;
    }
    if((r=s.match(re('(?:label|rename)\\s+'+several+'\\s+(?:as\\s+)?(.+)')))){
      for(const ref of getItems(m,r[1]||r[3],r[2]||r[4]))ref.item[ref.shape?'label':'where']=clean(r[5]);
      return;
    }
    if((r=s.match(re('(?:delete|remove|erase)\\s+'+target)))){
      const {list,i}=getItem(m,r[1],r[2]);list.splice(i,1);return;
    }
    if((r=s.match(re('(?:move|relocate|shift|slide|reposition)\\s+'+target+'\\s+(.+)')))){
      move(m,getItem(m,r[1],r[2]),r[3]);return;
    }
    if((r=s.match(re('rotate\\s+'+target+'\\s+(?:to\\s+)?(-?'+num+')\\s*(?:degrees?|deg|°)?')))){
      const ref=getItem(m,r[1],r[2]);if(!ref.shape)fail('Choose a shape to rotate.');
      ref.item.angle=+r[3]%360;checkShape(m,ref.item);return;
    }
    if((r=s.match(re('resize\\s+'+target+'\\s+(?:to\\s+)?'+size)))){
      const ref=getItem(m,r[1],r[2]);if(!ref.shape)fail('Choose a shape to resize.');
      ref.item.w=+r[3];ref.item.d=+r[4];checkShape(m,ref.item);return;
    }
    if((r=s.match(re('(?:label|rename)\\s+'+target+'\\s+(?:as\\s+)?(.+)')))){
      const ref=getItem(m,r[1],r[2]);ref.item[ref.shape?'label':'where']=clean(r[3]);return;
    }
    const explicit=/^(?:add|place|put|draw|create|insert|install|mark)\s+/i.test(s);
    const text=s.replace(/^(?:add|place|put|draw|create|insert|install|mark)\s+(?:a\s+|an\s+|the\s+)?/i,'');
    if((r=text.match(/^(?:outline|polygon|perimeter walls?)\s*:?\s*(?:from\s+)?(.+)$/i))){outline(m,r[1]);return;}
    if((r=text.match(re('wall\\s+(?:from\\s+)?'+pair+'\\s*(?:to|->|→)\\s*'+pair)))){
      wall(m,validAt(m,+r[1],+r[2]),validAt(m,+r[3],+r[4]));return;
    }
    if((r=text.match(re('(?:row(?:\\s+of)?\\s+)?(\\w+)\\s+(.+?)\\s+(?:in\\s+a\\s+row\\s+)?from\\s+'+pair+'\\s*(?:to|→|->)\\s*'+pair)))){
      const n=nOf(r[1]);if(n<2||n>500-m.pins.length)fail('Use a whole number of markers from 2 up to the available capacity.');
      const a=validAt(m,+r[3],+r[4]),b=validAt(m,+r[5],+r[6]);
      m.pins.push(...root.Model.line(m,a,b,n,singular(r[2]),'',''));return;
    }
    if((r=text.match(re('(.+?)\\s+(?:at|centered at|centred at|@)\\s*'+pair+'(?:\\s*,?\\s*(?:size\\s*|measuring\\s*)?'+size+'(?:\\s+(?:angle|rotated)\\s+(-?'+num+')\\s*(?:deg(?:rees?)?|°)?)?)?')))){
      const name=r[1],p=validAt(m,+r[2],+r[3]),o=objectName(name);
      if(o){
        if(!r[4])fail('Include the shape size, for example add rack at 12,12 size 5x7.');
        m.objects.push(checkShape(m,{...o,id:root.Model.id(),...p,w:+r[4],d:+r[5],angle:Number(r[6]||0)}));
      }else{
        if(r[4])fail('Unknown shape. Try room, rack, counter, table, wall or building.');
        if(!explicit&&!/^(?:devices?|monitors?|points?|pins?|markers?|bait stations?|floor drains?|traps?|snap traps?|insect lights?)$/i.test(name))
          fail('Prefix a custom marker with add.');
        m.pins.push({id:root.Model.id(),...p,type:singular(name),where:'',group:'',note:''});
      }
      return;
    }
    if(/\d\s*,\s*-?\d|^(?:move|relocate|shift|delete|erase|remove|rotate|resize|label|rename|outline|wall|row|polygon)\b/i.test(text))
      fail('Check the command. Use wall from 3,4 to 40,4, move device 1 to 7,8 or move devices 1 to 5 down 2 ft.');
    const pins=root.Planner.place(m,s);
    if(!pins.length)fail('No matching edit. Try add monitor at 3,4 or add room Office at 12,12 size 8x10.');
    pins.forEach(p=>m.pins.push({...p,id:root.Model.id()}));
  }
  function run(map,text){
    if(typeof text!=='string'||text.length>10000)fail('Enter up to 10,000 characters.');
    const list=text.split(/[;\n\r]+/).map(s=>s.trim().replace(/\.$/,'').replace(/\s+/g,' ')).filter(Boolean);
    if(!list.length||list.length>300)fail('Enter one to 300 commands.');
    const m=structuredClone(map);
    for(let i=0;i<list.length;i++){
      try{
        apply(m,list[i]);
        if(m.objects.length>300||m.pins.length>500)fail('A map supports up to 300 shapes and 500 devices.');
      }catch(e){throw new Error((list.length>1?'Command '+(i+1)+'. ':'')+e.message);}
    }
    m.verified=false;
    const conflict=root.Model.check(m).find(a=>a.includes('shares'));
    if(conflict)fail(conflict);
    return m;
  }
  root.MapCommands=Object.freeze({run});
})(globalThis);
