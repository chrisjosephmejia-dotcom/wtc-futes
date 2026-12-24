/* Completed-session reference quotes for WTC Options Seller.
   Closed markets may show what the defense rules would have said at the last
   confirmed Yahoo cash close. Never treat this as a live execution signal. */
(function(root){
"use strict";
const closed=new Set([
 "2026-01-01","2026-01-19","2026-02-16","2026-04-03","2026-05-25",
 "2026-06-19","2026-07-03","2026-09-07","2026-11-26","2026-12-25",
 "2027-01-01","2027-01-18","2027-02-15","2027-03-26","2027-05-31",
 "2027-06-18","2027-07-05","2027-09-06","2027-11-25","2027-12-24",
 "2028-01-17","2028-02-21","2028-04-14","2028-05-29","2028-06-19",
 "2028-07-04","2028-09-04","2028-11-23","2028-12-25"
]);
const closeSources=new Set(["yahoo","tastytrade","1-minute candle"]);
const early=new Set([
 "2026-11-27","2026-12-24","2027-11-26","2028-07-03","2028-11-24"
]);
const ct=millis=>{
 const parts=new Intl.DateTimeFormat("en-US",{
   timeZone:"America/Chicago",year:"numeric",month:"2-digit",day:"2-digit",
   hour:"2-digit",minute:"2-digit",hourCycle:"h23"
 }).formatToParts(new Date(millis));
 const byType=type=>parts.find(p=>p.type===type)?.value||"";
 return {date:byType("year")+"-"+byType("month")+"-"+byType("day"),
   minute:Number(byType("hour"))*60+Number(byType("minute"))};
};
function sessionMinutes(date){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return 0;
 const d=new Date(date+"T12:00:00Z");
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==date||
    [0,6].includes(d.getUTCDay())||closed.has(date))return 0;
 return early.has(date)?210:390;
}
function cashSessionOpen(nowMs=Date.now()){
 const clock=ct(nowMs),length=sessionMinutes(clock.date);
 return length>0&&clock.minute>=510&&clock.minute<510+length;
}
function latestCompletedSession(nowMs=Date.now()){
 const clock=ct(nowMs),start=new Date(clock.date+"T12:00:00Z");
 // EOD provider quotes may need a few minutes to finalize.
 for(let i=0;i<10;i++){
  const date=start.toISOString().slice(0,10),length=sessionMinutes(date);
  if(length>0&&(date!==clock.date||clock.minute>=510+length+5))
   return {date,closeMinute:510+length};
  start.setUTCDate(start.getUTCDate()-1);
 }
 return null;
}
function classifyPrice(data,nowMs=Date.now()){
 const time=Number(data?.time),price=Number(data?.price);
 const age=nowMs-time,validTime=Number.isFinite(time)&&age>=-30000,
   validPrice=Number.isFinite(price)&&price>0;
 const open=cashSessionOpen(nowMs);
 const live=Boolean(validTime&&validPrice&&open&&age<=300000);
 const completed=latestCompletedSession(nowMs),quoteClock=validTime?ct(time):null;
 const lastClose=Boolean(closeSources.has(data?.source)&&!open&&validTime&&validPrice&&
   age<=4*86400000&&completed&&quoteClock?.date===completed.date&&
   quoteClock.minute>=completed.closeMinute-45&&
   (quoteClock.minute<=completed.closeMinute+30||
    // Broker quotes often stamp the latest post-close mark rather than the
    // original close time. Permit it only for the last completed session.
    (data.source==="tastytrade"&&quoteClock.minute<=completed.closeMinute+240)));
 return {live,reference:lastClose,asOf:lastClose?completed.date:null,
   marketOpen:open,expectedClose:completed?.date||null};
}
function classifyExtended(data,nowMs=Date.now()){
 const t=Date.parse(String(data?.updatedAt??"")),price=Number(data?.price),
  clock=Number.isFinite(t)?ct(t):null;
 const age=nowMs-t,valid=Boolean(data?.source==="yahoo"&&data?.referenceOnly===true&&
   Number.isFinite(t)&&age>=-30000&&age<=4*86400000&&
   Number.isFinite(price)&&price>0);
 const length=clock?sessionMinutes(clock.date):0;
 const isPre=data?.session==="PREMARKET"&&
   clock?.minute>=180&&clock?.minute<510;
 const isPost=data?.session==="AFTER_HOURS"&&length>0&&
   clock?.minute>=510+length&&clock?.minute<=1140;
 const eligible=Boolean(valid&&length>0&&(isPre||isPost));
 // A recent Yahoo quote can be used for a planning preview when U.S. options
 // aren't trading; it is NEVER a time-aligned live option or executable order.
 return {available:eligible,preview:eligible&&!cashSessionOpen(nowMs)&&age<=20*60000,
   stale:eligible&&age>20*60000,asOf:eligible?new Date(t).toISOString():null,
   session:eligible?data.session:null};
}
root.WTCOptionsReference={sessionMinutes,cashSessionOpen,latestCompletedSession,classifyPrice,classifyExtended};
})(typeof window!=="undefined"?window:globalThis);
