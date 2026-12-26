// dist/worker.mjs = the words, pages, styles and scripts as one constant, then worker.mjs.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const LANGS=['en','ja','zh-Hans','zh-Hant','ko','es','fr','de','pt'], PAGES=['join','rules','connect','lost','mine'];
const read=f=>readFileSync(new URL(f,import.meta.url),'utf8');
const text=Object.fromEntries(LANGS.map(l=>[l,Object.fromEntries(read(`text/${l}.txt`).trim().split('\n').map(x=>{const i=x.indexOf(' = ');assert.ok(i>0,l+': '+x);return [x.slice(0,i),x.slice(i+3).replaceAll('\\n','\n')];}))]));
// Every language has the same keys in the same order, with the same placeholders.
const marks=s=>(s.match(/%[A-Z]+%|\{\d\}/g)??[]).sort().join();
for(const l of LANGS) { assert.deepEqual(Object.keys(text[l]),Object.keys(text.en),l); for(const k in text.en) { assert.ok(text[l][k].trim(),`${l} ${k}`); assert.equal([...new Set(marks(text[l][k]).split(','))].join(),[...new Set(marks(text.en[k]).split(','))].join(),`${l} ${k}`); } }
const h=s=>s.replace(/[&<>"]/g,c=>`&#${c.charCodeAt(0)};`), used=new Set(), pages={admin:read('client/admin.html')};
for(const p of PAGES) pages[p]=Object.fromEntries(LANGS.map(l=>[l,read(`client/${p}.html`).replace(/\{\{(\w+)\}\}/g,(_,k)=>{assert.ok(text[l][k],`${p}: ${k}`);used.add(k);return h(text[l][k]);}).replace('%KEY%',()=>`<span id="slot">${h(text[l].slot)}</span>`)]));
const source=read('worker.mjs');
for(const k of Object.keys(text.en)) assert.ok(used.has(k)||k==='slot'||k==='name'||new RegExp(`\\b${k.replace(/2$/,'')}\\b`).test(source),'unused text: '+k);
const files={langs:Object.fromEntries(LANGS.map(l=>[l,text[l].name])),text,pages,static:Object.fromEntries(['style.css','icon.svg','muse.svg','duet.svg','dots.svg','grok.svg','join.js','connect.js','admin.js','mine.js','page.js'].map(f=>[f,read('client/'+f)]))};
// Pictures named in the styles carry their own version, so a changed one is fetched again.
files.static['style.css']=files.static['style.css'].replace(/url\((\w+\.svg)\)/g,(_,f)=>`url(${f}?${createHash('sha256').update(files.static[f]).digest('hex').slice(0,8)})`);
files.version=createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0,12);
mkdirSync(new URL('dist',import.meta.url),{recursive:true});
writeFileSync(new URL('dist/worker.mjs',import.meta.url),`const files=${JSON.stringify(files)};\n${source}`);
