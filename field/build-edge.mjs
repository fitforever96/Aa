/* Optional public-record-only edge target. The Node version provides the
   additional Claude and federal search routes. Bundle only static imports.
   Use behind authenticated hosting with access controls and request limits. */
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const read=name=>fs.readFileSync(name,'utf8');
const raw=read('public.mjs');
const start=raw.indexOf('const arc=');
if(start<0)throw Error('Check public adapter format.');
const adapter=name=>{
 const raw=read(name+'.mjs').replace(/^import .*?from ['"]\.\/engine\.mjs['"];?\s*/m,'').replace('export async function '+name,'async function '+name);
 if(/^import |^export /m.test(raw))throw Error('Check the '+name+' adapter for edge compatibility');
 return 'const '+name+'=(()=>{\n'+raw+'\n return '+name+';})();';
};
const js=[
 'class IntelError extends Error{constructor(status,message){super(message);this.status=status}}',
 'const readers=['+['permits','sales','siteData','water','nearby'].map(name=>'(window,fetch)=>{\n'+read('src/'+name+'.js')+'\n}').join(',\n')+'];',
 raw.slice(start).replace('export function makePublic','function makePublic'),
 read('national.mjs').replace('export async function national','async function national'),
 adapter('health'),adapter('food'),
 'const run=makePublic();',
 'const html= '+JSON.stringify(read('dist/index.html').replace('<meta charset="utf-8">','<meta charset="utf-8"><meta name="ps-runtime" content="records">'))+';',
 read('edge/handler.js.txt')
].join('\n');
const path=resolve(process.argv[2]||'dist/edge/index.mjs');
fs.mkdirSync(dirname(path),{recursive:true});
fs.writeFileSync(path,js);
console.log('Built public records worker.');
