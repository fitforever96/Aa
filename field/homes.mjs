/* Assisted living in Michigan out of the dated copy of the state's license file (scripts/field/homes.mjs).
   The file says how many people a home may take, how long the license runs and whether the state noted a violation in
   the last year. It doesn't say which rule. The inspection reports on the state's page of each home do. */
import {IntelError} from './error.mjs';
const PROFILE='https://adultfostercare.apps.lara.state.mi.us/Home/FacilityProfile/';
const kinds={AH:'Home for the aged',AG:'Care home for more than 20',AI:'County infirmary',AL:'Care home for 13 to 20',XH:'Senior living, exempt from the license'};
const states={REGULAR:'Regular license',TEMPORARY:'Temporary license',EXEMPT:'Exempt',NONE:'License status not given'};
const key=v=>String(v).toUpperCase().normalize('NFKD').replace(/[^A-Z0-9]+/g,' ').trim(),cityKey=v=>key(v).replace(/^ST /,'SAINT ').replace(/^MT /,'MOUNT ');

function home(cells,copy){
 const r=Object.fromEntries(copy.columns.map((c,i)=>[c,cells[i]])),provisional=/PROVISIONAL/.test(r.status),notes=[];
 if(r.violation)notes.push('The state noted a rule violation within the last year. The list doesn’t say which rule. Read the inspection reports before you call.');
 if(provisional)notes.push('The license is provisional: the home still has to meet a rule.');
 if(r.status==='TEMPORARY')notes.push('The license is temporary. New homes and new operators get one first.');
 return {kind:'assisted',id:'mi-'+r.license,license:r.license,name:r.name,street:r.street,address:[r.extra,r.street].filter(Boolean).join(', ')+', '+r.city+', MI '+r.zip,city:r.city,state:'MI',zip:r.zip,...(r.county?{county:r.county}:{}),
  ...(r.phone?{phone:r.phone.replace(/(...)(...)(....)/,'$1-$2-$3')}:{}),licensedCapacity:r.capacity,facilityType:kinds[r.license.slice(0,2)],listedStatus:provisional?'Provisional license':states[r.status]??'License status not given',
  ...(r.from?{licenseFrom:r.from}:{}),...(r.to?{licenseTo:r.to}:{}),ruleViolation:!!r.violation,...(r.holder?{legalName:r.holder}:{}),...(notes.length?{scopeNotes:notes}:{}),
  source:{title:'Michigan LARA · License '+r.license+' and inspection reports',url:PROFILE+r.license,date:copy.date},records:[]};
}

export function homes(input,copy){
 const {state,city='',name='',zip='',ccn=''}=input&&typeof input==='object'?input:{};
 if(!input||Object.keys(input).some(k=>!['kind','state','city','name','zip','ccn'].includes(k))||[city,name,ccn].some(v=>typeof v!=='string'||v.length>105||v.trim()&&!/^[-\p{L}\p{N} .,’'&()#/]+$/u.test(v))||typeof zip!=='string'||zip&&!/^\d{5}$/.test(zip))
  throw new IntelError(400,'Search by city, ZIP or the name of the home or its operator.');
 if(String(state).trim().toUpperCase()!==copy.state)throw new IntelError(400,'These licenses cover Michigan only.');
 const q={city:cityKey(city),name:key(name),license:key(ccn)};
 const found=copy.rows.map(r=>home(r,copy)).filter(f=>(!q.city||cityKey(f.city)===q.city)&&(!zip||f.zip===zip)&&(!q.license||f.license===q.license)&&(!q.name||[f.name,f.legalName].some(v=>v&&key(v).includes(q.name))));
 const first=f=>f.ruleViolation?0:/^(?:Provisional|Temporary)/.test(f.listedStatus)?1:2;
 found.sort((a,b)=>first(a)-first(b)||b.licensedCapacity-a.licensedCapacity||a.name.localeCompare(b.name));
 const warnings=['Homes for the aged and care homes for 13 and more, from the state’s license file. Smaller homes are left out. The capacity is what the license allows, not how many people live there.'];
 if(found.length>100)warnings.push('Showing 100 of '+found.length+'. Narrow the search by city, ZIP or name.');
 return {facilities:found.slice(0,100),records:[],warnings,found:found.length};
}
