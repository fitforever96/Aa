/* Loopback-only public data adapter. Reuse the browser readers without
   mutating globalThis or following redirects to caller-selected targets. */
import {readFileSync} from 'node:fs';
import {compileFunction} from 'node:vm';
import {IntelError} from './engine.mjs';

// Only these checked-in source files are compiled. No request fields or
// remote responses can select a filename or become executable code.
const readers=['permits','sales','siteData','water','nearby'].map(name=>{
 const url=new URL('./src/'+name+'.js',import.meta.url);
 return compileFunction(readFileSync(url,'utf8'),['window','fetch'],{filename:url.pathname});
});
const arc='https://services2.arcgis.com/qvkbeam7Wirps6zC/arcgis/rest/services/';
const allowed=new Set([
 ...['bseed_building_permits','assessor_property_sales_view','food_service_establishment_inspections','Parcels_Current','Commercial_Industrial_or_Institutional_Building_Footprints','bseed_commercial_building_compliance'].map(n=>arc+n+'/FeatureServer/0/query'),
 arc+'food_service_establishment_inspections/FeatureServer/1/query',
 ...[6,9,12].map(k=>'https://hydro.nationalmap.gov/arcgis/rest/services/nhd/MapServer/'+k+'/query')
]);
const group={permits:'scans',sales:'scans',inspections:'scans',water:'area',nearby:'area',detroit:'site'};
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
const allowedKeys=(x,names)=>Object.keys(x).every(k=>names.includes(k));
const validId=v=>typeof v==='string'&&/^\d{7,9}[A-Z.\d-]{0,14}$/.test(v);
const coordinates=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a)<=90&&Math.abs(b)<=180;
const local=(a,b)=>coordinates(a,b)&&a>=42.20&&a<=42.5&&b>=-83.4&&b<=-82.85;
function check(ok,message='Check the public data request.'){
 if(!ok)throw new IntelError(400,message);
}
function validate(data){
 check(object(data)&&allowedKeys(data,['action','input'])&&typeof data.action==='string'&&Object.hasOwn(group,data.action)&&object(data.input));
 const {action,input}=data, {lat,lon,parcelId,days,address,city}=input;
 if(group[action]==='scans'){
  check(allowedKeys(input,['days'])&&Number.isInteger(days)&&days>=1&&days<=365,'Select a whole number of days from 1 to 365.');
  return {days};
 }
 if(action==='detroit'){
  check(allowedKeys(input,['address','city','parcelId','lat','lon']));
  check(city==null||typeof city==='string'&&/^Detroit$/i.test(city));
  check(parcelId==null||validId(parcelId),'Check the Detroit parcel number.');
  check((lat==null&&lon==null)||local(lat,lon),'Check the Detroit coordinates.');
  check((address==null&&parcelId)||typeof address==='string'&&address.length<=160&&/^\d{1,6} [A-Za-z0-9 .,'#&-]+$/.test(address.trim()),'Use a single Detroit street address or parcel number.');
  return {address:address?.trim(),city:'Detroit',parcelId,lat,lon};
 }
 check(allowedKeys(input,['lat','lon','parcelId'])&&coordinates(lat,lon),'Check the latitude and longitude.');
 if(action==='nearby'){
  check(local(lat,lon)&&validId(parcelId),'Use a Detroit parcel number and location.');
  return {lat,lon,parcelId};
 }
 check(parcelId==null||validId(parcelId));
 return {lat,lon};
}

export function makePublic({fetchImpl=globalThis.fetch}={}){
 const scope=Object.create(null);
 const request=(link,{signal}={})=>{
  const u=new URL(link);
  if(!allowed.has(u.origin+u.pathname)||u.username||u.password||u.hash||!['json'].includes(u.searchParams.get('f')))
   throw new Error('Unsupported public source.');
  return fetchImpl(u.href,{method:'GET',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal});
 };
 for(const reader of readers)reader(scope,request);
 const actions={permits:scope.Permits.scan,sales:scope.Sales.scan,inspections:scope.Permits.inspections,
   detroit:scope.SiteData.lookup,water:scope.Water.lookup,nearby:scope.Nearby.lookup};
 const groups={scans:{limit:3,minute:30},area:{limit:2,minute:30},site:{limit:1,minute:15}};
 for(const g of Object.values(groups)){g.current=0;g.started=[];}
 return async function run(data,{signal}={}){
  const input=validate(data),g=groups[group[data.action]],now=Date.now();
  signal?.throwIfAborted();
  while(g.started.length&&g.started[0]<=now-60000)g.started.shift();
  if(g.current>=g.limit||g.started.length>=g.minute)throw new IntelError(429,'Please let the current public record searches finish, then try again.');
  g.started.push(now);g.current++;
  try{
   const result=await actions[data.action]({...input,signal});
   signal?.throwIfAborted();
   return result;
  }catch{
   signal?.throwIfAborted();
   throw new IntelError(502,'The public data service is unavailable. Retry or shorten the date range.');
  }finally{g.current--;}
 };
}
