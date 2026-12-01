/** Retry transient Google Sheets API errors without logging access tokens or sheet contents. */
export class SheetsReadError extends Error {
  readonly status:number;
  readonly retryable:boolean;
  constructor(status:number, retryable=false) {
    const message=status===401||status===403
      ? "Google Sheets access denied ("+status+"). Check service-account Viewer sharing."
      : status===404
      ? "Google Sheets file not found (404). Check sheet ID and Viewer access."
      : retryable
      ? "Google Sheets temporarily unavailable ("+status+"). Retry the sheet refresh."
      : "Google Sheets read unavailable ("+status+").";
    super(message);
    this.name="SheetsReadError";
    this.status=status;
    this.retryable=retryable;
  }
}
const transientStatus=(status:number)=>[429,500,502,503,504].includes(status);
type Get=(input:string,init:RequestInit)=>Promise<Response>;
export async function sheetsBatchGetWithRetry(
  url:string,token:string,
  deps:{request?:Get; wait?:(ms:number)=>Promise<void>; attempts?:number; timeoutMs?:number}={}
):Promise<any>{
  const request=deps.request||fetch;
  const wait=deps.wait||((ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms)));
  const attempts=Math.min(3,Math.max(1,deps.attempts??3));
  const timeoutMs=deps.timeoutMs??8500;
  let last:SheetsReadError|undefined;
  for(let attempt=0;attempt<attempts;attempt++){
    try{
      const res=await request(url,{
        headers:{Authorization:"Bearer "+token,"Accept":"application/json"},
        signal:AbortSignal.timeout(timeoutMs)
      });
      if(res.ok){
        try{return await res.json();}
        catch{throw new SheetsReadError(502,true);}
      }
      throw new SheetsReadError(res.status,transientStatus(res.status));
    }catch(err:any){
      if(err instanceof SheetsReadError)last=err;
      else if(err?.name==="TimeoutError"||err?.name==="AbortError"||err instanceof TypeError)
        last=new SheetsReadError(503,true);
      else throw err;
      if(!last.retryable||attempt+1===attempts)throw last;
      await wait([250,750][Math.min(attempt,1)]);
    }
  }
  throw last??new SheetsReadError(503,true);
}
