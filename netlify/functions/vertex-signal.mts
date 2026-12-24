import type { Context, Config } from "@netlify/functions";
import { getEquityBars, type Bar } from "./lib/equity-data.mts";
import { getMarketContext } from "./lib/market-context.mts";
import { nyseCashSessionMinutes,nyseTodayRemainingFraction } from "./lib/nyse-sessions.mts";

function ema(xs:number[],n:number){if(!xs.length)return NaN;const k=2/(n+1);let e=xs[0];for(let i=1;i<xs.length;i++)e=xs[i]*k+e*(1-k);return e}
function rsi(xs:number[],n=14){if(xs.length<n+1)return NaN;let g=0,l=0;for(let i=xs.length-n;i<xs.length;i++){const d=xs[i]-xs[i-1];if(d>=0)g+=d;else l-=d}if(l===0)return 100;const rs=(g/n)/(l/n);return 100-100/(1+rs)}
function atr(bs:Bar[],n=14){if(bs.length<n+1)return NaN;const trs:number[]=[];for(let i=1;i<bs.length;i++)trs.push(Math.max(bs[i].h-bs[i].l,Math.abs(bs[i].h-bs[i-1].c),Math.abs(bs[i].l-bs[i-1].c)));return trs.slice(-n).reduce((a,b)=>a+b,0)/n}
function resample(bs:Bar[],mins:number){const step=mins*60,out:Bar[]=[];let cur:any=null;for(const b of bs){const k=Math.floor(b.t/step)*step;if(!cur||cur.t!==k){if(cur)out.push(cur);cur={t:k,o:b.o,h:b.h,l:b.l,c:b.c,v:b.v}}else{cur.h=Math.max(cur.h,b.h);cur.l=Math.min(cur.l,b.l);cur.c=b.c;cur.v+=b.v}}if(cur)out.push(cur);return out}
function pct(a:number,b:number){return b?((a/b)-1)*100:0}
function clamp(n:number,a=0,b=100){return Math.max(a,Math.min(b,n))}
function ctParts(ts:number){const p=new Intl.DateTimeFormat("en-US",{timeZone:"America/Chicago",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false}).formatToParts(new Date(ts*1000));const o:any={};p.forEach(x=>o[x.type]=x.value);return {date:`${o.year}-${o.month}-${o.day}`,hour:Number(o.hour),minute:Number(o.minute)}}
function regularSession(bs:Bar[]){
 if(!bs.length)return[];
 // Premarket/after-hours bars can be newer than the last cash-session bar.
 // Pick the latest date with a usable regular session; do not mistake premarket for the active session.
 const sessions=new Map<string,Bar[]>();
 for(const b of bs){
  const p=ctParts(b.t),m=p.hour*60+p.minute;
  if(m<510||m>=900)continue;
  const group=sessions.get(p.date)||[];
  group.push(b);sessions.set(p.date,group);
 }
 const dates=[...sessions.keys()].sort().reverse();
 const date=dates.find(d=>(sessions.get(d)?.length||0)>=20);
 return date?sessions.get(date)!:[];
}
function trendState(bs:Bar[]){const c=bs.map(b=>b.c),e9=ema(c,9),e21=ema(c,21),rr=rsi(c,14);return {state:e9>e21&&rr>=52?"BULLISH":e9<e21&&rr<=48?"BEARISH":"NEUTRAL",fast:e9,slow:e21,rsi:rr}}
function realizedVol(d:Bar[]){const x=d.slice(-21);if(x.length<3)return NaN;const rs=[];for(let i=1;i<x.length;i++)rs.push(Math.log(x[i].c/x[i-1].c));const mean=rs.reduce((a,b)=>a+b,0)/rs.length;const v=rs.reduce((a,b)=>a+(b-mean)**2,0)/(rs.length-1);return Math.sqrt(v)*Math.sqrt(252)*100}

export default async(req:Request,_ctx:Context)=>{
 try{
  const u=new URL(req.url),ticker=(u.searchParams.get("ticker")||"SPY").trim().toUpperCase(),requestedExpiry=u.searchParams.get("expiry");
  if(!/^[A-Z][A-Z0-9./-]{0,9}$/.test(ticker))return Response.json({ok:false,error:"invalid_ticker"},{status:400});
  const [d,context]=await Promise.all([getEquityBars(ticker),getMarketContext(ticker,requestedExpiry)]);
  const mins=d.minuteBars,daily=d.dailyBars;
  const session=regularSession(mins);if(session.length<20)throw new Error("Not enough regular-session history");
  const five=resample(session,5),fifteen=resample(session,15),thirty=resample(session,30);
  const last=session[session.length-1],prev=session[session.length-2],last5=five[five.length-1],prev5=five[five.length-2];
  const lo=Math.min(...session.map(b=>b.l)),hi=Math.max(...session.map(b=>b.h)),range=hi-lo,loc=range?((last.c-lo)/range)*100:50;
  const vtot=session.reduce((a,b)=>a+b.v,0),vwap=vtot?session.reduce((a,b)=>a+b.c*b.v,0)/vtot:last.c,vwapPct=pct(last.c,vwap);
  const rsi5=rsi(five.map(b=>b.c),14),mom5=prev5?pct(last5.c,prev5.c):0,mom1=prev?pct(last.c,prev.c):0;
  const t30=trendState(thirty),t15=trendState(fifteen),t5=trendState(five);
  const dc=daily.map(b=>b.c),dema20=ema(dc,20),dema50=ema(dc,50),dema200=ema(dc,200),drsi=rsi(dc,14),a=atr(daily,14),atrPct=last.c?100*a/last.c:NaN,rv=realizedVol(daily);
  const d20=daily.slice(-20),d52=daily.slice(-252),r20Lo=Math.min(...d20.map(b=>b.l)),r20Hi=Math.max(...d20.map(b=>b.h)),r52Lo=Math.min(...d52.map(b=>b.l)),r52Hi=Math.max(...d52.map(b=>b.h));
  const pos20=(last.c-r20Lo)/(r20Hi-r20Lo)*100,pos52=(last.c-r52Lo)/(r52Hi-r52Lo)*100;
  const trend=last.c>dema50&&dema50>dema200?"BULLISH":last.c<dema50&&dema50<dema200?"BEARISH":"MIXED";
  const move5=pct(last.c,daily[daily.length-6]?.c||last.c),move20=pct(last.c,daily[daily.length-21]?.c||last.c);
  const stretch=Math.max(.18,Math.min(.65,(Number.isFinite(atrPct)?atrPct:1)*.22)),formingStretch=Math.max(.06,stretch*.45);
  const highForming=(loc>=78&&vwapPct>=formingStretch)||loc>=90,lowForming=(loc<=22&&vwapPct<=-formingStretch)||loc<=10;
  const downsideTurn=highForming&&rsi5>=55&&mom5<=-.03&&mom1<=0&&t5.state!=="BULLISH";
  const upsideTurn=lowForming&&rsi5<=45&&mom5>=.03&&mom1>=0&&t5.state!=="BEARISH";

  // Expiration-sensitive directional context; Vertex turn and entry confirmation remain unchanged.
  const dte=context.weeklyExpiry.calendarDays,horizonMode=dte<=1?"INTRADAY":dte>=14?"EXTENDED":"WEEKLY";
  const trendWeight=horizonMode==="INTRADAY"?4:horizonMode==="EXTENDED"?13:10;
  const frameWeights=horizonMode==="INTRADAY"?[6,6,7]:horizonMode==="EXTENDED"?[2,2,2]:[4,4,4];
  let outlookScore=0;
  if(trend==="BULLISH")outlookScore+=trendWeight;else if(trend==="BEARISH")outlookScore-=trendWeight;
  for(const [i,x] of [t30,t15,t5].entries()){if(x.state==="BULLISH")outlookScore+=frameWeights[i];else if(x.state==="BEARISH")outlookScore-=frameWeights[i]}
  outlookScore+=horizonMode==="INTRADAY"?Math.max(-2,Math.min(2,move5)):clamp(move5*4,-6,6);
  const upProbability=Math.round(clamp(50+outlookScore*.46,20,80)),downProbability=100-upProbability;
  // Expiry-aware realized-vol proxy: remaining regular-session minutes count for same-day expiries.
   const horizonNow=ctParts(Date.now()/1000),clock=horizonNow.hour*60+horizonNow.minute;
   const todayFraction=context.weeklyExpiry.date>=horizonNow.date?
    nyseTodayRemainingFraction(horizonNow.date,clock):0;
   const sessions=context.weeklyExpiry.sessions+todayFraction;
   const rangePct=(Number.isFinite(rv)?rv:15)/Math.sqrt(252)*Math.sqrt(Math.max(0,sessions));
  const estimatedLow=last.c*(1-rangePct/100),estimatedHigh=last.c*(1+rangePct/100);
  const fridayBias=upProbability>=58?"BULLISH":upProbability<=42?"BEARISH":"MIXED";

  let cc=20,csp=20;const factors:any[]=[];
  function add(name:string,ccv:number,cspv:number,detail:string){cc+=ccv;csp+=cspv;factors.push({name,cc:ccv,csp:cspv,detail})}
  if(loc>=80)add("Session location",20,-8,`${loc.toFixed(0)}% of today's range`);else if(loc>=70)add("Session location",12,-4,`${loc.toFixed(0)}% of today's range`);else if(loc<=20)add("Session location",-8,20,`${loc.toFixed(0)}% of today's range`);else if(loc<=30)add("Session location",-4,12,`${loc.toFixed(0)}% of today's range`);
  if(rsi5>=70)add("Intraday RSI",15,-6,`5-minute RSI ${rsi5.toFixed(0)}`);else if(rsi5>=60)add("Intraday RSI",8,-3,`5-minute RSI ${rsi5.toFixed(0)}`);else if(rsi5>=55)add("Intraday RSI",4,-2,`5-minute RSI ${rsi5.toFixed(0)}`);else if(rsi5<=30)add("Intraday RSI",-6,15,`5-minute RSI ${rsi5.toFixed(0)}`);else if(rsi5<=40)add("Intraday RSI",-3,8,`5-minute RSI ${rsi5.toFixed(0)}`);else if(rsi5<=45)add("Intraday RSI",-2,4,`5-minute RSI ${rsi5.toFixed(0)}`);

  const highEvents=context.eventsBeforeExpiry.filter((e:any)=>e.impact==="high"),medEvents=context.eventsBeforeExpiry.filter((e:any)=>e.impact==="medium");
  const eventPenalty=highEvents.length?-12:medEvents.length?-5:0;
  add("Event risk",eventPenalty,eventPenalty,highEvents.length?`${highEvents.length} high-impact event${highEvents.length>1?"s":""} before expiry`:medEvents.length?`${medEvents.length} medium-impact event${medEvents.length>1?"s":""} before expiry`:"No major scheduled catalyst before expiry");

  if(trend==="BULLISH")add("Trend quality",4,6,"bullish daily structure");else if(trend==="BEARISH")add("Trend quality",6,4,"bearish daily structure");
  const polyPts=Number(context.polymarket?.points)||0;
  add("Prediction markets",polyPts,-polyPts,context.polymarket?.available?`${context.polymarket.tilt.toLowerCase()} capped overlay`:"No usable index prediction market");

  if(vwapPct>=stretch)add("VWAP stretch",10,-5,`+${vwapPct.toFixed(2)}% from VWAP`);else if(vwapPct>=.08)add("VWAP stretch",6,-3,`+${vwapPct.toFixed(2)}% from VWAP`);else if(vwapPct<=-stretch)add("VWAP stretch",-5,10,`${vwapPct.toFixed(2)}% from VWAP`);else if(vwapPct<=-.08)add("VWAP stretch",-3,6,`${vwapPct.toFixed(2)}% from VWAP`);
  if(pos20>=80)add("Daily extension",5,-2,`RSI ${drsi.toFixed(0)} · ${pos20.toFixed(0)}% of 20-day range`);else if(pos20<=20)add("Daily extension",-2,5,`RSI ${drsi.toFixed(0)} · ${pos20.toFixed(0)}% of 20-day range`);
  if(Number.isFinite(rv)&&rv<15)add("Volatility backdrop",-2,-2,`${rv.toFixed(0)}% 20-day realized volatility`);else if(Number.isFinite(rv)&&rv>=20&&rv<=55)add("Volatility backdrop",4,4,`${rv.toFixed(0)}% 20-day realized volatility`);
  const todayMove=pct(last.c,daily[daily.length-2]?.c||last.c);if(todayMove>=.3)add("Current move",4,-2,`+${todayMove.toFixed(2)}% today`);else if(todayMove<=-.3)add("Current move",-2,4,`${todayMove.toFixed(2)}% today`);
  if(highForming){if(mom5<=.03)add("Momentum deceleration",6,0,`5m momentum ${mom5.toFixed(2)}%`);else if(mom5>.12)add("Momentum still expanding",-4,0,`5m momentum +${mom5.toFixed(2)}%`);if(t5.state==="BULLISH")add("Upper trend pressure",4,0,"5m trend still bullish")}
  if(lowForming){if(mom5>=-.03)add("Momentum deceleration",0,6,`5m momentum ${mom5.toFixed(2)}%`);else if(mom5<-.12)add("Momentum still expanding",0,-4,`5m momentum ${mom5.toFixed(2)}%`);if(t5.state==="BEARISH")add("Lower trend pressure",0,4,"5m trend still bearish")}
  if(downsideTurn)add("Vertex turn",25,0,"Upper-range rollover confirmed");else if(upsideTurn)add("Vertex turn",0,25,"Lower-range rebound confirmed");else add("Vertex turn",0,0,"No intraday turn is confirmed");
  cc=clamp(Math.round(cc),15,100);csp=clamp(Math.round(csp),15,100);

  let decision="WAIT — NO EDGE",reason="The underlying is not at a sufficiently stretched and reversing intraday extreme.",formation="NONE";
  if(highForming&&!downsideTurn&&cc>=50){decision="WAIT — UPSIDE VERTEX FORMING";reason="Covered-call setup is forming, but the upper-range rollover is not confirmed yet.";formation="UPSIDE"}
  if(lowForming&&!upsideTurn&&csp>=50){decision="WAIT — DOWNSIDE VERTEX FORMING";reason="Cash-secured-put setup is forming, but the lower-range rebound is not confirmed yet.";formation="DOWNSIDE"}
  if(downsideTurn&&cc>=60){decision="CC VERTEX";reason="Upside intraday extreme is stretched and a downside momentum turn is confirmed.";formation="CONFIRMED_CC"}
  if(upsideTurn&&csp>=60){decision="CSP VERTEX";reason="Downside intraday extreme is stretched and an upside momentum turn is confirmed.";formation="CONFIRMED_CSP"}

  const now=ctParts(Date.now()/1000),m=now.hour*60+now.minute;
  const minutes=nyseCashSessionMinutes(now.date);
  const open=minutes>0&&m>=510&&m<510+minutes;
  const sessionDate=ctParts(last.t).date;
  const stale=Date.now()/1000-last.t>180;
  if(!open){
   decision="WAIT — MARKET CLOSED";reason="Regular U.S. cash session is closed. Last completed session: "+sessionDate+".";formation="NONE";
  }else if(sessionDate!==now.date||session.length<20){
   decision="WAIT — SESSION WARMUP";reason="Waiting for at least 20 current-session one-minute bars. Prior session data cannot trigger a trade.";formation="NONE";
  }else if(stale){
   decision="WAIT — STALE DATA";reason="Latest one-minute bar is more than 3 minutes old. No fresh Vertex trade signal.";formation="NONE";
  }
  // Yahoo 1m history is useful context but not a verified low-latency execution
  // feed. Preserve all analytics, but never certify a new CC/CSP entry from it.
  if(d.fallback && open){
   decision="WAIT — YAHOO BACKUP";
   reason="Yahoo fallback: price/trend monitoring only. Intraday bars may lag; no new Vertex entry confirmation without Tastytrade.";
   formation="NONE";
  }
  const bias=clamp(cc-csp,-100,100);

  return Response.json({ok:true,ticker,decision,reason,formation,readiness:{cc,csp,bias},turns:{upside:upsideTurn,downside:downsideTurn},
    intraday:{price:last.c,sessionDate,lastBarAt:new Date(last.t*1000).toISOString(),sessionLow:lo,sessionHigh:hi,sessionLocation:loc,vwap,vwapPct,rsi5,momentum5:mom5,momentum1:mom1,stretchThresholdPct:stretch,formingStretchPct:formingStretch},
    timeframes:{m30:t30,m15:t15,m5:t5},
    daily:{atrPct,trend,rsi:drsi,move5,move20,range20:pos20,range52:pos52,realizedVol:rv,ema20:dema20,ema50:dema50,ema200:dema200},
    weeklyExpiry:{...context.weeklyExpiry,remainingSessions:sessions},availableExpiries:context.availableExpiries,today:context.today,
    outlook:{fridayBias,upProbability,downProbability,estimatedLow,estimatedHigh,rangePct,sessions,score:outlookScore,horizonMode},
    eventRisk:{events:context.events,eventsBeforeExpiry:context.eventsBeforeExpiry,coverageEnd:context.horizon,displayHorizon:context.displayHorizon},
    polymarket:context.polymarket,
    factors,source:d.source,delayedFallback:Boolean(d.fallback),updatedAt:new Date().toISOString()
  },{headers:{"Cache-Control":"no-store"}});
 }catch(e:any){
  const raw=String(e?.message||"");
  const code=raw==="TASTY_RECONNECT_REQUIRED"?"TASTY_RECONNECT_REQUIRED":
    raw==="TASTY_CONFIG_MISSING"?"TASTY_CONFIG_MISSING":"TASTY_FEED_UNAVAILABLE";
  const error=code==="TASTY_RECONNECT_REQUIRED"?
    "Tastytrade OAuth grant rejected. Renew the grant and update Netlify production credentials.":
    code==="TASTY_CONFIG_MISSING"?"Tastytrade API credentials are missing from Netlify.":
    "Tastytrade market-data feed unavailable. Check broker status and retry.";
  return Response.json({ok:false,code,error},{status:503,headers:{"Cache-Control":"no-store"}});
 }
}
export const config:Config={path:"/api/vertex-signal"};