/* Present an issuer-unverified, Tastytrade-indicated ex-dividend date at a glance.
 * Formatting only: no new trading or assignment rules.
 */
(function(root){
 "use strict";
 function isoDate(value){
   if(typeof value!=="string"||!/^20\d{2}-\d{2}-\d{2}$/.test(value))return null;
   const date=new Date(value+"T12:00:00Z");
   return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value?date:null;
 }
 function summarize(input){
   const fresh=input?.fresh===true;
   const date=isoDate(input?.date);
   const days=input?.days;
   const exp=isoDate(input?.expiration);
   if(!fresh||!date||!Number.isInteger(days)||days<0||days>366){
     return {available:false,label:"EX-DIV · —",value:"Date unavailable",level:"neutral",hint:""};
   }
   const shortDate=date.toLocaleDateString("en-US",{month:"short",day:"numeric",timeZone:"UTC"});
   const count=days===0?"today":days===1?"tomorrow":"in "+days+"d";
   const afterExpiry=Boolean(exp&&date.getTime()>exp.getTime());
   const amount=Number(input?.amount);
   const payout=Number.isFinite(amount)&&amount>0?" · est $"+amount.toFixed(2):"";
   const near=!afterExpiry&&days>=1&&days<=4&&input?.itm===true;
   const urgent=near&&input?.assignmentSignal==="DIVIDEND_REVIEW";
   const level=urgent?"danger":near?"watch":"neutral";
   const hint=urgent?"ASSIGNMENT CHECK":near?"CHECK TIME VALUE":afterExpiry?"AFTER CALL EXPIRY":"";
   return {
     available:true,label:"EX-DIV · INDICATED",
     value:shortDate+" · "+count+payout,
     level,hint
   };
 }
 root.WTCExDividend={summarize};
})(typeof window!=="undefined"?window:globalThis);
