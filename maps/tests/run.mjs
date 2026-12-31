/* Every check of the map editor: node maps/tests/run.mjs [names…]
   The browser suites need Playwright. BROWSER=webkit runs those that also fit Safari's engine. */
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const here=fileURLToPath(new URL('.',import.meta.url));
const logic=['commands','planner','trace','camera','gestures','scene','atmosphere'];
const browser=['layout','editor','keep','touch','trackpad','keys','frame','keyboard','bridge','picture','pdf','underlay'];
const alone=['frames'];
const safari=['layout','touch','trackpad','keys','keep'];
const asked=process.argv.slice(2);
const list=(process.env.BROWSER==='webkit'?safari:[...logic,...browser,...alone]).filter(n=>!asked.length||asked.includes(n));
if(!list.length){console.error('No such suite. There are: '+[...logic,...browser,...alone].join(', '));process.exit(1)}

const started=Date.now(),failed=[];
const run=name=>new Promise(done=>{
  const child=spawn(process.execPath,[...(logic.includes(name)?['--test','--test-reporter=dot']:[]),here+name+'.cjs']),from=Date.now();
  let said='';child.stdout.on('data',t=>said+=t);child.stderr.on('data',t=>said+=t);
  child.on('close',code=>{
    if(code)failed.push(name);
    console.log((code?'✗ ':'✓ ')+name+' '+((Date.now()-from)/1000).toFixed(1)+' s'+(code||alone.includes(name)?'\n'+said:''));done()
  });
});
// Two at a time: a browser and its page want a processor each. Times are only measured when nothing else runs.
const quiet=list.filter(n=>alone.includes(n)),rest=list.filter(n=>!alone.includes(n));
await Promise.all([0,1].map(async()=>{while(rest.length)await run(rest.shift())}));
for(const n of quiet)await run(n);
console.log((failed.length?'Failed: '+failed.join(', '):'All passed')+' in '+Math.round((Date.now()-started)/1000)+' s');
process.exit(failed.length?1:0);
