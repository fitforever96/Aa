/* Build the standalone browser bundle from pdf-lib 1.17.1's CommonJS entry.
   npm install --no-save pdf-lib@1.17.1
   node vendor-pdf.cjs
   No network requests are made by this script. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createRequire} = require('node:module');
const output = path.join(__dirname,'vendor');
const read = p => fs.readFileSync(p,'utf8');
const ids = new Map(), modules = [], licenses = new Map();
function collectLicense(file) {
  let folder = path.dirname(file);
  while (!fs.existsSync(path.join(folder,'package.json'))) {
    if (folder === path.dirname(folder)) throw Error('Package not found');
    folder = path.dirname(folder);
  }
  const {name, version} = JSON.parse(read(path.join(folder,'package.json')));
  if (!name || licenses.has(name)) return;
  let files = fs.readdirSync(folder).filter(e=>/^(license|copyrightnotice)(\.[a-z]+)?$/i.test(e)).sort();
  if (!files.length) throw Error('License missing for '+name+' '+version);
  licenses.set(name, name+' '+version+'\n\n'+files.map(f=>read(path.join(folder,f))).join('\n'));
}
function add(file) {
  if (ids.has(file)) return ids.get(file);
  const id = modules.length;
  ids.set(file,id);
  modules.push(null);
  collectLicense(file);
  const resolve = createRequire(file).resolve;
  let src = read(file);
  if (file.endsWith('.json')) src = 'module.exports = '+JSON.stringify(JSON.parse(src));
  else src = src.replace(/\/\/# sourceMappingURL=[^\r\n]*/g,'').replace(/\brequire\((['"])([^"' ]+)\1\)/g,(_,q,name)=>'loadModule('+add(resolve(name))+')');
  modules[id] = 'function(module,exports,loadModule){\n'+src+'\n}';
  return id;
}
add(require.resolve('pdf-lib'));
const notices = [...licenses.values()].join('\n\n');
const text = '/*!\n'+notices.replace(/\*\//g,'* /')+'\n*/\n'+
`(function(){
  const modules=[${modules.join(',\n')}], cache=[];
  function loadModule(n){
    if(!cache[n]) {
      const mod=cache[n]={exports:{}};
      modules[n].call(mod.exports,mod,mod.exports,loadModule);
    }
    return cache[n].exports;
  }
  globalThis.PDFLib=loadModule(0);
})();\n`;
fs.mkdirSync(output,{recursive:true});
fs.writeFileSync(path.join(output,'pdf-lib.js'),text.replace(/<\/script/ig,'<\\/script'));
fs.writeFileSync(path.join(output,'pdf-lib-NOTICES.txt'),notices);
console.log('Built pdf-lib from '+modules.length+' modules. Dependencies: '+[...licenses.keys()].join(', '));
