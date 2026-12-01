/* Read-only ex-dividend dates for SPY/QQQ.
 * Prefer published issuer calendars over guesses; keep post-2026 dates
 * explicitly estimated until the issuer publishes the following year's schedule.
 * This UI fallback NEVER triggers a mandatory roll/assignment order.
 */
(function(root){
 "use strict";
 const ISSUERS={
   SPY:{name:"State Street",url:"https://www.ssga.com/au/en_gb/intermediary/resources/etfs-distribution-calendar",
     exDates:["2026-03-20","2026-06-19","2026-09-18","2026-12-18"]},
   QQQ:{name:"Invesco calendar",url:"https://www.invesco.com/us/en/accounts/tax-center/etf-tax-center.html",
     exDates:["2026-03-23","2026-06-22","2026-09-21","2026-12-21"]}
 };
 function dateISO(v){
   if(typeof v!=="string"||!/^20\d{2}-\d{2}-\d{2}$/.test(v))return null;
   const d=new Date(v+"T12:00:00Z");
   return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v?d:null;
 }
 const dateString=d=>d.toISOString().slice(0,10);
 const daysBetween=(a,b)=>Math.round((+b-(+a))/86400000);
 function projectedDate(ticker,year,month){
   // Third Friday in each quarter; QQQ typically follows on Monday.
   const first=new Date(Date.UTC(year,month-1,1,12));
   const toFri=(5-first.getUTCDay()+7)%7;
   const thirdFriday=1+toFri+14;
   const date=new Date(Date.UTC(year,month-1,thirdFriday,12));
   if(ticker==="QQQ")date.setUTCDate(date.getUTCDate()+3);
   return date;
 }
 function nextIssuerDate(ticker,today){
   const issuer=ISSUERS[ticker];
   const asOf=dateISO(today);
   if(!issuer||!asOf)return null;
   const future=issuer.exDates.find(d=>d>=today);
   if(future)return {date:future,days:daysBetween(asOf,dateISO(future)),
     confidence:"SCHEDULED",source:issuer.name,url:issuer.url};
   const year=asOf.getUTCFullYear();
   for(let y=Math.max(2027,year);y<=year+2;y++){
     for(const m of [3,6,9,12]){
       const date=projectedDate(ticker,y,m),key=dateString(date);
       if(key>=today)return {date:key,days:daysBetween(asOf,date),
         confidence:"ESTIMATED",source:issuer.name+" pattern",url:issuer.url};
     }
   }
   return null;
 }
 function summarize(input){
   const ticker=String(input?.ticker??"").toUpperCase();
   const today=dateISO(input?.today);
   const exact=dateISO(input?.date);
   const expiry=dateISO(input?.expiration);
   const direct=input?.fresh===true&&!!exact&&Number.isInteger(input?.days)&&
     input.days>=0&&input.days<=366;
   const issuer=nextIssuerDate(ticker,input?.today);
   let selected=null,source="—",confidence="INDICATED",url=null;
   if(direct){
     selected=dateString(exact);source="Tastytrade";confidence="INDICATED";
   }
   let mismatch=false;
   if(issuer){
     if(!selected || issuer.confidence==="SCHEDULED"){
       mismatch=Boolean(selected&&selected!==issuer.date);
       selected=issuer.date;source=issuer.source;confidence=issuer.confidence;url=issuer.url;
     }
   }
   const selectedDate=dateISO(selected);
   const days=today&&selectedDate?daysBetween(today,selectedDate):null;
   if(!selectedDate||!today||!Number.isInteger(days)||days<0||days>366)
     return {available:false,label:"EX-DIV",value:"Date unavailable",
       level:"neutral",hint:"",source:"Unavailable",confidence:"UNKNOWN",url:null,conflict:false};
   const afterExpiry=Boolean(expiry&&selectedDate.getTime()>expiry.getTime());
   const shortDate=selectedDate.toLocaleDateString("en-US",{month:"short",day:"numeric",timeZone:"UTC"});
   const count=days===0?"today":days===1?"tomorrow":"in "+days+"d";
   // Only pair an amount with a date that Tastytrade actually reports.
   const amount=Number(input?.amount);
   const sameDirect=direct&&dateString(exact)===selected;
   const showAmount=sameDirect&&Number.isFinite(amount)&&amount>0;
   const payout=showAmount?" · est $"+amount.toFixed(2):"";
   const near=!afterExpiry&&days>=1&&days<=4&&input?.itm===true;
   const urgent=near&&sameDirect&&input?.assignmentSignal==="DIVIDEND_REVIEW"&&!mismatch;
   const level=urgent?"danger":near||mismatch?"watch":"neutral";
   const hint=mismatch?"VERIFY DATE":urgent?"ASSIGNMENT CHECK":
     near?"CHECK TIME VALUE":afterExpiry?"AFTER CALL EXPIRY":"";
   return {
     available:true,label:"EX-DIV · "+confidence,
     value:shortDate+" · "+count+payout,
     level,hint,source,url,confidence,conflict:mismatch
   };
 }
 root.WTCExDividend={summarize,nextIssuerDate};
})(typeof window!=="undefined"?window:globalThis);
