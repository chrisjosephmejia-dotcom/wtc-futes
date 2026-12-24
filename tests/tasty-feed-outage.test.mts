import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root=new URL("../",import.meta.url);
const read=(path:string)=>fs.readFileSync(fileURLToPath(new URL(path,root)),"utf8");
const html=read("public/index.html");
const quote=read("netlify/functions/equity-quote.mts");
const vertex=read("netlify/functions/vertex-signal.mts");
const equity=read("netlify/functions/lib/equity-data.mts");

test("inline dashboard JavaScript parses after feed failure UI changes",()=>{
 const script=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
 assert.ok(script,"expected inlined dashboard controller");
 assert.doesNotThrow(()=>new vm.Script(script,{filename:"options-seller-inline.js"}));
});
test("failed Vertex cannot leave listed expirations loading forever or calendar enabled",()=>{
 assert.match(html,/Expirations unavailable · Tastytrade feed is down/);
 assert.match(html,/expiry\.replaceChildren\(\)/);
 assert.match(html,/expiry\.disabled=true/);
 assert.match(html,/calendar\.disabled=true/);
 assert.match(html,/availableDates=\[\]/);
});
test("frontend distinguishes OAuth rejection from provider outage",()=>{
 assert.match(html,/Tastytrade reconnect needed/);
 assert.match(html,/Market data unavailable/);
 assert.match(html,/Yahoo backup · advisory/);
 assert.match(html,/error\.code=data\.code/);
 assert.match(html,/Tastytrade API grant needs renewal/);
});
test("quote and vertex backends identify rejected OAuth grants without exposing tokens",()=>{
 assert.match(quote,/class TastyAuthorizationError/);
 assert.match(quote,/TASTY_RECONNECT_REQUIRED/);
 assert.match(quote,/TASTY_CONFIG_MISSING/);
 assert.match(vertex,/TASTY_RECONNECT_REQUIRED/);
 assert.match(vertex,/TASTY_FEED_UNAVAILABLE/);
 assert.match(equity,/TASTY_RECONNECT_REQUIRED/);
 assert.doesNotMatch(quote,/console\.log\(.+Token/i);
});
test("both market feeds remain on-demand and trading signals still pause on failure",()=>{
 assert.match(html,/\$\('loadBtn'\)\.addEventListener\('click'/);
 assert.match(html,/WAIT — DATA CHECK/);
 assert.match(html,/NO ACTIVE SIGNAL/);
 assert.match(html,/Quote unavailable/);
});

test("Yahoo fallback is wired into both public quote and Vertex feeds and marked advisory",()=>{
 const equityData=read("netlify/functions/lib/equity-data.mts");
 const vertex=read("netlify/functions/vertex-signal.mts");
 const defensive=read("public/options-defense.js");
 assert.match(quote,/yahooEquityQuote/);
 assert.match(equityData,/yahooEquityBars/);
 assert.match(vertex,/WAIT — YAHOO BACKUP/);
 assert.match(vertex,/formation="NONE"/);
 assert.match(html,/Yahoo backup · advisory/);
 assert.match(html,/not live bid\/ask/);
 assert.match(defensive,/Yahoo option estimate · ≥15m delayed/);
 assert.match(defensive,/optionQuoteConfirmed|valuationYahoo/);
});
