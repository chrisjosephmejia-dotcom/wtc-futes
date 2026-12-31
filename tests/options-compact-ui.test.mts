import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const read=p=>fs.readFileSync(fileURLToPath(new URL(p,import.meta.url)),"utf8");
const defense=read("../public/options-defense.js");
const sheet=read("../public/position-reader.js");
test("action and urgency stay visible, long explanation is opt-in",()=>{
 assert.match(defense,/wd-advice-action/);
 assert.match(defense,/suggested\.status/);
 assert.match(defense,/suggested\.urgencyLevel/);
 assert.match(defense,/suggested\.urgencyCriteria\[0\]/);
 assert.match(defense,/el\("details","wd-why"\)/);
 assert.match(defense,/el\("summary","","Details \/ trade checklist"\)/);
 assert.match(defense,/why\.append\(el\("p","",suggested\.reason\)\)/);
 assert.doesNotMatch(defense,/advice\.append\(el\("p","",suggested\.reason\)\)/);
});
test("stale tastytrade option quote keeps visible ask with timestamp and no executable claim",()=>{
 assert.match(defense,/referenceTasty/);
 assert.match(defense,/Ask · last ref/);
 assert.match(defense,/STALE REFERENCE ONLY, not an executable buyback quote/);
 assert.match(defense,/Math\.abs\(Date\.parse\(String\(valuation\.underlyingAt\)\)-valTime\)<=120000/);
});
test("buyback prices and the conditional/nonlive label are retained",()=>{
 assert.match(defense,/suggested\.targets\.campaignRecoveryAsk/);
 assert.match(defense,/suggested\.targets\.leg70Ask/);
 assert.match(defense,/not live quotes/);
});
test("campaign details remain accessible under an expandable section",()=>{
 assert.match(defense,/el\("summary","","Campaign breakdown"\)/);
 assert.match(defense,/c\.sourceRows/);
 assert.match(defense,/c\.realizedCompletedLegs/);
});
test("ledger remains explicitly read-only and warns when no position is logged",()=>{
 assert.match(sheet,/Read-only · verify broker/);
 assert.match(sheet,/No open call or put logged · verify broker/);
 assert.match(sheet,/70% BTC/);
 assert.match(sheet,/No orders placed/);
});

test("next escalation price and calendar condition appear without expanding detail",()=>{
 assert.match(defense,/suggested\.nextLevel/);
 assert.match(defense,/NEXT LEVEL/);
 assert.match(defense,/next\.calendar\.priceAtLeast/);
 assert.match(defense,/next\.price-p\.data\.price/);
 assert.match(defense,/segments\.join\(" · OR · "\)/);
});

test("ex-dividend date is visible beneath option values, with details collapsed",()=>{
 const valueIndex=defense.indexOf("advice.append(values)");
 const exDivIndex=defense.indexOf('window.WTCExDividend?.summarize');
 const detailsIndex=defense.indexOf('context.append(el("summary","","Option quote / dividend details"))');
 assert.ok(valueIndex>=0&&exDivIndex>valueIndex&&detailsIndex>exDivIndex);
 assert.match(defense,/advice\.append\(strip\)/);
 assert.match(defense,/wd-exdiv\.danger/);
 assert.match(defense,/wd-exdiv\.watch/);
 assert.doesNotMatch(defense,/Ex-dividend \/ low time value — assignment review/);
});

test("public issuer schedule fallback is displayed even when option quote data is absent",()=>{
 assert.match(defense,/ticker:selected,today:sheet\.todayChicago/);
 assert.match(defense,/window\.WTCExDividend\?\.summarize/);
 assert.match(defense,/if\(exDiv\)/);
 assert.match(defense,/advice\.append\(strip\)/);
 assert.match(defense,/View issuer calendar/);
});

test("core options info is visible; campaign and detail copy are collapsed by default",()=>{
 const html=read("../public/index.html");
 assert.match(defense,/el\("details","wd-campaign"\)/);
 assert.match(defense,/Campaign · /);
 assert.match(defense,/Details \/ trade checklist/);
 assert.match(defense,/BTC targets\/share · not live quotes/);
 assert.match(defense,/suggested\.nextLevel/);
 assert.match(defense,/wd-urgency/);
 assert.match(defense,/wd-exdiv/);
 assert.match(sheet,/wtc-ledger/);
 assert.match(sheet,/<summary>Ledger detail<\/summary>/);
 assert.match(html,/<details class="marketDetails" id="marketDetails">/);
 assert.match(html,/<details class="marketDetails" id="expiryOutlook">/);
 assert.match(html,/Market details · Vertex \/ volatility \/ events/);
 assert.match(html,/<details class="marketFootnote">/);
 assert.doesNotMatch(defense,/As of "\+p\.asOf\+" cash close · Level and price thresholds/);
});

test("one HTML document and one position-reader bootstrap",()=>{
 const html=read("../public/index.html");
 assert.equal(html.split("</html>").length-1,1);
 assert.ok(html.trimEnd().endsWith("</html>"));
 assert.equal(html.split('<script src="/position-reader.js">').length-1,1);
 assert.equal(html.split('<input id="tickerInput"').length-1,1);
});
test("hide unverified expiry picker",()=>{
 const html=read("../public/index.html");
 assert.ok(html.includes('id="expiryCalendarWrap" hidden'));
 assert.ok(html.includes("hidden=!availableDates.length"));
 assert.ok(html.includes("Estimated weekly expiry · broker list unavailable"));
});
test("ambiguous SPY calls remain visible and require reconciliation",()=>{
 assert.ok(defense.includes("const ambiguousOpens=opened.length>1"));
 assert.ok(defense.includes("LEDGER CONFLICT · CONFIRM BROKER"));
 assert.ok(defense.includes('Sheet row "+p.sourceRow'));
 assert.ok(defense.includes("Two open call entries"));
 assert.ok(defense.includes('mode="RECONCILE"'));
});

test("short puts use separate monitoring, before covered-call advice",()=>{
 const branch=defense.indexOf('renderPut(rec,p,top,badge,intro,sheetOld);return;');
 assert.ok(branch>0&&branch<defense.indexOf('window.WTCOptionsAdvice?.evaluate'));
 assert.match(defense,/Math.max\(0,strike-spot\)/);
 assert.match(defense,/v\?\.optionType==="PUT"/);
 assert.match(defense,/Expiry breakeven/);
 assert.match(sheet,/record.openPuts/);
});
