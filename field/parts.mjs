/* What the workspace is made of. field/build.mjs puts it into one page that opens by itself,
   scripts/build-field.mjs makes the version the app opens. */
import fs from 'node:fs';
import {Script,createContext} from 'node:vm';

const at=p=>new URL(p,import.meta.url);
export const read=p=>fs.readFileSync(at(p),'utf8');
export const bytes=p=>fs.readFileSync(at(p));
export const files=p=>fs.readdirSync(at(p));

/** Public records and pictures. They are most of the size and hold no code. */
export const data=['records','cadastre','terrain','field-capture'];
/** The Reports & bids desk comes in several parts, desk-*.js. desk-parts.js draws with the others, so it comes last. */
const desk=files('src').filter(n=>/^desk-[\w-]+\.js$/.test(n)).sort((a,b)=>(a==='desk-parts.js')-(b==='desk-parts.js')||(a<b?-1:1)).map(n=>n.slice(0,-3));
export const order=['records','secondary','cadastre','terrain','files','bridge','shelf','views','domain','permits','sales','siteData','water','nearby','area','directory','insight','tiles','marks','geo','stage','contacts','guide','field-capture','signals',...desk,'field','scan','find','radar','site','tour','app'];
/** Optional movement for a choice and a finished scan. It brings its own few styles. */
export const motion={css:()=>read('motion/studio-motion.css'),js:()=>read('motion/studio-motion.js')};

/** One source file, checked: a slip in one of them would otherwise only show as an empty page. */
export function script(name){const text=read('src/'+name+'.js');new Script(text,{filename:'field/src/'+name+'.js'});return text}
export const inline=text=>'<script>\n'+text.replace(/<\/script/ig,'<\\/script')+'\n</script>';

/** The data files as values. They only assign to window. */
export function values(){
 const box=createContext({});box.window=box;
 for(const name of data)new Script(script(name)).runInContext(box);
 return box;
}

/** The icons the code asks for. The set they come from is much larger. */
export function icons(code){
 const all=read('vendor/icons.svg'),keep=new Set([...code.matchAll(/['"`#]i?([A-Z][A-Za-z0-9]{0,30})['"`]/g)].map(m=>m[1]));
 return all.replace(/<symbol id="i([^"]+)"[^]*?<\/symbol>/g,(whole,name)=>keep.has(name)?whole:'');
}

/** Fills the page. A mark that is gone would leave the page without a part of it. */
export function fill(page,parts){
 for(const [mark,text] of Object.entries(parts)){
  if(!page.includes(mark))throw Error('field/src/page.html no longer contains '+mark);
  page=page.replace(mark,()=>text);
 }
 return page;
}
