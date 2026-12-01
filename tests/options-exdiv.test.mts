import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {fileURLToPath} from "node:url";

const path=fileURLToPath(new URL("../public/options-exdiv.js",import.meta.url));
const context=vm.createContext({window:{},Date,Number,String,RegExp});
vm.runInContext(fs.readFileSync(path,"utf8"),context);
const summarize=context.window.WTCExDividend.summarize;
const base={
 fresh:true,date:"2026-12-18",days:17,amount:0.80,
 expiration:"2026-12-07",itm:true,assignmentSignal:"TIME_VALUE_BUFFER"
};
test("shows indicated ex-date prominently, neutral if AFTER the short call expires",()=>{
 const a=summarize(base);
 assert.equal(a.available,true);
 assert.equal(a.level,"neutral");
 assert.match(a.label,/INDICATED/);
 assert.match(a.value,/Dec 18 · in 17d · est \$0\.80/);
 assert.equal(a.hint,"AFTER CALL EXPIRY");
});
test("near future ex-date for an ITM call uses amber watch without false assignment claim",()=>{
 const a=summarize({...base,date:"2026-12-03",days:2,expiration:"2026-12-07"});
 assert.equal(a.level,"watch");
 assert.equal(a.hint,"CHECK TIME VALUE");
 assert.match(a.value,/Dec 3 · in 2d/);
});
test("near ex-date with low extrinsic value uses red assignment review",()=>{
 const a=summarize({...base,date:"2026-12-02",days:1,expiration:"2026-12-18",assignmentSignal:"DIVIDEND_REVIEW"});
 assert.equal(a.level,"danger");
 assert.equal(a.hint,"ASSIGNMENT CHECK");
 assert.match(a.value,/tomorrow/);
});
test("near ex-date while OTM is not presented as dividend exercise emergency",()=>{
 const a=summarize({...base,date:"2026-12-02",days:1,expiration:"2026-12-18",itm:false,assignmentSignal:"UNKNOWN"});
 assert.equal(a.level,"neutral");
 assert.equal(a.hint,"");
});
test("missing dates and stale quotes fail closed without implying no dividend",()=>{
 for(const v of [
  {...base,fresh:false},
  {...base,date:null},
  {...base,days:-1},
  {...base,days:undefined},
  {...base,date:"2026-02-31"}
 ]){
  const a=summarize(v);
  assert.equal(a.available,false);
  assert.equal(a.level,"neutral");
  assert.equal(a.value,"Date unavailable");
 }
});
test("does not invent an amount when dividend payout is not reported",()=>{
 const a=summarize({...base,amount:null,expiration:"2026-12-31"});
 assert.ok(!a.value.includes("$"));
 assert.match(a.value,/Dec 18/);
});
test("ex-date today is visible without falsely triggering a future early-exercise alert",()=>{
 const a=summarize({...base,date:"2026-12-01",days:0,expiration:"2026-12-18",
  assignmentSignal:"DIVIDEND_REVIEW"});
 assert.equal(a.level,"neutral");
 assert.match(a.value,/today/);
});
