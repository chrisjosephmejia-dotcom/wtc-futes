import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {mergeVerifiedClose,mergeConcordantOneDayClose} from '../lib/strict-close-overlay.mjs';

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


const oneDay=(date,raw,adj,symbol='QQQ')=>({
 ...rows([date],[raw],[adj]),meta:{
  symbol,
  regularMarketTime:Math.floor(Date.parse(date+'T21:00:00Z')/1000)
 }
});
const opts={symbol:'QQQ',needed:'2026-12-23',previous:'2026-12-22'};
const longMissing=()=>rows(
 ['2026-12-21','2026-12-22','2026-12-23'],
 [677.99,669.19,null],
 [677.99,669.19,null]
);
test('two Yahoo one-day feeds repair one NULL latest bar without synthetic prices',()=>{
 const d=longMissing();
 const a=oneDay('2026-12-23',677.26,677.26);
 const b=oneDay('2026-12-23',677.26,677.26);
 assert.equal(mergeConcordantOneDayClose(d,a,b,opts),true);
 assert.equal(d.timestamp.length,3);
 assert.equal(d.indicators.quote[0].close[2],677.26);
 assert.equal(d.indicators.adjclose[0].adjclose[2],677.26);
});
test('one day close appended if long history has no last-date placeholder',()=>{
 const d=rows(['2026-12-21','2026-12-22'],[677.99,669.19],[677.99,669.19]);
 assert.equal(mergeConcordantOneDayClose(d,oneDay('2026-12-23',677.26,677.26),
   oneDay('2026-12-23',677.26,677.26),opts),true);
 assert.equal(d.timestamp.length,3);
});
test('one-day fallback rejects host price mismatch, missing adjusted close and stale quote',()=>{
 const a=oneDay('2026-12-23',677.26,677.26);
 const problems=[
  oneDay('2026-12-23',677.31,677.26),
  oneDay('2026-12-23',677.26,677.29),
  oneDay('2026-12-23',677.26,null),
  oneDay('2026-12-22',669.19,669.19),
  oneDay('2026-12-23',677.26,677.26,'SPY'),
  {...a,meta:{...a.meta,regularMarketTime:ts('2026-12-22')}},
 ];
 for(const p of problems){
  const d=longMissing();
  assert.equal(mergeConcordantOneDayClose(d,a,p,opts),false);
  assert.equal(d.indicators.quote[0].close[2],null);
 }
});
test('one-day fallback does not overwrite known or partially valid bar',()=>{
 const a=oneDay('2026-12-23',677.26,677.26);
 for(const [r,adj] of [[677.2,null],[null,677.21],[677.26,677.26]]){
  const d=rows(['2026-12-22','2026-12-23'],[669.19,r],[669.19,adj]);
  assert.equal(mergeConcordantOneDayClose(d,a,a,opts),false);
 }
});
test('one-day recovery refuses to hide an earlier missing NYSE session',()=>{
 const a=oneDay('2026-12-23',677.26,677.26);
 const d=rows(['2026-12-18','2026-12-21','2026-12-23'],
   [677.4,null,null],[677.4,null,null]);
 assert.equal(mergeConcordantOneDayClose(d,a,a,opts),false);
});
