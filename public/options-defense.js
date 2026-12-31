/* Read-only position state + historical roll campaign viewer. Never sends orders. */
(()=>{
"use strict";
const existing=document.getElementById("wtc-positions-panel");
if(!existing)return;
const css=document.createElement("style");css.textContent=[
".wd-panel{border:1px solid #283850;background:#0e1829;border-radius:18px;padding:13px;margin:0 0 12px}",
".wd-top{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}",
".wd-top h2{font-size:17px;margin:0}",".wd-badge{font-size:12px;font-weight:900;padding:7px 10px;border-radius:99px;border:1px solid #506078}",
".wd-badge.normal{color:#4ee0a1;border-color:#345b4c}",".wd-badge.defense{color:#ff9696;border-color:#82444d}",
".wd-badge.watch{color:#ffd45a;border-color:#78642c}",".wd-small{color:#a3b3c8;font-size:12px;line-height:1.6;margin:9px 0}",
".wd-warn{color:#ffd45a;font-size:12px;line-height:1.6;margin:9px 0}",
".wd-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:8px 0}",
".wd-metric{border:1px solid #28374e;background:#0b1321;border-radius:11px;padding:9px}",
".wd-metric label{font-size:10px;text-transform:uppercase;letter-spacing:.05em;color:#95a5b9}",
".wd-metric strong{display:block;font-size:18px;margin-top:5px;overflow-wrap:anywhere}",
".wd-campaign{border:1px solid #293a52;background:#0b1322;padding:8px 11px;border-radius:12px;margin-top:8px}",
".wd-campaign>summary{cursor:pointer;color:#b0dafa;font-weight:800;font-size:12px}",
".wd-campaign h3{font-size:14px;margin:0 0 8px}",
".wd-line{display:flex;justify-content:space-between;gap:10px;font-size:12px;margin:7px 0}",
".wd-line span{color:#a3b3c8}",".wd-campaign summary{font-size:12px;color:#67d5ff;cursor:pointer}",
".wd-leg{font-size:11px;color:#a3b3c8;margin:4px 0}",
".wd-advice{border:1px solid #376075;border-radius:12px;background:#0b2131;padding:10px;margin:8px 0}",
".wd-advice-title{font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.07em;color:#90b8d5}",
".wd-advice-action{font-size:19px;font-weight:900;margin:5px 0;color:#edf5ff}",
".wd-advice p{color:#bbcad9;font-size:12px;line-height:1.6;margin:7px 0}",
".wd-advice ul{margin:8px 0 0 18px;padding:0;color:#c4d0df;font-size:12px;line-height:1.6}",
".wd-advice li{margin:4px 0}",
".wd-advice .wd-targets{border-top:1px solid #27495b;margin-top:10px;padding-top:10px}",
".wd-advice .wd-targets strong{color:#f1f5f9}",
".wd-advice .wd-limit{font-size:11px;color:#ffd45a;margin-top:9px}",
".wd-urgency{display:inline-block;margin:5px 0 1px;padding:3px 7px;border:1px solid #5e6572;border-radius:8px;font-size:11px;font-weight:900;letter-spacing:.04em}",
".wd-urgency-level-1{color:#a9c9d9;border-color:#47647b}",
".wd-urgency-level-2{color:#ffd45a;border-color:#806a32}",
".wd-urgency-level-3{color:#ffa8a8;border-color:#9e4d55;background:#361a25}",
".wd-urgency-reasons{font-size:12px;color:#f4d89a;margin:5px 0 8px}",
".wd-why{margin:9px 0 0;border-top:1px solid #294356;padding-top:7px}",
".wd-why summary{color:#7fc9ed;font-size:12px;cursor:pointer;font-weight:700}",
".wd-compact{font-size:12px;color:#a3b3c8;margin:4px 0}",
".wd-targets{display:flex;flex-wrap:wrap;gap:7px 16px}",
".wd-targets .wd-line{gap:6px;flex-wrap:wrap;margin:0}",
".wd-next-level{margin:7px 0 9px;padding:8px 10px;border:1px solid #47718a;border-radius:9px;background:#10283a}",
".wd-reference-note{color:#a9c6da;font-size:11px;margin:5px 0}",
".wd-ext-watch{margin-top:12px;padding:10px;border:1px solid #4b6884;border-radius:10px;background:#102335}",
".wd-ext-watch strong{color:#e7f5ff;font-size:15px}",
".wd-ext-watch .wd-small{margin:5px 0}",
".wd-next-level-label{font-size:10px;font-weight:800;letter-spacing:.06em;color:#85ccef}",
".wd-next-level-value{font-size:15px;font-weight:900;color:#eef9ff;margin-top:3px;line-height:1.5}",
".wd-values{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:9px 0}",
".wd-value{border:1px solid #30546a;background:#10283a;border-radius:9px;padding:9px}",
".wd-value-label{font-size:10px;color:#9ecce0;text-transform:uppercase}",
".wd-value-price{font-weight:900;color:#eaf7ff;font-size:18px;margin-top:3px}",
".wd-dividend-risk{font-size:12px;color:#ffd45a;margin:8px 0}",
".wd-fund-details{font-size:12px;color:#a3b3c8;margin:6px 0}",
".wd-exdiv{display:flex;align-items:center;gap:6px 12px;flex-wrap:wrap;margin:0 0 7px;padding:8px 10px;border:1px solid #304759;background:#0d1b2c;border-radius:9px}",
".wd-exdiv-key{font-size:10px;font-weight:900;letter-spacing:.05em;color:#9ab5cb}",
".wd-exdiv-date{font-size:13px;color:#e4f4ff;font-weight:850}",
".wd-exdiv-status{font-size:10px;font-weight:900;letter-spacing:.03em;margin-left:auto;color:#8ca9c1}",
".wd-exdiv.watch{border-color:#76632e;background:#2a2616}",
".wd-exdiv.watch .wd-exdiv-status{color:#ffd45a}",
".wd-exdiv.danger{border-color:#984957;background:#321b28}",
".wd-exdiv.danger .wd-exdiv-status{color:#ff9eab}",
"@media(max-width:640px){.wd-values{grid-template-columns:1fr 1fr}}",
"@media(max-width:640px){.wd-metrics{grid-template-columns:1fr 1fr}}"
].join("\n");document.head.append(css);
const panel=document.createElement("section");panel.className="wd-panel";existing.insertAdjacentElement("afterend",panel);
let sheet=null,selected=(new URLSearchParams(location.search).get("ticker")||"SPY").toUpperCase();
if(selected!=="QQQ")selected="SPY";
const feeds={SPY:{},QQQ:{}};
const el=(tag,klass,text)=>{const x=document.createElement(tag);if(klass)x.className=klass;if(text!==undefined)x.textContent=String(text);return x};
const money=n=>typeof n==="number"&&Number.isFinite(n)?(n<0?"−":"")+"$"+Math.abs(n).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2}):"—";
function getPrice(t){
 const candidates=Object.values(feeds[t]).filter(x=>x&&Number.isFinite(x.price)&&x.price>0&&Number.isFinite(x.time)).sort((a,b)=>b.time-a.time);
 const classified=candidates.map(data=>({data,qualified:window.WTCOptionsReference?.classifyPrice(data,Date.now())||{}}));
 // Prioritize an actual current-session price or verified completed-session
 // reference over a newer out-of-session quote that cannot support advice.
 const chosen=classified.find(x=>x.qualified.live)||classified.find(x=>x.qualified.reference)||classified[0];
 const data=chosen?.data||null;
 const qualified=chosen?.qualified||{};
 const extended=feeds[t].extended||null;
 const extendedState=window.WTCOptionsReference?.classifyExtended(extended,Date.now())||{};
 return {data,valid:qualified.live===true,reference:qualified.reference===true,
   asOf:qualified.asOf||null,extended,
   extendedAvailable:extendedState.available===true,
   extendedPreview:extendedState.preview===true};
}
function line(box,label,val){const x=el("div","wd-line");x.append(el("span","",label),el("strong","",val));box.append(x)}
function metric(box,label,val){const x=el("div","wd-metric");x.append(el("label","",label),el("strong","",val));box.append(x)}
function showCampaign(c){
 const box=el("details","wd-campaign");
 box.append(el("summary","",c.active
   ?"Campaign · "+c.rollCount+" roll"+(c.rollCount===1?"":"s")+" · "+money(c.cashBeforeOutstandingBuyback)+" cash before BTC"
   :"Past campaign · "+c.rollCount+" rolls"));
 box.append(el("p","wd-compact",c.started+" · Rows "+c.sourceRows.join(", ")));
 if(c.active){
  line(box,"Cash before open-call BTC",money(c.cashBeforeOutstandingBuyback));
  line(box,"Closed-leg P&L",money(c.realizedCompletedLegs));
  box.append(el("p","wd-compact","Open call outstanding; cash is not net profit."));
 }else line(box,"Net option P&L",money(c.netRealizedIfCompleted));
 const detail=el("details","wd-why");
 detail.append(el("summary","","Campaign breakdown"));
 line(detail,"Opening credits",money(c.openingCredits));
 line(detail,"Completed BTC costs",money(c.closeDebits));
 if(c.assignmentRows?.length)detail.append(el("p","wd-warn","Assignment/share P&L excluded."));
 detail.append(el("p","wd-small","Roll links inferred from ledger rows."));
 for(const l of c.legs){
  detail.append(el("div","wd-leg","Row "+l.row+" · "+l.contracts+" × $"+l.strike+" · "+l.expiration+" · "+l.status+" · "+(l.realizedPnl===null?"OPEN":money(l.realizedPnl))));
 }
 box.append(detail);
 return box;
}
// A short put is a separate monitoring mode; never feed it into call-roll rules.
function renderPut(rec,p,top,badge,intro,sheetOld){
 const positions=rec.openPositions||[...(rec.openCalls||[]),...(rec.openPuts||[])];
 const leg=positions[0];
 top.firstElementChild.textContent=selected+" · Cash-secured put";
 if(rec.safetyState==="RECONCILE"||positions.length!==1){
   badge.textContent="RECONCILE";badge.className="wd-badge watch";
   intro.textContent="Multiple or uncertain open positions — verify broker.";
   for(const x of positions)panel.append(el("p","wd-compact",x.contracts+" × "+selected+" "+money(x.strike)+" "+(x.optionType==="PUT"?"PUT":"CALL")+" · "+x.expiration+" · Sheet row "+x.sourceRow));
   for(const warning of rec.warnings||[])panel.append(el("p","wd-warn",warning));
   return;
 }
 const strike=Number(leg.strike);
 const spot=p.data?.price;
 const qualified=!sheetOld&&(p.valid||p.reference)&&Number.isFinite(spot);
 const intrinsic=qualified?Math.max(0,strike-spot):null;
 const dte=Math.round((Date.parse(leg.expiration+"T12:00:00Z")-Date.parse(sheet.todayChicago+"T12:00:00Z"))/86400000);
 const mode=!qualified?"DATA CHECK":spot<strike?"ITM · PUT":spot===strike?"ATM · PUT":"OTM · PUT";
 badge.textContent=mode+(qualified&&!p.valid?" · REF":"");
 badge.className="wd-badge "+(!qualified?"watch":spot<=strike?"defense":"normal");
 intro.textContent=sheetOld?"Prior sheet snapshot — refresh before relying on it.":!qualified?"Stock quote unavailable or stale.":p.valid?"Short put · assignment possible":"Market-close reference · not live";
 const m=el("div","wd-metrics");
 metric(m,"Puts",String(leg.contracts));
 metric(m,"Strike",money(strike));
 metric(m,selected+" price"+(!p.valid?" · ref":""),money(spot));
 if(p.extendedAvailable)metric(m,(p.extended.session==="PREMARKET"?"Premarket":"After-hours")+" · Yahoo","≈"+money(p.extended.price));
 metric(m,"Expiration",leg.expiration);
 metric(m,"DTE",Number.isFinite(dte)?String(dte):"—");
 metric(m,"Entry premium",money(leg.entryPrice));
 panel.append(m);
 const advice=el("div","wd-advice");
 advice.append(el("div","wd-advice-title","PUT MONITOR"));
 advice.append(el("div","wd-advice-action",!qualified?"VERIFY DATA":spot<strike?"ASSIGNMENT EXPOSURE":"MONITOR"));
 const v=sheet.fundamentals?.[selected];
 const symbol=selected+leg.expiration.slice(2).replace(/-/g,"")+"P"+String(Math.round(strike*1000)).padStart(8,"0");
 const exact=v?.optionType==="PUT"&&String(v.optionSymbol||"").replace(/\s+/g,"")===symbol&&v.expiration===leg.expiration&&v.strike===strike;
 const quoteTime=Date.parse(String(v?.quoteAt||""));
 const underlyingTime=Date.parse(String(v?.underlyingAt||""));
 const quoteAge=Date.now()-quoteTime;
 const coherent=exact&&Number.isFinite(v?.optionBid)&&Number.isFinite(v?.optionAsk)&&Number.isFinite(v?.optionMid)&&v.optionBid>=0&&v.optionAsk>0&&v.optionAsk>=v.optionBid&&v.optionMid>=v.optionBid&&v.optionMid<=v.optionAsk;
 const live=qualified&&p.valid&&coherent&&v.status==="FRESH"&&quoteAge>=-30000&&quoteAge<=300000&&Number.isFinite(v.underlying)&&Math.abs(v.underlying-spot)/spot<0.005;
 const ref=!sheetOld&&coherent&&quoteAge>=0&&quoteAge<=4*86400000&&((v.source==="yahoo"&&v.status==="DELAYED")||(v.source==="tastytrade"&&["FRESH","STALE"].includes(v.status)));
 const refIntrinsic=Number.isFinite(v?.underlying)?Math.max(0,strike-v.underlying):null;
 const refExtrinsic=ref&&refIntrinsic!==null&&v.optionMid+0.02>=refIntrinsic&&(v.source==="yahoo"&&v.status==="DELAYED"||Math.abs(underlyingTime-quoteTime)<=120000)?Math.max(0,v.optionMid-refIntrinsic):null;
 const values=el("div","wd-values");
 const item=(label,val)=>{
   const box=el("div","wd-value");
   box.append(el("div","wd-value-label",label),el("div","wd-value-price",val));
   values.append(box);
 };
 item("Intrinsic"+(!p.valid?" · ref":""),money(live?v.intrinsic:intrinsic));
 item(live?"Extrinsic · mid":"Extrinsic · ref",live?money(v.extrinsicMid):refExtrinsic!==null?"≈"+money(refExtrinsic):"—");
 item(live?"Buyback ask":v?.source==="yahoo"&&ref?"Ask · delayed":"Ask · last ref",live?money(v.optionAsk):ref?"≈"+money(v.optionAsk):"—");
 advice.append(values);
 const targets=el("div","wd-targets");
 line(targets,"70% BTC ≤",money(leg.takeProfitBuybackPrice));
 line(targets,"Expiry breakeven (before fees)",money(strike-Number(leg.entryPrice)));
 if(qualified)line(targets,"Distance to strike",money(spot-strike));
 if(qualified&&spot<strike)line(targets,"Assignment notional",money(strike*100*leg.contracts));
 advice.append(targets);
 if(live||ref){
   advice.append(el("p","wd-reference-note",(live?"Tastytrade quote":v.source==="yahoo"?"Yahoo delayed estimate":"Last Tastytrade quote")+" · "+new Date(quoteTime).toLocaleString("en-US",{timeZone:"America/Chicago"})+" CT"+(live?"":" · reference only")));
 }else advice.append(el("p","wd-reference-note","Exact put quote unavailable — no estimated buyback price."));
 advice.append(el("p","wd-reference-note","BTC targets/share · no automatic roll or order. Verify actual quote and collateral."));
 panel.append(advice);
}
function render(){
 panel.replaceChildren();
 const top=el("div","wd-top"),badge=el("span","wd-badge","DATA CHECK");
 top.append(el("h2","",selected+" · Position"),badge);panel.append(top);
 const intro=el("p","wd-small");panel.append(intro);
 if(!sheet){intro.textContent="Unlock or refresh Sheets.";return;}
 const rec=sheet.positions?.[selected],history=sheet.campaigns?.[selected];
 if(!rec||!history){intro.textContent="Sheet data missing — refresh.";return;}
 const opened=rec.openCalls||[],active=history.activeCampaigns||[],p=getPrice(selected);
 const leg=opened[0],campaign=leg?active.find(c=>c.sourceRows.includes(leg.sourceRow)):null;
 const age=Date.now()-Date.parse(sheet.readAt);
 // A close-reference panel may remain visible after hours. The historical
 // snapshot is explicitly labeled; new trades still need a fresh Sheets sync.
 const sheetOld=Boolean(sheet.syncError)||!Number.isFinite(age)||age<0||
   age>(p.reference?4*86400000:300000);
 if((rec.openPuts||[]).length||(rec.openPositions||[]).some(x=>x.optionType==="PUT")){
   renderPut(rec,p,top,badge,intro,sheetOld);return;
 }
 const usingReference=p.reference&&!p.valid;
 const needsCheck=rec.safetyState==="RECONCILE"||Boolean(history.warnings?.length)||opened.length>1||
  (opened.length===1&&active.length!==1);
 let mode,reason;
 if(needsCheck){
  mode="RECONCILE";reason="Sheet mismatch — verify broker.";
 }else if(sheetOld){
  mode="DATA CHECK";reason=sheet.syncError?"Sheet refresh failed — prior snapshot only.":"Sheet older than 5m — refresh.";
 }else if(opened.length===0){
  mode="UNCOVERED";reason="No open call logged; verify broker.";
 }else if(campaign&&campaign.rollCount>0){
  mode="DEFENSE";reason="Active roll campaign.";
 }else if(!p.valid&&!p.reference){
  mode="DATA CHECK";reason="Market quote stale — refresh.";
 }else if(p.data.price>=leg.strike){
  mode="DEFENSE";reason="Strike challenged.";
 }else if((leg.strike-p.data.price)/leg.strike<=0.005){
  mode="STRIKE WATCH";reason="Within 0.5% of strike.";
 }else{
  mode="NORMAL";reason="Open call OTM.";
 }
 badge.textContent=mode+(usingReference&&mode!=="DATA CHECK"&&mode!=="RECONCILE"?" · REF":"");
 badge.className="wd-badge "+(mode==="DEFENSE"?"defense":mode==="STRIKE WATCH"||mode==="RECONCILE"?"watch":mode==="NORMAL"?"normal":"");
 intro.textContent=usingReference&&mode!=="DATA CHECK"&&mode!=="RECONCILE"
   ?"Market-close reference · "+p.asOf+" · not live"
   :reason;
 const ambiguousOpens=opened.length>1;
 const m=el("div","wd-metrics");
 metric(m,"Calls",ambiguousOpens?"VERIFY "+opened.reduce((n,x)=>n+Number(x.contracts||0),0):opened.length?String(opened[0].contracts):"0");
 metric(m,"Strike",ambiguousOpens?"MULTIPLE":leg?"$"+Number(leg.strike).toFixed(2):"—");
 metric(m,selected+" price"+(usingReference?" · close ref":""),p.data?"$"+p.data.price.toFixed(2):"—");
 if(p.extendedAvailable)metric(m,(p.extended.session==="PREMARKET"?"Premarket":"After-hours")+" · Yahoo",
   "≈$"+Number(p.extended.price).toFixed(2));
 if(p.data?.source==="yahoo")
   m.append(el("p","wd-reference-note","Yahoo reference · options delayed ≥15m"));
 panel.append(m);
 if(ambiguousOpens){
   const warning=el("div","wd-advice");
   warning.append(el("div","wd-advice-title","LEDGER CONFLICT · CONFIRM BROKER"));
   for(const p of opened){
     warning.append(el("p","wd-compact",p.contracts+" × "+selected+" $"+
       Number(p.strike).toFixed(2)+" · "+p.expiration+" · Sheet row "+p.sourceRow));
   }
   warning.append(el("p","wd-warn","Two open call entries. Confirm which contract was closed before defensive guidance resumes."));
   panel.append(warning);
 }
 // Decision support uses only recorded positions, underlying price, and conditional thresholds.
 // Never equate the short stock-price distance with an executable option mark.
 const valuation=sheet.fundamentals?.[selected]||null;
 const valTime=Date.parse(String(valuation?.quoteAt||""));
 const valSpot=Number(valuation?.underlying);
 const referenceTasty=valuation?.source==="tastytrade"&&valuation?.status==="STALE"&&
   Number.isFinite(valTime)&&Date.now()-valTime>=0&&Date.now()-valTime<=4*86400000&&
   Number.isFinite(Number(valuation.optionBid))&&Number.isFinite(Number(valuation.optionAsk))&&
   Number(valuation.optionBid)>=0&&Number(valuation.optionAsk)>0&&
   Number(valuation.optionBid)<=Number(valuation.optionAsk)&&
   Number.isFinite(Number(valuation.optionMid));
 const valuationYahoo=valuation?.source==="yahoo"&&valuation?.status==="DELAYED"&&
   Number.isFinite(Number(valuation.optionAsk))&&Number.isFinite(Number(valuation.optionMid))&&
   Number.isFinite(Number(valuation.underlying))&&p.data&&
   Math.abs(Number(valuation.underlying)-p.data.price)/p.data.price<0.005;
 const valuationFresh=valuation?.status==="FRESH"&&Number.isFinite(valTime)&&
   Date.now()-valTime>=-30000&&Date.now()-valTime<=300000&&
   p.valid&&Number.isFinite(valSpot)&&Math.abs(valSpot-p.data.price)/p.data.price<0.005;
 const suggested=window.WTCOptionsAdvice?.evaluate({
   ticker:selected,state:mode,position:leg||null,campaign:campaign||null,
   price:p.data?.price,priceValid:p.valid||usingReference,todayChicago:sheet.todayChicago,
   fundamentals:valuationFresh?valuation:null
 });
 if(suggested){
   const advice=el("div","wd-advice");
   advice.append(el("div","wd-advice-title",usingReference?"NEXT MOVE · MARKET CLOSE REF":"NEXT MOVE"));
   if(usingReference)advice.append(el("p","wd-reference-note",
     "Reference only · verify broker before trading"));
   if(Number.isInteger(suggested.urgencyLevel)&&suggested.urgencyLevel>=1&&suggested.urgencyLevel<=3)
     advice.append(el("div","wd-urgency wd-urgency-level-"+suggested.urgencyLevel,"LEVEL "+suggested.urgencyLevel));
   advice.append(el("div","wd-advice-action",suggested.status));
   if(suggested.dte!==null&&leg){
     const pieces=[suggested.dte+" DTE"];
     if(Number.isFinite(suggested.depthITMPct))
       pieces.push(suggested.depthITMPct>0?suggested.depthITMPct.toFixed(2)+"% ITM":"OTM/ATM");
     // Detailed urgency criteria remain under the expandable checklist.
     advice.append(el("p","wd-compact",pieces.join(" · ")));
   }
   if(suggested.nextLevel&&leg){
     const next=suggested.nextLevel;
     const segments=[];
     const formatPrice=n=>"$"+Number(n).toFixed(2);
     if(Number.isFinite(next.price)){
       const gap=next.price-p.data.price;
       segments.push(selected+" ≥ "+formatPrice(next.price)+
         (Number.isFinite(gap)&&gap>0?" (+"+formatPrice(gap)+")":""));
     }
     if(next.calendar?.date){
       const dateLabel=new Date(next.calendar.date+"T12:00:00Z").toLocaleDateString("en-US",
         {month:"short",day:"numeric",timeZone:"UTC"});
       segments.push(dateLabel+
         (Number.isFinite(next.calendar.priceAtLeast)?" if ≥ "+formatPrice(next.calendar.priceAtLeast):""));
     }
     if(segments.length){
       const box=el("div","wd-next-level");
       box.append(el("div","wd-next-level-label","NEXT LEVEL "+(next.priceLevel||next.calendar?.level||"")));
       box.append(el("div","wd-next-level-value",segments.join(" · OR · ")));
       advice.append(box);
     }
   }
   if(leg&&p.extendedPreview&&!needsCheck&&!sheetOld&&mode!=="DATA CHECK"&&mode!=="RECONCILE"){
     const preview=window.WTCOptionsAdvice?.evaluate({
       ticker:selected,state:"DEFENSE",position:leg,campaign:campaign||null,
       price:p.extended.price,priceValid:true,todayChicago:sheet.todayChicago,
       fundamentals:null
     });
     if(preview&&preview.urgencyLevel>=1){
       const b=el("div","wd-ext-watch");
       b.append(el("div","wd-next-level-label",
         (p.extended.session==="PREMARKET"?"PREMARKET":"AFTER-HOURS")+" · YAHOO PREVIEW"));
       b.append(el("strong","","≈$"+p.extended.price.toFixed(2)+" · LEVEL "+preview.urgencyLevel));
       b.append(el("p","wd-small",preview.status+
         (preview.nextLevel?.price?" · Next level ≥ $"+preview.nextLevel.price.toFixed(2):"")));
       b.append(el("p","wd-reference-note","Preview only · no live option quote"));
       advice.append(b);
     }
   }
   if(leg){
     const values=el("div","wd-values");
     const item=(label,val)=>{
       const box=el("div","wd-value");
       box.append(el("div","wd-value-label",label));
       box.append(el("div","wd-value-price",val));
       values.append(box);
     };
     const intrinsic=valuationFresh?valuation.intrinsic:
       (p.data?Math.max(0,p.data.price-Number(leg.strike)):null);
     const formatted=n=>Number.isFinite(n)?"$"+Number(n).toFixed(2):"—";
     item("Intrinsic"+(!p.valid?" · ref":""),formatted(intrinsic));
     item(valuationYahoo?"Extrinsic · est":referenceTasty?"Extrinsic · ref":"Extrinsic · mid",
       valuationFresh?formatted(valuation.extrinsicMid):
       valuationYahoo?"≈"+formatted(valuation.extrinsicMid):
       referenceTasty&&Number.isFinite(Number(valuation.underlying))&&
         Number.isFinite(Date.parse(String(valuation.underlyingAt)))&&
         Math.abs(Date.parse(String(valuation.underlyingAt))-valTime)<=120000&&
         Number(valuation.optionMid)+0.02>=Math.max(0,Number(valuation.underlying)-Number(leg.strike))
         ?"≈"+formatted(Math.max(0,Number(valuation.optionMid)-Math.max(0,Number(valuation.underlying)-Number(leg.strike)))):"—");
     item(valuationYahoo?"Ask · delayed":referenceTasty?"Ask · last ref":"Buyback ask",
       valuationFresh?formatted(valuation.optionAsk):
       (valuationYahoo||referenceTasty)?"≈"+formatted(valuation.optionAsk):"—");
     advice.append(values);
     // Compact, issuer-unverified ex-div line; full detail stays collapsed.
     const exDiv=window.WTCExDividend?.summarize({
       ticker:selected,today:sheet.todayChicago,
       fresh:valuationFresh,
       date:valuation?.dividendNextDate,days:valuation?.dividendDays,
       amount:valuation?.dividendAmount,expiration:leg.expiration,
       itm:p.valid&&p.data.price>Number(leg.strike),
       assignmentSignal:valuationFresh?valuation?.assignmentSignal:null
     });
     if(exDiv){
       const strip=el("div","wd-exdiv "+exDiv.level);
       strip.append(el("span","wd-exdiv-key",exDiv.label),el("strong","wd-exdiv-date",exDiv.value));
       if(exDiv.hint)strip.append(el("span","wd-exdiv-status",exDiv.hint));
       advice.append(strip);
     }
     if(valuationYahoo){
       advice.append(el("p","wd-reference-note","Yahoo option estimate · ≥15m delayed"));
     }
     if(referenceTasty){
       advice.append(el("p","wd-warn","Last tastytrade option bid "+formatted(valuation.optionBid)+
         " · ask "+formatted(valuation.optionAsk)+" · as of "+
         new Date(valTime).toLocaleString("en-US",{timeZone:"America/Chicago"})+
         " CT · STALE REFERENCE ONLY, not an executable buyback quote."));
     }
     if(valuationFresh){
       const fund=valuation.assignmentSignal;
       if(fund==="LOW_TIME_VALUE")
         advice.append(el("p","wd-dividend-risk","Low time value near expiry — assignment review"));
       const context=el("details","wd-why");
       context.append(el("summary","","Option quote / dividend details"));
       const detail=el("p","wd-fund-details",
         "Tastytrade bid "+formatted(valuation.optionBid)+" · ask "+
         formatted(valuation.optionAsk)+" · extrinsic bid "+formatted(valuation.extrinsicBid)+
         " · extrinsic ask "+formatted(valuation.extrinsicAsk));
       context.append(detail);
       if(exDiv?.available){
         const from=el("p","wd-fund-details",exDiv.source+" · "+exDiv.confidence.toLowerCase()+
           (exDiv.conflict?" · Sources disagree; check issuer":""));
         context.append(from);
         if(exDiv.url){
           const link=el("a","wd-fund-details","View issuer calendar");
           link.href=exDiv.url;link.target="_blank";link.rel="noopener noreferrer";
           context.append(link);
         }
       }else context.append(el("p","wd-fund-details","Next ex-date unavailable; verify issuer schedule."));
       context.append(el("p","wd-fund-details","Indicative quotes and dates; no assignment probability or executable roll price. Source timestamps apply."));
       advice.append(context);
     }else{
       // A scheduled ex-dividend date can be shown even without a fresh option quote.
       if(exDiv?.available){
         const context=el("details","wd-why");
         context.append(el("summary","","Dividend source"));
         context.append(el("p","wd-fund-details",exDiv.source+" · "+exDiv.confidence.toLowerCase()));
         if(exDiv.url){
           const link=el("a","wd-fund-details","View issuer calendar");
           link.href=exDiv.url;link.target="_blank";link.rel="noopener noreferrer";
           context.append(link);
         }
         advice.append(context);
       }
       if(!valuationYahoo&&!referenceTasty)advice.append(el("p","wd-reference-note",
         "Option quote unavailable"));
     }
   }
   if(suggested.targets&&leg){
     const targets=el("div","wd-targets");
     if(suggested.targets.campaignRecoveryAsk!==null)
       line(targets,"Campaign flat BTC ≤","$"+suggested.targets.campaignRecoveryAsk.toFixed(2));
     if(suggested.targets.leg70Ask!==null)
       line(targets,"70% BTC ≤","$"+suggested.targets.leg70Ask.toFixed(2));
     advice.append(targets);
     advice.append(el("p","wd-reference-note","BTC targets/share · not live quotes"));
   }
   if(suggested.reason||suggested.conditions?.length){
     const why=el("details","wd-why");
     why.append(el("summary","","Details / trade checklist"));
     if(suggested.reason)why.append(el("p","",suggested.reason));
     if(suggested.urgencyCriteria?.length)why.append(el("p","wd-compact",suggested.urgencyCriteria[0]));
     if(suggested.conditions?.length){
       const list=el("ul","");
       for(const condition of suggested.conditions)list.append(el("li","",condition));
       why.append(list);
     }
     why.append(el("p","wd-limit",suggested.limitation));
     advice.append(why);
   }
   panel.append(advice);
 }
 const text=["Sheet "+new Date(sheet.readAt).toLocaleTimeString()];
 if(p.data)text.push((p.data.source==="yahoo"?"Yahoo":"Quote")+" "+
   new Date(p.data.time).toLocaleTimeString()+(p.valid?"":" (reference only)"));
 if(leg)text.push("Exp "+leg.expiration);
 panel.append(el("p","wd-small",text.join(" · ")));
 if(opened.length&&!p.valid&&!usingReference)
   panel.append(el("p","wd-warn","Quote stale · refresh"));
 if(history.warnings?.length)panel.append(el("p","wd-warn",history.warnings.slice(0,3).join(" ")));
 if(campaign)panel.append(showCampaign(campaign));
 else if(active.length)for(const x of active.slice(0,2))panel.append(showCampaign(x));
 else if(history.recentRollingCampaigns?.length){
  const past=el("details","wd-campaign");past.append(el("summary","","Past roll campaigns"));
  for(const c of history.recentRollingCampaigns)past.append(showCampaign(c));
  panel.append(past);
 }

}
window.addEventListener("wtc:positions",e=>{sheet=e.detail?.positions?e.detail:null;render()});
window.addEventListener("wtc:symbol",e=>{if(["SPY","QQQ"].includes(e.detail?.ticker)){selected=e.detail.ticker;render()}});
window.addEventListener("wtc:market",e=>{
 const x=e.detail||{},t=x.ticker;if(t!=="SPY"&&t!=="QQQ")return;
 if(x.reset){feeds[t]={};render();return;}
 const k=x.kind==="vertex"?"vertex":"quote",ts=Date.parse(String(x.timestamp||""));
 if(k==="quote"){
   if(!x.error&&x.source==="yahoo"&&x.extended&&
      Number.isFinite(Number(x.extended.price))&&Number(x.extended.price)>0)
     feeds[t].extended={...x.extended,price:Number(x.extended.price)};
   else delete feeds[t].extended;
 }
 if(!x.error&&Number.isFinite(Number(x.price))&&Number(x.price)>0){
  feeds[t][k]={price:Number(x.price),time:ts,
    source:x.source==="yahoo"?"yahoo":k==="vertex"?"1-minute candle":"tastytrade"};
 }else delete feeds[t][k];
 if(t===selected)render();
});
setInterval(render,30000);
render();
})();
