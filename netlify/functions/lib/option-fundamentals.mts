/**
 * WTC read-only equity covered-call fundamentals.
 * Exact option matching, coherent fresh quotes, and conservative exercise warnings.
 * Prices and time values are per share; no option trades are generated.
 */
export type Ticker = "SPY"|"QQQ";
export type OptionType="CALL"|"PUT";
export type Call = {strike:number;expiration:string;contracts:number;optionType?:OptionType};
type Quote = Record<string,unknown>;
type Metrics = Record<string,unknown>;
const numeric=(x:unknown):number|null=>{
 if(x===undefined||x===null||String(x).trim()==="")return null;
 const n=Number(x);return Number.isFinite(n)?n:null;
};
const iso=(x:unknown):number|null=>{
 const n=Date.parse(String(x??""));return Number.isFinite(n)?n:null;
};
export function occOptionSymbol(ticker:Ticker,expiration:string,strike:number,optionType:OptionType="CALL"):string{
 if(optionType!=="CALL"&&optionType!=="PUT")throw new Error("invalid_option_type");
 if(!["SPY","QQQ"].includes(ticker)||!/^20\d\d-(0[1-9]|1[0-2])-[0-3]\d$/.test(expiration))throw new Error("invalid_contract");
 const date=new Date(expiration+"T12:00:00Z");
 if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==expiration)throw new Error("invalid_expiration");
 const thousands=strike*1000;
 if(!Number.isFinite(thousands)||thousands<=0||!Number.isSafeInteger(Math.round(thousands))||
    Math.abs(thousands-Math.round(thousands))>1e-6||thousands>99999999)throw new Error("invalid_strike");
 return ticker.padEnd(6," ")+expiration.slice(2,4)+expiration.slice(5,7)+expiration.slice(8,10)+(optionType==="PUT"?"P":"C")+
  String(Math.round(thousands)).padStart(8,"0");
}
export const occCallSymbol=(ticker:Ticker,expiration:string,strike:number)=>occOptionSymbol(ticker,expiration,strike,"CALL");
const norm=(v:unknown)=>String(v??"").replace(/\s+/g,"").toUpperCase();
export function exactQuote(items:unknown[],symbol:string,type:string):Quote|null{
 if(!Array.isArray(items))return null;
 return items.find((q:any)=>q&&norm(q.symbol)===norm(symbol)&&
  (String(q.instrumentType??q["instrument-type"]??"").toLowerCase()===type.toLowerCase()||
   String(q.instrument?.instrumentType??"").toLowerCase()===type.toLowerCase())) as Quote||null;
}
const dateDays=(today:string,when:string)=>{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(today)||!/^\d{4}-\d{2}-\d{2}$/.test(when))return null;
 const a=new Date(today+"T12:00:00Z"),b=new Date(when+"T12:00:00Z");
 return Number.isFinite(+a)&&Number.isFinite(+b)?Math.round((+b-(+a))/86400000):null;
};
export type Valuation={
 status:"FRESH"|"QUOTE_UNAVAILABLE"|"STALE"|"INCOHERENT";
 ticker:Ticker;strike:number;expiration:string;optionType:OptionType;optionSymbol:string;source:"tastytrade";
 quoteAt:string|null;underlyingAt:string|null;
 underlying:number|null;optionBid:number|null;optionAsk:number|null;optionMid:number|null;
 intrinsic:number|null;extrinsicBid:number|null;extrinsicMid:number|null;extrinsicAsk:number|null;
 bidAskWidth:number|null;
 dividendNextDate:string|null;dividendAmount:number|null;dividendDays:number|null;
 dividendSource:"tastytrade-market-metrics"; dividendVerified:false;
 assignmentSignal:"DIVIDEND_REVIEW"|"LOW_TIME_VALUE"|"TIME_VALUE_BUFFER"|"UNKNOWN";
 rationale:string;
};
export function valueCall(args:{
 ticker:Ticker;call:Call; equityQuote:Quote|null;optionQuote:Quote|null;metric:Metrics|null;
 now?:number;today:string;
}):Valuation{
 const {ticker,call,equityQuote,optionQuote,metric,today}=args;
 const optionType=call.optionType??"CALL";
 const now=args.now??Date.now(),symbol=occOptionSymbol(ticker,call.expiration,call.strike,optionType);
 const qtime=iso(optionQuote?.updatedAt??optionQuote?.["updated-at"]);
 const etime=iso(equityQuote?.updatedAt??equityQuote?.["updated-at"]);
 const spot=numeric(equityQuote?.mark)??numeric(equityQuote?.mid)??numeric(equityQuote?.last);
 const bid=numeric(optionQuote?.bid),ask=numeric(optionQuote?.ask);
 const mid=numeric(optionQuote?.mid)??(bid!==null&&ask!==null?(bid+ask)/2:null);
 const nextDate=String(metric?.["dividend-next-date"]??"");
 const dividendNextDate=/^\d{4}-\d{2}-\d{2}$/.test(nextDate)?nextDate:null;
 const dividendRate=numeric(metric?.["dividend-rate-per-share"]);
 const dividendAmount=dividendRate!==null&&dividendRate>0?dividendRate:null;
 const dividendDays=dividendNextDate?dateDays(today,dividendNextDate):null;
 const common={
  ticker,strike:call.strike,expiration:call.expiration,optionType,optionSymbol:symbol,source:"tastytrade" as const,
  quoteAt:qtime!==null?new Date(qtime).toISOString():null,underlyingAt:etime!==null?new Date(etime).toISOString():null,
  underlying:spot,optionBid:bid,optionAsk:ask,optionMid:mid,
  dividendNextDate,dividendAmount,dividendDays,
  dividendSource:"tastytrade-market-metrics" as const,dividendVerified:false as const
 };
 const fallback=(status:Valuation["status"],rationale:string):Valuation=>({
   ...common,status,intrinsic:null,extrinsicBid:null,extrinsicMid:null,extrinsicAsk:null,
   bidAskWidth:null,assignmentSignal:"UNKNOWN",rationale
 });
 if(!optionQuote||!equityQuote||spot===null||bid===null||ask===null||mid===null)
  return fallback("QUOTE_UNAVAILABLE","Missing underlying or exact option bid/ask.");
 if(spot<=0||bid<0||ask<=0||bid>ask||mid<bid-0.001||mid>ask+0.001)
  return fallback("INCOHERENT","Option or stock quote invalid; do not estimate time value.");
 if(qtime===null||etime===null||qtime>now+30000||etime>now+30000||
   now-qtime>300000||now-etime>300000)return fallback("STALE","Option or underlying quote older than 5 minutes.");
 if(Math.abs(qtime-etime)>120000)return fallback("INCOHERENT","Option and stock prices are not time-aligned.");
 const intrinsic=Math.max(0,optionType==="PUT"?call.strike-spot:spot-call.strike),extrinsicBid=bid-intrinsic;
 const extrinsicAsk=ask-intrinsic,extrinsicMid=mid-intrinsic;
 // Negative time value indicates crossed/asynchronous quotes or an anomalous bid.
 if(extrinsicAsk<-0.02 || extrinsicMid<-0.02)
  return fallback("INCOHERENT","Time-value calculation inconsistent with option ask/mid.");
 const eBid=Math.max(0,extrinsicBid),eAsk=Math.max(0,extrinsicAsk),eMid=Math.max(0,extrinsicMid);
 const isITM=intrinsic>0;
 const upcomingDividend=optionType==="CALL"&&isITM&&dividendDays!==null&&dividendDays>=1&&dividendDays<=4&&
   dividendDays<=Math.max(0,dateDays(today,call.expiration)??0);
 let assignmentSignal:Valuation["assignmentSignal"]="UNKNOWN";
 let rationale="Ex-dividend information unavailable or no near-term fundamental trigger.";
 if(optionType==="PUT"){
   rationale=isITM?"ITM put; early assignment can occur. Verify broker exposure.":"Put is OTM/ATM at this quote; assignment remains possible.";
 }else if(upcomingDividend&&dividendAmount!==null){
   if(eBid<=dividendAmount+0.001){
     assignmentSignal="DIVIDEND_REVIEW";
     rationale="ITM call near reported ex-date; remaining bid-side time value is at/below reported distribution. Verify assignment and dividend schedule.";
   }else{
     assignmentSignal="TIME_VALUE_BUFFER";
     rationale="Bid-side time value currently exceeds indicated distribution; early exercise is less compelling, but not impossible.";
   }
 }else if(isITM&&eMid<=0.25&&dateDays(today,call.expiration)!==null&&
    (dateDays(today,call.expiration)??Infinity)<=5){
   assignmentSignal="LOW_TIME_VALUE";
   rationale="ITM call has little mid-price time value close to expiration; review assignment exposure.";
 }else if(isITM&&eMid>0.25){
   assignmentSignal="TIME_VALUE_BUFFER";
   rationale="Meaningful remaining mid-price time value; ITM percentage alone is not a reason to roll immediately.";
 }
 return {...common,status:"FRESH",intrinsic,extrinsicBid:eBid,extrinsicMid:eMid,
   extrinsicAsk:eAsk,bidAskWidth:ask-bid,assignmentSignal,rationale};
}
