/* Local placement appendix. Caller supplies the same camera renderer used in the editor.
   All coordinates are PDF points. Only the explicit public projection reaches the renderer. */
(function(root){
  'use strict';
  const clean=value=>String(value??'').normalize('NFC').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g,' ').replace(/\s+/g,' ').trim();
  const fmt=n=>String(n).padStart(2,'0');
  const pick=(obj,names)=>Object.fromEntries(names.filter(k=>['number','boolean','string'].includes(typeof obj[k])).map(k=>[k,obj[k]]));
  function project(m,field) {
    const data=pick(m,['title','area','width','depth','angle','pitch','scope','verified','demo']);
    data.objects=(m.objects||[]).map(o=>pick(o,['kind','x','y','w','d','angle','label']));
    data.pins=(m.pins||[]).map(p=>pick(p,field?['type','x','y','where','note','group']:['type','x','y','where']));
    return data;
  }
  // An application that has pdf-lib already passes it as lib. brand is the name at the top of each page.
  // stamp stands on every page of the internal copy, such as whether the work was sold.
  // pictures is a Map the caller may keep between calls, so that an unchanged map isn't drawn again.
  async function create({maps,base,field=false,render,proposalTitle='',lib,brand='Proposal Studio',stamp='',pictures}) {
    const L=lib||root.PDFLib;
    if(!L) throw Error('The PDF library could not load. Reopen the complete app.');
    if(!Array.isArray(maps)||!maps.length) throw Error('Choose a map to export.');
    if(typeof render!=='function') throw Error('The map renderer is unavailable.');
    if(typeof field!=='boolean') throw Error('Select a customer or field PDF.');
    const {PDFDocument,PDFName,PDFDict,PDFHexString,PDFOperator,PDFOperatorNames,StandardFonts,rgb}=L;
    let pdf;
    if(base!=null) {
      try {
        pdf=await PDFDocument.load(base,{updateMetadata:false,throwOnInvalidObject:true});
      } catch(e) {
        throw Error(/encrypt/i.test(e.message)?'Protected PDF. Choose an unlocked, unsigned copy.':'Unable to open that PDF. Select a valid, unlocked proposal PDF.');
      }
      if(pdf.isEncrypted||!pdf.getPageCount()) throw Error('Choose an unlocked PDF with at least one page.');
      for(const [,obj] of pdf.context.enumerateIndirectObjects()) {
        if(!(obj instanceof PDFDict)) continue;
        if(obj.has(PDFName.of('ByteRange'))||obj.has(PDFName.of('Perms'))||
          ['/Sig','/DocTimeStamp'].includes(String(obj.get(PDFName.of('Type'))))||
          (String(obj.get(PDFName.of('FT')))==='/Sig'&&obj.has(PDFName.of('V')))) {
          throw Error('Keep the signed original intact. Choose an unsigned copy or export the appendix separately.');
        }
      }
    } else {
      pdf=await PDFDocument.create();
      pdf.setCreator('Proposal Studio');
      pdf.setTitle((field?'Field placement guide':'Placement plan')+' | '+clean(proposalTitle||maps[0].title||'Proposal Studio'));
    }
    const bold=await pdf.embedFont(StandardFonts.HelveticaBold);
    const regular=await pdf.embedFont(StandardFonts.Helvetica);
    const mono=await pdf.embedFont(StandardFonts.CourierBold);
    const glyphs=new Set(regular.getCharacterSet());
    const available=s=>Array.from(s).every(c=>glyphs.has(c.codePointAt(0)));
    const hex=v=>rgb(...v.match(/../g).map(s=>parseInt(s,16)/255));
    const bg=hex('090c11'),white=hex('f4f6fa'),red=hex('ff2548'),dim=hex('a8b3c3'),
      edge=hex('29313d'),band=hex('111720');
    const W=960,H=600, start=pdf.getPageCount();
    let page, map, drawn, area, name, siteNumber, markerColors;
    const queue=[];
    const rect=(x,y,w,h,color)=>page.drawRectangle({x,y:H-y-h,width:w,height:h,color});
    const rule=(x,y,w)=>rect(x,y,w,.8,edge);
    // Standard PDF fonts keep Western text selectable. For remaining scripts, a local
    // canvas provides the visible glyphs and ActualText preserves the UTF-16 source.
    let measure;
    // In non-browser tests the renderer can provide an empty canvas via render.canvas().
    function newCanvas(){return typeof document!=='undefined'?document.createElement('canvas'):render.canvas();}
    function fallback(s,font,z) {
      if(!measure) measure=newCanvas().getContext('2d');
      const family=(font===bold?'bold ':'')+z+'px Arial, sans-serif';
      measure.font=family;
      return {family,w:measure.measureText(s).width};
    }
    function width(s,z,f=regular) {
      return available(s)?f.widthOfTextAtSize(s,z):fallback(s,f,z).w;
    }
    function text(t,x,y,z=12,f=regular,color=white,align='left') {
      const s=clean(t);
      if(!s) return;
      const w=width(s,z,f);
      if(align==='right') x-=w;
      if(align==='center') x-=w/2;
      if(available(s)) {page.drawText(s,{x,y:H-y,size:z,font:f,color});return;}
      const c=newCanvas(),ctx=c.getContext('2d'),r=3;
      c.width=Math.ceil((w+4)*r); c.height=Math.ceil(z*2*r);
      ctx.scale(r,r); ctx.font=fallback(s,f,z).family;
      ctx.fillStyle='rgb('+[color.red,color.green,color.blue].map(v=>Math.round(v*255)).join(',')+')';
      ctx.fillText(s,2,z*1.3);
      queue.push({target:page,s,x:x-2,y:H-y-.7*z,w:c.width/r,h:c.height/r,png:c.toDataURL()});
      release(c);
    }
    function wrap(raw,limit,z,f=regular) {
      const s=clean(raw),out=[];
      if(!s)return out;
      let line='';
      for(const word of s.split(' ')) {
        let next=line?line+' '+word:word;
        if(width(next,z,f)>limit && line) {out.push(line);next=word;}
        if(width(next,z,f)>limit){
          let part='';
          for(const char of next) {
            if(part && width(part+char,z,f)>limit){out.push(part);part='';}
            part+=char;
          }
          next=part;
        }
        line=next;
      }
      if(line)out.push(line);
      return out;
    }
    function fit(s,max,z,f=regular) {
      s=clean(s);
      if(width(s,z,f)<=max)return s;
      const chars=Array.from(s);let left=0,right=chars.length;
      while(left<right) {
        const mid=Math.ceil((left+right)/2);
        if(width(chars.slice(0,mid).join('')+'…',z,f)<=max)left=mid;else right=mid-1;
      }
      return chars.slice(0,left).join('')+'…';
    }
    // Phones limit what all canvases may hold together, so each one gives its memory back at once.
    function release(c){c.width=c.height=0;}
    async function placeImage(view,draw,x,y,w,h) {
      const key=[view,w,h,drawn].join(' ');
      let payload=pictures?.get(key);
      if(!payload) {
        const c=await draw();
        if(!c?.width||!c.height) throw Error('The map view could not be rendered.');
        payload=c.toDataURL('image/jpeg',.9);
        release(c);
        if(!payload.startsWith('data:image/jpeg')) throw Error('The map view could not be encoded.');
        pictures?.set(key,payload);
      }
      const img=await pdf.embedJpg(payload);
      rect(x-.8,y-.8,w+1.6,h+1.6,edge);
      page.drawImage(img,{x,y:H-y-h,width:w,height:h});
    }
    function imageLabel(letter,name,x,y) {
      rect(x,y-9,18,2,red);
      text(letter+'   '+name,x+26,y-5,10,mono,dim);
    }
    function newPage(section) {
      page=pdf.addPage([W,H]);rect(0,0,W,H,bg);
      rect(34,23,3,16,red);
      text(brand,45,36,14,bold);
      const label=field?'OPERATIONS / INTERNAL ONLY'+(stamp?' / '+stamp:''):'PLACEMENT PLAN',at=Math.max(189,45+width(brand,14,bold)+24);
      text(label,at,35,9,mono,field?red:dim);
      text(fit(clean(proposalTitle)||name,W-66-at-width(label,9,mono),11,bold),W-36,35,11,bold,dim,'right');
      rule(34,56,892);
      rule(34,555,892);
      const number=pdf.getPageCount()-start;
      text('MAP '+fmt(siteNumber)+'   /   '+section,34,578,9,mono);
      // The technician is told to check. The customer reads what the drawing is.
      const status=(map.demo?'FICTIONAL EXAMPLE   /   ':'')+(map.verified===true?'REVIEWED':field?'DRAFT   /   VERIFY ON SITE':'CONCEPTUAL LAYOUT   /   TO BE CONFIRMED ON SITE')+'   /   NOT TO SCALE';
      text(status,W/2,578,9,mono,dim,'center');
      text('APPENDIX    '+fmt(number),W-34,578,9,mono,white,'right');
    }
    async function picture(view,x,y,w,h,factor=4) {
      await placeImage(view,()=>render(map,view,Math.round(w*factor),Math.round(h*factor)),x,y,w,h);
    }
    function scopeText() {
      const scope=clean(map.scope);
      return scope || (map.pins.length?'Match each numbered point to its location in the placement index.':'This drawing illustrates the layout. No locations have been marked.');
    }
    function subhead(label) {
      text(fit(area,555,22,bold),34,96,22,bold);
      text(fit(label,300,10,mono),926,93,10,mono,dim,'right');
    }
    const colorOf=n=>{
      const c=markerColors.get(map.pins[n-1].type)||red;
      return rgb(c.red*.83,c.green*.83,c.blue*.83);
    };
    const dot=(x,y,n,radius=11)=>{
      const digits=fmt(n),color=colorOf(n);
      page.drawCircle({x,y:H-y,size:radius,color});
      const size=Math.min(radius*.98,digits.length<3?9.5:digits.length===3?8:6);
      text(digits,x,y+size*.335,size,bold,white,'center');
    };
    function rowInfo(p,i) {
      return {
        num:i+1,type:clean(p.type)||'Service point',where:clean(p.where)||'Location marked on plan',
        extra:field?[(Number.isFinite(p.x)&&Number.isFinite(p.y))?'From top left, '+(+p.x.toFixed(1))+' ft right, '+(+p.y.toFixed(1))+' ft down':'',clean(p.group)?'Group '+clean(p.group):'',clean(p.note)].filter(Boolean).join('   /   '):''
      };
    }
    function shortIndex(rows) {
      if(rows.length>6 || !rows.length || rows.some(r=>r.extra)) return false;
      return rows.every(({type,where})=>width(type,10.5,bold)<=131&&width(where,10.5)<=244);
    }
    const between=(v,a,b)=>a>b?(a+b)/2:Math.max(a,Math.min(b,v));
    function bounds(points) {
      const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
      const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
      return {x0,x1,y0,y1,w:Math.max(x1-x0,.001),h:Math.max(y1-y0,.001)};
    }
    // The shortest distance between two points that are not in the same spot.
    function closest(points) {
      let min=Infinity;
      for(let i=0;i<points.length;i++)for(let j=0;j<i;j++){
        const d=Math.hypot(points[i].x-points[j].x,points[i].y-points[j].y);if(d>.05&&d<min)min=d;
      }
      return min;
    }
    // Close-ups for points that touch each other on the plan, as sheets of framed pictures.
    function detailSheets(){
      if(typeof render.detail!=='function')return [];
      const all=map.pins.map((p,i)=>({x:p.x,y:p.y,num:i+1}));
      const scale=.87*Math.min(562/map.width,287/map.depth);
      const every=all.length>60;
      const group=every?all:all.filter(p=>all.some(q=>
        p!==q && Math.hypot(p.x-q.x,p.y-q.y)*scale<14));
      if(!group.length)return [];
      const strips=sections(all,group);
      if(strips)return strips;
      const parts=[];
      function split(points) {
        const b=bounds(points),axis=b.w>=b.h?'x':'y';
        const order=()=>points.sort((p,q)=>p[axis]-q[axis]||p.num-q.num);
        if(points.length>40) {
          order();
          const k=Math.floor(points.length/2);
          split(points.slice(0,k));split(points.slice(k));return;
        }
        // Two corners of the site don't share a picture when both would stay too small in it.
        if(points.length>2&&parts.length<5&&closest(points)*Math.min(369/b.w,275/b.h)<22) {
          order();
          let k=0,gap=0;
          for(let i=1;i<points.length;i++){const d=points[i][axis]-points[i-1][axis];if(d>gap){gap=d;k=i;}}
          if(gap>.3*Math.max(b.w,b.h)){split(points.slice(0,k));split(points.slice(k));return;}
        }
        parts.push({points,b});
      }
      split(group);
      const sheets=[];
      parts.forEach(({points,b},j)=>{
        const w=parts.length%2&&j===parts.length-1?892:435,h=341,x=j%2?491:34,y=141;
        const limit=Math.min((w-66)/b.w,(h-66)/b.h,Math.min(w/map.width,h/map.depth)*32);
        // A few points need no more than room for their numbers. The rest of the picture shows where they are.
        const sc=points.length>12?limit:Math.min(limit,Math.max(26/closest(points),2.4*scale));
        const mx=between((b.x0+b.x1)/2,(w/2-26)/sc,map.width-(w/2-26)/sc),my=between((b.y0+b.y1)/2,(h/2-26)/sc,map.depth-(h/2-26)/sc);
        const inside=p=>Math.abs(p.x-mx)*sc<w/2-14&&Math.abs(p.y-my)*sc<h/2-14;
        const others=all.filter(p=>!points.includes(p)&&inside(p));
        const shown=every||points.length+others.length>40?points:[...points,...others];
        const f={x,y,w,h,sc,mx,my,points:shown,dots:shown===points?others:[],plan:true,label:[fmt(j+1),'DETAIL   /   '+shown.length+(shown.length===1?' POINT':' POINTS')]};
        if(j%2)sheets[sheets.length-1].push(f);else sheets.push([f]);
      });
      return sheets;
    }
    // A corridor or a fence line: equal lengths of the site, below each other or side by side.
    function sections(all,group) {
      const flat=map.width>=map.depth,long=Math.max(map.width,map.depth),short=Math.min(map.width,map.depth);
      const run=flat?892:341,deep=k=>flat?(k>2?96:158):(892-(k-1)*18)/k;
      let k=flat?Math.min(6,Math.max(3,Math.ceil(23/closest(group)*long/run))):6;
      while(k>1&&short*k*run/long>deep(k)-14)k--;
      if(k<2)return null;
      const sc=run*k/long,sheets=[];
      for(let i=0;i<k;i++){
        const from=i*long/k,to=(i+1)*long/k,at=p=>Math.min(k-1,Math.floor((flat?p.x:p.y)*k/long));
        const points=all.filter(p=>at(p)===i),d=deep(k),row=i%3;
        if(points.length>40)return null;
        const f={sc,points,dots:[],label:[fmt(i+1),(flat?'FROM ':'/ ')+Math.round(from)+' TO '+Math.round(to)+' FT'+(flat?'   /   '+points.length+(points.length===1?' POINT':' POINTS'):'')],
          ...(flat?{x:34,y:141+row*(d+32),w:892,h:d,mx:(from+to)/2,my:map.depth/2}:{x:34+i*(d+18),y:141,w:d,h:341,mx:map.width/2,my:(from+to)/2})};
        if(flat?row===0:i===0)sheets.push([f]);else sheets[sheets.length-1].push(f);
      }
      return sheets;
    }
    // Lines and grid are drawn for a picture of the usual size. A narrow one is cut out of such a picture.
    async function closeUp(x,y,w,h,sc,mx,my) {
      const W=Math.max(w,341),D=Math.max(h,341),n=v=>Math.round(v*3);
      await placeImage([sc,mx,my].join(','),async()=>{
        const c=await render.detail(map,n(W),n(D),{x:mx,y:my,w:W/sc,h:D/sc});
        if(W===w&&D===h)return c;
        const cut=newCanvas();
        cut.width=n(w);cut.height=n(h);
        cut.getContext('2d').drawImage(c,-Math.round((n(W)-n(w))/2),-Math.round((n(D)-n(h))/2));
        release(c);
        return cut;
      },x,y,w,h);
    }
    // Each number stands on its point when there is room, and next to it with a line when there isn't.
    // Offsets are label-only. Keep exact anchors, including coincident locations.
    function arrange(places,x,y,w,h) {
      let minGap=Infinity;
      for(const p of places) for(const q of places) if(p!==q)minGap=Math.min(minGap,Math.hypot(p.a-q.a,p.b-q.b));
      const radius=Math.max(8.6,Math.min(11,minGap*.45));
      let least=Infinity,result;
      // The order decides who has to move. The one that moves the fewest numbers is kept.
      for(const order of [(p,q)=>p.num-q.num,(p,q)=>p.a-q.a||p.b-q.b,(p,q)=>p.b-q.b||p.a-q.a]) {
        const list=places.map(p=>({...p})).sort(order),taken=[];
        let moved=0;
        for(const p of list) {
          const free=(u,v)=>u>x+12&&v>y+12&&u<x+w-12&&v<y+h-12&&
            !taken.some(q=>(q.u-u)**2+(q.v-v)**2<(2*radius+.8)**2);
          let best=Infinity,chosen;
          for(let ring=0;ring<=12&&!chosen;ring++){
            const n=Math.max(1,ring*8);
            for(let k=0;k<n;k++){
              const a=k*2*Math.PI/n,u=p.a+ring*24*Math.cos(a),v=p.b+ring*24*Math.sin(a);
              if(!free(u,v))continue;
              const d=places.filter(q=>q.num!==p.num&&(q.a-u)**2+(q.b-v)**2<13**2).length;
              if(d<best){best=d;chosen={u,v};}
              if(!d)break;
            }
          }
          if(!chosen){
            outer:for(let v=y+14;v<y+h;v+=25)for(let u=x+14;u<x+w;u+=25)if(free(u,v)){chosen={u,v};break outer;}
          }
          Object.assign(p,chosen||{u:p.a,v:p.b});taken.push(p);
          if(p.u!==p.a||p.v!==p.b)moved+=20+Math.hypot(p.u-p.a,p.v-p.b);
        }
        if(moved<least){least=moved;result=list;}
      }
      return Object.assign(result,{radius});
    }
    async function detailPages(sheets) {
      for(let j=0;j<sheets.length;j++) {
        newPage('PLACEMENT DETAILS');subhead('OVERHEAD DETAILS   /   '+fmt(j+1)+' OF '+fmt(sheets.length));
        for(const {x,y,w,h,sc,mx,my,points,dots,plan,label} of sheets[j]) {
          imageLabel(label[0],label[1],x,y-11);
          await closeUp(x,y,w,h,sc,mx,my);
          const on=p=>({num:p.num,a:x+w/2+(p.x-mx)*sc,b:y+h/2+(p.y-my)*sc});
          const places=arrange(points.map(on),x,y,w,h);
          const radius=places.radius;
          // Points of another detail that stand in this picture, without their number.
          for(const p of dots){const {a,b}=on(p);page.drawCircle({x:a,y:H-b,size:3,color:colorOf(p.num),borderColor:bg,borderWidth:.8});}
          for(const p of places)if(p.a!==p.u||p.b!==p.v) {
            const line={start:{x:p.a,y:H-p.b},end:{x:p.u,y:H-p.v}};
            page.drawLine({...line,color:bg,thickness:2.4});
            page.drawLine({...line,color:white,thickness:1});
            page.drawCircle({x:p.a,y:H-p.b,size:2.3,color:white});
          }
          for(const p of places)dot(p.u,p.v,p.num,radius);
          if(!plan)continue;
          // The red rectangle locates each cutaway within the entire floor.
          const scale=Math.min(87/map.width,39/map.depth);
          const xx=x,yy=497;
          rect(xx,yy,map.width*scale,map.depth*scale,edge);
          const left=Math.max(0,mx-w/sc/2),right=Math.min(map.width,mx+w/sc/2);
          const top=Math.max(0,my-h/sc/2),bottom=Math.min(map.depth,my+h/sc/2);
          rect(xx+left*scale,yy+top*scale,Math.max(.6,(right-left)*scale),Math.max(.6,(bottom-top)*scale),red);
          text('Highlighted area on the full plan',x+101,510,10,bold,white);
          text(dots.length?'Numbers match the index. Small dots belong to another detail.':'Numbers match the placement index.',x+101,527,10,regular,dim);
        }
      }
    }
    // Many entries go in two or three columns, so that a long list doesn't become a book.
    function columns(rows) {
      const z=10.5,types=Math.max(...rows.map(r=>width(r.type,z,bold))),places=Math.max(...rows.map(r=>width(r.where,z)));
      const n=!field&&rows.length>28&&types+places<=212?3:2,w=(892-(n-1)*26)/n,lead=Math.min(types,140)+14;
      const set=rows.map(r=>{
        const type=wrap(r.type,lead-12,z,bold),where=wrap(r.where,w-35-lead,z),extra=wrap(r.extra,w-35-lead,z);
        return {r,type,where,extra,lines:Math.max(type.length,where.length+extra.length,1)};
      });
      return set.some(e=>e.lines>24)?null:{n,w,z,lead,set};
    }
    // Rows that fill the columns of one page down to this height.
    function fill(set,n,height) {
      const out=[];
      let i=0;
      while(out.length<n&&i<set.length){
        const col=[];
        let y=0;
        while(i<set.length&&(!col.length||y+tall(set[i])<=height)){y+=tall(set[i]);col.push(set[i++]);}
        out.push(col);
      }
      return {cols:out,rest:set.slice(i)};
    }
    const tall=e=>e.lines*14+13;
    function columnPages({n,w,z,lead,set}) {
      while(set.length){
        let page=fill(set,n,394);
        // The last page is as even as it can be.
        if(!page.rest.length)for(let h=set.reduce((s,e)=>s+tall(e),0)/n;h<394;h+=4){const even=fill(set,n,h);if(!even.rest.length){page=even;break;}}
        set=page.rest;
        newPage(field?'FIELD INDEX':'PLACEMENT INDEX');
        subhead(field?'FIELD INDEX    /    INTERNAL ONLY':'PLACEMENT INDEX');
        rect(34,120,892,30,band);
        page.cols.forEach((col,c)=>{
          const x=34+c*(w+26);
          text('ID',x+7,139,9,mono,dim);text('TYPE',x+35,139,9,mono,dim);text(field?'LOCATION / INSTRUCTIONS':'LOCATION',x+35+lead,139,9,mono,dim);
          let y=151;
          for(const e of col){
            const ry=y+18;
            dot(x+12,ry-3.5,e.r.num);
            e.type.forEach((t,i)=>text(t,x+35,ry+i*14,z,bold));
            e.where.forEach((t,i)=>text(t,x+35+lead,ry+i*14,z,regular,field?white:dim));
            e.extra.forEach((t,i)=>text(t,x+35+lead,ry+(e.where.length+i)*14,z,regular,dim));
            y+=tall(e);rule(x,y,w);
          }
        });
      }
    }
    function indexPages(rows) {
      const many=rows.length>(field?7:11)&&columns(rows);
      if(many)return columnPages(many);
      let y;
      function head() {
        newPage(field?'FIELD INDEX':'PLACEMENT INDEX');
        subhead(field?'FIELD INDEX    /    INTERNAL ONLY':'PLACEMENT INDEX');
        rect(34,120,892,30,band);
        text('ID',49,139,9,mono,dim);
        text('TYPE',90,139,9,mono,dim);
        text(field?'LOCATION   /   FIELD INSTRUCTIONS':'LOCATION',285,139,9,mono,dim);
        y=151;
      }
      head();
      for(const row of rows){
        const types=wrap(row.type,175,12,bold);
        const general=wrap(row.where,627,12);
        const extras=wrap(row.extra,627,12);
        const lines=Math.max(types.length,general.length+extras.length,1);
        let k=0;
        while(k<lines){
          if(y+39>543)head();
          const take=Math.min(lines-k,Math.floor((543-y-19)/16));
          if(take<1){head();continue;}
          const ry=y+23;
          dot(55,ry-4,row.num);
          for(let a=0;a<take;a++){
            const i=k+a;
            if(types[i])text(types[i],90,ry+a*16,12,bold);
            if(i<general.length) text(general[i],285,ry+a*16,12,regular,white);
            else if(extras[i-general.length]) text(extras[i-general.length],285,ry+a*16,12,regular,dim);
          }
          y+=take*16+19;k+=take;rule(34,y,892);
        }
      }
    }
    for(let j=0;j<maps.length;j++) {
      map=project(maps[j],field===true);
      drawn=JSON.stringify([map.width,map.depth,map.angle,map.pitch,map.objects,map.pins.map(p=>[p.type,p.x,p.y])]);
      area=clean(map.area)||'Site plan';
      name=clean(map.title)||clean(proposalTitle)||'Placement plan';
      siteNumber=j+1;
      const rows=map.pins.map(rowInfo), compact=shortIndex(rows), details=detailSheets();
      const counts=new Map();
      markerColors=new Map();
      for(const [type,color] of root.MapScene?.colors?.(map)||[]) {
        if(/^#[0-9a-f]{6}$/i.test(color))markerColors.set(type,hex(color.slice(1)));
      }
      for(const r of rows)counts.set(r.type,1+(counts.get(r.type)||0));
      const scope=scopeText(),longScope=wrap(scope,892,14).length>3;
      newPage('OVERVIEW');
      imageLabel('01','PERSPECTIVE',315,87);
      await picture('hero',315,100,611,370);
      imageLabel('','SERVICE AREA',34,87);
      let z=35,headline;
      do{headline=wrap(area,262,z,bold);if(headline.length<=2||z<=22)break;z--;}while(true);
      const title=headline.length<=2?headline:[headline[0],fit(headline.slice(1).join(' '),260,z,bold)];
      title.forEach((line,i)=>text(line,34,110+z*.78+i*z*1.06,z,bold));
      const end=110+z*.78+(title.length-1)*z*1.06;
      text(fit(name,254,12),34,end+25,12,regular,dim);
      rule(34,218,256);
      text(rows.length,34,277,47,bold);
      text(rows.length===1?'PLACEMENT':'PLACEMENTS',287,272,10,mono,dim,'right');
      const entries=[...counts.entries()];
      if(entries.length>5) {
        const rest=entries.splice(4);entries.push(['Other types',rest.reduce((n,e)=>n+e[1],0)]);
      }
      if(!entries.length)text('Layout only',34,317,12,regular,dim);
      entries.forEach(([type,n],i)=>{
        const y=315+i*33;
        rect(34,y-7,6,6,(i===4&&counts.size>5)?dim:markerColors.get(type)||red);
        text(fit(type,195,12,bold),50,y,12,bold);
        text(n,288,y,12,bold,white,'right');rule(34,y+12,256);
      });
      const groups=['A','B',''].map(g=>[g?'Group '+g:'No group',map.pins.filter(p=>(p.group||'')===g).length]).filter(g=>g[1]);
      const note=field?(groups.length>1||map.pins.some(p=>p.group)?groups.map(([g,n])=>g+': '+n+(n===1?' point':' points')).join('.   ')+'.':''):
        map.verified===true?'':'Conceptual layout. Sizes and final device positions are confirmed on site.';
      const summary=longScope?['See the placement notes that follow for the full scope.']:wrap(scope,892,14);
      summary.forEach((line,i)=>text(line,34,note?495+i*17.5:500+i*18.5,14,regular,white));
      text(note,34,546,10.5,field?bold:regular,field?white:dim);
      newPage('VIEWS');
      subhead(rows.length+'   /   '+(rows.length===1?'PLACEMENT':'PLACEMENTS'));
      await picture('plan',34,119,562,287);
      await picture('reverse',615,119,311,232);
      imageLabel('02','OVERHEAD PLAN',34,430);
      imageLabel('03','REVERSE VIEW',615,376);
      if(compact) {
        const span=Math.ceil(rows.length/2);
        rows.forEach((r,i)=>{
          const x=i<span?34:493, y=462+30*(i%span);
          rule(x,y-18,433);
          dot(x+12,y-3,r.num);
          text(r.type,x+35,y,10.5,bold);text(r.where,x+178,y,10.5,regular,dim);
        });
      } else {
        rule(34,452,892);
        const caption=rows.length?'Placement index':'Layout only';
        text(caption,34,486,18,bold);
        const line=rows.length?'Match each marker to the same number in the following index.':'No service points have been placed on this map.';
        text(line,34,511,13,regular,dim);
        if(rows.length)text('SEE APPENDIX   '+fmt(pdf.getPageCount()-start+1+details.length),926,489,10,mono,white,'right');
      }
      if(details.length)await detailPages(details);
      if(!compact && rows.length)indexPages(rows);
      if(longScope||headline.length>2||width(name,12)>254){
        const title=wrap(name+'   /   '+area,888,14,bold);
        const notes=[...title,'',...wrap(scope,888,14)];
        for(let i=0;i<notes.length;i+=18){
          newPage('PLACEMENT NOTES');subhead('PLACEMENT NOTES');
          notes.slice(i,i+18).forEach((line,k)=>text(line,34,139+k*22,14,i+k<title.length?bold:regular));
        }
      }
    }
    for(const q of queue) {
      const marked=PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence,[
        PDFName.of('Span'),pdf.context.obj({ActualText:PDFHexString.fromText(q.s)})
      ]);
      q.target.pushOperators(marked);
      // A nonprinting text run inside the marked span enables extraction in Poppler.
      q.target.drawText('x',{x:q.x+2,y:q.y+q.h*.35,size:q.h*.5,font:regular,opacity:0});
      q.target.drawImage(await pdf.embedPng(q.png),{x:q.x,y:q.y,width:q.w,height:q.h});
      q.target.pushOperators(L.endMarkedContent());
    }
    const bytes=await pdf.save({updateFieldAppearances:false});
    bytes.mapPages=pdf.getPageCount()-start;
    return bytes;
  }
  root.MapPDF={create};
})(globalThis);
