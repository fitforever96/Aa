/* City of Detroit Office of the Assessor. Public sales view, item d26fda1e80b04630a6e56627e6fbceb8.
   Fetch a restricted set of columns only. Never collect buyer, seller or taxpayer identifiers. */
(function(){
'use strict';
const api='https://services2.arcgis.com/qvkbeam7Wirps6zC/arcgis/rest/services/assessor_property_sales_view/FeatureServer/0/query';
const projection='sale_id,parcel_id,address,sale_date,amt_sale_price,term_of_sale,sale_verification,sale_instrument,pct_property_transferred,is_multi_parcel_sale,property_class_code,property_class_description,longitude,latitude,zip_code';
const ms=86400000;
const url=params=>api+'?'+new URLSearchParams({f:'json',...params});
function convert(a,first,last){
  if(!a||!Number.isSafeInteger(a.sale_id)||a.sale_id<1||!Number.isFinite(a.amt_sale_price)||a.amt_sale_price<10000||
    a.pct_property_transferred!==100||String(a.is_multi_parcel_sale).toLowerCase()!=='false')return;
  const industrial=a.property_class_code==='301'&&a.property_class_description==='INDUSTRIAL';
  if(!industrial&&!(a.property_class_code==='201'&&a.property_class_description==='COMMERCIAL'))return;
  const desc=industrial?'Industrial':'Commercial', street=a.address, parcelId=a.parcel_id, date=a.sale_date;
  if(typeof street!=='string'||!/^[1-9]\d*[A-Za-z-]* [a-z0-9 .'-]{1,90}$/i.test(street)||
    typeof parcelId!=='string'||!/^[0-9A-Z. -]{2,40}$/i.test(parcelId)||
    !/^\d{4}-\d{2}-\d{2}$/.test(date)||date<first||date>last||
    !Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)return;
  const {latitude:lat,longitude:lon}=a;
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||lat<42.23||lat>42.47||lon< -83.32||lon> -82.88)return;
  const pending=a.term_of_sale==='33-TO BE DETERMINED';
  if(!pending&&a.term_of_sale!=="03-ARM'S LENGTH")return;
  if(!['DEED','PROPERTY TRANSFER AFFIDAVIT'].includes(a.sale_verification))return;
  const age=(Date.parse(last)-Date.parse(date))/ms;
  const zip=/^482\d\d$/.test(a.zip_code)?' '+a.zip_code:'';
  const source=url({f:'pjson',where:'sale_id = '+a.sale_id,outFields:projection,resultRecordCount:'1',returnGeometry:'false'});
  const note=pending?'The assessor has not classified the terms of sale.':'The assessor classifies the sale as an arm’s length transaction.';
  return {
    id:'det-sale-'+a.sale_id,category:'acquisition',name:desc+' · '+street,city:'Detroit',address:street+', Detroit, MI'+zip,parcelId,lat,lon,date,
    event:'The Detroit assessor lists a sale of the entire '+desc.toLowerCase()+' parcel at '+street+'. '+note,
    reason:'Confirm who now handles the property and whether the current service agreement transfers with the sale.',
    role:'Property manager',
    opener:'Who handles pest prevention at '+street+', and would a walkthrough help confirm which areas the current agreement covers?',
    value:35,fit:industrial?74:60,timing:Math.max(10,100-age*2),
    sources:[{title:'Detroit assessor · Sale '+a.sale_id,url:source,date}]
  };
}
async function scan({days=90,signal}={}){
  if(!Number.isInteger(days)||days<1||days>365)throw Error('Select 1 to 365 days.');
  const last=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Detroit',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const first=new Date(Date.parse(last)-(days-1)*ms).toISOString().slice(0,10);
  const where="property_class_code IN ('201','301') AND sale_date >= DATE '"+first+"' AND amt_sale_price >= 10000";
  const query=url({where,outFields:projection,resultRecordCount:200,returnGeometry:'false',orderByFields:'sale_date DESC'});
  const ctl=new AbortController(), abort=()=>ctl.abort(), timeout=setTimeout(abort,55000);
  signal?.addEventListener('abort',abort,{once:true});
  try{
    if(signal?.aborted)abort();
    const r=await fetch(query,{signal:ctl.signal,method:'GET',mode:'cors',credentials:'omit',referrerPolicy:'no-referrer'});
    if(!r.ok)throw Error('Detroit sales returned HTTP '+r.status+'.');
    const result=await r.json();
    if(result?.error||!Array.isArray(result?.features))throw Error('Detroit assessor records are unavailable.');
    const seen=new Set(),opportunities=[],warnings=[];
    const matches=result.features.map(x=>convert(x?.attributes,first,last)).filter(Boolean)
      .sort((a,b)=>b.date.localeCompare(a.date)||b.fit-a.fit||a.id.localeCompare(b.id));
    for(const item of matches){
      if(seen.has(item.parcelId)||seen.has(item.address))continue;
      seen.add(item.parcelId);seen.add(item.address);
      opportunities.push(item);
      if(opportunities.length===20)break;
    }
    if(result.exceededTransferLimit)warnings.push('Detroit sales are limited to the latest 200 matching records.');
    warnings.push('Up to 20 recent Detroit single parcel sales of $10,000 or more. Confirm occupancy, ownership and service arrangements before outreach.');
    return {opportunities,warnings};
  }catch(err){
    if(signal?.aborted)throw signal.reason||err;
    if(ctl.signal.aborted)throw Error('The Detroit sales query timed out. Try a shorter window.');
    if(err?.name==='TypeError')throw Error('Detroit assessor data is unreachable. Check the connection and retry.');
    throw err;
  }finally{clearTimeout(timeout);signal?.removeEventListener('abort',abort);}
}
window.Sales={scan};
})();
