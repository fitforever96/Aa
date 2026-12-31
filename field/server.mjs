// Single-user local preview, not an internet-facing API. See LIVE.md for production setup.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {scan,brief,IntelError as EngineError} from './engine.mjs';
import {IntelError} from './error.mjs';
import {field} from './field.mjs';
import {national} from './national.mjs';
import {makePublic} from './public.mjs';

const maxBody=4096;
async function readJSON(req){
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']??''))
    throw new IntelError(415,'Use a JSON request.');
  const reject=()=>{throw new IntelError(413,'Use only the search or site fields.');};
  if(Number(req.headers['content-length'])>maxBody)reject();
  const parts=[];let size=0;
  for await(const part of req.iterator({destroyOnReturn:false})){
    size+=part.length;
    if(size>maxBody)reject();
    parts.push(part);
  }
  try{return JSON.parse(Buffer.concat(parts).toString('utf8'));}
  catch{throw new IntelError(400,'Check the request format.');}
}

export function makeServer({apiKey=process.env.ANTHROPIC_API_KEY||'',samKey=process.env.SAM_API_KEY||'',model,fetchImpl,
  index=new URL('./dist/index.html',import.meta.url)}={}) {
  const publicLookup=makePublic({fetchImpl});
  let busy=false;
  const recent=[],facilityReads=[];
  return createServer({requestTimeout:12000,headersTimeout:10000},async(req,res)=>{
    res.setHeader('cache-control','no-store');
    res.setHeader('x-content-type-options','nosniff');
    res.setHeader('x-frame-options','SAMEORIGIN');
    res.setHeader('cross-origin-resource-policy','same-origin');
    res.setHeader('referrer-policy','no-referrer');
    res.setHeader('content-security-policy',"default-src 'none'; script-src 'unsafe-inline'; img-src 'self' https://basemap.nationalmap.gov https://services2.arcgis.com https://hydro.nationalmap.gov https://data.detroitmi.gov data: blob:; style-src 'unsafe-inline'; font-src 'self' data:; connect-src 'self' https://basemap.nationalmap.gov https://services2.arcgis.com https://hydro.nationalmap.gov https://data.detroitmi.gov blob: data:; worker-src blob:; frame-src 'self' blob:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'");
    const respond=(status,data)=>{
      if(res.destroyed||res.writableEnded)return;
      res.writeHead(status,{'content-type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(data));
    };
    const fail=(code,error)=>respond(code,{error});
    try{
      const port=req.socket.localPort, host=req.headers.host;
      if(!['127.0.0.1:'+port,'localhost:'+port].includes(host))return fail(403,'Use the local address in Terminal.');
      const origin=req.headers.origin;
      if((origin!==undefined||req.method==='POST')&&origin!=='http://'+host)return fail(403,'Open the page at the local address in Terminal.');
      const path=req.url.split('?')[0];
      if(req.method==='GET'&&(path==='/'||path==='/index.html')){
        const html=await readFile(index);
        res.writeHead(200,{'content-type':'text/html; charset=utf-8'});
        return res.end(html);
      }
      if(req.method==='GET'&&path==='/api/status')return respond(200,{configured:!!apiKey.trim(),sam:!!samKey.trim(),public:true,field:true});
      if(!['/api/site','/api/radar','/api/us','/api/public','/api/field'].includes(path))return fail(404,'Route unavailable.');
      if(req.method!=='POST')return fail(405,'Use POST.');
      if(path==='/api/public'){
        const ctl=new AbortController();
        res.once('close',()=>{if(!res.writableEnded)ctl.abort();});
        const body=await readJSON(req);
        return respond(200,await publicLookup(body,{signal:ctl.signal}));
      }
      if(path!=='/api/us'&&path!=='/api/field'&&!apiKey.trim()&&!(path==='/api/radar'&&samKey.trim()))return fail(503,'Configure Claude in the local server. See LIVE.md.');
      if(busy)return fail(429,'Wait for the current search to finish.');
      busy=true;
      const controller=new AbortController();
      res.once('close',()=>{if(!res.writableEnded)controller.abort();});
      try{
        const input=await readJSON(req);
        // Keyless facility lookups cannot consume or increase the provider quota.
        const ledger=path==='/api/field'&&['health','food'].includes(input?.action)?facilityReads:recent;
        const now=Date.now();
        while(ledger.length&&ledger[0]<=now-60000)ledger.shift();
        const cap=ledger===facilityReads?10:6;
        if(ledger.length>=cap){
          res.setHeader('Retry-After',Math.max(1,Math.ceil((ledger[0]+60000-now)/1000)));
          return fail(429,'Search limit reached. Please try again in a minute.');
        }
        ledger.push(now);
        if(path==='/api/field')return respond(200,await field(input,{signal:controller.signal,apiKey,samKey,model,fetchImpl}));
        if(path==='/api/us'){
          if(!input||typeof input.address!=='string'||!input.address.trim()||input.address.length>160||Object.keys(input).length!==1)
            return fail(400,'Send only a US street address, city, state and optional ZIP.');
          return respond(200,await national({address:input.address},{fetchImpl,signal:controller.signal}));
        }
        const action=path==='/api/site'?brief:scan;
        const result=await action(input,{apiKey,samKey,model,fetchImpl,signal:controller.signal});
        respond(200,result);
      }finally{busy=false;}
    }catch(e){
      if(e instanceof IntelError||e instanceof EngineError)return fail(e.status,e.message);
      fail(500,'Local service error. Confirm dist/index.html exists and restart.');
    }
  });
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const port=Number(process.env.PORT||4327);
  if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Set PORT to an integer from 1024 to 65535.');
  const server=makeServer();
  server.on('error',()=>{console.error('Could not start the local server. Try a different PORT.');process.exitCode=1;});
  server.listen(port,'127.0.0.1',()=>{
    const url='http://127.0.0.1:'+port+'/';
    console.log('Open '+url);
    if(process.platform==='darwin'&&process.argv.includes('--open')){
      const open=spawn('/usr/bin/open',[url],{env:{PATH:'/usr/bin:/bin'},stdio:'ignore'});
      open.on('error',()=>console.log('Open the address printed above in your browser.'));
    }
    if(process.env.SAM_API_KEY?.trim())console.log('SAM.gov federal bid feed configured.');
    console.log(process.env.ANTHROPIC_API_KEY?.trim()?'Claude key configured. Each live run can incur usage charges.':'No Claude key configured. See LIVE.md.');
  });
}
