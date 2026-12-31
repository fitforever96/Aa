/* The companion server: the readers of the app, on a server of its own. It adds what a browser can't do: Medicare records
   straight from CMS for every state, and federal bids straight from SAM.gov with a key that must never be in the app.
   The same file runs under Node and as a Cloudflare Worker. Everything secret comes from the environment:
     ACCESS_CODE       at least 16 characters. Without it the server refuses every request.
     SAM_API_KEY       optional, for federal bids
     ALLOWED_ORIGINS   optional, the addresses of the app, separated by commas
   It keeps nothing, writes no log and contains no AI. */
const HOME='https://fitforever96.github.io';
const LONGEST=4096,MINUTE=60000;
const readers={food,health,bids,renewals,property};
// How many requests a code may make: all of them per minute, and the ones that cost quota at SAM.gov.
const limits={all:[40,MINUTE],bids:[6,MINUTE]};
const used=new Map();

function spend(key,[most,time],now){
 const list=(used.get(key)??[]).filter(t=>t>now-time&&t<=now);
 if(list.length>=most)return Math.max(1,Math.ceil((list[0]+time-now)/1000));
 list.push(now);used.set(key,list);
 if(used.size>1000)for(const [k,v] of used)if(v.at(-1)<now-MINUTE*60)used.delete(k);
 return 0;
}

/** Both sides become a hash of the same length first, so the time it takes says nothing about how much of a guess was right. */
async function same(given,right){
 const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
 const [a,b]=await Promise.all([hash(given),hash(right)]);
 let off=0;
 for(let i=0;i<a.length;i++)off|=a[i]^b[i];
 return off===0;
}

/** Reads the body up to the limit, whatever length the request claims to have. */
async function question(request){
 if(!/^application\/json\b/i.test(request.headers.get('content-type')??''))throw new IntelError(415,'Send the search as JSON.');
 if(Number(request.headers.get('content-length'))>LONGEST)throw new IntelError(413,'This is more than a search.');
 const reader=request.body?.getReader(),parts=[];let size=0;
 for(;reader;){
  const {done,value}=await reader.read();
  if(done)break;
  size+=value.length;
  if(size>LONGEST){await reader.cancel().catch(()=>{});throw new IntelError(413,'This is more than a search.')}
  parts.push(value);
 }
 const all=new Uint8Array(size);let at=0;
 for(const p of parts){all.set(p,at);at+=p.length}
 try{const d=JSON.parse(new TextDecoder().decode(all));if(d&&typeof d==='object'&&!Array.isArray(d))return d}catch{/* said below */}
 throw new IntelError(400,'The search couldn’t be read.');
}

async function answer(path,data,key,options){
 if(path==='/api/us'){
  if(Object.keys(data).length!==1||typeof data.address!=='string'||!data.address.trim()||data.address.length>160)throw new IntelError(400,'Send one US street address with city and state.');
  return national({address:data.address},options);
 }
 const {action,input}=data;
 if(Object.keys(data).some(k=>!['action','input'].includes(k))||typeof action!=='string'||!Object.hasOwn(readers,action)||!input||typeof input!=='object'||Array.isArray(input))throw new IntelError(400,'This search isn’t available here.');
 if(action==='health'&&input.kind==='assisted')throw new IntelError(400,'Assisted living is in the app’s own copy of the state’s license list.');
 const result=await readers[action](input,action==='bids'?{...options,samKey:key}:options);
 return {checkedAt:new Date(options.now??Date.now()).toISOString(),from:'live',...result};
}

export async function handle(request,env={},options={}){
 const now=options.now??Date.now(),{pathname:path}=new URL(request.url),origin=request.headers.get('origin')??'';
 const code=String(env.ACCESS_CODE??'').trim(),key=String(env.SAM_API_KEY??'').trim();
 const allowed=String(env.ALLOWED_ORIGINS??'').split(',').map(s=>s.trim().replace(/\/+$/,'')).filter(Boolean);
 const known=(allowed.length?allowed:[HOME]).includes(origin);
 const headers={'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'",vary:'Origin',...(known?{'access-control-allow-origin':origin,'access-control-expose-headers':'Retry-After'}:{})};
 const say=(status,body,more={})=>new Response(body===undefined?null:JSON.stringify(body),{status,headers:{...headers,...(body===undefined?{}:{'content-type':'application/json; charset=utf-8'}),...more}});
 const no=(status,error,more)=>say(status,{error},more);
 if(!known)return no(403,'This address isn’t on the companion server’s list. Add it to ALLOWED_ORIGINS.');
 if(request.method==='OPTIONS')return say(204,undefined,{'access-control-allow-methods':'GET, POST','access-control-allow-headers':'authorization, content-type','access-control-max-age':'600',
  // Chrome asks this before a page from the internet may talk to a server on the same computer.
  ...(request.headers.get('access-control-request-private-network')==='true'?{'access-control-allow-private-network':'true'}:{})});
 if(code.length<16)return no(503,'The companion server has no access code yet. Set ACCESS_CODE to at least 16 characters.');
 const given=/^Bearer (\S{1,200})$/.exec(request.headers.get('authorization')??'')?.[1]??'';
 if(!await same(given,code)){
  const wait=spend('wrong',[20,MINUTE],now);
  return wait?no(429,'Too many wrong access codes. Wait a minute.',{'retry-after':String(wait)}):no(401,'The access code is wrong.');
 }
 const get=path==='/api/status';
 if(!get&&!['/api/field','/api/us'].includes(path))return no(404,'There is nothing at this address.');
 if(request.method!==(get?'GET':'POST'))return no(405,'Use '+(get?'GET':'POST')+' here.',{allow:get?'GET':'POST'});
 if(get)return say(200,{field:true,us:true,sam:!!key,searches:Object.keys(readers).filter(a=>a!=='bids'||key)});
 try{
  let wait=spend('all',limits.all,now);
  if(wait)return no(429,'Too many searches. Wait a moment and try again.',{'retry-after':String(wait)});
  const data=await question(request);
  if(data.action==='bids'){
   if(!key)return no(503,'The companion server has no SAM.gov key. Add SAM_API_KEY, or use the dated notices in the app.');
   wait=spend('bids',limits.bids,now);
   if(wait)return no(429,'Too many searches at SAM.gov. Wait a moment and try again.',{'retry-after':String(wait)});
  }
  return say(200,await answer(path,data,key,{signal:request.signal,...(options.fetchImpl?{fetchImpl:options.fetchImpl}:{}),...(options.now?{now:options.now}:{})}));
 }catch(e){
  // Nothing about the source's address reaches the answer: SAM.gov wants the key in it.
  return e instanceof IntelError?no(e.status,e.message):no(502,'A public source didn’t answer. Try again in a moment.');
 }
}

export default {fetch:(request,env)=>handle(request,env)};

/** The same handler behind Node's own server. Only this computer can reach it unless HOST says otherwise. */
export async function serve({env=process.env,port=Number(env.PORT||4327),host=env.HOST||'127.0.0.1',options={}}={}){
 const {createServer}=await import('node:http'),{Readable}=await import('node:stream');
 const server=createServer({requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
  const stop=new AbortController();
  res.once('close',()=>{if(!res.writableEnded)stop.abort()});
  try{
   const body=['GET','HEAD'].includes(req.method)?undefined:Readable.toWeb(req);
   const r=await handle(new Request('http://'+(req.headers.host||'localhost')+req.url,{method:req.method,headers:req.headers,body,signal:stop.signal,...(body?{duplex:'half'}:{})}),env,options);
   if(res.destroyed)return;
   res.writeHead(r.status,Object.fromEntries(r.headers));
   res.end(Buffer.from(await r.arrayBuffer()));
  }catch{if(!res.headersSent&&!res.destroyed){res.writeHead(400);res.end()}}
 });
 await new Promise((ok,no)=>{server.once('error',no);server.listen(port,host,ok)});
 return server;
}

const direct=typeof process!=='undefined'&&process.versions?.node&&process.argv?.[1]&&/[\\/]companion\.mjs$/.test(process.argv[1]);
if(direct)serve().then(s=>console.log('The companion server runs at http://'+s.address().address+':'+s.address().port+'. '+(String(process.env.ACCESS_CODE??'').trim().length<16?'Set ACCESS_CODE to at least 16 characters, it refuses every request until then.':process.env.SAM_API_KEY?.trim()?'SAM.gov is connected.':'No SAM.gov key: federal bids stay with the dated copy in the app.')+' Stop it with Control + C.'),e=>{console.error(e.code==='EADDRINUSE'?'This port is taken. Set PORT to another number.':'The companion server couldn’t start.');process.exitCode=1});
