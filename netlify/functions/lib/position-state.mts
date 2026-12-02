import { hybridClock } from "./hybrid.mjs";
export const LEGACY_VERSION="WTC MCL V1 · +1/-1 EXIT · SHADOW / NO HARD STOP";
export const STRATEGY_VERSION="WTC MCL HYBRID · $15 MORNING / $25 EIA · SHADOW";
export const HARD_STOP_POINTS:number|null=null;
export const DEFAULT_TAKE_PROFIT_POINTS:number|null=null;
export function actionable(s:any){return s==="BUY MCL"||s==="SELL MCL";}
export function takeProfitPointsFor(_raw:any,_previous:any,_openTrade:any){return null;}
export function lifecycleLockActive(raw:any,dir:any){
 if(!actionable(dir)||raw?.market?.session===false)return false;
 if(raw?.market?.feedActive===false||raw?.score==null||!Number.isFinite(Number(raw.score)))return true;
 return dir==="BUY MCL"?raw?.signal!=="SELL MCL"&&Number(raw.score)>1:raw?.signal!=="BUY MCL"&&Number(raw.score)<-1;
}
export function resolvePositionState(raw:any,previousSignal:any,openTrade:any=null,riskLockDirection:any=null,eiaUsed=false){
 const clock=raw.hybrid||hybridClock(new Date(raw.checkedAt||Date.now()));
 const rawSignal=raw.signal||"WAIT", rawReason=raw.reason||"—";
 const previous=actionable(previousSignal)?previousSignal:"WAIT", held=actionable(previous);
 const marketSession=raw?.market?.session!==false;
 const feed=raw?.market?.feedActive!==false&&raw?.price!=null&&Number.isFinite(Number(raw.price))&&Number(raw.price)>0;
 const sameContract=!openTrade?.sourceContract||!raw?.instrument?.symbol||openTrade.sourceContract===raw.instrument.symbol;
 const validFeed=feed&&sameContract;
 const score=raw.score==null?NaN:Number(raw.score);
 const entry=held&&openTrade?.entryPrice!=null?Number(openTrade.entryPrice):null;
 const side=previous==="BUY MCL"?1:-1;
 const openPoints=validFeed&&entry!==null&&Number.isFinite(entry)?Math.round((Number(raw.price)-entry)*side*100)/100:null;
 const heldMode=held?(openTrade?.hybridMode||"LEGACY"):clock.mode;
 const stop=heldMode==="EIA"?0.25:heldMode==="MORNING"?0.15:null;
 const lockActive=lifecycleLockActive(raw,riskLockDirection);
 const riskTrigger=held&&stop!==null&&openPoints!==null&&openPoints<=-stop?"STOP_LOSS":null;
 const high=raw?.market?.lastBarOhlc?.high,low=raw?.market?.lastBarOhlc?.low;
 const shadowRisk=held&&validFeed&&entry!==null&&Number.isFinite(high)&&Number.isFinite(low)?{
  source:"1M_CANDLE_HIGH_LOW_SHADOW_ONLY",
  barHigh:high,barLow:low,barMfePoints:Math.round((side===1?high-entry:entry-low)*100)/100,
  barMaePoints:Math.round((side===1?low-entry:entry-high)*100)/100,
  stopPrice:stop===null?null:Math.round((entry-side*stop)*100)/100,
  stopTouched:riskTrigger!==null,note:"Sampled-price stop; candle ranges are diagnostic, not guaranteed fills."
 }:null;
 let signal="WAIT",reason=rawReason,event="FLAT",mode=heldMode;
 const eia=clock.mode==="EIA";
 const entryFresh=validFeed&&Number(raw.market?.ageSec)<=90;
 let candidate="WAIT",entryReason=rawReason;
 if(!marketSession)entryReason="NYMEX SESSION CLOSED";
 else if(!clock.inEntry)entryReason=eia?"EIA · WAIT FOR RELEASE +15M / DONE":clock.mode==="CALENDAR_EXPIRED"?"EIA CALENDAR UPDATE REQUIRED":"MORNING · ENTRY WINDOW 04:00–07:00 CT";
 else if(!entryFresh)entryReason="HYBRID · FRESH DATA REQUIRED";
 else if(eia){
  if(eiaUsed)entryReason="EIA · ONE TRADE ALREADY USED";
  else if(clock.referencePrice==null||!Number.isFinite(Number(clock.referencePrice)))entryReason="EIA · PRE-RELEASE REFERENCE MISSING";
  else if(Number(raw.price)>Number(clock.referencePrice)){candidate="BUY MCL";entryReason="EIA +15M · ABOVE PRE-RELEASE PRICE";}
  else if(Number(raw.price)<Number(clock.referencePrice)){candidate="SELL MCL";entryReason="EIA +15M · BELOW PRE-RELEASE PRICE";}
  else entryReason="EIA · NO PRICE REACTION";
 }else if(clock.mode==="MORNING")candidate=rawSignal;
 if(held){
  signal=previous;event="HOLD";reason="HOLD "+heldMode;
  const timedExit=heldMode==="EIA"&&(clock.date!==openTrade?.eiaReleaseDate||clock.minute>=Number(openTrade?.eiaExitMinute??clock.exitMinute));
  if(!marketSession){signal="WAIT";event="EXIT";reason="EXIT · SESSION CLOSED";}
  else if(!validFeed){reason="HOLD · DATA FEED PAUSED / CONTRACT MISMATCH";}
  else if(riskTrigger){signal="WAIT";event="EXIT";reason="EXIT · "+heldMode+" $"+Math.round(stop!*100)+" STOP · OBSERVED P&L $"+Math.round(openPoints!*100);}
  else if(timedExit){signal="WAIT";event="EXIT";reason="EXIT EIA · RELEASE +120M";}
  else if(heldMode!=="EIA"&&Number.isFinite(score)&&((side===1&&score<=1)||(side===-1&&score>=-1))){
   if(heldMode==="MORNING"&&clock.mode==="MORNING"&&candidate!=="WAIT"&&candidate!==previous&&!(lockActive&&candidate===riskLockDirection)){signal=candidate;event="REVERSE";reason="MORNING REVERSAL · "+entryReason;}
   else{signal="WAIT";event="EXIT";reason="EXIT "+(side===1?"LONG · SCORE <= +1":"SHORT · SCORE >= -1");}
  }
 }else if(actionable(candidate)){
  if(!eia&&lockActive&&candidate===riskLockDirection){event="LOCKOUT";reason="MORNING STOP LOCKOUT · WAIT FOR SCORE RESET";}
  else{signal=candidate;event="ENTER";reason=entryReason;mode=clock.mode;}
 }else reason=entryReason;
 return {...raw,hybrid:{...clock,positionMode:held?heldMode:null,eiaUsed},strategyVersion:STRATEGY_VERSION,rawSignal,rawReason,previousPosition:previous,signal,reason,positionEvent:event,hybridMode:mode,
 market:{...raw.market,inEntry:clock.inEntry},
 riskCap:{hardStopPoints:stop,takeProfitPoints:null,dailyState:openTrade?.dailyState||raw?.daily?.state||null,openPoints,trigger:event==="EXIT"?riskTrigger:null,lockDirection:riskLockDirection||null,lockActive,shadowRisk}};
}
