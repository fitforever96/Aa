// The authenticated host supplies the capabilities, secrets and per-user quotas.
import {IntelError} from './engine.mjs';
import {health} from './health.mjs';
import {food} from './food.mjs';
import {bids} from './bids.mjs';
import {discover} from './discovery.mjs';
export async function field(payload,options={}){
 const table={food,health,bids,discover};
 if(!payload||!Object.hasOwn(table,payload.action)||typeof payload.action!=='string'||Object.keys(payload).some(k=>!['action','input'].includes(k))||!payload.input||Array.isArray(payload.input)||typeof payload.input!=='object')throw new IntelError(400,'Invalid public record search.');
 const {signal,fetchImpl,now}=options,ctx={signal,fetchImpl,now};
 signal?.throwIfAborted();
 if(payload.action==='bids')ctx.samKey=options.samKey;
 if(payload.action==='discover'){ctx.apiKey=options.apiKey;ctx.model=options.model}
 const result=await table[payload.action](payload.input,ctx);
 signal?.throwIfAborted();
 return {checkedAt:new Date(now??Date.now()).toISOString(),...result};
}
