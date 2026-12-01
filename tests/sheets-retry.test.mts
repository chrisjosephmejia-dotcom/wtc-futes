import test from "node:test";
import assert from "node:assert/strict";
import {SheetsReadError,sheetsBatchGetWithRetry} from "../netlify/functions/lib/sheets-retry.mts";

const response=(status:number,body:unknown={valueRanges:[]})=>
 new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
const fakeWait=async(_ms:number)=>{};
test("temporary 500 from Sheets retries and reads real data",async()=>{
 let calls=0;
 const data={valueRanges:[{values:[["Ticker"]]}]};
 const result=await sheetsBatchGetWithRetry("https://sheets.googleapis.com/fake","secret",{
   request:async()=>{calls++;return calls===1?response(500):response(200,data)},
   wait:fakeWait
 });
 assert.equal(calls,2);
 assert.deepEqual(result,data);
});
test("429/503 may retry but retries are bounded",async()=>{
 let calls=0,waits=0;
 const result=await sheetsBatchGetWithRetry("https://sheets.googleapis.com/fake","secret",{
  request:async()=>{calls++;return calls===1?response(429):calls===2?response(503):response(200,{ok:true})},
  wait:async()=>{waits++;}
 });
 assert.equal(result.ok,true);
 assert.equal(calls,3);
 assert.equal(waits,2);
});
test("403 is an access error, not a 500 outage; no retries",async()=>{
 let calls=0;
 await assert.rejects(
  ()=>sheetsBatchGetWithRetry("https://sheets.googleapis.com/fake","secret",{
    request:async()=>{calls++;return response(403)},wait:fakeWait
  }),
  (e:any)=>e instanceof SheetsReadError&&!e.retryable&&e.status===403&&/Viewer/.test(e.message)
 );
 assert.equal(calls,1);
});
test("persistent 500 is temporary unavailable, never a Viewer permission diagnosis",async()=>{
 let calls=0;
 await assert.rejects(
  ()=>sheetsBatchGetWithRetry("https://sheets.googleapis.com/fake","secret",{
    request:async()=>{calls++;return response(500)},wait:fakeWait
  }),
  (e:any)=>e instanceof SheetsReadError&&e.retryable&&e.status===500&&
      /temporarily unavailable/.test(e.message)&&!/Viewer/.test(e.message)
 );
 assert.equal(calls,3);
});
test("network timeout can recover without inventing a successful read",async()=>{
 let calls=0;
 const result=await sheetsBatchGetWithRetry("https://sheets.googleapis.com/fake","secret",{
   request:async()=>{
    calls++;if(calls===1)throw new DOMException("timeout","TimeoutError");
    return response(200,{ok:true});
   },wait:fakeWait
 });
 assert.equal(calls,2);
 assert.equal(result.ok,true);
});
test("bad JSON from a 200 is retried, not presented as a valid sheet",async()=>{
 let calls=0;
 const result=await sheetsBatchGetWithRetry("https://sheets.googleapis.com/fake","secret",{
   request:async()=>{
    calls++;return calls===1?
      new Response("not JSON",{status:200}):response(200,{valueRanges:[{values:[]}]});
   },wait:fakeWait
 });
 assert.equal(calls,2);
 assert.equal(result.valueRanges.length,1);
});
