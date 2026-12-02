/* Read-only conditional options guidance. No option-chain quotes or order execution. */
(function(root){
"use strict";
const daysBetween=(start,end)=>{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(start))||!/^\d{4}-\d{2}-\d{2}$/.test(String(end)))return null;
  const a=Date.parse(start+"T12:00:00Z"),b=Date.parse(end+"T12:00:00Z");
  return Number.isFinite(a)&&Number.isFinite(b)?Math.round((b-a)/86400000):null;
};
const roundDown=n=>Number.isFinite(n)?Math.floor((n+1e-9)*100)/100:null;
/*
 * Review urgency (not a prediction or trade instruction).
 * - At 7 DTE with an ITM call: start preparing UP/OUT alternatives.
 * - ITM below 5 DTE: management decision required (user's share-retention rule).
 * - >=3% ITM triggers a review at ANY DTE; time value may still justify waiting.
 * - Depth escalates urgency; very deep ITM can call for review earlier.
 * - Without an executable option mark/extrinsic value, this cannot order a roll.
 */
function defensiveUrgency(spot,strike,dte){
  const itm=spot>=strike;
  const itmPct=Math.max(0,(spot-strike)/strike*100);
  const gapPct=Math.max(0,(strike-spot)/strike*100);
  const criteria=[];
  if(itm&&dte<5) criteria.push("ITM with fewer than 5 calendar DTE");
  if(itm&&itmPct>=1.5-1e-9&&dte<=7) criteria.push("at least 1.5% ITM with 7 DTE or less");
  // Independent price-based review: 3% ITM matters even with many days left.
  if(itm&&itmPct>=3-1e-9) criteria.push("at least 3% ITM (any DTE)");
  if(criteria.length) return {level:3,criteria,itmPct,gapPct};
  if(itm&&dte<=7) criteria.push("strike challenged with 7 calendar DTE or less");
  if(itm&&itmPct>=0.75-1e-9) criteria.push("at least 0.75% ITM");
  if(!itm&&dte<=2&&gapPct<=0.5+1e-9) criteria.push("within 0.5% below strike and 2 DTE or less");
  return {level:criteria.length?2:1,criteria,itmPct,gapPct};
}

/**
 * Determine the first higher urgency reachable by price today and by time at
 * today's underlying quote. Uses defensiveUrgency itself, so trigger prices
 * always match the recommendation engine. Values are rounded UP to a cent to
 * avoid displaying a price that falls short of a percent threshold.
 */
const centsUp=n=>Math.ceil(n*100-1e-8)/100;
const isoDaysBefore=(expiry,n)=>{
 const d=new Date(expiry+"T12:00:00Z");
 d.setUTCDate(d.getUTCDate()-n);
 return d.toISOString().slice(0,10);
};
function nextUrgency(spot,strike,dte,expiry,level){
 if(!Number.isFinite(spot)||!Number.isFinite(strike)||strike<=0||
    !Number.isInteger(dte)||dte<0||level<1||level>=3)return null;
 const candidates=[strike*0.995,strike,strike*1.0075,strike*1.015,strike*1.03]
   .map(centsUp).filter((x,i,a)=>a.indexOf(x)===i).sort((a,b)=>a-b);
 const now=candidates.filter(x=>x>spot+0.0000001)
   .map(price=>({price,level:defensiveUrgency(price,strike,dte).level}))
   .find(x=>x.level>level)||null;
 let calendar=null;
 for(let futureDte=dte-1;futureDte>=0;futureDte--){
   const futureLevel=defensiveUrgency(spot,strike,futureDte).level;
   if(futureLevel>level){
     const minimum=candidates.find(price=>defensiveUrgency(price,strike,futureDte).level>level);
     calendar={date:isoDaysBefore(expiry,futureDte),priceAtLeast:minimum??null,level:futureLevel};
     break;
   }
 }
 if(!now&&!calendar)return null;
 return {price:now?.price??null,priceLevel:now?.level??null,
   calendar,startingLevel:level};
}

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
    actionClass:"verify",urgencyLevel:0,urgencyCriteria:[],depthITMPct:null,dte,spot:priceValid?spot:null,strike:shortStrike,targets:{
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
  const fundamentals=input?.fundamentals?.status==="FRESH" &&
    Number.isFinite(Date.parse(String(input.fundamentals.quoteAt))) &&
    (Date.now()-Date.parse(String(input.fundamentals.quoteAt)))>=-30000 &&
    (Date.now()-Date.parse(String(input.fundamentals.quoteAt)))<=300000 &&
    Number.isFinite(Number(input.fundamentals.underlying)) &&
    Math.abs(Number(input.fundamentals.underlying)-spot)/spot<0.005
    ?input.fundamentals:null;
  const urgency=defensiveUrgency(spot,shortStrike,dte);
  const risk={urgencyLevel:urgency.level,urgencyCriteria:urgency.criteria,depthITMPct:urgency.itmPct,
    nextLevel:nextUrgency(spot,shortStrike,dte,p.expiration,urgency.level)};
  const challenged=spot>=shortStrike;
  if(challenged&&fundamentals?.assignmentSignal==="DIVIDEND_REVIEW"){
    return {...base,...risk,status:"DIVIDEND / ASSIGNMENT REVIEW",urgencyLevel:3,
      actionClass:"defense",
      reason:"Tastytrade indicates an upcoming ex-dividend date and bid-side extrinsic value at or below the indicated dividend. An ITM short call deserves an early-assignment review now.",
      conditions:[
        "Check the ex-dividend date and announced cash distribution with the fund issuer; tastytrade's date/amount may be estimated.",
        "Compare the current call's actual buyback cost with closing or a higher-strike UP/OUT roll; avoid assignment if share retention is paramount.",
        "Early assignment is possible, not guaranteed. The stock's intrinsic value and option spread also matter."
      ]
    };
  }
  if(challenged){
    if(urgency.level===3){
      return {...base,...risk,status:"ROLL DECISION REQUIRED",actionClass:"defense",
        reason:"The short call is "+urgency.itmPct.toFixed(2)+"% ITM with "+dte+" calendar DTE. Share retention needs an explicit close-versus-roll review. "+(fundamentals?.assignmentSignal==="TIME_VALUE_BUFFER"?"The fresh option still has time value; this urgency level is not an automatic roll order.":"Do not extend by default."),
        conditions:[
          "Make an explicit decision: close the short call, or compare UP/OUT rolls at a higher strike; accepting assignment conflicts with your share-retention mandate.",
          "Compare net roll credit or debit, additional time committed, new strike and how the entire campaign economics change.",
          "If no attractive positive-credit roll exists, do not invent one. Review closing cost and your share-retention priority before expiration.",
          "An ITM call can face early assignment, especially near an ex-dividend date with little extrinsic value; verify this in the brokerage."
        ]
      };
    }
    if(urgency.level===2){
      return {...base,...risk,status:"PREPARE TO ROLL — UP/OUT",actionClass:"defense",
        reason:"The short call is "+urgency.itmPct.toFixed(2)+"% ITM with "+dte+" calendar DTE. "+(fundamentals?.assignmentSignal==="TIME_VALUE_BUFFER"?"Fresh option quotes still show time value; prepare alternatives, but no automatic roll.":"Prepare UP/OUT alternatives without forcing a roll."),
        conditions:[
          "Identify higher-strike UP/OUT candidates with the smallest sensible extension, seeking a positive net credit after fees and a high COP when feasible.",
          "Compare the improvement in strike against the extra days committed; don't judge a roll by credit alone.",
          "If the underlying weakens and the call returns comfortably OTM, keep monitoring rather than force a roll.",
          "Reassess before the call enters the fewer-than-five-DTE rule."
        ]
      };
    }
    return {...base,...risk,status:"WATCH — STRIKE CHALLENGED",actionClass:"watch",
      reason:"The underlying is "+urgency.itmPct.toFixed(2)+"% at/above the short strike with "+dte+" calendar DTE. There is no urgent mechanical reason to roll yet, but continue monitoring assignment and upside risk.",
      conditions:[
        "Watch ITM depth, shrinking time to expiry and changes in the underlying trend.",
        "Start comparing UP/OUT alternatives if depth reaches 0.75% ITM or the call enters the 7-DTE window.",
        "Do not roll merely because SPY or QQQ crossed the strike."
      ]
    };
  }
  const distancePct=(shortStrike-spot)/shortStrike*100;
  if(campaign && campaign.active && campaign.rollCount>0){
    return {...base,...risk,status:urgency.level===2?"PREPARE EXPIRATION REVIEW":dte<=5?"WATCH EXPIRATION / RECOVERY":distancePct<=0.5?"HOLD / STRIKE WATCH":"HOLD / MONITOR",
      actionClass:urgency.level===2||distancePct<=0.5?"watch":"hold",
      reason:(urgency.level===2?"Near expiration and within 0.5% of the strike. Prepare for a possible late challenge; the roll is not automatic. ":"")+"The $"+shortStrike.toFixed(2)+" short strike remains "+distancePct.toFixed(2)+"% above "+String(input.ticker||"the underlying")+", with "+dte+" calendar days remaining. This is an active recovery campaign; extending again now is not mechanically justified by the underlying alone.",
      conditions:[
        "Check the current option ask against the campaign-recovery and 70%-of-leg buyback thresholds below.",
        "If the underlying weakens, compare DOWN/IN rolls only when the new contract offers a favorable credit, adequate COP and less committed time.",
        "If the underlying challenges the strike, prepare UP/OUT alternatives before expiration; never treat this status as an automatic roll order."
      ]
    };
  }
  return {...base,...risk,status:urgency.level===2?"PREPARE EXPIRATION REVIEW":dte<=5?"REVIEW PROFIT / EXPIRY":distancePct<=0.5?"STRIKE WATCH / HOLD":"HOLD / MONITOR",
    actionClass:urgency.level===2||distancePct<=0.5?"watch":"hold",
    reason:(urgency.level===2?"Expiration is close while the strike is within 0.5% of spot. Review the near-strike risk. ":"")+"The underlying is "+distancePct.toFixed(2)+"% below the strike with "+dte+" calendar days remaining. Monitor the buyback cost and the underlying trend; there is no automatic continuous roll.",
    conditions:[
      "If the live option ask meets the 70% take-profit threshold, consider closing; reentry is selective and may be the same day or later.",
      "If price challenges the strike, review DTE, assignment risk and available defensive alternatives.",
      "Do not initiate another covered call until the existing short call is confirmed closed."
    ]
  };
}
root.WTCOptionsAdvice={evaluate};
})(typeof window!=="undefined"?window:globalThis);
