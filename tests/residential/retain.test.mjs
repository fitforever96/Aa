import test from 'node:test';
import assert from 'node:assert/strict';
import { Residential } from '../../src/lib/residential/engine.ts';
import { loadPair } from '../../src/lib/residential/sources.ts';
import { DOMParser } from '@xmldom/xmldom';
import fs from 'node:fs';
import { join } from 'node:path';
globalThis.DOMParser=DOMParser;
// The two documents are private and never in this repository. Without BASE_DIR, the folder they are in, this one is skipped.
const dir=process.env.BASE_DIR;
const pair=dir&&await loadPair(fs.readdirSync(dir).filter(n=>n.endsWith('.docx')).map(n=>new File([fs.readFileSync(join(dir,n))],n)));
test('Builder WR keeps price, three original lines, exclusion and exact new door with no price reminder',{skip:dir?false:'Set BASE_DIR to the private folder'},async t=>{
 const template=pair.builder.match(/♦️ Structural Wood Repairs - WR [^\n]+\n(?:• [^\n]+\n){3}/u)[0].trim().replace('$[TBD]','$3,200');
 const f=String.fromCharCode(96).repeat(3);
 const quote=[f,'Weathered wood was observed at the rear porch.','',template,f].join('\n');
 const fourth=pair.builder.split('\n').find(l=>/^• Install .*crawlspace access door$/.test(l));
 const revised=quote.replace('\n'+f,'\n'+fourth+'\n'+f);
 const cases=[quote,revised.replace('$3,200','$3,600'),revised.replace(/• Concealed.*\n/,''),quote,revised];
 const job=new Residential();
 t.mock.method(globalThis,'fetch',async(_,init)=>{const {messages}=JSON.parse(init.body);assert.ok(messages.length<=3);return Response.json({content:[{type:'text',text:cases.shift()}],stop_reason:'end_turn'})});
 const send=async s=>(await job.send(s,'auto',pair,{key:'fake',model:'claude-test'})).checked.errors;
 assert.deepEqual(await send('NEW. Weathered wood at porch, WR $3,200.'),[]);
 for(let i=0;i<3;i++)assert.ok((await send('Add a new crawlspace access door.')).length);
 assert.deepEqual(await send('Add a new crawlspace access door.'),[]);
});
