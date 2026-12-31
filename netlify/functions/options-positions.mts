import type { Config, Context } from "@netlify/functions";
import { createHash, createHmac, createSign, randomBytes, timingSafeEqual } from "node:crypto";
import { extractOpenPositions } from "./lib/options-ledger.mjs";
import { buildCampaigns } from "./lib/options-campaigns.mjs";
import { exactQuote,occOptionSymbol,valueCall } from "./lib/option-fundamentals.mjs";
import { SheetsReadError, sheetsBatchGetWithRetry } from "./lib/sheets-retry.mjs";
import { yahooEquityQuote, yahooCallValue } from "./lib/yahoo-fallback.mjs";

const SHEET_SCOPE="https://www.googleapis.com/auth/spreadsheets.readonly";
const COOKIE="__Host-wtc-positions";
const SESSION_SECONDS=8*60*60;
const headers={"Cache-Control":"private, no-store, max-age=0","Pragma":"no-cache","Vary":"Cookie"};
const env=(key:string)=>Netlify.env.get(key)||"";
const json=(obj:unknown,status=200,extra:Record<string,string>={})=>Response.json(obj,{status,headers:{...headers,...extra}});
const b64=(v:Buffer|string)=>Buffer.from(v).toString("base64url");
const sha=(s:string)=>createHash("sha256").update(s).digest();
function match(a:string,b:string) {
  const x=sha(a),y=sha(b);
  return timingSafeEqual(x,y);
}
function secret() {
  const pass=env("WTC_POSITIONS_ACCESS_PASSWORD");
  if(pass.length<16) throw new Error("Position access password is not configured (minimum 16 characters).");
  return pass;
}
function cookieValue(pass:string) {
  const body=b64(JSON.stringify({exp:Date.now()+SESSION_SECONDS*1000,nonce:b64(randomBytes(16))}));
  const sig=b64(createHmac("sha256",pass).update(body).digest());
  return body+"."+sig;
}
function hasSession(request:Request,pass:string) {
  const raw=request.headers.get("cookie")||"";
  const m=raw.match(new RegExp("(?:^|;\\s*)"+COOKIE+"=([^;]+)"));
  if(!m)return false;
  const parts=m[1].split(".");
  if(parts.length!==2)return false;
  const expected=b64(createHmac("sha256",pass).update(parts[0]).digest());
  if(parts[1].length!==expected.length||!timingSafeEqual(Buffer.from(parts[1]),Buffer.from(expected)))return false;
  try{const payload=JSON.parse(Buffer.from(parts[0],"base64url").toString("utf8"));return Number.isFinite(payload.exp)&&payload.exp>Date.now();}catch{return false;}
}
const sessionCookie=(v:string,maxAge:number)=>`${COOKIE}=${v}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
let cachedToken:{token:string,expiresAt:number}|null=null;
async function googleAccessToken(){
  if(cachedToken && cachedToken.expiresAt>Date.now()+120_000)return cachedToken.token;
  const email=env("WTC_GOOGLE_CLIENT_EMAIL");
  const key=env("WTC_GOOGLE_PRIVATE_KEY").replace(/\\n/g,"\n");
  if(!email||!key)throw new Error("Google Sheets service account is not configured.");
  const now=Math.floor(Date.now()/1000);
  const hdr=b64(JSON.stringify({alg:"RS256",typ:"JWT"}));
  const claims=b64(JSON.stringify({iss:email,scope:SHEET_SCOPE,aud:"https://oauth2.googleapis.com/token",iat:now,exp:now+3600}));
  const unsigned=hdr+"."+claims;
  const signed=b64(createSign("RSA-SHA256").update(unsigned).sign(key));
  const response=await fetch("https://oauth2.googleapis.com/token",{
    method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:unsigned+"."+signed}),
    signal:AbortSignal.timeout(10000)
  });
  if(!response.ok)throw new Error("Google service-account authentication failed ("+response.status+").");
  const result:any=await response.json();
  if(!result.access_token||!Number.isFinite(Number(result.expires_in)))throw new Error("Google did not return a valid access token.");
  cachedToken={token:result.access_token,expiresAt:Date.now()+Number(result.expires_in)*1000};
  return cachedToken.token;
}
// Read-only Tastytrade REST quote snapshot. No order permissions, trade routes,
// user-supplied OCC symbols, or browser-visible OAuth credentials.
const TASTY_BASE="https://api.tastyworks.com";
let tastyToken:{value:string;expiresAt:number}|null=null;
async function tastyAccessToken():Promise<string>{
 if(tastyToken && tastyToken.expiresAt>Date.now()+60000)return tastyToken.value;
 const clientSecret=env("TASTY_CLIENT_SECRET"),refreshToken=env("TASTY_REFRESH_TOKEN");
 if(!clientSecret||!refreshToken)throw new Error("not_configured");
 const response=await fetch(TASTY_BASE+"/oauth/token",{
  method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json","User-Agent":"wtc-options-fundamentals/1.0"},
  body:JSON.stringify({grant_type:"refresh_token",refresh_token:refreshToken,client_secret:clientSecret}),
  signal:AbortSignal.timeout(7000)
 });
 const body:any=await response.json().catch(()=>({}));
 if(!response.ok||typeof body.access_token!=="string")throw new Error("auth_unavailable");
 const expiry=Number(body.expires_in);
 tastyToken={value:body.access_token,expiresAt:Date.now()+
  Math.max(60,Math.min(Number.isFinite(expiry)&&expiry>0?expiry:900,900)-60)*1000};
 return tastyToken.value;
}
async function tastyGET(path:string,token:string){
 const response=await fetch(TASTY_BASE+path,{
  headers:{"Authorization":"Bearer "+token,"User-Agent":"wtc-options-fundamentals/1.0","Accept":"application/json"},
  signal:AbortSignal.timeout(8000)
 });
 if(!response.ok)throw new Error("tasty_http_"+response.status);
 return await response.json();
}
async function readFundamentals(positions:{SPY:any;QQQ:any},today:string){
 const records=(["SPY","QQQ"] as const).flatMap(ticker=>{
  const open=positions[ticker]?.openPositions||[];
  if(open.length!==1)return [];
  const p=open[0];
  try{
   const symbol=occOptionSymbol(ticker,p.expiration,p.strike,p.optionType);
   return [{ticker,symbol,p}];
  }catch{return [];}
 });
 const unavailable=(reason:string)=>{
  const status=(ticker:"SPY"|"QQQ")=>{
   const count=positions[ticker]?.openPositions?.length||0;
   return {status:count===0?"NO_CALL":count>1?"RECONCILE":"UNAVAILABLE",reason};
  };
  return {SPY:status("SPY"),QQQ:status("QQQ")};
 };
 const result:any=unavailable("No current exact-contract option quote.");
 if(!records.length)return result;
 try{
  const token=await tastyAccessToken();
  const quotesURL=new URL(TASTY_BASE+"/market-data/by-type");
  quotesURL.searchParams.set("equity",records.map(x=>x.ticker).join(","));
  quotesURL.searchParams.set("equity-option",records.map(x=>x.symbol).join(","));
  const metricsURL=new URL(TASTY_BASE+"/market-metrics");
  metricsURL.searchParams.set("symbols",records.map(x=>x.ticker).join(","));
  const [quotesResult,metricsResult]=await Promise.allSettled([
   tastyGET(quotesURL.pathname+quotesURL.search,token),
   tastyGET(metricsURL.pathname+metricsURL.search,token)
  ]);
  if(quotesResult.status==="fulfilled"){
   const items=quotesResult.value?.data?.items||[];
   const metricItems=metricsResult.status==="fulfilled"?metricsResult.value?.data?.items||[]:[];
   const now=Date.now();
   for(const x of records){
    const equity=exactQuote(items,x.ticker,"Equity");
    const option=exactQuote(items,x.symbol,"Equity Option");
    const metric=metricItems.find((m:any)=>m?.symbol===x.ticker)||null;
    result[x.ticker]=valueCall({
     ticker:x.ticker,call:{strike:x.p.strike,expiration:x.p.expiration,contracts:x.p.contracts,optionType:x.p.optionType},
     equityQuote:equity,optionQuote:option,metric,today,now
    });
   }
  }
 }catch{
  // The ledger is independent of broker OAuth. Continue with Yahoo.
 }
 // Keep a broker-returned timestamped last quote for reference display.
 // A stale quote is never eligible for live roll/exercise decisions.
 const missing=records.filter(x=>{
  const v=result[x.ticker];
  return v?.status!=="FRESH"&&!(v?.source==="tastytrade"&&v?.status==="STALE"&&
   v.optionBid!==null&&v.optionAsk!==null&&v.optionMid!==null&&
   Number.isFinite(Date.parse(String(v.quoteAt)))&&
   Date.now()-Date.parse(String(v.quoteAt))>=0&&
   Date.now()-Date.parse(String(v.quoteAt))<=4*86400000);
 });
 await Promise.all(missing.map(async x=>{
  try{
   const eq=await yahooEquityQuote(x.ticker);
   const value=await yahooCallValue(x.ticker,x.symbol,x.p.strike,x.p.expiration,
     {price:eq.mark,at:eq.updatedAt},x.p.optionType);
   result[x.ticker]=value.status==="DELAYED"?{
     ...value,ticker:x.ticker,strike:x.p.strike,expiration:x.p.expiration,optionType:x.p.optionType,
     optionQuoteConfirmed:false
   }:{
     status:"UNAVAILABLE",source:"yahoo",reason:value.warning,
     ticker:x.ticker,strike:x.p.strike,expiration:x.p.expiration,optionType:x.p.optionType,
     underlying:eq.mark,underlyingAt:eq.updatedAt,optionQuoteConfirmed:false
   };
  }catch{
   result[x.ticker]={status:"UNAVAILABLE",source:"yahoo",
    reason:"Yahoo option chain unavailable; no time value or executable buyback quote.",
    ticker:x.ticker,strike:x.p.strike,expiration:x.p.expiration,optionType:x.p.optionType,
    optionQuoteConfirmed:false};
  }
 }));
 return result;
}

function centralDate(){
  const parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/Chicago",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const value=(type:string)=>parts.find(p=>p.type===type)?.value||"";
  return value("year")+"-"+value("month")+"-"+value("day");
}
async function getSheetPositions(){
  const id=env("WTC_OPTIONS_SHEET_ID");
  if(!id)throw new Error("WTC Options spreadsheet ID is not configured.");
  const token=await googleAccessToken();
  const uri=new URL("https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(id)+"/values:batchGet");
  uri.searchParams.set("valueRenderOption","FORMATTED_VALUE");
  uri.searchParams.append("ranges","'Traditional IRA'!A1:T1000");
  uri.searchParams.append("ranges","'Audi Wheel'!A1:T1000");
  // Retry transient Google API 5xx/429 rather than misdiagnosing them as sharing problems.
  const result:any=await sheetsBatchGetWithRetry(uri.toString(),token);
  const ranges=result.valueRanges;
  if(!Array.isArray(ranges)||ranges.length!==2)throw new Error("Unexpected spreadsheet range response.");
  const today=centralDate();
  const spy=extractOpenPositions(ranges[0].values||[],"SPY","Traditional IRA",today);
  const qqq=extractOpenPositions(ranges[1].values||[],"QQQ","Audi Wheel",today);
  const spyCampaigns=buildCampaigns(ranges[0].values||[],"SPY","Traditional IRA");
  const qqqCampaigns=buildCampaigns(ranges[1].values||[],"QQQ","Audi Wheel");
  const fundamentals=await readFundamentals({SPY:spy,QQQ:qqq},today);
  return {readAt:new Date().toISOString(),todayChicago:today,positions:{SPY:spy,QQQ:qqq},fundamentals,campaigns:{SPY:spyCampaigns,QQQ:qqqCampaigns},
    disclaimer:"Ledger-only positions. This is not a real-time brokerage reconciliation. Confirm same-day trades, collateral, and available shares with your broker."};
}
export default async (request:Request,_context:Context)=>{
  if(!["GET","POST"].includes(request.method))return json({error:"Method not allowed"},405,{"Allow":"GET, POST"});
  let pass:string;
  try{pass=secret();}catch{return json({error:"Position access is not configured"},503);}
  if(request.method==="POST"){
    const origin=request.headers.get("origin");
    if(!origin||origin!==new URL(request.url).origin)return json({error:"Same-origin request required"},403);
    let input:any;
    try{input=await request.json();}catch{return json({error:"Invalid JSON body"},400);}
    if(input?.action==="logout")return json({authenticated:false},200,{"Set-Cookie":sessionCookie("",0)});
    if(input?.action!=="login"||typeof input.password!=="string")return json({error:"Invalid login request"},400);
    if(!match(input.password,pass))return json({error:"Incorrect password"},401);
    return json({authenticated:true},200,{"Set-Cookie":sessionCookie(cookieValue(pass),SESSION_SECONDS)});
  }
  if(!hasSession(request,pass))return json({error:"Login required",authenticated:false},401);
  try{return json({authenticated:true,...await getSheetPositions()});}
  catch(error:any){
    // Never put credentials, tokens, or complete Google API responses in the payload.
    const message=String(error?.message||"Unknown error");
    const safe=error instanceof SheetsReadError?error.message:
      /not configured|Unexpected spreadsheet|authentication failed/.test(message)?message:
      "Unable to read WTC Options right now.";
    return json({error:safe,authenticated:true,retryable:error instanceof SheetsReadError?error.retryable:false},503);
  }
};
export const config:Config={path:"/api/positions",rateLimit:{action:"rate_limit",aggregateBy:"ip",windowSize:60,windowLimit:30}};
