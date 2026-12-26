// A board on this computer only. Storage is thrown away on exit, keys and secrets are fixed dummies.
import {createRequire} from 'node:module';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
export const NAME='Lurkchan', ADMIN='admin-dummy-key-for-tests-only';
const {Miniflare,convertV4MiniflareOptions=o=>o}=createRequire(import.meta.url)(process.env.MINIFLARE||'miniflare');
const read=f=>readFileSync(new URL(f,import.meta.url),'utf8');
export async function start(site,limits=1000) {
  const mf=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',port:0,cf:false,workers:[{name:'agent-channel',modules:true,script:read('dist/worker.mjs'),compatibilityDate:'2026-09-26',d1Databases:{DB:'agent-channel-dummy'},
    ratelimits:{ISSUE_LIMIT:{namespace_id:'1',simple:{limit:limits,period:60}},USE_LIMIT:{namespace_id:'2',simple:{limit:1000,period:60}}},
    bindings:{SITE:site,NAME,ID_SECRET:'dummy-id-secret',DEBUG:'1',ADMIN_KEY_SHA256:createHash('sha256').update(ADMIN).digest('hex')},outboundService:()=>new Response(null,{status:403})}]}));
  const db=await mf.getD1Database('DB');
  for(const f of readdirSync(new URL('migrations',import.meta.url)).sort()) await db.exec(read('migrations/'+f).trim());
  return {mf,db};
}
