import { nyseCashSessionMinutes } from "./nyse-sessions.mts";
/**
 * Read-only Yahoo Finance contingency feed for SPY/QQQ.
 * The public chart endpoint often works without an authenticated brokerage.
 * Options v7 can refuse unauthenticated API requests (401/429): fail closed.
 * NEVER claim Yahoo option bid/ask are real-time or executable.
 */
export type YahooSymbol="SPY"|"QQQ";
export type YahooBar={t:number;o:number;h:number;l:number;c:number;v:number};
const UA="Mozilla/5.0 (compatible; WTC-Options-Seller/1.0)";
const allowed=(ticker:string):ticker is YahooSymbol=>ticker==="SPY"||ticker==="QQQ";
const num=(x:unknown):number|null=>x===null||x===undefined||x===""?null:
  Number.isFinite(Number(x))?Number(x):null;
const ym=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)&&v>0?v:null;
const endpoints=["query1.finance.yahoo.com","query2.finance.yahoo.com"];
const commonHeaders={"User-Agent":UA,"Accept":"application/json"};
export function parseChart(data:any,ticker:YahooSymbol,interval:"1m"|"1d"):{
  bars:YahooBar[];meta:any
}|null{
 const c=data?.chart?.result?.[0];
 if(!c||String(c.meta?.symbol||"").toUpperCase()!==ticker)return null;
 const times=c.timestamp,quote=c.indicators?.quote?.[0];
 if(!Array.isArray(times)||!quote)return null;
 const out:YahooBar[]=[];
 for(let i=0;i<times.length;i++){
  const t=num(times[i]),o=ym(quote.open?.[i]),h=ym(quote.high?.[i]),
    l=ym(quote.low?.[i]),cl=ym(quote.close?.[i]),v=num(quote.volume?.[i]);
  // Yahoo occasionally returns a current-day timestamp with all OHLC values
  // null. Skip that incomplete bar; never fill it with an estimated price.
  if(t===null||t<=0||o===null||h===null||l===null||cl===null)continue;
  if(o>h+0.001||l>o+0.001||cl>h+0.001||cl<l-0.001||l>h)return null;
  out.push({t,o,h,l,c:cl,v:Math.max(0,v??0)});
 }
 out.sort((a,b)=>a.t-b.t);
 const dedup=out.filter((b,i)=>!i||b.t!==out[i-1].t);
 if(interval==="1m"&&dedup.length<20)return null;
 if(interval==="1d"&&dedup.length<220)return null;
 return {bars:dedup,meta:c.meta};
}
async function chart(ticker:YahooSymbol,interval:"1m"|"1d",range:"5d"|"2y",includeExtended=false,hostOverride:string|null=null){
 let last:unknown;
 for(const host of hostOverride?[hostOverride]:endpoints){
  try{
   const u=new URL("https://"+host+"/v8/finance/chart/"+ticker);
   u.searchParams.set("interval",interval);
   u.searchParams.set("range",range);
   u.searchParams.set("includePrePost",includeExtended?"true":"false");
   u.searchParams.set("events","div,splits");
   const res=await fetch(u,{headers:commonHeaders,signal:AbortSignal.timeout(5000)});
   if(!res.ok)throw new Error("yahoo_chart_http_"+res.status);
   const b=parseChart(await res.json(),ticker,interval);
   if(b)return {...b,host};
   last=new Error("yahoo_chart_invalid");
  }catch(e){last=e;}
 }
 throw new Error("yahoo_chart_unavailable"); // Do not leak upstream data.
}
export type YahooExtended={session:"PREMARKET"|"AFTER_HOURS";price:number;updatedAt:string;source:"yahoo";referenceOnly:true};
const nyTime=(seconds:number)=>{
 const fields=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",
  year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",
  minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(seconds*1000));
 const part=(type:string)=>fields.find(p=>p.type===type)?.value??"";
 return {date:part("year")+"-"+part("month")+"-"+part("day"),
  minute:Number(part("hour"))*60+Number(part("minute"))};
};
function periodAt(seconds:number):"PREMARKET"|"AFTER_HOURS"|"REGULAR"|"CLOSED"{
 if(!Number.isFinite(seconds)||seconds<=0)return "CLOSED";
 const {date,minute}=nyTime(seconds),length=nyseCashSessionMinutes(date);
 if(!length)return "CLOSED";
 const close=570+length;
 if(minute>=240&&minute<570)return "PREMARKET";
 if(minute>=570&&minute<close)return "REGULAR";
 if(minute>=close&&minute<=1200)return "AFTER_HOURS";
 return "CLOSED";
}
/** Prefer timestamped Yahoo pre/post metadata, then nonzero-volume 1m candles. */
export function yahooExtendedFromChart(data:{
 bars:YahooBar[];meta:any
},nowMs=Date.now(),allowZeroVolume=false):YahooExtended|null{
 const options:{time:number;price:number;session:"PREMARKET"|"AFTER_HOURS"}[]=[];
 for(const [session,key] of [["PREMARKET","preMarket"],["AFTER_HOURS","postMarket"]] as const){
  const time=num(data.meta?.[key+"Time"]),price=ym(data.meta?.[key+"Price"]);
  if(time!==null&&price!==null&&periodAt(time)===session)
   options.push({time,price,session});
 }
 // Yahoo may omit preMarketPrice/postMarketPrice from chart metadata. Zero
 // volume is common in pre/post bars; such candles require TWO agreeing hosts
 // before callers may display them as indicative reference prices.
 for(let i=data.bars.length-1;i>=0&&i>=data.bars.length-120;i--){
  const bar=data.bars[i],session=periodAt(bar.t);
  if((session==="PREMARKET"||session==="AFTER_HOURS")&&
     (bar.v>0||(allowZeroVolume&&data.meta?.hasPrePostMarketData===true)))
   options.push({time:bar.t,price:bar.c,session});
 }
 options.sort((a,b)=>b.time-a.time);
 const latest=options.find(x=>x.time*1000<=nowMs+30000 &&
  nowMs-x.time*1000<=4*86400000);
 return latest?{session:latest.session,price:latest.price,
   updatedAt:new Date(latest.time*1000).toISOString(),
   source:"yahoo",referenceOnly:true}:null;
}
function latestRegularBar(bars:YahooBar[]):YahooBar|null{
 for(let i=bars.length-1;i>=0;i--){
  const bar=bars[i],{minute,date}=nyTime(bar.t);
  const length=nyseCashSessionMinutes(date);
  if(length&&minute>=570&&minute<=570+length)return bar;
 }
 return null;
}
export async function yahooEquityQuote(ticker:string){
 if(!allowed(ticker))throw new Error("unsupported_yahoo_ticker");
 const u=await chart(ticker,"1m","5d",true);
 const lastRegular=latestRegularBar(u.bars);
 const metaTime=num(u.meta?.regularMarketTime),metaPrice=ym(u.meta?.regularMarketPrice);
 const metaRegular=metaTime!==null&&metaPrice!==null&&
   (periodAt(metaTime)==="REGULAR"||
    // Exact cash close time is no longer tagged REGULAR.
    (()=>{
     const c=nyTime(metaTime),n=nyseCashSessionMinutes(c.date);
     return n>0&&c.minute===570+n;
    })());
 const regular=metaRegular&&(!lastRegular||metaTime! >= lastRegular.t)?
   {time:metaTime!,price:metaPrice!}:
   lastRegular?{time:lastRegular.t,price:lastRegular.c}:null;
 if(!regular||Date.now()-regular.time*1000>4*86400000||
    regular.time*1000>Date.now()+60000)throw new Error("yahoo_regular_quote_stale");
 let extended=yahooExtendedFromChart(u);
 const tentative=yahooExtendedFromChart(u,Date.now(),true);
 if(tentative&&(!extended||Date.parse(tentative.updatedAt)>Date.parse(extended.updatedAt))){
   // Both public Yahoo chart hosts must report the same zero-volume price/time.
   // A lone zero-volume candle is not independently sufficient for a preview.
   try{
     const otherHost=endpoints.find(host=>host!==u.host);
     if(otherHost){
       const other=await chart(ticker,"1m","5d",true,otherHost);
       const confirmation=yahooExtendedFromChart(other,Date.now(),true);
       if(confirmation&&confirmation.session===tentative.session&&
          confirmation.updatedAt===tentative.updatedAt&&
          Math.abs(confirmation.price-tentative.price)<=0.011)
         extended=tentative;
     }
   }catch{}
 }
 return {ok:true,source:"yahoo",feed:"Yahoo equity chart · extended-hour backup",ticker,
   updatedAt:new Date(regular.time*1000).toISOString(),
   receivedAt:new Date().toISOString(),
   mark:regular.price,mid:null,bid:null,ask:null,last:regular.price,
   regular:{price:regular.price,updatedAt:new Date(regular.time*1000).toISOString()},
   extended,delayed:true,optionQuotesDelayedMinutes:15,referenceOnly:true};
}
export async function yahooEquityBars(ticker:string){
 if(!allowed(ticker))throw new Error("unsupported_yahoo_ticker");
 const [minute,daily]=await Promise.all([chart(ticker,"1m","5d"),chart(ticker,"1d","2y")]);
 return {symbol:ticker,streamerSymbol:ticker,minuteBars:minute.bars,
   dailyBars:daily.bars,source:"yahoo chart · fallback",fallback:true};
}
export type YahooOptionResult={
 status:"DELAYED"|"UNAVAILABLE";source:"yahoo";
 underlying:number|null;underlyingAt:string|null;optionSymbol:string;
 optionBid:number|null;optionAsk:number|null;optionMid:number|null;
 intrinsic:number|null;extrinsicMid:number|null;
 quoteAt:string|null;quoteAgeUnknown:true;assignmentSignal:"UNKNOWN";
 warning:string;
};
/** Only exact OCC option match; no other strikes, types or expiries are substituted. */
export function parseYahooCall(data:any,ticker:YahooSymbol,occ:string,
  strike:number,expiry:string,optionType:"CALL"|"PUT"="CALL"):{bid:number;ask:number;tradeAt:string|null}|null{
 const result=data?.optionChain?.result?.[0],chain=result?.options?.[0];
 if(String(result?.quote?.symbol||"").toUpperCase()!==ticker)return null;
 const options=optionType==="PUT"?chain?.puts:chain?.calls;
 if(!Array.isArray(options))return null;
 const expirySeconds=Math.floor(Date.parse(expiry+"T12:00:00Z")/1000);
 const found=options.filter((x:any)=>x?.contractSymbol===occ.replace(/\s+/g,"")&&
   (x?.contractSize==null||x.contractSize==="REGULAR")&&Math.abs(Number(x.strike)-strike)<0.001&&
   Number.isFinite(Number(x.expiration))&&
   Math.abs(Number(x.expiration)-expirySeconds)<=86400);
 if(found.length!==1)return null;
 const q=found[0],bid=num(q.bid),ask=num(q.ask);
 if(bid===null||ask===null||bid<0||ask<=0||bid>ask)return null;
 const lastTrade=Number(q.lastTradeDate),tradeAt=Number.isFinite(lastTrade)&&lastTrade>0?
   new Date(lastTrade*1000).toISOString():null;
 return {bid,ask,tradeAt};
}
const cookiesFrom=(response:Response):string=>{
 const raw=(response.headers as any).getSetCookie?.()??[response.headers.get("set-cookie")];
 return raw.filter(Boolean).map((x:string)=>x.split(";")[0].trim()).filter((x:string)=>/^[^=\s]+=\S+/.test(x)).join("; ");
};
async function yahooOptions(ticker:YahooSymbol,exp:string){
 const expiry=Math.floor(Date.parse(exp+"T00:00:00Z")/1000);
 const path="/v7/finance/options/"+ticker+"?date="+expiry;
 // Try public endpoint first, then session cookie+crumb if Yahoo requires it.
 for(const host of endpoints){
  try{
   const res=await fetch("https://"+host+path,{
    headers:commonHeaders,signal:AbortSignal.timeout(4500)});
   if(res.ok)return await res.json();
  }catch{}
 }
 try{
  const base=await fetch("https://fc.yahoo.com",{
   headers:commonHeaders,signal:AbortSignal.timeout(4000)});
  const cookie=cookiesFrom(base);
  if(!cookie)return null;
  const crumb=await fetch("https://query1.finance.yahoo.com/v1/test/getcrumb",{
   headers:{...commonHeaders,Cookie:cookie},signal:AbortSignal.timeout(4000)});
  if(!crumb.ok)return null;
  const value=(await crumb.text()).trim();
  if(value.length>90||!value||value.includes("<"))return null;
  const res=await fetch("https://query1.finance.yahoo.com"+path+"&crumb="+encodeURIComponent(value),{
   headers:{...commonHeaders,Cookie:cookie},signal:AbortSignal.timeout(4500)});
  if(res.ok)return await res.json();
 }catch{}
 return null;
}
export async function yahooCallValue(ticker:YahooSymbol,occ:string,strike:number,expiration:string,
  underlying:{price:number;at:string},optionType:"CALL"|"PUT"="CALL"):Promise<YahooOptionResult>{
 const empty:YahooOptionResult={status:"UNAVAILABLE",source:"yahoo",underlying:underlying.price,
  underlyingAt:underlying.at,optionSymbol:occ,optionBid:null,optionAsk:null,
  optionMid:null,intrinsic:null,extrinsicMid:null,quoteAt:null,quoteAgeUnknown:true,
  assignmentSignal:"UNKNOWN",
  warning:"Yahoo option bid/ask unavailable (API may restrict access)."};
 try{
  if(!allowed(ticker)||!Number.isFinite(strike)||strike<=0||
    Date.parse(underlying.at)>Date.now()+30000)return empty;
  const response=await yahooOptions(ticker,expiration);
  const found=parseYahooCall(response,ticker,occ,strike,expiration,optionType);
  if(!found)return empty;
  const t=Date.parse(underlying.at);
  // The Yahoo chain carries LAST TRADE time, not the bid/ask timestamp.
  // Require at least a recent last trade and underlying reference; never
  // promote this into a fresh option quote or a dividend-exercise signal.
  if(!found.tradeAt||Date.now()-Date.parse(found.tradeAt)>4*86400000||
     Date.now()-t>4*86400000)return empty;
  const intrinsic=Math.max(0,optionType==="PUT"?strike-underlying.price:underlying.price-strike);
  const mid=(found.bid+found.ask)/2;
  if(mid+0.02<intrinsic)return empty;
  return {...empty,status:"DELAYED",optionBid:found.bid,optionAsk:found.ask,
    optionMid:mid,intrinsic,extrinsicMid:Math.max(0,mid-intrinsic),
    quoteAt:found.tradeAt,
    warning:"Indicative Yahoo chain (OPRA options 15m delayed). Option bid/ask timestamp unknown; time value is an estimate, not an execution/assignment trigger."};
 }catch{return empty;}
}
