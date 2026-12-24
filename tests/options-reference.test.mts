import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {fileURLToPath} from "node:url";

const read=path=>fs.readFileSync(fileURLToPath(new URL("../public/"+path,import.meta.url)),"utf8");
const sandbox=vm.createContext({window:{},Date,Intl,Set});
vm.runInContext(read("options-reference.js"),sandbox);
vm.runInContext(read("options-advice.js"),sandbox);
const {classifyPrice,latestCompletedSession,cashSessionOpen}=sandbox.window.WTCOptionsReference;
const evaluate=sandbox.window.WTCOptionsAdvice.evaluate;
const at=x=>Date.parse(x);
const yahoo=(time,price=734.44)=>({source:"yahoo",time:at(time),price});

test("Screenshot Dec 24 07:01 CT: use Dec 23 SPY closing Yahoo price in reference mode",()=>{
 const r=classifyPrice(yahoo("2026-12-23T21:00:00Z"),at("2026-12-24T13:01:00Z"));
 assert.equal(r.live,false);
 assert.equal(r.reference,true);
 assert.equal(r.asOf,"2026-12-23");
 const x=evaluate({
  ticker:"SPY",state:"DEFENSE",todayChicago:"2026-12-24",price:734.44,
  priceValid:r.live||r.reference,
  position:{strike:715,expiration:"2027-01-15",contracts:4,entryPrice:13.06},
  campaign:{active:true,rollCount:1,cashBeforeOutstandingBuyback:1263.52}
 });
 assert.equal(x.dte,22);
 assert.equal(x.urgencyLevel,2);
 assert.equal(x.status,"PREPARE TO ROLL — UP/OUT");
 assert.equal(x.nextLevel?.price,736.45);
 assert.equal(x.nextLevel?.priceLevel,3);
});
test("After Christmas Eve early close, only its completed session can drive reference status",()=>{
 const now=at("2026-12-24T19:10:00Z");
 assert.equal(latestCompletedSession(now).date,"2026-12-24");
 assert.equal(classifyPrice(yahoo("2026-12-23T21:00:00Z"),now).reference,false);
 assert.equal(classifyPrice(yahoo("2026-12-24T17:59:00Z"),now).reference,true);
});
test("Christmas holiday and weekend preserve latest completed Dec 24 early session",()=>{
 const now=at("2026-12-27T21:00:00Z");
 assert.equal(latestCompletedSession(now).date,"2026-12-24");
 assert.equal(classifyPrice(yahoo("2026-12-24T18:00:00Z"),now).reference,true);
 assert.equal(cashSessionOpen(now),false);
});
test("Before Monday session, reference can still display last holiday Thursday close",()=>{
 const now=at("2026-12-28T13:01:00Z");
 assert.equal(classifyPrice(yahoo("2026-12-24T18:00:00Z"),now).reference,true);
});
test("An open market must never promote a previous-day Yahoo close into next move",()=>{
 const now=at("2026-12-28T16:00:00Z");
 const prev=classifyPrice(yahoo("2026-12-24T18:00:00Z"),now);
 assert.equal(cashSessionOpen(now),true);
 assert.equal(prev.reference,false);
 assert.equal(prev.live,false);
});
test("Stale, mid-session or mismatched source closes cannot qualify for reference",()=>{
 const now=at("2026-12-24T13:01:00Z");
 assert.equal(classifyPrice(yahoo("2026-12-22T21:00:00Z"),now).reference,false);
 assert.equal(classifyPrice(yahoo("2026-12-23T15:00:00Z"),now).reference,false);
 assert.equal(classifyPrice({...yahoo("2026-12-23T21:00:00Z"),source:"tastytrade"},now).reference,false);
 assert.equal(classifyPrice({...yahoo("2026-12-23T21:00:00Z"),price:null},now).reference,false);
 assert.equal(classifyPrice(yahoo("2026-12-23T21:00:00Z"),at("2026-12-29T13:01:00Z")).reference,false);
});
test("UI distinguishes reference-only planning from live trade guidance",()=>{
 const defense=read("options-defense.js"),html=read("index.html");
 assert.ok(html.indexOf('/options-reference.js')<html.indexOf('/options-defense.js'));
 assert.match(defense,/priceValid:p\.valid\|\|usingReference/);
 assert.match(defense,/NEXT MOVE · YAHOO CLOSE REF/);
 assert.match(defense,/not a live roll\/close recommendation/i);
 assert.match(defense,/mode="DATA CHECK"/);
 assert.match(defense,/Market closed · Yahoo close used for planning only/);
});
