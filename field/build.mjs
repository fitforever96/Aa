/* The workspace as one page that opens by itself, also from a folder: node field/build.mjs [FOLDER]. The app's version: scripts/build-field.mjs. */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {order,script,inline,read,bytes,icons,fill,motion} from './parts.mjs';

const folder=path.resolve(process.argv[2]??fileURLToPath(new URL('dist',import.meta.url)));
const code=order.map(script);
const font=(file,family,weight)=>'@font-face{font-family:'+family+';font-style:normal;font-weight:'+weight+';font-display:swap;src:url("data:font/woff;base64,'+bytes('vendor/'+file+'.woff').toString('base64')+'") format("woff")}';
const fonts=[font('Inter_400Regular','Inter',400),font('Inter_700Bold','Inter',700),font('BarlowCondensed_700Bold','Display',700)].join('');
const out=fill(read('src/page.html'),{
 '/*CSS*/':fonts+read('src/style.css')+read('src/field.css')+motion.css(),
 '<!--ICONS-->':icons(code.join('\n')+read('src/page.html')),
 '<!--SCRIPTS-->':[motion.js(),...code].map(inline).join('\n')
});
fs.mkdirSync(folder,{recursive:true});fs.writeFileSync(path.join(folder,'index.html'),out);console.log('Built Field Intelligence as one page',Math.round(Buffer.byteLength(out)/1024)+' KB');
