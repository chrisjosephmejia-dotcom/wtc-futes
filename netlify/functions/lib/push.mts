import { get0DteStore } from "./0dte-store.mts";

const VAPID_KEY="push/vapid.json";
const SUBJECT="https://wtc-0dte.netlify.app";

// Only load the optional notification transport when a push operation needs it.
// Support both CommonJS default interop and ESM named exports.
async function loadWebPush(){
  const mod:any=await import("web-push");
  const api=[mod.default,mod].find(x=>x&&["generateVAPIDKeys","setVapidDetails","sendNotification"].every(k=>typeof x[k]==="function"));
  if(!api)throw new Error("web-push transport has incompatible exports");
  return api;
}

export async function ensureVapid(){
  const store=get0DteStore();
  let keys:any=await store.get(VAPID_KEY,{type:"json"}).catch(()=>null);
  if(!keys?.publicKey||!keys?.privateKey){
    const webpush=await loadWebPush();
    const generated=webpush.generateVAPIDKeys();
    keys={...generated,subject:SUBJECT,createdAt:new Date().toISOString()};
    await store.setJSON(VAPID_KEY,keys);
  }
  return keys;
}

async function configure(){
  const webpush=await loadWebPush();
  const keys=await ensureVapid();
  webpush.setVapidDetails(keys.subject||SUBJECT,keys.publicKey,keys.privateKey);
  return webpush;
}

export async function getVapidPublicKey(){
  const keys=await ensureVapid();
  return keys.publicKey as string;
}

export async function sendOne(subscription:any,payload:any){
  const webpush=await configure();
  return webpush.sendNotification(subscription,JSON.stringify(payload),{TTL:120,urgency:"high"});
}

export async function sendAll(payload:any){
  const webpush=await configure();
  const store=get0DteStore();
  const listed=await store.list({prefix:"push/sub-"});
  let sent=0,removed=0,failed=0;
  for(const item of listed.blobs){
    const sub=await store.get(item.key,{type:"json"});
    if(!sub)continue;
    try{
      await webpush.sendNotification(sub,JSON.stringify(payload),{TTL:120,urgency:"high"});
      sent++;
    }catch(error:any){
      const code=error?.statusCode;
      if(code===404||code===410){await store.delete(item.key);removed++;}
      else{failed++;console.error("0DTE push failed",item.key,code,error?.message);}
    }
  }
  return {sent,removed,failed,subscribers:listed.blobs.length};
}

export async function pushSubscriberCount(){
  const store=get0DteStore();
  const listed=await store.list({prefix:"push/sub-"});
  return listed.blobs.length;
}
