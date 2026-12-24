import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {mergeVerifiedClose} from '../lib/strict-close-overlay.mjs';

const ts=d=>Math.floor(Date.parse(d+'T14:30:00Z')/1000);
const rows=(dates,raw,adjusted)=>({
 timestamp:dates.map(ts),
 indicators:{quote:[{close:[...raw]}],adjclose:[{adjclose:[...adjusted]}]}
});
test('missing completed close can be appended only after three raw AND adjusted overlaps',()=>{
 const long=rows(['2026-12-18','2026-12-21','2026-12-22'],[677.9,677.99,669.19],[676.72,677.99,669.19]);
 const short=rows(['2026-12-18','2026-12-21','2026-12-22','2026-12-23'],[677.9,677.99,669.19,677.26],[676.72,677.99,669.19,677.26]);
 assert.equal(mergeVerifiedClose(long,short,'2026-12-23'),true);
 assert.equal(long.indicators.quote[0].close.at(-1),677.26);
 assert.equal(long.indicators.adjclose[0].adjclose.at(-1),677.26);
});
test('absent latest completed close cannot produce a fabricated observation',()=>{
 const long=rows(['2026-12-18','2026-12-21','2026-12-22'],[677.9,677.99,669.19],[676.72,677.99,669.19]);
 const short=rows(['2026-12-18','2026-12-21','2026-12-22'],[677.9,677.99,669.19],[676.72,677.99,669.19]);
 assert.equal(mergeVerifiedClose(long,short,'2026-12-23'),false);
 assert.equal(long.timestamp.length,3);
});
test('dividend-adjusted history disagreement blocks new close',()=>{
 const long=rows(['2026-12-18','2026-12-21','2026-12-22'],[677.9,677.99,669.19],[676.72,677.99,669.19]);
 const short=rows(['2026-12-18','2026-12-21','2026-12-22','2026-12-23'],[677.9,677.99,669.19,677.26],[677.9,677.99,669.19,677.26]);
 assert.equal(mergeVerifiedClose(long,short,'2026-12-23'),false);
 assert.equal(long.timestamp.length,3);
});
test('missing adjusted close or fewer than three overlaps blocks recovery',()=>{
 const long=rows(['2026-12-21','2026-12-22'],[677.99,669.19],[677.99,669.19]);
 const short=rows(['2026-12-21','2026-12-22','2026-12-23'],[677.99,669.19,677.26],[677.99,669.19,677.26]);
 assert.equal(mergeVerifiedClose(long,short,'2026-12-23'),false);
 assert.equal(mergeVerifiedClose(long,{...short,indicators:{quote:short.indicators.quote}},'2026-12-23'),false);
});
test('website renders expected session and does not label Tastytrade connection confirmed',()=>{
 const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 assert.match(html,/Waiting for /);
 assert.match(html,/delayedSymbols/);
 assert.doesNotMatch(html,/Tastytrade connection confirmed/);
 const script=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
 assert.ok(script);
 assert.doesNotThrow(()=>new vm.Script(script));
});
