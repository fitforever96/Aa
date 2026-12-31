/* The Field Intelligence workspace for the app: field/ becomes public/intelligence/.
   index.html is the page with its code and is stored with the app. Records, outlines, map pictures and fonts are files of
   their own with a hash of their content in the name, fetched when they are needed. A stored one is right for ever.
   node scripts/build-field.mjs [FOLDER] */
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {data,order,script,inline,read,bytes,icons,fill,values,motion} from '../field/parts.mjs';

const root=fileURLToPath(new URL('..',import.meta.url)),folder=path.resolve(process.argv[2]??path.join(root,'public/intelligence'));
const LIMIT=700; // KB. The page is stored with every release, on every device.
const made=new Map();
/** Keeps a file for the folder and says under which name: records.1a2b3c4d.json */
function file(name,body){
 const dot=name.lastIndexOf('.'),hash=createHash('sha256').update(body).digest('hex').slice(0,8);
 const full=name.slice(0,dot)+'.'+hash+name.slice(dot);
 made.set(full,body);return full;
}

const all=values(),json=v=>JSON.stringify(v);
const pictures=(set,kind)=>Object.fromEntries(Object.entries(set).map(([key,uri])=>[key,file('map/'+kind+'-'+key.replaceAll('/','-')+'.'+/^data:image\/(\w+)/.exec(uri)[1].replace('jpeg','jpg'),Buffer.from(uri.slice(uri.indexOf(',')+1),'base64'))]));
const later={records:file('records.json',json(all.Records.leads)),parcels:file('parcels.json',json(all.Cadastre)),reports:file('reports.json',json(all.FieldCapture))};
// The same names as in the single page, empty at first. files.js fills them.
const before='window.Records='+json({date:all.Records.date,leads:[]})+';window.Cadastre={};window.FieldCapture=[];\n'+
 'window.FieldFiles='+json(later)+';\nwindow.Terrain='+json(pictures(all.Terrain,'topo'))+';\nwindow.AerialTiles='+json(pictures(all.AerialTiles,'aerial'))+';';

const code=order.filter(n=>!data.includes(n)).map(script);
const own=path.dirname(fileURLToPath(import.meta.resolve('@fontsource/inter/400.css')))+'/files/';
const fonts=[400,500,600,700].map(w=>[w,file('inter-'+w+'.woff2',fs.readFileSync(own+'inter-latin-'+w+'-normal.woff2'))]);
const face=(family,weight,url,type)=>'@font-face{font-family:'+family+';font-style:normal;font-weight:'+weight+';font-display:swap;src:url("'+url+'") format("'+type+'")}';
const css=fonts.map(([w,url])=>face('Inter',w,url,'woff2')).join('')+face('Display',700,file('display-700.woff',bytes('vendor/BarlowCondensed_700Bold.woff')),'woff');
const early=[...[400,600].map(w=>'<link rel="preload" as="font" type="font/woff2" crossorigin href="'+fonts.find(f=>f[0]===w)[1]+'">'),'<link rel="preload" as="fetch" crossorigin href="'+later.records+'">'].join('');

const page=fill(read('src/page.html'),{
 '<style>/*CSS*/':early+'\n<style>'+css+read('src/style.css')+read('src/field.css')+motion.css(),
 '<!--ICONS-->':icons(code.join('\n')+read('src/page.html')),
 '<!--SCRIPTS-->':[before,motion.js(),...code].map(inline).join('\n')
});
const size=Math.round(Buffer.byteLength(page)/1024);
if(size>LIMIT)throw Error('index.html has '+size+' KB. Above '+LIMIT+' KB something heavy has slipped into the page.');

fs.rmSync(folder,{recursive:true,force:true});fs.mkdirSync(path.join(folder,'map'),{recursive:true});
fs.writeFileSync(path.join(folder,'index.html'),page);
for(const [name,body] of made)fs.writeFileSync(path.join(folder,name),body);
const kb=list=>Math.round(list.reduce((n,[,b])=>n+Buffer.byteLength(b),0)/1024)+' KB',rest=[...made];
console.log('Field Intelligence in '+path.relative(process.cwd(),folder)+': index.html '+size+' KB, records and fonts '+kb(rest.filter(([n])=>!n.startsWith('map/')))+', '+rest.filter(([n])=>n.startsWith('map/')).length+' map pictures '+kb(rest.filter(([n])=>n.startsWith('map/'))));
