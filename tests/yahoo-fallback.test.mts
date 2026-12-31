import test from "node:test";
import assert from "node:assert/strict";
import {parseChart,parseYahooCall,yahooEquityQuote,yahooEquityBars,yahooCallValue,yahooExtendedFromChart} from "../netlify/functions/lib/yahoo-fallback.mts";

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
test("backup quote keeps regular cash price even when after-hours is newer",async()=>{
 const old=globalThis.fetch,realNow=Date.now;
 const when=Date.parse("2026-12-23T22:08:00Z");
 Date.now=()=>when;
 const data=chart("SPY","1m",230);
 data.chart.result[0].meta.postMarketPrice=682.10;
 data.chart.result[0].meta.postMarketTime=Math.floor(Date.parse("2026-12-23T22:05:00Z")/1000);
 let requested="";
 globalThis.fetch=async(u:RequestInfo|URL)=>{requested=String(u);return Response.json(data);};
 try{
  const q=await yahooEquityQuote("SPY");
  assert.equal(q.source,"yahoo");
  assert.equal(q.bid,null);
  assert.equal(q.ask,null);
  assert.equal(q.mark,680.22); // regular market, NEVER overridden by 682.10
  assert.equal(q.extended?.price,682.10);
  assert.equal(q.extended?.session,"AFTER_HOURS");
  assert.equal(q.referenceOnly,true);
  assert.match(requested,/includePrePost=true/);
 }finally{globalThis.fetch=old;Date.now=realNow;}
});
test("Yahoo prefers newest valid premarket metadata over previous postmarket",()=>{
 const data=parseChart(chart("SPY","1m",230),"SPY","1m")!;
 data.meta.postMarketPrice=682.1;
 data.meta.postMarketTime=Math.floor(Date.parse("2026-12-23T22:05:00Z")/1000);
 data.meta.preMarketPrice=684.9;
 data.meta.preMarketTime=Math.floor(Date.parse("2026-12-24T12:59:00Z")/1000);
 const ext=yahooExtendedFromChart(data,Date.parse("2026-12-24T13:01:00Z"));
 assert.equal(ext?.session,"PREMARKET");
 assert.equal(ext?.price,684.9);
 assert.equal(ext?.updatedAt,"2026-12-24T12:59:00.000Z");
});
test("Yahoo early-close after-hours and chart candle backup are supported",()=>{
 const data=parseChart(chart("SPY","1m",230),"SPY","1m")!;
 data.meta.postMarketPrice=682.2;
 data.meta.postMarketTime=Math.floor(Date.parse("2026-12-24T18:20:00Z")/1000);
 assert.equal(yahooExtendedFromChart(data,Date.parse("2026-12-24T18:23:00Z"))?.price,682.2);
 delete data.meta.postMarketPrice;
 delete data.meta.postMarketTime;
 data.bars=[{t:Math.floor(Date.parse("2026-12-24T18:19:00Z")/1000),
   o:682,h:683,l:682,c:682.34,v:300}];
 assert.equal(yahooExtendedFromChart(data,Date.parse("2026-12-24T18:23:00Z"))?.price,682.34);
 data.bars[0].v=0;
 assert.equal(yahooExtendedFromChart(data,Date.parse("2026-12-24T18:23:00Z")),null);
});
test("Yahoo never promotes a holiday/invalid-session postmarket quote",()=>{
 const data=parseChart(chart("SPY","1m",230),"SPY","1m")!;
 data.meta.postMarketPrice=685;
 data.meta.postMarketTime=Math.floor(Date.parse("2026-12-25T22:30:00Z")/1000);
 assert.equal(yahooExtendedFromChart({...data,bars:[]},Date.parse("2026-12-25T22:34:00Z")),null);
});
test("Yahoo charts produce usable 1m and 1d arrays when Tasty unavailable",async()=>{
 const old=globalThis.fetch;
 const requested:string[]=[];
 globalThis.fetch=async(u:RequestInfo|URL)=>{
  requested.push(String(u));
  const url=new URL(String(u));
  return Response.json(chart("QQQ",url.searchParams.get("interval")==="1m"?"1m":"1d",250));
 };
 try{
  const data=await yahooEquityBars("QQQ");
  assert.equal(data.fallback,true);
  assert.equal(data.minuteBars.length,250);
  assert.equal(data.dailyBars.length,250);
  assert.ok(requested.every(u=>new URL(u).searchParams.get("includePrePost")==="false"));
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

const zeroVolumeExtendedFixture=price=>{
 const data=chart("SPY","1m",230);
 data.chart.result[0].meta.hasPrePostMarketData=true;
 const point=Math.floor(Date.parse("2026-12-24T00:59:00Z")/1000);
 data.chart.result[0].timestamp.push(point);
 const q=data.chart.result[0].indicators.quote[0];
 q.open.push(price);q.high.push(price+0.01);q.low.push(price-0.01);
 q.close.push(price);q.volume.push(0);
 return data;
};
test("Zero-volume after-hours candle is displayed only if both Yahoo hosts agree",async()=>{
 const old=globalThis.fetch,realNow=Date.now;
 Date.now=()=>Date.parse("2026-12-24T13:20:00Z");
 let hostCalls=0;
 globalThis.fetch=async(_u:RequestInfo|URL)=>{
  hostCalls++;
  return Response.json(zeroVolumeExtendedFixture(734.47));
 };
 try{
  const quote=await yahooEquityQuote("SPY");
  assert.equal(quote.mark,680.22);
  assert.equal(quote.extended?.price,734.47);
  assert.equal(quote.extended?.session,"AFTER_HOURS");
  assert.equal(hostCalls,2);
 }finally{globalThis.fetch=old;Date.now=realNow;}
});
test("Disagreeing Yahoo hosts cannot confirm zero-volume extended quote",async()=>{
 const old=globalThis.fetch,realNow=Date.now;
 Date.now=()=>Date.parse("2026-12-24T13:20:00Z");
 globalThis.fetch=async(u:RequestInfo|URL)=>Response.json(
   zeroVolumeExtendedFixture(String(u).includes("query2")?734.70:734.47));
 try{
  const quote=await yahooEquityQuote("SPY");
  assert.equal(quote.mark,680.22);
  assert.equal(quote.extended,null);
 }finally{globalThis.fetch=old;Date.now=realNow;}
});

test("Yahoo short put fallback selects puts, never the same-strike call",async()=>{
 const putSymbol="SPY   270108P00660000";
 const put={...optionRow,contractSymbol:"SPY270108P00660000",bid:12.1,ask:12.5,lastTradeDate:Math.floor(Date.now()/1000)};
 const raw={optionChain:{result:[{quote:{symbol:"SPY"},options:[{calls:[optionRow],puts:[put]}]}]}};
 assert.equal(parseYahooCall(raw,"SPY",putSymbol,660,"2027-01-08"),null);
 assert.equal(parseYahooCall(raw,"SPY",putSymbol,660,"2027-01-08","PUT")?.ask,12.5);
 const old=globalThis.fetch;
 globalThis.fetch=async()=>Response.json(raw);
 try{
  const r=await yahooCallValue("SPY",putSymbol,660,"2027-01-08",{price:650,at:new Date().toISOString()},"PUT");
  assert.equal(r.status,"DELAYED");
  assert.equal(r.intrinsic,10);
  assert.ok(Math.abs((r.extrinsicMid??0)-2.3)<1e-6);
 }finally{globalThis.fetch=old;}
});
