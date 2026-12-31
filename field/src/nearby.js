/* Detroit assessor use codes grouped at the source. No addresses, occupants or parcel lists requested. */
(function(){
'use strict';
const base='https://services2.arcgis.com/qvkbeam7Wirps6zC/arcgis/rest/services/Parcels_Current/FeatureServer/0/query?';
const categories=[
  [/VACANT/,'vacant land'],[/WAREHOUSE|STORAGE|DISTRIBUTION/,'storage'],[/MANUFACT|INDUSTR|FACTORY/,'industrial'],
  [/RESTAURANT|CAFE|^BAR\b|FOOD|GROCERY/,'food and beverage'],[/STORE|RETAIL|SHOPPING/,'retail'],
  [/OFFICE/,'office'],[/SERVICE AND REPAIR|CARWASH|AUTO REPAIR/,'automotive'],
  [/HOTEL|MOTEL/,'lodging'],[/HOSPITAL|MEDICAL|CLINIC/,'healthcare'],[/SCHOOL|COLLEGE/,'education'],
  [/FAMILY|RESIDENTIAL|^APT\b|APARTMENT|CONDOMINIUM/,'residential'],[/PARKING LOT/,'parking']
];
const unknown=(text,sources=[])=>({text,status:'unknown',sources});
async function lookup({lat,lon,parcelId,signal}={}){
  if(signal?.aborted)throw signal.reason||new Error('Cancelled');
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||lat<42.23||lat>42.47||lon< -83.32||lon> -82.88)
    return unknown('A mapped Detroit site is required to check surrounding land uses.');
  if(typeof parcelId!=='string'||!/^\d{7,9}[A-Z.\d-]{0,14}$/.test(parcelId))return unknown('Confirm the Detroit parcel number so the site can be excluded.');
  const url=base+new URLSearchParams({
    where:"parcel_number <> '"+parcelId+"'",geometry:lon.toFixed(5)+','+lat.toFixed(5),
    geometryType:'esriGeometryPoint',inSR:'4326',outSR:'4326',spatialRel:'esriSpatialRelIntersects',
    distance:'300',units:'esriSRUnit_Meter',groupByFieldsForStatistics:'use_code_desc',
    outStatistics:JSON.stringify([{statisticType:'count',onStatisticField:'parcel_number',outStatisticFieldName:'total'}]),
    returnGeometry:'false',f:'json'
  });
  const sources=[{title:'Detroit assessor · Nearby land uses',url}];
  const ctl=new AbortController(),abort=()=>ctl.abort(),timer=setTimeout(abort,35000);
  signal?.addEventListener('abort',abort,{once:true});
  try{
    const r=await fetch(url,{mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',signal:ctl.signal});
    if(!r.ok)throw Error('Unavailable');
    const data=await r.json();
    if(data.error||!Array.isArray(data.features))throw Error('No record');
    const counts=new Map();
    for(const row of data.features){
      const a=row?.attributes||{};
      if(typeof a.use_code_desc!=='string'||!Number.isSafeInteger(a.total)||a.total<=0)continue;
      const bucket=categories.find(([re])=>re.test(a.use_code_desc.toUpperCase()))?.[1];
      if(bucket)counts.set(bucket,(counts.get(bucket)||0)+a.total);
    }
    if(!counts.size)return unknown('No nearby uses confirmed. Walk the perimeter to check surrounding properties.',sources);
    const list=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,6).map(([type,n])=>type+' ('+n+')').join(', ');
    return {text:'Detroit parcel uses within about 300 m include '+list+'. '+(data.exceededTransferLimit?'Partial results. ':'')+'Assessor categories may differ from current activity.',status:'documented',sources};
  }catch(e){
    if(signal?.aborted)throw signal.reason||e;
    return unknown('Nearby parcel records unavailable. Verify neighboring uses on site.');
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
}
window.Nearby={lookup};
})();
