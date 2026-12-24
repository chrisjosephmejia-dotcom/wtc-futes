/**
 * NYSE cash equity sessions and early closes for 2026-2028.
 * Source: https://www.nyse.com/trade/hours-calendars
 * A completed daily bar is requested 15 minutes after the regular or early close.
 * Never infer a holiday close from a calendar day with no session.
 */
const closed=new Set([
 "2026-01-01","2026-01-19","2026-02-16","2026-04-03","2026-05-25",
 "2026-06-19","2026-07-03","2026-09-07","2026-11-26","2026-12-25",
 "2027-01-01","2027-01-18","2027-02-15","2027-03-26","2027-05-31",
 "2027-06-18","2027-07-05","2027-09-06","2027-11-25","2027-12-24",
 "2028-01-17","2028-02-21","2028-04-14","2028-05-29","2028-06-19",
 "2028-07-04","2028-09-04","2028-11-23","2028-12-25"
]);
const early=new Set(["2026-11-27","2026-12-24","2027-11-26","2028-07-03","2028-11-24"]);
export function sessionMinutes(date){
 if(!/^20\d\d-\d\d-\d\d$/.test(date))return 0;
 const d=new Date(date+"T12:00:00Z");
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==date)return 0;
 if(d.getUTCDay()===0||d.getUTCDay()===6||closed.has(date))return 0;
 return early.has(date)?210:390;
}
export function lastCompletedNYSESession(now=new Date()){
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-US",{
   timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",
   hour:"2-digit",minute:"2-digit",hourCycle:"h23"
 }).formatToParts(now).filter(x=>x.type!=="literal").map(x=>[x.type,x.value]));
 const date=p.year+"-"+p.month+"-"+p.day;
 const minutes=Number(p.hour)*60+Number(p.minute);
 const d=new Date(date+"T12:00:00Z");
 if(!Number.isFinite(d.getTime()))throw Error("invalid_clock");
 for(let i=0;i<15;i++){
   const day=d.toISOString().slice(0,10);
   const length=sessionMinutes(day);
   // 9:30 AM ET open; a regular session closes at 16:00 ET,
   // a 210-minute early session closes at 13:00 ET.
   const sessionClose=570+length;
   const canUseToday=day!==date||minutes>=sessionClose+15;
   if(length&&canUseToday)return day;
   d.setUTCDate(d.getUTCDate()-1);
 }
 throw Error("exchange_calendar_unavailable");
}

/** Most recent NYSE cash session strictly before a given date (holidays included). */
export function previousNYSESession(date){
 if(sessionMinutes(date)===0)throw Error("not_a_trading_session");
 const d=new Date(date+"T12:00:00Z");
 for(let i=0;i<15;i++){
   d.setUTCDate(d.getUTCDate()-1);
   const candidate=d.toISOString().slice(0,10);
   if(sessionMinutes(candidate)>0)return candidate;
 }
 throw Error("previous_session_unavailable");
}
