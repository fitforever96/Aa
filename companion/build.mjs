/* Puts the companion server into one file, with the same readers the app uses: node companion/build.mjs
   One file, so that it can be pasted into a Worker's editor or started with Node, without installing anything. */
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';

const read=name=>fs.readFileSync(new URL(name,import.meta.url),'utf8');
// Each part may use the ones above it.
const parts=['error','food','health','bids','local-contracts','renewals','property','national'];

/** A module becomes a block that hands out what it exported. */
function block(name){
 const names=[];
 let code=read('../field/'+name+'.mjs').replace(/^import ?\{([^}]+)\} ?from ['"]\.\/([\w-]+)\.mjs['"];?$/gm,(_,what,from)=>{
  if(!parts.slice(0,parts.indexOf(name)).includes(from))throw Error(name+' needs '+from+', which comes later or not at all');
  return 'const {'+what.trim()+'}='+from.replace(/-/g,'_')+'$;';
 }).replace(/^export (async function|function|const|class) (\w+)/gm,(_,kind,id)=>{names.push(id);return kind+' '+id});
 if(/^\s*(?:import|export)\b/m.test(code))throw Error(name+' has an import or export this can’t carry over');
 return '// ───────── field/'+name+'.mjs ─────────\nconst '+name.replace(/-/g,'_')+'$=(()=>{\n'+code.trim()+'\nreturn {'+names.join(',')+'};\n})();\n';
}

export function companion(){
 const own=read('./source.mjs');
 return '/* Built by companion/build.mjs from companion/source.mjs and the readers in field/. Change those, not this file. */\n\n'
  +parts.map(block).join('\n')
  +'\n// ───────── companion/source.mjs ─────────\nconst {IntelError}=error$,{food}=food$,{health}=health$,{bids}=bids$,{renewals}=renewals$,{property}=property$,{national}=national$;\n'+own;
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===fs.realpathSync(process.argv[1])){
 const file=new URL('./companion.mjs',import.meta.url);
 fs.writeFileSync(file,companion());
 console.log('companion/companion.mjs, '+Math.round(fs.statSync(file).size/1024)+' KB');
}
