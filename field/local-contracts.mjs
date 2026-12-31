/* Pest control contracts outside the federal register. For the City of Detroit from the list its Office of Contracting and Procurement publishes and
   updates. Live, no key. The city has no column for options, set-asides or offers, so those stay unknown here.
   What it does write down is often in the description: an amendment, an extension, the department. It is kept as written.
   For the State of Michigan from a dated copy of the table its military department publishes (scripts/field/contracts.mjs). */
export const DETROIT='https://services2.arcgis.com/qvkbeam7Wirps6zC/arcgis/rest/services/OCP_Procurement_Contracts/FeatureServer/0/query';
const fields='number,supplier,description,status,start_date,end_date,amount,contract_link,po_type';
const words=['PEST','RODENT','EXTERMINAT','VERMIN','INSECT','BED BUG','MOSQUITO','TERMITE','WILDLIFE','PIGEON','FUMIGAT'];
const service=/\b(?:pest(?:s|icides?)?|rodents?|exterminat\w*|vermin|insects?|bed ?bugs?|mosquito(?:e?s)?|termites?|wildlife|pigeons?|fumigat\w*)\b/i;
const departments=[[/\bGSD\b/,'General Services Department'],[/\bDWSD\b/,'Water and Sewerage Department'],[/\bDDOT\b/,'Department of Transportation'],[/\bDPD\b/,'Police Department'],[/\bDFD\b/,'Fire Department'],[/\bHRD\b/,'Housing and Revitalization Department'],[/\bDPW\b/,'Department of Public Works'],[/\bAirport\b/i,'City Airport']];
const day=v=>Number.isFinite(v)?new Date(v).toISOString().slice(0,10):'';
const text=(v,n=600)=>typeof v==='string'?v.replace(/[<>\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim().slice(0,n):'';

/** One row of the city's list, in the shape renewals.mjs works with. */
export function cityContract(r){
 const number=text(r?.number,20),scope=text(r?.description),end=day(r?.end_date),incumbent=text(r?.supplier,160);
 if(!/^\d{5,9}$/.test(number)||!end||!scope||!incumbent||!service.test(scope)&&!service.test(incumbent))return;
 let paper;
 try{const u=new URL(r.contract_link);if(u.protocol==='https:'&&/(?:^|\.)detroitmi\.gov$/.test(u.hostname))paper={title:'The contract (PDF)',url:u.href}}catch{/* not every row has one */}
 const url=DETROIT+'?'+new URLSearchParams({where:"number='"+number+"'",outFields:'number,supplier,description,status,start_date,end_date,amount,contract_link',returnGeometry:'false',f:'html'});
 return {id:'detroit-'+number,level:'city',number,agency:'City of Detroit',branch:'City of Detroit',office:departments.find(([code])=>code.test(scope))?.[1]??'',incumbent,scope,start:day(r.start_date),end,
  amount:Number.isFinite(r.amount)&&r.amount>1?r.amount:undefined,city:'Detroit',state:'MI',zip:'',county:'Wayne',named:true,mixed:false,match:'words',status:text(r.status,40),
  extended:/\bextension\b|\bextend(?:s|ed|ing)?\b/i.test(scope),paper,source:{title:'City of Detroit · Contract '+number,url}};
}

/** The city's rows for contracts that end after `from`, as the city writes them. `read` is the one request path of the caller. */
export async function cityRows(read,from){
 const names=words.map(w=>"UPPER(description) LIKE '%"+w+"%' OR UPPER(supplier) LIKE '%"+w+"%'").join(' OR ');
 const d=await read(DETROIT+'?'+new URLSearchParams({where:"po_type='CONTRACT' AND end_date >= DATE '"+from+"' AND ("+names+')',outFields:fields,orderByFields:'end_date ASC',resultRecordCount:'200',returnGeometry:'false',f:'json'}));
 if(d?.error||!Array.isArray(d?.features))throw Error('Unexpected answer');
 return d.features.map(f=>f?.attributes).filter(Boolean);
}
export const detroit=async(read,from)=>(await cityRows(read,from)).map(cityContract).filter(Boolean);
/** The same from the copy that comes with the app, for a day on which the city's list is slow. Each row says its day. */
export const detroitCopy=(copy,from)=>copy.rows.map(cityContract).filter(c=>c&&c.end>=from).map(c=>({...c,asOf:copy.date,source:{...c.source,date:copy.date}}));

/** One row of the state department's table. It names neither the amount nor the place. */
export function stateContract(r,copy){
 const number=text(r?.number,20),scope=text(r?.scope),incumbent=text(r?.incumbent,160),end=/^\d{4}-\d\d-\d\d$/.test(r?.end)?r.end:'';
 if(!number||!scope||!incumbent||!end)return;
 return {id:'michigan-'+number,level:'state',number,agency:'Michigan Department of Military and Veterans Affairs',branch:'Michigan Department of Military and Veterans Affairs',office:'',incumbent,scope,start:r.start||'',end,
  city:'',state:'MI',zip:'',named:true,mixed:false,match:'words',...(r.document?{paper:{title:'The contract (PDF)',url:r.document}}:{}),source:{title:copy.source.title+' · '+number,url:copy.source.url,date:copy.date}};
}
