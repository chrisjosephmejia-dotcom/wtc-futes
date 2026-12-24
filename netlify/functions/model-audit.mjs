// Historical factor validation for public read-only Strategy Signals.
// Never issues orders, never exposes secrets or full vendor time-series to browsers.
// This is a provisional diagnostic, NOT a confirmed signal source.
import { ema, kingWeekly, hybrid, centurionDaily } from "../../lib/engine.mjs";
import { mergeVerifiedClose, mergeConcordantOneDayClose } from "../../lib/strict-close-overlay.mjs";
import { lastCompletedNYSESession, previousNYSESession } from "../../lib/nyse-session-calendar.mjs";

const symbols=["QQQ","HYG","LQD","QQEW","XLU","SPY","^VIX","^VIX3M"];
const codeOf=s=>s.replace("^","");
const respond=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
const round=(n,p=4)=>Number(n?.toFixed(p));
const epoch=Date.parse("2020-01-01T00:00:00Z")/1000;
const utcDate=s=>new Date(s*1000).toISOString().slice(0,10);

async function chart(symbol,completedThrough){
 const url="https://query1.finance.yahoo.com/v8/finance/chart/"+encodeURIComponent(symbol)+"?period1="+epoch+"&period2="+(Math.floor(Date.now()/1000)+86400)+"&interval=1d&events=div%2Csplits";
 let r,lastError,candidate,recoveryMethod="long_chart";
 for(const host of ["query1.finance.yahoo.com","query2.finance.yahoo.com"]){
  try {
   r=await fetch(url.replace("query1.finance.yahoo.com",host),{headers:{"user-agent":"Mozilla/5.0 StrategySignals/1.0","accept":"application/json"},signal:AbortSignal.timeout(3500)});
   if(r.ok){
    const payload=await r.json();
    const d=payload?.chart?.result?.[0];
    const dates=d?.timestamp??[],raw=d?.indicators?.quote?.[0]?.close??[],adj=d?.indicators?.adjclose?.[0]?.adjclose??[];
    const latest=dates.reduce((max,t,i)=>{const day=utcDate(t);return day<=completedThrough&&Number.isFinite(raw[i])&&raw[i]>0&&Number.isFinite(adj[i])&&adj[i]>0&&day>max?day:max},"");
    if(latest&&(!candidate||latest>candidate.latest))candidate={payload,latest};
    if(latest===completedThrough)break;
    lastError=Error("stale_or_incomplete_"+latest);r=null;continue;
   }
   lastError=Error("http_"+r.status);r=null;
  } catch(e){lastError=e;r=null;}
 }
 if(!candidate)throw lastError??Error("source_unavailable");
 // Fetch a short, separately keyed history window when the long chart lags.
 // Merge only provider-supplied raw AND adjusted observations, never synthesize prices.
 if(candidate.latest<completedThrough){
  const shortStart=Math.floor(Date.parse(completedThrough+"T00:00:00Z")/1000)-10*86400;
  for(const host of ["query2.finance.yahoo.com","query1.finance.yahoo.com"]){
   try{
    const shortUrl="https://"+host+"/v8/finance/chart/"+encodeURIComponent(symbol)+"?period1="+shortStart+"&period2="+(Math.floor(Date.now()/1000)+86400)+"&interval=1d&events=div%2Csplits&includePrePost=false";
    const res=await fetch(shortUrl,{headers:{"user-agent":"Mozilla/5.0 StrategySignals/1.0","accept":"application/json","cache-control":"no-cache"},signal:AbortSignal.timeout(2500)});
    if(!res.ok)continue;
    const short=(await res.json())?.chart?.result?.[0],long=candidate.payload.chart.result[0];
    const ok=mergeVerifiedClose(candidate.payload.chart.result[0],short,completedThrough);
    if(ok){candidate.latest=completedThrough;recoveryMethod="short_overlap";break;}
   }catch{}
  }
 }
 // Yahoo's long-period and period1/period2 chart endpoints sometimes lag
 // behind a freshly completed close. Try the independently keyed 1-month
 // range endpoint, keeping the exact SAME overlap and adjustment checks.
 if(candidate.latest<completedThrough){
  for(const host of ["query2.finance.yahoo.com","query1.finance.yahoo.com"]){
   try {
    const u="https://"+host+"/v8/finance/chart/"+encodeURIComponent(symbol)+
      "?range=1mo&interval=1d&events=div%2Csplits&includePrePost=false";
    const res=await fetch(u,{headers:{"user-agent":"Mozilla/5.0 StrategySignals/1.0","accept":"application/json","cache-control":"no-cache"},
      signal:AbortSignal.timeout(2700)});
    if(!res.ok)continue;
    const short=(await res.json())?.chart?.result?.[0];
    if(mergeVerifiedClose(candidate.payload.chart.result[0],short,completedThrough)){
      candidate.latest=completedThrough;recoveryMethod="monthly_overlap";break;
    }
   }catch{}
  }
 }
 // Yahoo 2d/5d/1mo sometimes include the correct date with NULL raw/adjusted
 // ETF closes, while range=1d returns both. Require agreement across both
 // Yahoo hosts, exact symbol/date and last valid LONG close immediately prior.
 if(candidate.latest<completedThrough && candidate.latest===previousNYSESession(completedThrough)){
  const oneDay=async host=>{
   const u="https://"+host+"/v8/finance/chart/"+encodeURIComponent(symbol)+
     "?range=1d&interval=1d&events=div%2Csplits&includePrePost=false";
   const res=await fetch(u,{headers:{"user-agent":"Mozilla/5.0 StrategySignals/1.0","accept":"application/json","cache-control":"no-cache"},
     signal:AbortSignal.timeout(3000)});
   if(!res.ok)throw Error("short_daily_http_"+res.status);
   return (await res.json())?.chart?.result?.[0]??null;
  };
  try{
   const [one,two]=await Promise.all([
     oneDay("query1.finance.yahoo.com"),oneDay("query2.finance.yahoo.com")
   ]);
   if(mergeConcordantOneDayClose(candidate.payload.chart.result[0],one,two,
      {symbol,needed:completedThrough,previous:candidate.latest})){
     candidate.latest=completedThrough;recoveryMethod="verified_single_day_two_hosts";
   }
  }catch{}
 }
 const data=candidate.payload?.chart?.result?.[0];
 if(!Array.isArray(data?.timestamp)||!Array.isArray(data?.indicators?.quote?.[0]?.close))throw Error("invalid_data");
 const raw=data.indicators.quote[0].close,adjusted=data.indicators.adjclose?.[0]?.adjclose;
 // A provider may publish today's partial index candle ahead of completed ETF
 // sessions. Exclude all candles newer than the last *completed* US session.
 const m=new Map();let invalid=0,excludedOpenSession=0;
 for(let i=0;i<data.timestamp.length;i++){
  const date=utcDate(data.timestamp[i]),price=raw[i],adj=adjusted?.[i];
  if(date>completedThrough){excludedOpenSession++;continue}
  if(!Number.isFinite(price)||price<=0||!Number.isFinite(adj)||adj<=0){invalid++;continue}
  m.set(date,{raw:price,adj});
 }
 const dates=[...m.keys()].sort();
 const last=dates.at(-1),first=dates[0];
 return {symbol,count:dates.length,missingOrBad:invalid,excludedOpenSession,start:first,end:last,lastRaw:m.get(last)?.raw,lastAdj:m.get(last)?.adj,
  splitEvents:Object.keys(data.events?.splits??{}).length,recoveryMethod,series:m};
}
function weeklyCloses(qqq){
 const weeks=new Map();
 for(const [date,p] of qqq.series){
  if(date<"2026-08-07")continue;
  const d=new Date(date+"T00:00:00Z");
  d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
  const monday=d.toISOString().slice(0,10);
  const last=weeks.get(monday);
  if(!last||last.date<date)weeks.set(monday,{date,close:p.raw});
 }
 return [...weeks.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
function rollingEma(arr,p){
 let x=null;const a=2/(p+1),out=[];
 for(let i=0;i<arr.length;i++){
  if(i<p-1){out.push(null);continue}
  if(i===p-1)x=arr.slice(0,p).reduce((a,b)=>a+b,0)/p;
  else x+=a*(arr[i]-x);
  out.push(x);
 }
 return out;
}
function diagnostics(series,lastCompleted){
 const q=series.QQQ;
 if(!q||q.count<1400||q.start>"2020-01-15"||q.end<lastCompleted)throw Error("incomplete_qqq_history");
 const closeDates=[...q.series.keys()].sort().filter(d=>d<=lastCompleted);
 const adj=s=>closeDates.map(d=>series[s]?.series.get(d)?.adj??null);
 const gaps={};
 for(const s of symbols){
  const sym=series[s];if(!sym){gaps[s]="missing_source";continue}
  const last120=closeDates.slice(-120),missed=last120.filter(d=>!sym.series.has(d)).length;
  gaps[s]={count:sym.count,start:sym.start,end:sym.end,last120Missing:missed,invalid:sym.missingOrBad,excludedOpenSession:sym.excludedOpenSession,recoveryMethod:sym.recoveryMethod};
 }
 const week=weeklyCloses(q).filter(x=>{
   const end=new Date(x.date+"T00:00:00Z");
   end.setUTCDate(end.getUTCDate()+(5+7-end.getUTCDay())%7);
   return end.toISOString().slice(0,10)<=lastCompleted;
  });
 const king=kingWeekly(week,{mode:"BULLISH",bullHigh:723.03,startDate:"2026-08-07"});
 const raw=closeDates.map(d=>q.series.get(d).raw);
 const h=hybrid(raw,king.mode);
 const hybridReport={
  status:h.verified&&gaps.QQQ.last120Missing===0?"candidate_complete":"unverified",
  asOf:closeDates.at(-1),qqqClose:round(raw.at(-1),2),
  ema80:h.ema80,ema270:h.ema270,emaRegime:h.emaRegime,
  kingRegime:king.mode,kingCurrentBullHigh:round(king.bullHigh,2),kingCurrentBearLow:round(king.bearLow??0,2),
  kingWeeklyObservations:week.length,kingLastCompletedWeek:week.at(-1)?.date??null,
  kingAnchorYahooClose:round(q.series.get("2026-08-07")?.raw??0,2),
  kingAnchorMatched:Math.abs((q.series.get("2026-08-07")?.raw??0)-723.03)<0.2,
  closeCrosscheck20261016:Math.abs((q.series.get("2026-10-16")?.raw??0)-709.86)<0.2,
  lastFourWeeklyCloses:week.slice(-4).map(x=>({date:x.date,close:round(x.close,2)})),
  kingSwitches:king.switches,provisionalTarget:h.target
 };
 let centurionReport={status:"unverified",reason:"missing_factors"};
 const factorsReady=symbols.every(s=>series[s]?.count>=1300&&gaps[s]?.last120Missing===0&&series[s].end>=lastCompleted);
 if(factorsReady){
  const qadj=adj("QQQ");
  const hyg=adj("HYG"),lqd=adj("LQD"),qqew=adj("QQEW"),xlu=adj("XLU"),spy=adj("SPY"),vix=adj("^VIX"),vix3m=adj("^VIX3M");
  const ratio=(a,b)=>a.map((x,i)=>x===null||b[i]===null?null:x/b[i]);
  const credit=ratio(hyg,lqd),breadth=ratio(qqew,qadj),utilities=ratio(xlu,spy);
  const breadthEma=rollingEma(breadth,100),trendEma=rollingEma(qadj,150),utilsEma=rollingEma(utilities,50);
  const daily=[];let skipped=0;
  for(let i=150;i<closeDates.length;i++){
   const arr=[credit[i],credit[i-20],breadth[i],breadthEma[i],qadj[i],trendEma[i],utilities[i],utilsEma[i],vix[i],vix3m[i]];
   if(arr.some(x=>!Number.isFinite(x))){skipped++;continue}
   daily.push({date:closeDates[i],
    credit:credit[i]/credit[i-20]-1>0,
    volatility:vix[i]<vix3m[i],
    breadth:breadth[i]>breadthEma[i],
    trend:qadj[i]>trendEma[i],
    utilities:utilities[i]<utilsEma[i]
   });
  }
  const replay=centurionDaily(daily);
  const latest=replay.at(-1),factor=daily.at(-1),prior=replay.at(-2);
  const li=closeDates.length-1;
  const factorMeasurements={
    credit:{ratio:round(credit[li],6),ratio20SessionsAgo:round(credit[li-20],6),
      changePct:round(100*(credit[li]/credit[li-20]-1),3),pass:factor?.credit??false},
    volatility:{vix:round(vix[li],2),vix3m:round(vix3m[li],2),pass:factor?.volatility??false},
    breadth:{ratio:round(breadth[li],6),ema100:round(breadthEma[li],6),pass:factor?.breadth??false},
    trend:{adjustedQQQ:round(qadj[li],2),ema150:round(trendEma[li],2),pass:factor?.trend??false},
    utilities:{ratio:round(utilities[li],6),ema50:round(utilsEma[li],6),pass:factor?.utilities??false}
  };
  const entryEvents=replay.filter((r,i)=>i>0&&r.mode==="ON"&&replay[i-1].mode==="OFF");
  const exitEvents=replay.filter((r,i)=>i>0&&r.mode==="OFF"&&replay[i-1].mode==="ON");
  const sepIndex=replay.findIndex(r=>r.date==="2026-09-01"),sep=replay[sepIndex]??null,sepFactors=daily[sepIndex]??null;
  const previousEntry=entryEvents.filter(e=>e.date<=latest.date).at(-1)?.date??null;
  // Independent previously recorded checkpoint results, not optimized thresholds:
  // 2026-09-02 monitoring: 5/5 passing, smoothed ~99.999%, Risk-On.
  // 2026-10-16 official monitoring: credit/breadth/utilities fail;
  // volatility/trend pass, raw 33.33%, smoothed 60.00%, Risk-On.
  // The manual's older Sep-01 "81.5%" note contradicts the Sep-02
  // verified full-history reading and the observed preceding all-pass streak.
  // Preserve it as a documentation discrepancy, never retune frozen rules.
  const byDate=new Map(replay.map((row,i)=>[row.date,{row,factor:daily[i]}]));
  const sep2=byDate.get("2026-09-02"),oct16=byDate.get("2026-10-16");
  const checks={
    apr17EffectiveEntry:entryEvents.some(e=>e.date==="2026-04-16"),
    sep2AllFivePass:!!sep2&&["credit","volatility","breadth","trend","utilities"].every(k=>sep2.factor[k]===true),
    sep2SmoothedNear100:!!sep2&&Math.abs(sep2.row.smoothedScore-.99999)<.003&&sep2.row.mode==="ON",
    oct16FactorParity:!!oct16&&oct16.factor.credit===false&&oct16.factor.volatility===true&&
      oct16.factor.breadth===false&&oct16.factor.trend===true&&oct16.factor.utilities===false,
    oct16ScoreParity:!!oct16&&Math.abs(oct16.row.rawScore-1/3)<.00001&&
      Math.abs(oct16.row.smoothedScore-.60)<.005&&oct16.row.mode==="ON",
    noSkippedReplaySessions:skipped===0
  };
  const independentCheckpointPassed=Object.values(checks).every(Boolean);

  const sampleDates=new Set(["2026-08-14","2026-08-17","2026-08-20","2026-08-21","2026-08-24","2026-08-25","2026-08-26","2026-08-27","2026-08-28","2026-08-31","2026-09-01","2026-09-02","2026-09-03","2026-09-04"]);
  const checkpointTrace=replay.filter(x=>sampleDates.has(x.date)).map(x=>({date:x.date,rawScore:x.rawScore,smoothedScore:x.smoothedScore,mode:x.mode,
   factors:daily.find(d=>d.date===x.date)}));
  centurionReport={
   status:skipped===0?"candidate_complete":"gaps_during_replay",
   asOf:latest?.date??null, observedSessions:daily.length,skippedSessions:skipped,
   factors:factor,rawScore:latest?.rawScore,smoothedScore:latest?.smoothedScore,
   factorMeasurements,
   modeChangedLatestSession:prior?.mode!==latest?.mode,
   emergencyExitTriggeredLatest:latest?.emergency??false,
   holdSessionsLatest:latest?.held??null,
   cooldownSessionsLatest:latest?.cooldown??null,
   provisionalRegime:latest?.mode,provisionalTarget:latest?.target,lastRiskOnEntry:previousEntry,
   lastRiskOffExit:exitEvents.at(-1)?.date??null,
   checkpointTrace,
   independentCheckpointPassed,
   independentChecks:checks,
   independentReference:{
     sep2:{source:"Prior completed-session Centurion monitoring",date:"2026-09-02",
       expected:{allFivePass:true,smoothedScoreApprox:.99999,mode:"ON"},
       reconstructed:sep2?{rawScore:sep2.row.rawScore,smoothedScore:sep2.row.smoothedScore,mode:sep2.row.mode}:null},
     oct16:{source:"Official Friday Centurion monitoring",date:"2026-10-16",
       expected:{rawScore:1/3,smoothedScoreApprox:.60,mode:"ON",
       credit:false,volatility:true,breadth:false,trend:true,utilities:false},
       reconstructed:oct16?{rawScore:oct16.row.rawScore,smoothedScore:oct16.row.smoothedScore,mode:oct16.row.mode,
         factors:oct16.factor}:null},
     inconsistentManualNote:{
       date:"2026-09-01",statedSmoothed:.815,reason:"Contradicts independent Sep-02 near-100 reading and extended all-pass streak",
       rulesUnchanged:true}
   },
   manualScoreDifferenceSep1:sep?round(sep.smoothedScore-0.815,4):null,
   manualSep1ParityPassed:!!sep&&sep.rawScore===1&&Math.abs(sep.smoothedScore-0.815)<.02&&sep.mode==="ON",
   sep1ManualCheck:sep?{date:sep.date,rawScore:sep.rawScore,smoothedScore:sep.smoothedScore,mode:sep.mode,factors:sepFactors,manualExpected:{riskOnSince:"2026-04-17",allFiveChecksPass:true,rawScore:1,smoothedScoreApprox:0.815}}:null,
   caution:"The manual's Sept-01 81.5% checkpoint is inconsistent with independently verified Sept-02 and Oct-16 checks; rules remain frozen and site uses independently corroborated checkpoints."
  };
 }
 return {asOf:closeDates.at(-1),lastCompletedSession:lastCompleted,readyForLiveSignals:false,
  observationCount:closeDates.length,sources:gaps,
  hybrid:hybridReport,centurion:centurionReport,
  note:"Research diagnostic only; candidate values are not verified published recommendations."};
}
export default async function handler(req){
 if(req.method!=="GET")return respond({status:"method_not_allowed"},405);
 const lastSession=lastCompletedNYSESession();
 const fetched=await Promise.all(symbols.map(async symbol=>{
  try{return {symbol,value:await chart(symbol,lastSession)}}catch(e){return {symbol,error:String(e?.message??"request_failed").slice(0,60)}}
 }));
 const errors=fetched.filter(x=>x.error);
 const summaries=Object.fromEntries(fetched.filter(x=>x.value).map(x=>[x.symbol,x.value]));
 if(!summaries.QQQ)return respond({status:"source_fetch_incomplete",lastCompletedSession:lastSession,
  errors,received:Object.fromEntries(Object.entries(summaries).map(([k,s])=>[k,{count:s.count,start:s.start,end:s.end,excludedOpenSession:s.excludedOpenSession}]))});
 try {
  const available=summaries.QQQ.end<lastSession?summaries.QQQ.end:lastSession;
  const report=diagnostics(summaries,available);
  return respond({status:"research_ready",sourceErrors:errors,...report,lastCompletedSession:lastSession,evaluatedSession:available,dataDelayed:available!==lastSession});
 }
 catch(e){return respond({status:"source_validation_failed",lastCompletedSession:lastSession,reason:e?.message??"diagnostics_failed",
   sourceSummaries:Object.fromEntries(Object.entries(summaries).map(([k,s])=>[k,{count:s.count,start:s.start,end:s.end,excludedOpenSession:s.excludedOpenSession}]))})}
}
export const config={path:["/api/model-audit","/.netlify/functions/model-audit"],
 rateLimit:{action:"rate_limit",aggregateBy:["ip","domain"],windowSize:300,windowLimit:3}};
