import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {fileURLToPath} from "node:url";

const path=fileURLToPath(new URL("../public/options-exdiv.js",import.meta.url));
const context=vm.createContext({window:{},Date,Number,String,RegExp});
vm.runInContext(fs.readFileSync(path,"utf8"),context);
const {summarize,nextIssuerDate}=context.window.WTCExDividend;

const spy={
 ticker:"SPY",today:"2026-12-01",fresh:false,date:null,days:null,amount:null,
 expiration:"2026-12-07",itm:true,assignmentSignal:null
};
const qqq={
 ticker:"QQQ",today:"2026-12-01",fresh:false,date:null,days:null,amount:null,
 expiration:"2026-12-18",itm:true,assignmentSignal:null
};
test("SPY uses published State Street Dec 18 schedule when Tastytrade is unavailable",()=>{
 const a=summarize(spy);
 assert.equal(a.available,true);
 assert.equal(a.label,"EX-DIV · SCHEDULED");
 assert.equal(a.value,"Dec 18 · in 17d");
 assert.equal(a.level,"neutral");
 assert.equal(a.hint,"AFTER CALL EXPIRY");
 assert.equal(a.source,"State Street");
 assert.match(a.url,/ssga\.com/);
});
test("QQQ uses the Dec 21 Invesco calendar even if short call expires Dec 18",()=>{
 const a=summarize(qqq);
 assert.equal(a.available,true);
 assert.equal(a.value,"Dec 21 · in 20d");
 assert.equal(a.label,"EX-DIV · SCHEDULED");
 assert.equal(a.hint,"AFTER CALL EXPIRY");
 assert.equal(a.source,"Invesco calendar");
 assert.match(a.url,/invesco\.com/);
});
test("fresh option quote but missing Tastytrade ex-div still gets issuer fallback",()=>{
 const a=summarize({...spy,fresh:true,date:null,days:null});
 assert.equal(a.label,"EX-DIV · SCHEDULED");
 assert.match(a.value,/Dec 18/);
});
test("issuer date near ITM strike triggers amber REVIEW, never a fabricated red alert",()=>{
 const a=summarize({...spy,today:"2026-12-16",expiration:"2026-12-21",
   assignmentSignal:"DIVIDEND_REVIEW",date:null,days:null});
 assert.equal(a.level,"watch");
 assert.equal(a.hint,"CHECK TIME VALUE");
 assert.match(a.value,/in 2d/);
});
test("red requires matching reported ex-date with fresh low-time-value signal",()=>{
 const a=summarize({...spy,today:"2026-12-17",fresh:true,date:"2026-12-18",
   days:1,amount:1.85,expiration:"2026-12-21",assignmentSignal:"DIVIDEND_REVIEW"});
 assert.equal(a.level,"danger");
 assert.equal(a.hint,"ASSIGNMENT CHECK");
 assert.match(a.value,/est \$1\.85/);
});
test("conflicting broker date shows issuer date with VERIFY DATE, not red or an unrelated payout",()=>{
 const a=summarize({...spy,today:"2026-12-17",fresh:true,date:"2026-12-19",
   days:2,amount:1.99,expiration:"2026-12-21",assignmentSignal:"DIVIDEND_REVIEW"});
 assert.equal(a.level,"watch");
 assert.equal(a.hint,"VERIFY DATE");
 assert.equal(a.conflict,true);
 assert.equal(a.value,"Dec 18 · tomorrow");
});
test("OTM call is neutral even if issuer ex-date is tomorrow",()=>{
 const a=summarize({...qqq,today:"2026-12-20",expiration:"2026-12-23",itm:false});
 assert.equal(a.level,"neutral");
 assert.equal(a.hint,"");
 assert.match(a.value,/tomorrow/);
});
test("future year returns explicitly ESTIMATED calendar pattern, not confirmed",()=>{
 const spyNext=nextIssuerDate("SPY","2026-12-19");
 const qqqNext=nextIssuerDate("QQQ","2026-12-22");
 assert.equal(spyNext.date,"2027-03-19");
 assert.equal(qqqNext.date,"2027-03-22");
 assert.equal(spyNext.confidence,"ESTIMATED");
 assert.equal(qqqNext.confidence,"ESTIMATED");
 const a=summarize({...spy,today:"2027-03-15",expiration:"2027-03-25"});
 assert.equal(a.label,"EX-DIV · ESTIMATED");
 assert.match(a.value,/Mar 19/);
});
test("unknown ticker, invalid day and date never pretend to know schedule",()=>{
 for(const row of [
  {...spy,ticker:"XYZ"},
  {...spy,today:"2026-02-31"},
  {...spy,today:null},
  {...spy,ticker:"SPY",today:"not-a-date"}
 ]){
  const a=summarize(row);
  assert.equal(a.available,false);
  assert.equal(a.value,"Date unavailable");
 }
});
test("no fresh quoted option date means no displayed dollar payout",()=>{
 const a=summarize({...qqq,amount:0.85,fresh:false});
 assert.equal(a.value.includes("$"),false);
});
test("sources after expiration are visible but never trigger near dividend warning",()=>{
 const a=summarize(spy);
 assert.equal(a.hint,"AFTER CALL EXPIRY");
 assert.equal(a.level,"neutral");
});
