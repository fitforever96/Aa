/* CMS answers no browser, so the app brings a dated copy of its rows (scripts/field/care.mjs). This stands in for the
   connection and answers the questions of health.mjs out of that copy: the same code reads a copy and a live source. */
const HOST='https://data.cms.gov',QUERY=/^\/provider-data\/api\/1\/datastore\/query\/([a-z0-9-]+)\/0$/;
const provider='cms_certification_number_ccn',NURSING='4pq5-n9py';
const said=body=>({ok:true,status:200,headers:new Headers(),json:async()=>body});

/** Rows as CMS gives them. A zero stands for the name and address of the nursing home it belongs to. */
export function unpack(copy,id,homes){
 const t=copy.tables[id];
 if(!t)return;
 return t.rows.map(cells=>{
  const row=Object.fromEntries(t.columns.map((c,i)=>[c,cells[i]]));
  if(homes){const home=homes.get(row[provider])||{};for(const c of t.columns)if(row[c]===0)row[c]=home[c]??'';}
  return row;
 });
}

/** Everything the copy doesn't hold goes to `live`, for example the beds of a hospital. */
export function fromCare(copy,live){
 const homes=new Map(unpack(copy,NURSING).map(r=>[r[provider],r])),tables=new Map();
 return async(url,init)=>{
  init?.signal?.throwIfAborted();
  const u=new URL(url),id=u.origin===HOST&&QUERY.exec(u.pathname)?.[1];
  if(!id)return live(url,init);
  if(!tables.has(id))tables.set(id,unpack(copy,id,homes));
  let rows=tables.get(id);
  if(!rows)throw Error('Not in this copy');
  for(let i=0;u.searchParams.has('conditions['+i+'][property]');i++){
   const [name,value]=['property','value'].map(k=>u.searchParams.get('conditions['+i+']['+k+']'));
   rows=rows.filter(r=>r[name]===value);
  }
  const from=Number(u.searchParams.get('offset')||0),limit=Number(u.searchParams.get('limit')||1500);
  return said({results:rows.slice(from,from+limit),count:rows.length});
 };
}
