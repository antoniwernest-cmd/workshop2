/* Offline optional prompt recordings. Banks are loaded only when requested. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.ReadingPromptAudio=api;})(typeof globalThis!=='undefined'?globalThis:this,function(root){
'use strict';
const banks=new Map(),pending=new Map(),MAX_BANKS=2,MAX_BYTES=4*1024*1024,TIMEOUT_MS=8000;
let cachedBytes=0;
const bankPattern=/^assets\/prompt-audio\/qa16-[a-z0-9-]+-[a-f0-9]{12}\.js$/;
const clipPattern=/^[a-f0-9]{22}$/;
function touch(path,entry){banks.delete(path);banks.set(path,entry);}
function trim(){while(banks.size>MAX_BANKS||cachedBytes>MAX_BYTES){const first=banks.keys().next().value,entry=banks.get(first);banks.delete(first);cachedBytes-=entry.bytes;}}
function clean(request){root.clearTimeout(request.timer);request.script.onload=null;request.script.onerror=null;request.script.remove();if(pending.get(request.path)===request)pending.delete(request.path);}
function reject(request,message){if(pending.get(request.path)!==request)return;clean(request);request.reject(new Error(message));}
function register(path,clips){
 const request=pending.get(path);if(!request)return false;
 try{
  if(!bankPattern.test(path)||!clips||typeof clips!=='object'||Array.isArray(clips))throw new Error('Invalid prompt audio bank.');
  const names=Object.keys(clips);if(!names.length||names.length>100)throw new Error('Invalid prompt audio bank size.');
  let bytes=0;const safe=Object.create(null);
  for(const name of names){const value=clips[name];if(!clipPattern.test(name)||typeof value!=='string'||!/^data:audio\/mpeg;base64,[A-Za-z0-9+/]+=*$/.test(value))throw new Error('Invalid prompt recording.');safe[name]=value;bytes+=value.length*2;}
  const entry={clips:safe,bytes};if(banks.has(path))cachedBytes-=banks.get(path).bytes;banks.delete(path);
  if(bytes<=MAX_BYTES){banks.set(path,entry);cachedBytes+=bytes;trim();}
  clean(request);request.resolve(safe);return true;
 }catch(error){reject(request,error.message);return false;}
}
function load(path){
 const cached=banks.get(path);if(cached){touch(path,cached);return Promise.resolve(cached.clips);}
 if(pending.has(path))return pending.get(path).promise;
 if(!bankPattern.test(path)||!root.document)return Promise.reject(new Error('Prompt audio bank is unavailable.'));
 let resolve,rejectPromise;const promise=new Promise((yes,no)=>{resolve=yes;rejectPromise=no;}),script=root.document.createElement('script');
 const request={path,promise,resolve,reject:rejectPromise,script,timer:null};pending.set(path,request);
 script.async=true;script.src=path;script.setAttribute('data-prompt-audio-bank',path);
 script.onerror=()=>reject(request,'The prompt recording could not load.');
 script.onload=()=>{if(pending.get(path)===request)reject(request,'The prompt audio bank did not register.');};
 request.timer=root.setTimeout(()=>reject(request,'The prompt recording took too long to load.'),TIMEOUT_MS);
 (root.document.head||root.document.documentElement).appendChild(script);return promise;
}
async function resolve(ref){
 if(typeof ref==='string')return ref;
 if(!ref||!bankPattern.test(ref.bank)||!clipPattern.test(ref.clip))throw new Error('Invalid prompt recording reference.');
 const clips=await load(ref.bank),source=clips[ref.clip];if(!source)throw new Error('The requested prompt recording is missing.');return source;
}
function clearCache(){banks.clear();cachedBytes=0;}
function stats(){return{banks:banks.size,bytes:cachedBytes,inflight:pending.size,maxBanks:MAX_BANKS,maxBytes:MAX_BYTES,timeoutMs:TIMEOUT_MS,paths:[...banks.keys()]};}
return{resolve,register,clearCache,stats};
});
