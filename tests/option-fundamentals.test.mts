import test from "node:test";
import assert from "node:assert/strict";
import {occCallSymbol,exactQuote,valueCall} from "../netlify/functions/lib/option-fundamentals.mts";

const now=Date.parse("2026-12-01T17:00:00.000Z");
const t="2026-12-01T16:59:40.000Z";
const call={strike:660,expiration:"2026-12-18",contracts:1};
const equity={symbol:"QQQ",instrumentType:"Equity",mark:"669.00",updatedAt:t};
const symbol="QQQ   261218C00660000";
const option={symbol,instrumentType:"Equity Option",bid:"14.00",ask:"14.50",mid:"14.25",updatedAt:t};
const metric={"dividend-next-date":"2026-12-02","dividend-rate-per-share":"0.75"};
const val=(extras:Record<string,unknown>={})=>valueCall({
 ticker:"QQQ",call,equityQuote:equity,optionQuote:option,metric,today:"2026-12-01",now,...extras
});
test("OCC symbols are padded and encode strike to 1/1000",()=>{
 assert.equal(occCallSymbol("QQQ","2026-12-18",660),symbol);
 assert.equal(occCallSymbol("SPY","2026-12-07",729),"SPY   261207C00729000");
 assert.throws(()=>occCallSymbol("SPY","2026-02-31",729));
});
test("exact contract match never falls back to similar strike or put",()=>{
 const wrong={...option,symbol:"QQQ   261218C00665000"};
 assert.equal(exactQuote([wrong],"QQQ   261218C00660000","Equity Option"),null);
 assert.equal(exactQuote([option],symbol,"Equity Option")?.symbol,symbol);
 assert.equal(exactQuote([option],symbol,"Equity"),null);
});
test("fresh ITM call shows full option-value decomposition",()=>{
 const x=val();
 assert.equal(x.status,"FRESH");
 assert.equal(x.intrinsic,9);
 assert.equal(x.extrinsicBid,5);
 assert.equal(x.extrinsicMid,5.25);
 assert.equal(x.extrinsicAsk,5.5);
 assert.equal(x.optionAsk,14.5);
 assert.equal(x.dividendDays,1);
 assert.equal(x.assignmentSignal,"TIME_VALUE_BUFFER");
});
test("low bid-side extrinsic ahead of reported ex-date triggers assignment review",()=>{
 const x=val({optionQuote:{...option,bid:"9.25",ask:"9.60",mid:"9.425"}});
 assert.equal(x.status,"FRESH");
 assert.equal(x.assignmentSignal,"DIVIDEND_REVIEW");
 assert.ok(x.extrinsicBid!<=0.75);
});
test("no dividend warning when reported ex-date is beyond call expiry",()=>{
 const x=val({metric:{"dividend-next-date":"2026-12-21","dividend-rate-per-share":"0.75"},
  optionQuote:{...option,bid:"9.25",ask:"9.60",mid:"9.425"}});
 assert.notEqual(x.assignmentSignal,"DIVIDEND_REVIEW");
});
test("missing, stale and asynchronous quotes never generate extrinsic estimates",()=>{
 const missing=val({optionQuote:null});
 assert.equal(missing.status,"QUOTE_UNAVAILABLE");
 assert.equal(missing.extrinsicMid,null);
 const stale=val({optionQuote:{...option,updatedAt:"2026-12-01T16:50:00Z"}});
 assert.equal(stale.status,"STALE");
 assert.equal(stale.extrinsicAsk,null);
 const asynchronous=val({optionQuote:{...option,updatedAt:"2026-12-01T16:56:45Z"}});
 assert.equal(asynchronous.status,"INCOHERENT");
});
test("invalid ask and negative time value do not masquerade as real quotes",()=>{
 const bad=val({optionQuote:{...option,bid:"10",ask:"9",mid:"9.5"}});
 assert.equal(bad.status,"INCOHERENT");
 const tooLow=val({optionQuote:{...option,bid:"6",ask:"7",mid:"6.5"}});
 assert.equal(tooLow.status,"INCOHERENT");
});
test("missing dividend information does not imply no assignment risk",()=>{
 const x=val({metric:null});
 assert.equal(x.status,"FRESH");
 assert.equal(x.dividendNextDate,null);
 assert.equal(x.dividendVerified,false);
 assert.notEqual(x.assignmentSignal,"DIVIDEND_REVIEW");
});

test("short put uses its own OCC symbol, downside intrinsic value and no call dividend trigger",()=>{
 const put={...call,optionType:"PUT" as const};
 const putSymbol="QQQ   261218P00660000";
 const quote={...option,symbol:putSymbol,bid:"9.25",ask:"9.50",mid:"9.375"};
 const v=valueCall({ticker:"QQQ",call:put,equityQuote:{...equity,mark:"651"},optionQuote:quote,metric,today:"2026-12-01",now});
 assert.equal(v.optionSymbol,putSymbol);
 assert.equal(v.optionType,"PUT");
 assert.equal(v.status,"FRESH");
 assert.equal(v.intrinsic,9);
 assert.equal(v.extrinsicMid,.375);
 assert.notEqual(v.assignmentSignal,"DIVIDEND_REVIEW");
 assert.equal(exactQuote([option],putSymbol,"Equity Option"),null);
});
