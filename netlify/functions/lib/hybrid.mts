// EIA Weekly Petroleum Status Report schedule, checked 2026-12-02.
// https://www.eia.gov/petroleum/supply/weekly/schedule.php
// Fail closed after the last fully reviewed month; update the calendar before then.
export const CALENDAR_VALID_THROUGH="2027-10-31";
const alternate:Record<string,string>={
 "2026-01-21":"2026-01-22","2026-02-18":"2026-02-19","2026-05-27":"2026-05-28",
 "2026-09-09":"2026-09-10","2026-10-14":"2026-10-15","2026-11-11":"2026-11-12",
 "2027-01-20":"2027-01-21","2027-02-17":"2027-02-18","2027-06-02":"2027-06-03",
 "2027-07-07":"2027-07-08","2027-09-08":"2027-09-09","2027-10-13":"2027-10-14"
};
export function localParts(now:Date){
 const x=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:"America/Chicago",year:"numeric",month:"2-digit",day:"2-digit",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(now).map(p=>[p.type,p.value]));
 return {date:x.year+"-"+x.month+"-"+x.day,weekday:x.weekday,minute:Number(x.hour)*60+Number(x.minute)};
}
export function hybridClock(now:Date){
 const p=localParts(now);
 const valid=p.date>="2026-01-01"&&p.date<=CALENDAR_VALID_THROUGH;
 const shifted=Object.values(alternate).includes(p.date);
 const release=valid?(shifted?660:(p.weekday==="Wed"&&!alternate[p.date]?570:null)):null;
 const mode=!valid?"CALENDAR_EXPIRED":release!==null?"EIA":"MORNING";
 return {...p,mode,releaseMinute:release,entryMinute:release===null?null:release+15,exitMinute:release===null?960:release+120,calendarValidThrough:CALENDAR_VALID_THROUGH,
 inEntry:valid&&(release!==null?p.minute===release+15:["Mon","Tue","Wed","Thu","Fri"].includes(p.weekday)&&p.minute>=240&&p.minute<420),
 stopPoints:release!==null?0.25:0.15};
}
export function eiaReference(bars:{t:number;c:number}[],clock:ReturnType<typeof hybridClock>){
 if(clock.releaseMinute===null||clock.minute<clock.releaseMinute)return null;
 const bar=bars.find(b=>{const p=localParts(new Date(b.t*1000));return p.date===clock.date&&p.minute===clock.releaseMinute!-1;});
 return bar&&Number.isFinite(bar.c)&&bar.c>0?Math.round(bar.c*100)/100:null;
}
