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
test("small ITM crossing with 18 DTE is Level 1 watch, not automatic roll",()=>{
 const x=evaluate({...base,price:661});
 assert.equal(x.status,"WATCH — STRIKE CHALLENGED");
 assert.equal(x.urgencyLevel,1);
 assert.match(x.conditions.join(" "),/do not roll/i);
});
test("short-dated ITM challenge under 5 DTE is Level 3 management decision",()=>{
 const x=evaluate({...base,price:665,position:{...base.position,expiration:"2026-12-03"}});
 assert.equal(x.status,"ROLL DECISION REQUIRED");
 assert.equal(x.urgencyLevel,3);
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


test("current screenshot: SPY $729 at $730.71 with 7 calendar DTE is Level 2",()=>{
 const x=evaluate({...base,ticker:"SPY",price:730.71,
   position:{strike:729,expiration:"2026-12-07",contracts:4,entryPrice:8.53},
   campaign:{active:true,rollCount:2,cashBeforeOutstandingBuyback:1788}});
 assert.equal(x.status,"PREPARE TO ROLL — UP/OUT");
 assert.equal(x.urgencyLevel,2);
 assert.equal(x.dte,7);
 assert.ok(x.depthITMPct>.2&&x.depthITMPct<.3);
 assert.match(x.urgencyCriteria.join(" "),/7 calendar DTE/);
});

test("7 DTE and at least 1.5% ITM escalates to Level 3",()=>{
 const x=evaluate({...base,price:670.5,position:{...base.position,expiration:"2026-12-07"}});
 assert.equal(x.status,"ROLL DECISION REQUIRED");
 assert.equal(x.urgencyLevel,3);
});

test("5 DTE slightly ITM prepares; 4 DTE slightly ITM requires decision",()=>{
 const five=evaluate({...base,price:660.1,position:{...base.position,expiration:"2026-12-05"}});
 const four=evaluate({...base,price:660.1,position:{...base.position,expiration:"2026-12-04"}});
 assert.equal(five.urgencyLevel,2);
 assert.equal(five.status,"PREPARE TO ROLL — UP/OUT");
 assert.equal(four.urgencyLevel,3);
 assert.equal(four.status,"ROLL DECISION REQUIRED");
});

test("0.75% ITM with more than 7 DTE still prepares; 3% with <=14 DTE requires decision",()=>{
 const moderate=evaluate({...base,price:665,position:{...base.position,expiration:"2026-12-18"}});
 const deep=evaluate({...base,price:680,position:{...base.position,expiration:"2026-12-12"}});
 assert.equal(moderate.urgencyLevel,2);
 assert.equal(deep.urgencyLevel,3);
});

test("OTM calls do not trigger mandatory roll solely due to expiry",()=>{
 const far=evaluate({...base,price:640,position:{...base.position,expiration:"2026-12-01"}});
 const near=evaluate({...base,price:658.4,position:{...base.position,expiration:"2026-12-01"}});
 assert.equal(far.urgencyLevel,1);
 assert.equal(near.urgencyLevel,2);
 assert.equal(near.status,"PREPARE EXPIRATION REVIEW");
 assert.notEqual(near.status,"ROLL DECISION REQUIRED");
});

test("8 DTE minimally ITM remains Level 1 until closer or deeper",()=>{
 const x=evaluate({...base,price:660.1,position:{...base.position,expiration:"2026-12-08"}});
 assert.equal(x.urgencyLevel,1);
 assert.equal(x.status,"WATCH — STRIKE CHALLENGED");
});

test("no fresh data never escalates ITM urgently",()=>{
 const x=evaluate({...base,state:"DATA CHECK",priceValid:false,price:900,position:{...base.position,expiration:"2026-12-01"}});
 assert.equal(x.urgencyLevel,0);
 assert.equal(x.status,"VERIFY / REFRESH");
});

test("an already expired open leg remains a reconciliation issue",()=>{
 const x=evaluate({...base,position:{...base.position,expiration:"2026-11-27"}});
 assert.equal(x.status,"RECONCILE EXPIRATION");
 assert.equal(x.urgencyLevel,0);
});

test("SPY 729 at 736.58, six DTE: Level 3 at $739.94 or Dec 3 if ITM",()=>{
 const x=evaluate({...base,ticker:"SPY",todayChicago:"2026-12-01",price:736.58,
   position:{strike:729,expiration:"2026-12-07",contracts:4,entryPrice:8.56}});
 assert.equal(x.urgencyLevel,2);
 assert.equal(x.nextLevel?.price,739.94);
 assert.equal(x.nextLevel?.priceLevel,3);
 assert.equal(x.nextLevel?.calendar?.date,"2026-12-03");
 assert.equal(x.nextLevel?.calendar?.priceAtLeast,729);
 assert.equal(x.nextLevel?.calendar?.level,3);
});

test("Level 1 mildly ITM, over seven DTE: next price +0.75%, or seven-DTE date if still ITM",()=>{
 const x=evaluate({...base,todayChicago:"2026-12-01",price:661,
   position:{...base.position,expiration:"2026-12-18"}});
 assert.equal(x.urgencyLevel,1);
 assert.equal(x.nextLevel?.price,664.95);
 assert.equal(x.nextLevel?.priceLevel,2);
 assert.equal(x.nextLevel?.calendar?.date,"2026-12-11");
 assert.equal(x.nextLevel?.calendar?.priceAtLeast,660);
});

test("If level 2 and 14 DTE, price alone can trigger Level 3 at 3% ITM",()=>{
 const x=evaluate({...base,todayChicago:"2026-12-04",price:669,
   position:{...base.position,expiration:"2026-12-18"}});
 assert.equal(x.urgencyLevel,2);
 assert.equal(x.nextLevel?.price,679.80);
 assert.equal(x.nextLevel?.priceLevel,3);
 // At $669, the underlying is under the 1.5% threshold required at 7 DTE.
 // If spot stays $669, the calendar-only escalation occurs inside 5 DTE.
 assert.equal(x.nextLevel?.calendar?.date,"2026-12-14");
 assert.equal(x.nextLevel?.calendar?.priceAtLeast,660);
});

test("At four DTE, a mildly OTM level 2 call reaches level 3 at strike",()=>{
 const x=evaluate({...base,todayChicago:"2026-12-03",price:659.5,
   position:{...base.position,expiration:"2026-12-07"}});
 assert.equal(x.urgencyLevel,1); // OTM and >2 DTE: no false escalation.
 assert.equal(x.nextLevel?.price,660);
 assert.equal(x.nextLevel?.priceLevel,3);
});

test("At two DTE within 0.5% below strike, next level is ITM strike",()=>{
 const x=evaluate({...base,todayChicago:"2026-12-05",price:659.5,
   position:{...base.position,expiration:"2026-12-07"}});
 assert.equal(x.urgencyLevel,2);
 assert.equal(x.nextLevel?.price,660);
 assert.equal(x.nextLevel?.priceLevel,3);
});

test("No higher level after Level 3; no price trigger if quote or ledger stale",()=>{
 const hot=evaluate({...base,todayChicago:"2026-12-03",price:660.1,
   position:{...base.position,expiration:"2026-12-07"}});
 assert.equal(hot.urgencyLevel,3);
 assert.equal(hot.nextLevel,null);
 for(const state of ["DATA CHECK","RECONCILE"]){
   const unsafe=evaluate({...base,state,price:800});
   assert.equal(unsafe.nextLevel,undefined);
 }
});

test("fresh low extrinsic value near dividend date escalates to assignment review",()=>{
 const x=evaluate({...base,price:665,
  fundamentals:{status:"FRESH",quoteAt:new Date().toISOString(),underlying:665,
    assignmentSignal:"DIVIDEND_REVIEW"}});
 assert.equal(x.status,"DIVIDEND / ASSIGNMENT REVIEW");
 assert.equal(x.urgencyLevel,3);
 assert.match(x.reason,/ex-dividend/);
});
test("fresh meaningful time value does not force an early roll",()=>{
 const x=evaluate({...base,price:665,
  fundamentals:{status:"FRESH",quoteAt:new Date().toISOString(),underlying:665,
    assignmentSignal:"TIME_VALUE_BUFFER"}});
 assert.equal(x.urgencyLevel,2);
 assert.equal(x.status,"PREPARE TO ROLL — UP/OUT");
 assert.match(x.reason,/time value/);
});
test("stale option quote or mismatched spot never changes assignment alert",()=>{
 const x=evaluate({...base,price:665,
  fundamentals:{status:"FRESH",quoteAt:"2026-01-01T00:00:00Z",underlying:665,
    assignmentSignal:"DIVIDEND_REVIEW"}});
 assert.notEqual(x.status,"DIVIDEND / ASSIGNMENT REVIEW");
 const y=evaluate({...base,price:665,
  fundamentals:{status:"FRESH",quoteAt:new Date().toISOString(),underlying:650,
    assignmentSignal:"DIVIDEND_REVIEW"}});
 assert.notEqual(y.status,"DIVIDEND / ASSIGNMENT REVIEW");
});

test("3% ITM in 16-DTE QQQ campaign must show a Level 3 price trigger, not just a date",()=>{
 const x=evaluate({...base,todayChicago:"2026-12-02",price:666.77,
   position:{...base.position,expiration:"2026-12-18"}});
 assert.equal(x.urgencyLevel,2);
 assert.equal(x.dte,16);
 assert.equal(x.nextLevel?.price,679.80);
 assert.equal(x.nextLevel?.priceLevel,3);
 assert.equal(x.nextLevel?.calendar?.date,"2026-12-14");
 assert.equal(x.nextLevel?.calendar?.priceAtLeast,660);
 const reached=evaluate({...base,todayChicago:"2026-12-02",price:679.80,
   position:{...base.position,expiration:"2026-12-18"}});
 assert.equal(reached.status,"ROLL DECISION REQUIRED");
 assert.equal(reached.urgencyLevel,3);
 assert.equal(reached.nextLevel,null);
});

test("deep ITM at 30 DTE triggers review; just below threshold stays Level 2",()=>{
 const p={...base.position,expiration:"2027-01-01"};
 const before=evaluate({...base,todayChicago:"2026-12-02",price:679.79,position:p});
 const after=evaluate({...base,todayChicago:"2026-12-02",price:679.80,position:p});
 assert.equal(before.urgencyLevel,2);
 assert.equal(before.nextLevel?.price,679.80);
 assert.equal(after.urgencyLevel,3);
 assert.equal(after.status,"ROLL DECISION REQUIRED");
});

test("3% ITM with meaningful extrinsic value still asks for review, not automatic roll",()=>{
 const x=evaluate({...base,todayChicago:"2026-12-02",price:679.8,
   fundamentals:{status:"FRESH",quoteAt:new Date().toISOString(),underlying:679.8,assignmentSignal:"TIME_VALUE_BUFFER"}});
 assert.equal(x.urgencyLevel,3);
 assert.match(x.reason,/time value/);
 assert.match(x.limitation,/no.*verified live ask/i);
});

