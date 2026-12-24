import test from "node:test";
import assert from "node:assert/strict";
import {parseChart,parseYahooCall,yahooEquityQuote,yahooEquityBars,yahooCallValue} from "../netlify/functions/lib/yahoo-fallback.mts";

const t=Math.floor(Date.parse("2026-12-23T20:59:00Z")/1000);
const chart=(symbol:string,interval:"1m"|"1d",amount=230)=>({
 chart:{result:[{
  meta:{symbol,regularMarketTime:t,regularMarketPrice:680.22},
  timestamp:Array.from({length:amount},(_,i)=>t-(amount-1-i)*(interval==="1m"?60:86400)),
  indicators:{quote:[{
   open:Array(amount).fill(680),
   high:Array(amount).fill(681),
   low:Array(amount).fill(679),
   close:Array(amount).fill(680.2),
   volume:Array(amount).fill(500)
  }]}
 }]}
});
const symbol="SPY   270108C00660000";
const optionRow={contractSymbol:"SPY270108C00660000",contractSize:"REGULAR",
 strike:660,expiration:Math.floor(Date.parse("2027-01-08T00:00:00Z")/1000),
 bid:23.10,ask:23.50,lastTradeDate:t};
const optionData=(options:any[])=>({optionChain:{result:[{quote:{symbol:"SPY"},
 options:[{calls:options}]}]}});
test("Yahoo chart parsing rejects wrong ticker and filters NULL latest OHLC bar",()=>{
 const raw=chart("SPY","1m",230);
 raw.chart.result[0].indicators.quote[0].close[229]=null as any;
 const parsed=parseChart(raw,"SPY","1m");
 assert.ok(parsed);
 assert.equal(parsed.bars.length,229);
 assert.equal(parseChart(raw,"QQQ","1m"),null);
});
test("daily history must cover 220 complete sessions",()=>{
 assert.equal(parseChart(chart("SPY","1d",219),"SPY","1d"),null);
 assert.equal(parseChart(chart("SPY","1d",230),"SPY","1d")?.bars.length,230);
});
test("Yahoo call must match exact OCC, strike and expiry",()=>{
 assert.deepEqual(parseYahooCall(optionData([optionRow]),"SPY",symbol,660,"2027-01-08"),
  {bid:23.1,ask:23.5,tradeAt:new Date(t*1000).toISOString()});
 assert.equal(parseYahooCall(optionData([optionRow]),"SPY",symbol,665,"2027-01-08"),null);
 assert.equal(parseYahooCall(optionData([{...optionRow,contractSymbol:"SPY270108P00660000"}]),"SPY",symbol,660,"2027-01-08"),null);
 assert.equal(parseYahooCall(optionData([{...optionRow,bid:25,ask:23.5}]),"SPY",symbol,660,"2027-01-08"),null);
});
test("fall back price explicitly has no fake stock bid/ask",async()=>{
 const old=globalThis.fetch;
 const now=Math.floor(Date.now()/1000);
 const data=chart("SPY","1m",230);
 const r=data.chart.result[0],shift=now-t;
 r.timestamp=r.timestamp.map(x=>x+shift);
 r.meta.regularMarketTime=now;
 globalThis.fetch=async()=>Response.json(data);
 try{
  const q=await yahooEquityQuote("SPY");
  assert.equal(q.source,"yahoo");
  assert.equal(q.bid,null);
  assert.equal(q.ask,null);
  assert.equal(q.mark,680.22);
  assert.equal(q.referenceOnly,true);
 }finally{globalThis.fetch=old;}
});
test("Yahoo charts produce usable 1m and 1d arrays when Tasty unavailable",async()=>{
 const old=globalThis.fetch;
 globalThis.fetch=async(u:RequestInfo|URL)=>{
  const url=new URL(String(u));
  return Response.json(chart("QQQ",url.searchParams.get("interval")==="1m"?"1m":"1d",250));
 };
 try{
  const data=await yahooEquityBars("QQQ");
  assert.equal(data.fallback,true);
  assert.equal(data.minuteBars.length,250);
  assert.equal(data.dailyBars.length,250);
 }finally{globalThis.fetch=old;}
});
test("inaccessible Yahoo option chain fails closed rather than inventing option value",async()=>{
 const old=globalThis.fetch;
 globalThis.fetch=async()=>new Response("Unauthorized",{status:401});
 try{
  const r=await yahooCallValue("SPY",symbol,660,"2027-01-08",
   {price:680,at:new Date().toISOString()});
  assert.equal(r.status,"UNAVAILABLE");
  assert.equal(r.extrinsicMid,null);
  assert.equal(r.assignmentSignal,"UNKNOWN");
 }finally{globalThis.fetch=old;}
});
test("indicative quote never becomes fresh or an assignment warning",async()=>{
 const old=globalThis.fetch;
 const row={...optionRow,lastTradeDate:Math.floor(Date.now()/1000)};
 globalThis.fetch=async()=>Response.json(optionData([row]));
 try{
  const r=await yahooCallValue("SPY",symbol,660,"2027-01-08",
   {price:680,at:new Date().toISOString()});
  assert.equal(r.status,"DELAYED");
  assert.ok(Math.abs((r.extrinsicMid??0)-3.3)<1e-6);
  assert.equal(r.optionAsk,23.5);
  assert.equal(r.quoteAgeUnknown,true);
  assert.equal(r.assignmentSignal,"UNKNOWN");
 }finally{globalThis.fetch=old;}
});
