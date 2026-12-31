/* One field for a name, an address, a ZIP or a territory. It looks through what is already here first, then offers the
   free lookups, and says so when something would be paid. */
window.Find=(()=>{
 'use strict';
 const types={'':'Any business',food:'Restaurant or kitchen',hospital:'Hospital or clinic',nursing:'Nursing or senior living',lodging:'Hotel or housing',plant:'Production or warehouse',public:'School or public building',other:'Office, retail, other'};
 const signs=[
  ['nursing',/\bnursing|assisted living|senior|memory care|rehabilitation|\bcare cent|\bmanor\b/i],['hospital',/hospital|clinic|medical|health ?care|surgery|\bhealth\b/i],
  ['plant',/manufactur|factory|\bplant\b|food production|creamery|warehouse|storage|distribution|industrial|logistics/i],['lodging',/hotel|motel|hospitality|\binn\b|apartment|towers|lofts|housing/i],
  ['food',/food service|restaurant|kitchen|\bdeli\b|bakery|cafe|café|coffee|\bbar\b|grill|pizza|burger|taco|chicken|bistro|tavern|pub\b|eatery/i],['public',/school|academy|university|college|city of|county|library|venue|stadium|field\b|arena/i]
 ];
 const plain=s=>String(s||'').normalize('NFKD').toLowerCase().replace(/[’']/g,'').replace(/[^\p{L}\d]+/gu,' ').trim();
 const kinds=new WeakMap();
 /** A guess from the record. The rep can always look under another one. */
 function typeOf(x){
  let t=kinds.get(x);
  if(!t){t=x.kind&&x.kind!=='report'?({food:'food',hospital:'hospital',nursing:'nursing',lodging:'lodging'})[x.kind]||'other':x.category==='inspection'?'food':signs.find(([,re])=>re.test([x.name,x.category==='construction'||x.category==='acquisition'?'':x.event,x.role].join(' ')))?.[0]||'other';kinds.set(x,t)}
  return t;
 }
 const hay=new WeakMap();
 function words(x){
  let h=hay.get(x);
  if(!h){h={name:' '+plain(x.name),all:' '+plain([x.name,x.legalName,x.chain,x.address,x.city,x.zip,x.ccn,x.establishmentId,x.event,x.role,Domain.categories[x.category],x.id].join(' '))+' '};hay.set(x,h)}
  return h;
 }
 /** Every word typed has to be somewhere in the record. */
 function fits(x,text){const h=words(x).all;return plain(text).split(' ').every(w=>h.includes(w))}
 function score(x,text){const t=plain(text),h=words(x);return h.name.startsWith(' '+t)?3:h.name.includes(' '+t)?2:h.all.includes(' '+t)?1:0}
 const best=(list,text,type,most=6)=>plain(text).length<2?[]:list.filter(x=>(!type||typeOf(x)===type)&&fits(x,text)).map(x=>[score(x,text),x]).sort((a,b)=>b[0]-a[0]).slice(0,most).map(p=>p[1]);
 /** What the words look like. */
 function read(text){
  const t=String(text||'').trim().replace(/\s+/g,' ');
  return {text:t,address:/^\d{1,6}[A-Za-z-]*\s+[A-Za-z0-9]/.test(t)&&t.length>5,zip:/^\d{5}$/.test(t),territory:/^[A-Za-z][A-Za-z .'-]{1,60},\s*[A-Za-z]{2}$/.test(t)||/^detroit$/i.test(t)};
 }
 return {types,typeOf,fits,best,read,plain};
})();
