import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const file=fileURLToPath(new URL("../public/options-advice.js",import.meta.url));
const context=vm.createContext({window:{}});
vm.runInContext(fs.readFileSync(file,"utf8"),context);
const evaluate=context.window.WTCOptionsAdvice.evaluate;
const base={
 ticker:"QQQ",state:"DEFENSE",todayChicago:"2026-11-30",
 position:{strike:660,expiration:"2026-12-18",contracts:1,entryPrice:16.58},
 campaign:{active:true,rollCount:2,cashBeforeOutstandingBuyback:753.80},
 price:656.23,priceValid:true
};
test("live QQQ recovery case is HOLD/MONITOR without executable roll price",()=>{
 const x=evaluate(base);
 assert.equal(x.status,"HOLD / MONITOR");
 assert.equal(x.dte,18);
 assert.equal(x.targets.campaignRecoveryAsk,7.53);
 assert.equal(x.targets.leg70Ask,4.97);
 assert.match(x.limitation,/no.*verified live ask/i);
});
test("crossing strike changes recommendation but does not automatically execute",()=>{
 const x=evaluate({...base,price:661});
 assert.equal(x.status,"PLAN DEFENSE / WATCH");
 assert.match(x.reason,/do not roll/i);
});
test("short-dated ITM challenge escalates defense review",()=>{
 const x=evaluate({...base,price:665,position:{...base.position,expiration:"2026-12-03"}});
 assert.equal(x.status,"PRIORITY DEFENSE REVIEW");
 assert.equal(x.dte,3);
});
test("active defensive campaign within strike watch remains hold",()=>{
 const x=evaluate({...base,price:658});
 assert.equal(x.status,"HOLD / STRIKE WATCH");
});
test("uncovered state never asserts Robinhood coverage",()=>{
 const x=evaluate({state:"UNCOVERED",todayChicago:"2026-11-30",price:656,priceValid:true});
 assert.equal(x.status,"WATCH FOR NEW ENTRY");
 assert.match(x.reason,/Confirm brokerage coverage/);
});
test("stale or irreconcilable data blocks trade guidance",()=>{
 for(const state of ["DATA CHECK","RECONCILE"]){
  const x=evaluate({...base,state});
  assert.equal(x.status,"VERIFY / REFRESH");
 }
});
test("no fabricated buyback thresholds from malformed premiums",()=>{
 const x=evaluate({...base,position:{...base.position,entryPrice:0},campaign:{...base.campaign,cashBeforeOutstandingBuyback:-50}});
 assert.equal(x.targets.leg70Ask,null);
 assert.equal(x.targets.campaignRecoveryAsk,null);
});
