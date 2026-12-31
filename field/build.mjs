import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const read=path=>fs.readFileSync(path,'utf8');
const js=['records','secondary','cadastre','terrain','domain','permits','sales','siteData','water','nearby','parcel','geo','bridge','views','area','directory','insight','contacts','guide','field-capture','signals','field','app'].map(name=>{
 const body=read('src/'+name+'.js');
 new vm.Script(body,{filename:name});
 return '<script>\n'+body.replace(/<\/script/ig,'<\\/script')+'\n</script>';
}).join('\n');
const fonts=['Inter_400Regular','Inter_700Bold','BarlowCondensed_700Bold'].map(f=>'@font-face{font-family:'+(f.includes('Barlow')?'Display':'Inter')+';font-style:normal;font-weight:'+(f.includes('700')?700:400)+';font-display:swap;src:url("data:font/woff;base64,'+fs.readFileSync('vendor/'+f+'.woff').toString('base64')+'") format("woff")}').join('');
const out=read('src/page.html').replace('/*CSS*/',()=>fonts+read('src/style.css')+read('src/field.css')).replace('<!--ICONS-->',()=>read('vendor/icons.svg')).replace('<!--SCRIPTS-->',()=>js);
fs.mkdirSync('dist',{recursive:true});fs.writeFileSync('dist/index.html',out);console.log('Built Autonomous Site Intelligence',out.length);
