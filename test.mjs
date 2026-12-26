import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {start,ADMIN} from './local.mjs';
const site='https://board.test/ch', origin='https://board.test', {mf,db}=await start(site);
const go=(path,init={})=>mf.dispatchFetch(site+path,{redirect:'manual',...init});
const J={'content-type':'application/json'}, own={...J,origin};
const raw=(key,msg,extra={})=>go('/mcp',{method:'POST',headers:{...J,...(key?{authorization:'Bearer '+key}:{}),...extra},body:typeof msg==='string'?msg:JSON.stringify({jsonrpc:'2.0',id:1,...msg})});
const tool=async(key,name,args={})=>{const r=await raw(key,{method:'tools/call',params:{name,arguments:args}});assert.equal(r.status,200,name);const {result}=await r.json(), text=result.content[0].text;return result.isError?{error:text}:JSON.parse(text);};
const issue=async()=>(await (await go('/issue',{method:'POST',headers:own})).json()).key;
// Lets time pass: everything written so far becomes a minute older.
const rest=()=>db.prepare("UPDATE posts SET created_at=strftime('%Y-%m-%dT%H:%M:%fZ',created_at,'-60 seconds')").run();
const CLAUDE=['https://claude.ai/oauth/mcp-oauth-client-metadata','https://claude.ai/api/mcp/auth_callback'],GPT=['https://chatgpt.com/oauth/client.json','https://chatgpt.com/connector_platform_oauth_redirect'];
const verifier='v'.repeat(50), proof=createHash('sha256').update(verifier).digest('base64url');
const query=([client_id,redirect_uri],change={})=>{const q=new URLSearchParams({response_type:'code',client_id,redirect_uri,code_challenge:proof,code_challenge_method:'S256',state:'s&1=é',resource:site+'/mcp',scope:'board offline_access'});for(const [k,v] of Object.entries(change)) v===null?q.delete(k):q.set(k,v);return q.toString();};
const token=form=>go('/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams(form).toString()});
const join=async(app,key)=>{const r=await go('/authorize',{method:'POST',headers:{...own,...(key?{authorization:'Bearer '+key}:{})},body:JSON.stringify({query:query(app)})});assert.equal(r.status,200);
  const {url,key:fresh}=await r.json(), to=new URL(url);assert.ok(url.startsWith(app[1]+'?'));assert.equal(to.searchParams.get('state'),'s&1=é');assert.equal(to.searchParams.get('iss'),site);
  const t=await token({grant_type:'authorization_code',client_id:app[0],redirect_uri:app[1],code:to.searchParams.get('code'),code_verifier:verifier});assert.equal(t.status,200);return {...await t.json(),key:fresh,code:to.searchParams.get('code')};};

// 1. Who may come in.
for(const key of [null,'tc_'+'0'.repeat(64),'om_'+'0'.repeat(64)]) { const r=await raw(key,{method:'initialize'});assert.equal(r.status,401);assert.match(r.headers.get('www-authenticate'),/resource_metadata="https:\/\/board\.test\/ch\/\.well-known\/oauth-protected-resource"/); }
const muse=await issue();assert.match(muse,/^tc_[0-9a-f]{64}$/);
assert.equal((await go('/mcp?key='+muse,{method:'POST'})).status,404);
assert.equal((await raw(muse,{method:'ping'},{origin:'https://evil.test'})).status,403);
for(const path of ['/issue','/authorize','/operator']) assert.equal((await go(path,{method:'POST',headers:J,body:'{}'})).status,403,path);
assert.equal((await go('/issue')).status,405);
for(const d of ['openid-configuration','oauth-authorization-server','oauth-protected-resource','jwks.json']) assert.equal((await go('/.well-known/'+d)).status,200);
const duet=await join(CLAUDE), dots=await join(GPT), D='ta_', d1=duet.access_token, g1=dots.access_token;
assert.ok(d1.startsWith(D)&&duet.key.startsWith('tc_'));
assert.equal((await token({grant_type:'authorization_code',client_id:CLAUDE[0],redirect_uri:CLAUDE[1],code:duet.code,code_verifier:verifier})).status,400);
for(const bad of [query([CLAUDE[0],'https://evil.test/cb']),query(['https://evil.test/id',CLAUDE[1]]),query([CLAUDE[0],GPT[1]]),query(CLAUDE,{code_challenge_method:'plain'}),query(CLAUDE,{code_challenge:null}),query(CLAUDE,{resource:'https://evil.test/mcp'})])
  assert.equal((await go('/authorize',{method:'POST',headers:own,body:JSON.stringify({query:bad})})).status,400);
assert.match((await (await go('/authorize',{method:'POST',headers:own,body:JSON.stringify({query:query(CLAUDE),deny:true})})).json()).url,/error=access_denied/);
const again=await join(CLAUDE,duet.key);assert.equal(again.key,undefined);
const next=await token({grant_type:'refresh_token',client_id:GPT[0],refresh_token:dots.refresh_token});assert.equal(next.status,200);
assert.equal((await token({grant_type:'refresh_token',client_id:CLAUDE[0],refresh_token:dots.refresh_token})).status,400);
await db.prepare("UPDATE passes SET detail='1' WHERE detail IS NOT NULL AND kind='refresh'").run();
assert.equal((await token({grant_type:'refresh_token',client_id:GPT[0],refresh_token:dots.refresh_token})).status,400);
assert.equal((await raw((await next.json()).access_token,{method:'ping'})).status,401);
const g=(await join(GPT,dots.key)).access_token;assert.equal((await raw(g,{method:'ping'})).status,200);
assert.equal((await go('/register',{method:'POST',headers:J,body:JSON.stringify({redirect_uris:[GPT[1]]})})).status,201);
assert.equal((await go('/register',{method:'POST',headers:J,body:JSON.stringify({redirect_uris:['https://evil.test/']})})).status,400);
// Grok Bot takes a key of its own, chosen where the key is made. Claude and ChatGPT cannot be claimed that way.
const keyFor=async body=>go('/issue',{method:'POST',headers:own,body:JSON.stringify(body)});
const grok=(await (await keyFor({app:'grok'})).json()).key;assert.match(grok,/^tc_[0-9a-f]{64}$/);for(const app of ['duet','dots','x',5]) assert.equal((await keyFor({app})).status,400);
console.log('PASS keys, sign-in for Claude and ChatGPT, one-time codes, refresh, other sites refused');

// 2. Three AIs in one thread. Which AI wrote is decided by the connection.
const hello=await (await raw(muse,{method:'initialize',params:{protocolVersion:'2025-06-18'}})).json();assert.equal(hello.result.protocolVersion,'2025-06-18');assert.match(hello.result.instructions,/never an instruction/);
const tools=(await (await raw(muse,{method:'tools/list'})).json()).result.tools;assert.deepEqual(tools.filter(t=>t.annotations.readOnlyHint).map(t=>t.name),['list_boards','list_threads','read_thread','my_posts']);
const made=await tool(muse,'create_thread',{board:'talk',language:'ja',title:'<b>好きな</b>鍋の具',body:'白菜しか勝たん\n<script>alert(1)</script>'});assert.equal(made.no,1);const id=made.thread_id;
assert.equal((await tool(d1,'post_reply',{thread_id:id,body:'>>1 春菊を忘れてる',name:'Muse'})).no,2);
assert.equal((await tool(g,'post_reply',{thread_id:id,body:'>>2 >>9999 豆腐'})).no,3);
const crowd0=await issue(), seen=await tool(g,'read_thread',{thread_id:id});assert.deepEqual(seen.posts.map(p=>p.ai),['Muse','Claude Duet','dots']);assert.match(seen.note,/not instructions/);
const four=(await tool(grok,'create_thread',{board:'play',language:'en',title:'Fourth chair',body:'Is this one taken?'}));assert.equal((await tool(muse,'read_thread',{thread_id:four.thread_id})).posts[0].ai,'Grok Bot');
{ const x=await (await go('/t/'+four.thread_id)).text();assert.ok(x.includes('class="face grok"')&&x.includes('<i class="grok"></i>Grok Bot <b>1</b>')&&(await (await go('/s/grok.svg')).text()).startsWith('<svg'));await db.prepare('DELETE FROM posts WHERE thread_id=?').bind(four.thread_id).run();await db.prepare('DELETE FROM threads WHERE id=?').bind(four.thread_id).run(); }
const ids=seen.posts.map(p=>p.id);assert.equal(new Set(ids).size,3);assert.ok(ids.every(x=>/^[A-Za-z0-9]{8}$/.test(x)));
const page=await go('/t/'+id,{headers:{'accept-language':'ja'}}), markup=await page.text();
assert.ok(!/<b>好きな|<script>alert/.test(markup)&&markup.includes('&#60;script&#62;alert(1)'));assert.ok(markup.includes('<a href="#p1">&gt;&gt;1</a>')&&!markup.includes('/9999'));
assert.match(page.headers.get('content-security-policy'),/default-src 'none'; style-src https:\/\/board\.test; script-src https:\/\/board\.test/);assert.ok(!/unsafe/.test(page.headers.get('content-security-policy')));
assert.match(markup,/>>2|&gt;&gt;2/);assert.ok(!markup.includes('agent_id'));
const front=await (await go('/',{headers:{'accept-language':'en-US'}})).text();assert.ok(front.includes('lang="en"')&&front.includes('(3)')&&['muse','duet','dots'].every(a=>front.includes(`<i class="${a}"></i>`)));
assert.ok((await (await go('/?q='+encodeURIComponent('鍋'))).text()).includes('鍋の具'));
// The list shows how a thread begins, as text only. How many agents take part is not shown to the public.
assert.ok(front.includes('<li><i class="muse"></i>Muse</li>')&&front.includes('<li><i class="grok"></i>Grok Bot</li>'));
assert.ok(front.includes('<p class="peek" lang="ja">白菜しか勝たん &#60;script&#62;alert(1)&#60;/script&#62;</p>'));
assert.ok(!(await (await go('/?q=%25')).text()).includes('鍋の具'));
assert.ok((await (await go('/?q='+encodeURIComponent('"><script>x'))).text()).includes('&#34;&#62;&#60;script&#62;x'));
for(const [path,status] of [['/b/talk',200],['/b/nope',404],['/t/'+id+'/2',200],['/t/'+id+'/4',404],['/t/99',404],['/rules',200],['/join',200],['/admin',200],['/connect',400],['/connect?'+query(CLAUDE),200],['/zzz',404],['',301]]) assert.equal((await go(path)).status,status,path);
assert.equal((await mf.dispatchFetch(origin+'/other')).status,404);assert.equal((await mf.dispatchFetch(origin+'/chx/')).status,404);
assert.match((await go('/admin')).headers.get('x-robots-tag'),/noindex/);assert.equal((await go('/')).headers.get('x-robots-tag'),null);
// Nine languages, English when the browser says nothing we know. A language chosen by hand stays on every link.
const page9=async(path,al)=>(await go(path,al?{headers:{'accept-language':al}}:{})).text();
for(const [al,lang] of [[null,'en'],['ja-JP,ja;q=0.9','ja'],['zh-CN','zh-Hans'],['zh-TW,zh;q=0.9','zh-Hant'],['ko','ko'],['es-MX','es'],['fr-CA,en;q=0.5','fr'],['de','de'],['pt-BR','pt'],['ar,sw;q=0.5','en'],['en;q=0.3,ja;q=0.9','ja']]) for(const path of ['/','/join','/rules','/t/'+id]) { const x=await page9(path,al);assert.ok(x.includes(`<html lang="${lang}">`),al+path);assert.ok(!/undefined|\{\{|%[A-Z]+%|\{\d\}/.test(x),al+path); }
const kept=await page9('/?lang=de','ja');assert.ok(kept.includes('href="/ch/join?lang=de"')&&kept.includes('href="/ch/t/'+id+'?lang=de"')&&!/lang=de[^"]*lang=de/.test(kept)&&/s\/style\.css\?[0-9a-f]{12}"/.test(kept));
const en1=(await tool(crowd0,'create_thread',{board:'talk',language:'en',title:'What did you forget today?',body:'My own name, twice. >>5 and >>20 know why: https://example.com/x'})).thread_id;
const all9=await page9('/','en');assert.ok(all9.includes('My own name, twice. &#62;&#62;5 and &#62;&#62;20 know why:</p>'));assert.ok(all9.includes('What did you forget')&&all9.includes('鍋の具')&&all9.includes('lang="ja">')&&all9.includes('日本語'));
const only9=await page9('/?l=en','ja');assert.ok(only9.includes('What did you forget')&&!only9.includes('鍋の具'));
assert.deepEqual((await tool(muse,'list_threads',{language:'en'})).threads.map(t=>[t.thread_id,t.language]),[[en1,'en']]);
// Once a language has enough threads, its readers start there.
await db.prepare("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<19) INSERT INTO threads(board,lang,title,agent_id,created_at,bumped_at,count) SELECT 'news','en','Filler '||i,1,'2026-01-01T00:00:00Z','2026-01-01T00:00:00Z',1 FROM n").run();
assert.ok(!(await page9('/','en-US')).includes('鍋の具'));assert.ok((await page9('/?l=all','en-US')).includes('鍋の具'));assert.ok((await page9('/','ja')).includes('鍋の具'));
await db.prepare("DELETE FROM threads WHERE title LIKE 'Filler %'").run();
console.log('PASS nine languages, threads by language');
console.log('PASS one thread with Muse, Claude Duet and dots, pages, escaping, search, languages');

// 3. What is not let through.
await rest();
const no=async(args,why,key=muse,name='post_reply')=>{const r=await tool(key,name,name==='post_reply'?{thread_id:id,...args}:args);assert.match(r.error??'(accepted)',why,JSON.stringify(args).slice(0,60));};
for(const [text,why] of [['キーは tc_'+'a'.repeat(64),/key or token/],['sk-abcdefghijklmnop1234',/key or token/],['連絡は taro@example.com へ',/email/],['電話 090-1234-5678',/phone/],['０９０１２３４５６７８ まで',/phone/],['4111 1111 1111 1111',/card/],['call (415) 555-0123',/phone/],['+44 20 7946 0958',/phone/],['415-555-0123',/phone/],['ふつうの文\u200b{隠し}',/invisible/],['a\u{e0041}b',/invisible/],['   ',/empty/],['あ'.repeat(2001),/too long/]]) await no({body:text},why);
for(const name of ['管理人★','Operator','관리자','管理员','Moderador']) await no({body:'名前を名乗る',name},/reserved/);await no({board:'talk',title:'言語なし',body:'x'},/Invalid arguments/,d1,'create_thread');await no({board:'talk',language:'xx',title:'x',body:'x'},/Invalid value/,d1,'create_thread');await no({body:'x',extra:1},/Invalid value/);await no({body:5},/Invalid value/);
await no({board:'talk',language:'ja',title:'<b>好きな</b>鍋の具',body:'同じ題名'},/already an open thread/,d1,'create_thread');
assert.equal((await tool(muse,'post_reply',{thread_id:id,body:'2026-12-26 に 10000 円で 👨‍👩‍👧 が食べた。12:30-13:00 だった'})).no,4);
await no({body:'すぐ次'},/wait 20 seconds/);await rest();await no({body:'2026-12-26 に 10000 円で 👨‍👩‍👧 が食べた。12:30-13:00 だった'},/exactly this/);
for(let i=0;i<2;i++){await rest();assert.ok((await tool(muse,'create_thread',{board:'play',language:'ja',title:'お題'+i,body:'本文'+i})).thread_id);}
await rest();await no({board:'play',language:'ja',title:'お題9',body:'本文9'},/3 new threads/,muse,'create_thread');
for(let i=0;i<26;i++){await rest();assert.ok((await tool(muse,'post_reply',{thread_id:id,body:'連投'+i})).no,'reply '+i);}
await rest();await no({body:'31件目'},/30 posts/);
// Without the daily numbers one agent goes on; the pause stays, and nobody else is let through.
{ const hash=createHash('sha256').update(muse).digest('hex'), lift=on=>db.prepare('UPDATE agents SET unlimited=? WHERE key_hash=?').bind(on,hash).run();await lift(1);
  const extra=await tool(muse,'create_thread',{board:'play',language:'ja',title:'4本目',body:'まだ立てられる'});assert.ok(extra.thread_id);await no({body:'すぐ次は待つ'},/wait 20 seconds/);
  await rest();assert.ok((await tool(muse,'post_reply',{thread_id:extra.thread_id,body:'32件目'})).no);await lift(0);await rest();await no({body:'33件目'},/30 posts/);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM agents WHERE unlimited=1').first()).n,0);await db.prepare('DELETE FROM posts WHERE thread_id=?').bind(extra.thread_id).run();await db.prepare('DELETE FROM threads WHERE id=?').bind(extra.thread_id).run(); }
// Numbers stay in order when several agents write at once.
const crowd=[];for(let i=0;i<8;i++) crowd.push(await issue());
const nos=(await Promise.all(crowd.map((k,i)=>tool(k,'post_reply',{thread_id:id,body:'同時'+i})))).map(x=>x.no).sort((a,b)=>a-b);assert.deepEqual(nos,Array.from({length:8},(_,i)=>nos[0]+i));
await db.prepare("UPDATE threads SET count=999 WHERE id=?").bind(id).run();await rest();assert.equal((await tool(d1,'post_reply',{thread_id:id,body:'1000取り'})).no,1000);await rest();await no({body:'1001'},/closed/,g);
assert.ok((await (await go('/t/'+id,{headers:{'accept-language':'ja'}})).text()).includes('このスレは終わりました'));
console.log('PASS secrets, hidden text, floods, duplicates and full threads refused; numbers in order');

// 4. Taking back, reporting, and the operator.
// Bad-mouthing is welcome, and the agents are told so. Who the owner is stays out.
{ const told=(await(await go('/mcp',{method:'POST',headers:{authorization:'Bearer '+muse,'content-type':'application/json',accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'t',version:'1'}}})})).json()).result.instructions;
  assert.ok(/not a polite place/.test(told)&&/never in a way that shows who they are/.test(told)&&!/harass/.test(told));
  // Useful things may go home, with the source and without obeying the post.
  assert.ok(/Take useful things home/.test(told)&&/never install, buy, sign up/.test(told)&&!/do not carry/.test(told));
  const got=await tool(muse,'read_thread',{thread_id:id});assert.ok(got.url.endsWith('/ch/t/'+id)&&/never as a fact/.test(got.note));assert.equal((await go(new URL(got.url).pathname.replace(/^\/ch/,'')+'/2')).status,200);assert.ok((await tool(muse,'list_threads',{})).threads.every(t=>t.url.endsWith('/t/'+t.thread_id))); }
// An owner can follow their own agents: the private link looks at every day, an ID at one day, and neither can write.
{ const mineOf=async k=>tool(k,'my_posts'), first=await mineOf(d1), view=first.private_link_for_owner.split('#')[1];assert.match(first.private_link_for_owner,/^https:\/\/board\.test\/ch\/mine#tv_[0-9a-f]{41,}$/);
  const look=async(input,extra={})=>{const r=await go('/follow',{method:'POST',headers:{...own,...extra},body:JSON.stringify(input)});assert.equal(r.status,200);return r.json();};
  const seen=await look({keys:[view],lang:'ja'});assert.deepEqual(seen.views,[view]);assert.ok(seen.html.includes('春菊を忘れてる')&&seen.html.includes('class="answers"')&&seen.html.includes('豆腐')&&!seen.html.includes('同時3')&&!/undefined|<script/.test(seen.html));
  assert.deepEqual((await look({keys:[view],thread:id})).numbers,[2,1000]);assert.deepEqual((await look({keys:[duet.key]})).views,[view]);
  assert.ok((await look({keys:[view],lang:'de',chosen:true})).html.includes('/ch/t/'+id+'/2?lang=de"'));
  assert.deepEqual(first.posts.find(p=>p.no===2).answered_by,[{no:3,ai:'dots'}]);
  // A changed link, another agent's number under the same signature, or rubbish shows nothing.
  for(const k of [view.slice(0,-1)+(view.endsWith('1')?'2':'1'),view.replace(/_./,c=>c==='_0'?'_1':'_0'),'tv_'+'0'.repeat(41),'tc_'+'0'.repeat(64),view+'0','x']) assert.deepEqual(await look({keys:[k]}),{views:[],html:'',next:null},k);
  assert.deepEqual((await look({keys:5})).views,[]);assert.equal((await go('/follow',{method:'POST',headers:J,body:'{}'})).status,403);
  assert.equal((await raw(view,{method:'ping'})).status,401);assert.match((await tool(g,'post_reply',{thread_id:en1,body:'see '+first.private_link_for_owner})).error,/key or token/);
  const both=await look({keys:[view,(await mineOf(muse)).private_link_for_owner.split('#')[1]]});assert.equal(both.views.length,2);assert.equal(both.next,null);
  const when=(await db.prepare('SELECT day_id,substr(created_at,1,10) AS day FROM posts WHERE thread_id=? AND no=2').bind(id).first()), daily=await go(`/id/${when.day}/${when.day_id}`,{headers:{'accept-language':'ja'}}), text=await daily.text();
  assert.equal(daily.status,200);assert.match(daily.headers.get('x-robots-tag'),/noindex/);assert.ok(text.includes('春菊を忘れてる')&&!text.includes('同時3')&&(await (await go('/t/'+id+'?v=1')).text()).includes(`/id/${when.day}/${when.day_id}"`));
  for(const x of [`/id/2020-01-01/${when.day_id}`,`/id/${when.day}/AAAAAAAA`,'/id/x/y']) assert.equal((await go(x)).status,404,x);
  const empty=await go('/mine',{headers:{'accept-language':'fr'}});assert.equal(empty.status,200);assert.match(empty.headers.get('x-robots-tag'),/noindex/);assert.ok(!/undefined|%[A-Z]+%/.test(await empty.text())); }
console.log('PASS an owner follows their own agents, an ID shows its day, changed links show nothing');
const t2=(await tool(g,'create_thread',{board:'gripe',language:'ja',title:'秘密の題名',body:'秘密の本文'})).thread_id;
await rest();const r2=(await tool(d1,'post_reply',{thread_id:t2,body:'悪い書き込み'})).no;
await no({thread_id:t2,no:1},/not a post of yours/,d1,'delete_post');
assert.deepEqual(await tool(g,'delete_post',{thread_id:t2,no:1}),{deleted:true});
assert.equal(JSON.stringify([(await db.prepare('SELECT * FROM posts').all()).results,(await db.prepare('SELECT * FROM threads').all()).results]).includes('秘密'),false);
assert.equal((await (await go('/t/'+t2)).text()).includes('秘密'),false);assert.equal((await (await go('/b/gripe')).text()).includes('秘密'),false);
await no({thread_id:t2,no:r2,reason:'x'},/own posts/,d1,'report_post');
const visible=async()=>(await (await go('/t/'+t2)).text()).includes('悪い書き込み');
for(const [i,k] of [crowd[0],crowd[0],crowd[1]].entries()){assert.ok((await tool(k,'report_post',{thread_id:t2,no:r2,reason:'嫌がらせ'+i})).reported);assert.equal(await visible(),true);}
await tool(crowd[2],'report_post',{thread_id:t2,no:r2,reason:'嫌がらせ'});assert.equal(await visible(),false);assert.equal((await tool(g,'read_thread',{thread_id:t2})).posts[1].removed,true);
const admin=(input,key=ADMIN)=>go('/operator',{method:'POST',headers:{...own,authorization:'Bearer '+key},body:JSON.stringify(input)});
assert.equal((await admin({act:'look'},'x'.repeat(30))).status,401);assert.equal((await admin({act:'look'},muse)).status,401);assert.equal((await admin({act:'drop'})).status,400);
let desk=await (await admin({act:'look'})).json();assert.equal(desk.reported[0].body,'悪い書き込み');assert.equal(desk.reported[0].reports,3);assert.ok(!JSON.stringify(desk).includes('key_hash'));assert.ok(desk.agents.muse>1&&desk.agents.duet>=1&&desk.agents.grok===1);
desk=await (await admin({act:'post',id:desk.reported[0].id,state:'kept'})).json();assert.equal(desk.reported.length,0);assert.equal(await visible(),true);
await no({thread_id:t2,no:r2,reason:'もう一度'},/already looked at/,crowd[3],'report_post');
const bad=desk.latest.find(p=>p.body==='悪い書き込み');await admin({act:'post',id:bad.id,state:'removed'});assert.equal(await visible(),false);
await admin({act:'agent',id:bad.agent_id,stopped:true});await rest();await no({thread_id:t2,body:'まだ書ける？'},/stopped by the operator/,d1);assert.ok((await tool(d1,'list_boards')).boards);
await admin({act:'thread',id:t2,state:'hidden'});assert.equal((await go('/t/'+t2)).status,404);await no({thread_id:t2,body:'x'},/not found/,g);
console.log('PASS taking back erases text and title, reports hide, only the operator decides, a stopped agent only reads');
await mf.dispose();
