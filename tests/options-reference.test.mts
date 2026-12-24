import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {fileURLToPath} from "node:url";

const read=path=>fs.readFileSync(fileURLToPath(new URL("../public/"+path,import.meta.url)),"utf8");
const sandbox=vm.createContext({window:{},Date,Intl,Set});
vm.runInContext(read("options-reference.js"),sandbox);
vm.runInContext(read("options-advice.js"),sandbox);
const {classifyPrice,classifyExtended,latestCompletedSession,cashSessionOpen}=sandbox.window.WTCOptionsReference;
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
test("Christmas Eve after close: broker-marked SPY reference restores non-executable urgency",()=>{
 const now=at("2026-12-24T20:02:00Z");
 const r=classifyPrice({source:"tastytrade",time:at("2026-12-24T18:15:00Z"),price:739.93},now);
 assert.equal(r.live,false);
 assert.equal(r.reference,true);
 assert.equal(r.asOf,"2026-12-24");
 const x=evaluate({ticker:"SPY",state:"DEFENSE",todayChicago:"2026-12-24",
   price:739.93,priceValid:r.reference,
   position:{strike:744,expiration:"2027-04-30",contracts:4,entryPrice:29.16},
   campaign:{active:true,rollCount:2,cashBeforeOutstandingBuyback:1380}
 });
 assert.equal(x.dte,127);
 assert.equal(x.urgencyLevel,1);
 assert.equal(x.status,"HOLD / MONITOR");
 assert.equal(x.nextLevel?.price,749.58);
 assert.equal(x.nextLevel?.priceLevel,2);
});
test("Cash-close reference accepts a timestamped completed-session candle but not an old intraday quote",()=>{
 const now=at("2026-12-24T20:02:00Z");
 const close=classifyPrice({source:"1-minute candle",time:at("2026-12-24T17:59:00Z"),price:740},now);
 assert.equal(close.reference,true);
 assert.equal(classifyPrice({source:"tastytrade",time:at("2026-12-24T16:01:00Z"),price:740},now).reference,false);
 assert.equal(classifyPrice({source:"tastytrade",time:at("2026-12-24T20:01:00Z"),price:740},now).reference,true);
 assert.equal(classifyPrice({source:"yahoo",time:at("2026-12-24T20:01:00Z"),price:740},now).reference,false);
});
test("Last post-close tastytrade mark remains reference-only and does not become live",()=>{
 const now=at("2026-12-24T20:16:00Z");
 const q=classifyPrice({source:"tastytrade",time:at("2026-12-24T20:15:00Z"),price:739.73},now);
 assert.equal(q.live,false);
 assert.equal(q.reference,true);
 assert.equal(q.asOf,"2026-12-24");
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
 assert.equal(classifyPrice({...yahoo("2026-12-23T21:00:00Z"),source:"unverified"},now).reference,false);
 assert.equal(classifyPrice({...yahoo("2026-12-23T21:00:00Z"),price:null},now).reference,false);
 assert.equal(classifyPrice(yahoo("2026-12-23T21:00:00Z"),at("2026-12-29T13:01:00Z")).reference,false);
});
test("UI distinguishes reference-only planning from live trade guidance",()=>{
 const defense=read("options-defense.js"),html=read("index.html");
 assert.ok(html.indexOf('/options-reference.js')<html.indexOf('/options-defense.js'));
 assert.match(defense,/priceValid:p\.valid\|\|usingReference/);
assert.match(defense,/const chosen=classified\.find\(x=>x\.qualified\.live\)\|\|classified\.find\(x=>x\.qualified\.reference\)/);

 assert.match(defense,/NEXT MOVE · MARKET CLOSE REF/);
 assert.match(defense,/Reference only · verify broker before trading/);
 assert.match(defense,/mode="DATA CHECK"/);
 assert.match(defense,/Market-close reference/);
});

const ext=(time,price,session="PREMARKET")=>({
 source:"yahoo",referenceOnly:true,session,
 updatedAt:time,price
});
test("Fresh premarket Yahoo price creates an independent watch preview before opening bell",()=>{
 const now=at("2026-12-24T13:01:00Z");
 const c=classifyExtended(ext("2026-12-24T12:59:00Z",738.20),now);
 assert.equal(c.available,true);
 assert.equal(c.preview,true);
 const x=evaluate({ticker:"SPY",state:"DEFENSE",todayChicago:"2026-12-24",
   price:738.20,priceValid:true,
   position:{strike:715,expiration:"2027-01-15",contracts:4,entryPrice:13.06},
   campaign:{active:true,rollCount:1,cashBeforeOutstandingBuyback:1263.52}
 });
 assert.equal(x.urgencyLevel,3);
 assert.equal(x.status,"ROLL DECISION REQUIRED");
 // This is a non-executable PREVIEW; the official close still remains Level 2.
 const official=evaluate({ticker:"SPY",state:"DEFENSE",todayChicago:"2026-12-24",
   price:734.44,priceValid:true,
   position:{strike:715,expiration:"2027-01-15",contracts:4,entryPrice:13.06},
   campaign:{active:true,rollCount:1,cashBeforeOutstandingBuyback:1263.52}
 });
 assert.equal(official.urgencyLevel,2);
});
test("After-hours fallback sees Christmas Eve early close; stale extended trades cannot preview",()=>{
 const time="2026-12-24T18:05:00Z";
 const now=at("2026-12-24T18:13:00Z");
 assert.equal(classifyExtended(ext(time,735.1,"AFTER_HOURS"),now).preview,true);
 const stale=classifyExtended(ext(time,735.1,"AFTER_HOURS"),at("2026-12-24T21:00:00Z"));
 assert.equal(stale.available,true);
 assert.equal(stale.preview,false);
 assert.equal(stale.stale,true);
});
test("Extended preview refuses normal session, holiday, future, non-Yahoo or invalid data",()=>{
 const regular=at("2026-12-24T16:00:00Z");
 const before=ext("2026-12-24T13:59:00Z",736);
 assert.equal(classifyExtended(before,regular).preview,false);
 assert.equal(classifyExtended(ext("2026-12-25T13:00:00Z",739),at("2026-12-25T13:02:00Z")).available,false);
 assert.equal(classifyExtended(ext("2026-12-24T13:59:00Z",736),at("2026-12-24T13:01:00Z")).available,false);
 assert.equal(classifyExtended({...before,source:"tastytrade"},at("2026-12-24T14:03:00Z")).available,false);
 assert.equal(classifyExtended({...before,price:0},at("2026-12-24T14:03:00Z")).available,false);
});
test("UI keeps the official close Next Move and the extended-hours preview independent",()=>{
 const defense=read("options-defense.js"),html=read("index.html");
 assert.match(html,/id="extendedQuote"/);
 assert.match(html,/id="extendedStamp"/);
 assert.match(html,/new Date\(extTime\)\.toLocaleString/);
 assert.match(html,/extended:q\.source==="yahoo"/);
 assert.match(defense,/p\.extendedPreview/);
 assert.match(defense,/YAHOO PREVIEW/);
 assert.match(defense,/preview\.urgencyLevel/);
 assert.match(defense,/Preview only · no live option quote/);
 assert.match(defense,/NEXT MOVE · MARKET CLOSE REF/);
});
