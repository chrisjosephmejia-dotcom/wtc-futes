/* Read-only conditional options guidance. No option-chain quotes or order execution. */
(function(root){
"use strict";
const daysBetween=(start,end)=>{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(start))||!/^\d{4}-\d{2}-\d{2}$/.test(String(end)))return null;
  const a=Date.parse(start+"T12:00:00Z"),b=Date.parse(end+"T12:00:00Z");
  return Number.isFinite(a)&&Number.isFinite(b)?Math.round((b-a)/86400000):null;
};
const roundDown=n=>Number.isFinite(n)?Math.floor((n+1e-9)*100)/100:null;
function evaluate(input){
  const state=String(input?.state||"DATA CHECK");
  const p=input?.position||null;
  const campaign=input?.campaign||null;
  const today=String(input?.todayChicago||"");
  const spot=Number(input?.price),priceValid=input?.priceValid===true&&Number.isFinite(spot)&&spot>0;
  const dte=p?daysBetween(today,p.expiration):null;
  const shortStrike=p?Number(p.strike):null;
  const contracts=p?Number(p.contracts):null;
  const entry=p?Number(p.entryPrice):null;
  const validLeg=Number.isFinite(contracts)&&contracts>=1&&Number.isInteger(contracts)&&Number.isFinite(entry)&&entry>0;
  const gain70=validLeg?roundDown(entry*0.30):null;
  const cash=Number(campaign?.cashBeforeOutstandingBuyback);
  const breakeven=campaign&&Number.isFinite(cash)&&cash>=0&&validLeg?roundDown(cash/(100*contracts)):null;
  const base={status:"VERIFY / REFRESH",reason:"A reliable trade recommendation is unavailable. Confirm current sheet records and underlying prices before trading.",
    actionClass:"verify",dte,spot:priceValid?spot:null,strike:shortStrike,targets:{
      leg70Ask:gain70,campaignRecoveryAsk:breakeven
    },conditions:[],limitation:"The site does not have a verified live ask for this exact option. No close or roll can be declared executable."};
  if(state==="RECONCILE"||state==="DATA CHECK")return {
    ...base,
    reason:state==="RECONCILE"?"The sheet indicates a ledger mismatch or unresolved rolling linkage. Reconcile against brokerage positions first.":"The sheet or underlying price has become stale. Refresh both snapshots before acting."
  };
  if(state==="UNCOVERED")return {
    ...base,status:"WATCH FOR NEW ENTRY",actionClass:"watch",
    reason:"No open call is recorded. Remain uncovered until a selective entry meets the Vertex signal and a new strike meets the COP target. Confirm brokerage coverage first.",
    conditions:["Wait for a confirmed covered-call entry; a strong readiness score alone is insufficient.","Choose a listed expiration around seven calendar days and verify estimated COP ≥75% using an actual option chain.","Do not assume an absent spreadsheet row proves the shares are uncovered."]
  };
  if(!p||!priceValid||dte===null||!Number.isFinite(shortStrike)||!validLeg)return base;
  if(dte<0)return {
    ...base,status:"RECONCILE EXPIRATION",
    reason:"An open short call has an expiration in the past. Verify whether it expired, was assigned or was closed."
  };
  if(spot>=shortStrike){
    return {...base,status:dte<=5?"PRIORITY DEFENSE REVIEW":"PLAN DEFENSE / WATCH",
      actionClass:"defense",
      reason:"Underlying is at or above the short strike with "+dte+" calendar days left. Review assignment risk and possible UP/OUT rolls, but do not roll simply because of a strike crossing.",
      conditions:[
        "Check the actual option ask, bid/ask spreads and expiration risk in Robinhood.",
        "Compare UP/OUT candidates: higher strike, shortest sensible extension and preferably positive net roll credit; quantify any debit and locked-up time.",
        "If only unfavorable rolls exist, monitor deliberately; a credit alone is not evidence that the roll improves the total position."
      ]
    };
  }
  const distancePct=(shortStrike-spot)/shortStrike*100;
  if(campaign && campaign.active && campaign.rollCount>0){
    return {...base,status:dte<=5?"WATCH EXPIRATION / RECOVERY":distancePct<=0.5?"HOLD / STRIKE WATCH":"HOLD / MONITOR",
      actionClass:distancePct<=0.5?"watch":"hold",
      reason:"The $"+shortStrike.toFixed(2)+" short strike remains "+distancePct.toFixed(2)+"% above "+String(input.ticker||"the underlying")+", with "+dte+" calendar days remaining. This is an active recovery campaign; extending again now is not mechanically justified by the underlying alone.",
      conditions:[
        "Check the current option ask against the campaign-recovery and 70%-of-leg buyback thresholds below.",
        "If the underlying weakens, compare DOWN/IN rolls only when the new contract offers a favorable credit, adequate COP and less committed time.",
        "If the underlying challenges the strike, prepare UP/OUT alternatives before expiration; never treat this status as an automatic roll order."
      ]
    };
  }
  return {...base,status:dte<=5?"REVIEW PROFIT / EXPIRY":distancePct<=0.5?"STRIKE WATCH / HOLD":"HOLD / MONITOR",
    actionClass:distancePct<=0.5?"watch":"hold",
    reason:"The underlying is "+distancePct.toFixed(2)+"% below the strike with "+dte+" calendar days remaining. Monitor the buyback cost and the underlying trend; there is no automatic continuous roll.",
    conditions:[
      "If the live option ask meets the 70% take-profit threshold, consider closing; reentry is selective and may be the same day or later.",
      "If price challenges the strike, review DTE, assignment risk and available defensive alternatives.",
      "Do not initiate another covered call until the existing short call is confirmed closed."
    ]
  };
}
root.WTCOptionsAdvice={evaluate};
})(typeof window!=="undefined"?window:globalThis);
