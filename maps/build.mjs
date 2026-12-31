/* The map editor, put together from src and vendor.
   node maps/build.mjs                        the app's editor, into public/map-editor
   node maps/build.mjs --standalone           one file to open by itself, with a local store and made-up examples, into maps/dist
   node maps/build.mjs [--standalone] FOLDER  the same, into another folder */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Script} from 'node:vm';

const here=fileURLToPath(new URL('.',import.meta.url));
const args=process.argv.slice(2),alone=args.includes('--standalone');
const folder=path.resolve(args.find(a=>!a.startsWith('--'))??path.join(here,alone?'dist':'../public/map-editor'));
const read=p=>fs.readFileSync(path.join(here,p),'utf8');
const code=p=>{const text=read(p);new Script(text,{filename:p});return text};
const inline=text=>'<script>\n'+text.replace(/<\/script/gi,'<\\/script')+'\n</script>';

// The PDF writer and the PDF reader are large and seldom needed. The app's editor fetches them when they are.
const later={'pdf.js':['vendor/pdf-lib.js','src/pdf.js'],'plan.js':['vendor/plan-vendor.js']};
const own=['projection','trace','underlay','planner','scene','atmosphere','data','commands','camera','gestures','frame','keep',...(alone?['examples','standalone']:[]),'app'].map(n=>'src/'+n+'.js');
const scripts=[...(alone?Object.values(later).flat():[]),...own].map(p=>inline(code(p))).join('\n');

const font=(file,family,weight)=>'@font-face{font-family:'+family+';font-style:normal;font-weight:'+weight+';font-display:swap;src:url("data:font/woff;base64,'
  +fs.readFileSync(path.join(here,'vendor',file)).toString('base64')+'") format("woff")}';
const fonts=[font('Inter_400Regular.woff','Inter',400),font('Inter_700Bold.woff','Inter',700),font('BarlowCondensed_700Bold.woff','Barlow',700)].join('\n');
const notices=['Fonts and icons, PDF reader',...fs.readdirSync(path.join(here,'vendor/licenses')).sort().map(f=>read('vendor/licenses/'+f)),'PDF writer',read('vendor/pdf-lib-NOTICES.txt')].join('\n\n————————\n\n');

// <!--APP-->…<!--/APP--> and <!--ALONE-->…<!--/ALONE--> belong to one of the two forms only.
const [keep,drop]=alone?['ALONE','APP']:['APP','ALONE'];
const page=read('src/page.html').replace(new RegExp('<!--'+drop+'-->[^]*?<!--/'+drop+'-->\\n?','g'),'').replace(new RegExp('<!--/?'+keep+'-->\\n?','g'),'');
const parts={'/*CSS*/':fonts+'\n'+read('src/style.css'),'<!--ICONS-->':read('vendor/icons.svg'),'<!--NOTICES-->':notices.replace(/&/g,'&amp;').replace(/</g,'&lt;'),'<!--SCRIPTS-->':scripts};
let html=page;
for(const [mark,text] of Object.entries(parts)){
  if(!html.includes(mark))throw Error('src/page.html no longer contains '+mark);
  html=html.replace(mark,()=>text);
}

fs.mkdirSync(folder,{recursive:true});
const files={'index.html':html,...(alone?{}:Object.fromEntries(Object.entries(later).map(([name,list])=>[name,list.map(code).join('\n')])))};
for(const [name,text] of Object.entries(files))fs.writeFileSync(path.join(folder,name),text);
console.log((alone?'Standalone map editor':'Map editor')+' in '+path.relative(process.cwd(),folder)+': '+Object.entries(files).map(([n,t])=>n+' '+Math.round(Buffer.byteLength(t)/1024)+' KB').join(', '));
