/* Durable shared snapshots, bounded startup, and recoverable attempt conflicts. */
(function(){'use strict';
const records=new Map(),books=new Map(),pending=new Set(),listeners=new Set(),routes=new Map();
const prefix='consolidatedReading_v1:',journal='storyWorkshopPending:',recovered='storyWorkshopRecovered:';
const OPEN_TIMEOUT=1800,WRITE_TIMEOUT=3500;
let db=null,mode='opening',lastError=null,localError=null,settled=false,acceptDatabase=true,readinessReason='opening',lateDatabaseClosed=false,resolveReady,openTimer;
const parse=s=>{try{return JSON.parse(s)}catch{return null}};
const hash=s=>{let h=2166136261;for(let n=0;n<s.length;n++){h^=s.charCodeAt(n);h=Math.imul(h,16777619)}return(h>>>0).toString(36)+':'+s.length};
function local(action,...args){try{const s=window.localStorage;return{ok:true,value:action==='length'?s.length:s[action](...args)}}catch(e){localError=String(e);return{ok:false,value:null}}}
function writable(){const key='storyWorkshopStorageProbe:'+Math.random().toString(36).slice(2),r=local('setItem',key,'1');if(r.ok)local('removeItem',key);return r.ok}
function fallbackMode(){return writable()?'local fallback':'memory only'}
function encode(value){const s=parse(value);if(!s?.snapshot)throw Error('A saved attempt needs its frozen story snapshot.');const book=JSON.stringify(s.snapshot),ref=s.bookId+':'+s.level+':'+hash(book);books.set(ref,book);delete s.snapshot;s.__bookRef=ref;return{record:JSON.stringify(s),ref,book}}
function decode(value){const s=parse(value);if(!s)return null;if(s.__bookRef){const book=books.get(s.__bookRef);if(!book)return null;s.snapshot=parse(book);delete s.__bookRef}return s.snapshot?JSON.stringify(s):null}
function record(key){return records.has(key)?decode(records.get(key)):null}
function getItem(key){key=routes.get(key)||key;return record(key)||local('getItem',journal+key).value||local('getItem',key).value||null}
function listRecoverable(){const result=[];for(const[key,value]of records){if(!key.startsWith(recovered))continue;const s=parse(decode(value)),m=s?.__recovery;if(s)result.push({key,originalKey:m?.originalKey,reason:m?.reason,recoveredAt:m?.at,bookId:s.bookId,level:s.level,sid:s.sid,attemptId:s.attemptId,completedAt:s.completedAt||null,createdAt:s.createdAt||null,title:s.snapshot?.title||s.bookId})}return result}
function statusValue(){return{mode,pending:pending.size,error:lastError,localError,ready:settled,readinessReason,databaseAvailable:!!db,lateDatabaseClosed,recoverable:listRecoverable().length}}
function status(){const s=statusValue();for(const fn of listeners)try{fn(s)}catch{}}
function union(a=[],b=[]){return[...new Map([...a,...b].map(x=>[x?.id||JSON.stringify(x),x])).values()]}
function merge(before,after){
 const a=parse(before),b=parse(after);if(!a)return after;if(!b)return before;if(a.completedAt)return before;
  const s=JSON.parse(JSON.stringify((b.snapshotRevision||0)>=(a.snapshotRevision||0)?b:a));s.__recovery=b.__recovery||a.__recovery;s.answers={};s.answerEdits={};
 const groups=new Set([...Object.keys(a.answers||{}),...Object.keys(b.answers||{}),...Object.keys(a.answerEdits||{}),...Object.keys(b.answerEdits||{})]);
 for(const g of groups){s.answers[g]={};s.answerEdits[g]={};const keys=new Set([...Object.keys(a.answers?.[g]||{}),...Object.keys(b.answers?.[g]||{}),...Object.keys(a.answerEdits?.[g]||{}),...Object.keys(b.answerEdits?.[g]||{})]);for(const k of keys){const x=a.answerEdits?.[g]?.[k],y=b.answerEdits?.[g]?.[k],edit=y&&(!x||(y.at||0)>=(x.at||0))?y:x;if(edit){s.answerEdits[g][k]=edit;if(edit.value!==null&&edit.value!==undefined)s.answers[g][k]=edit.value}else if(b.answers?.[g]?.[k]!==undefined)s.answers[g][k]=b.answers[g][k];else if(a.answers?.[g]?.[k]!==undefined)s.answers[g][k]=a.answers[g][k]}}
 s.receipts={};for(const v of[a,b])for(const[g,items]of Object.entries(v.receipts||{})){s.receipts[g]||={};for(const[k,r]of Object.entries(items))s.receipts[g][k]={...s.receipts[g][k],...r}}
 s.lockResets={};for(const v of[a,b])for(const[k,r]of Object.entries(v.lockResets||{}))s.lockResets[k]=Math.max(Number(s.lockResets[k]||0),Number(r||0));
 s.locks={};for(const v of[a,b])for(const[k,l]of Object.entries(v.locks||{}))if((l.revision||0)>(s.locks[k]?.revision||0))s.locks[k]=l;
 for(const[k,l]of Object.entries(s.locks))if((l.revision||0)<=Number(s.lockResets[k]||0))delete s.locks[k];
 const cursor=(b.cursorRevision||0)>=(a.cursorRevision||0)?b:a;s.currentId=cursor.currentId||cursor.cursor;s.cursor=cursor.cursor||cursor.currentId;s.cursorRevision=cursor.cursorRevision;
 const page=(b.readPageRevision||0)>=(a.readPageRevision||0)?b:a;s.selectedReadPage=page.selectedReadPage;s.readPageRevision=page.readPageRevision;s.completedAt=b.completedAt||a.completedAt||null;
 for(const field of['events','archivedResponses','snapshotHistory','legacy'])s[field]=union(a[field],b[field]);
 s.updatedAt=[a.updatedAt,b.updatedAt].filter(Boolean).sort().at(-1)||s.updatedAt;return JSON.stringify(s);
}
function remember(key,value){const v=encode(value);records.set(key,v.record);return v}
function closeDatabase(){const c=db;db=null;if(c)try{c.close()}catch{}}
function cleanupLocal(key,value){for(const k of[journal+key,key])if(local('getItem',k).value===value)local('removeItem',k)}
function write(key,value,cleanup=[]){
 const encoded=remember(key,value),journaled=local('setItem',journal+key,value).ok;
 if(!db){if(settled)mode=journaled?'local fallback':'memory only';status();return}
 let tx,timer,finished=false;
 const work=new Promise((resolve,reject)=>{
  const finish=(ok,error)=>{if(finished)return;finished=true;clearTimeout(timer);if(ok){cleanupLocal(key,value);for(const[k,v]of cleanup)if(local('getItem',k).value===v)local('removeItem',k);mode='device database';lastError=null;resolve()}else{lastError=String(error||'Database save failed');mode=journaled?'local fallback':'memory only';if(['InvalidStateError','TimeoutError'].includes(error?.name))closeDatabase();reject(error||Error(lastError))}};
  try{tx=db.transaction(['books','attempts'],'readwrite');tx.objectStore('books').put(encoded.book,encoded.ref);tx.objectStore('attempts').put(encoded.record,key);tx.oncomplete=()=>finish(true);tx.onerror=()=>finish(false,tx.error);tx.onabort=()=>finish(false,tx.error||Error('Database transaction aborted'));timer=setTimeout(()=>{const e=Error('Database save timed out; pending work remains in its journal.');e.name='TimeoutError';finish(false,e);try{tx.abort()}catch{}},WRITE_TIMEOUT)}catch(e){finish(false,e)}
 });pending.add(work);status();work.catch(()=>{}).finally(()=>{pending.delete(work);status()});
}
function archive(originalKey,value,reason,cleanup=[]){
 const incoming=parse(value),identity=String(incoming?.attemptId||hash(value)),key=recovered+encodeURIComponent(originalKey)+':'+hash(identity),old=record(key);
 const state=parse(old?merge(old,value):value);state.__recovery={id:'recovered:'+hash(originalKey+identity),originalKey,reason,at:state.__recovery?.at||new Date().toISOString()};write(key,JSON.stringify(state),cleanup);return key;
}
function ingest(key,value,{live=false,cleanup=[]}={}){
 const next=parse(value);if(!next?.snapshot){lastError='An unreadable saved record was left unchanged: '+key;return null}
 const previous=record(key),old=parse(previous);
 if(old?.attemptId&&next.attemptId&&old.attemptId!==next.attemptId)return archive(key,value,'A different attempt exists at the original key; the original attempt was retained.',cleanup);
 write(key,previous?merge(previous,value):value,cleanup);return key;
}
function setItem(key,value){
 if(routes.has(key)){const target=routes.get(key),old=record(target),state=parse(old?merge(old,value):value),meta=parse(old)?.__recovery;if(meta)state.__recovery=meta;write(target,JSON.stringify(state));return}
 ingest(key,value,{live:true});
}
function selectAttempt(originalKey,targetKey=originalKey){
 if(typeof originalKey!=='string'||!originalKey.startsWith(prefix))return{ok:false,reason:'invalid-original-key'};
 if(targetKey===originalKey){routes.delete(originalKey);return{ok:true,key:originalKey,original:true}}
 if(typeof targetKey!=='string'||!targetKey.startsWith(recovered))return{ok:false,reason:'invalid-recovered-key'};
 const target=parse(record(targetKey)||local('getItem',journal+targetKey).value||local('getItem',targetKey).value);
 if(!target?.snapshot||target.__recovery?.originalKey!==originalKey)return{ok:false,reason:'recovered-attempt-does-not-belong-to-original'};
 routes.set(originalKey,targetKey);return{ok:true,key:targetKey,original:false};
}
function localRecords(){const count=local('length');if(!count.ok)return[];const raw=[],journals=[];for(let i=0;i<count.value;i++){const key=local('key',i).value;if(typeof key!=='string')continue;if(key.startsWith(journal)){const k=key.slice(journal.length);if(k.startsWith(prefix)||k.startsWith(recovered))journals.push({key:k,value:local('getItem',key).value,journalKey:key})}else if(key.startsWith(prefix)||key.startsWith(recovered))raw.push({key,value:local('getItem',key).value})}return[...raw,...journals].filter(x=>x.value)}
function loadLocal(entries){for(const e of entries)ingest(e.key,e.value,{cleanup:e.journalKey?[[e.journalKey,e.value]]:[]})}
function all(connection,store){return new Promise((resolve,reject)=>{let done=false;const finish=(ok,value)=>{if(done)return;done=true;ok?resolve(value):reject(value)};try{const tx=connection.transaction(store,'readonly'),req=tx.objectStore(store).openCursor(),out=[];req.onsuccess=()=>{const c=req.result;if(c){out.push([c.key,c.value]);c.continue()}else finish(true,out)};req.onerror=()=>finish(false,req.error);tx.onerror=()=>finish(false,tx.error);tx.onabort=()=>finish(false,tx.error||Error('Database read aborted'))}catch(e){finish(false,e)}})}
function finishReady(reason){if(settled)return;settled=true;readinessReason=reason;clearTimeout(openTimer);resolveReady(statusValue());status()}
function fallback(reason,error){if(settled)return;acceptDatabase=false;closeDatabase();if(error)lastError=String(error);mode=fallbackMode();loadLocal(localRecords());finishReady(reason)}
const ready=new Promise(resolve=>resolveReady=resolve);
openTimer=setTimeout(()=>fallback('database-timeout','Database startup did not finish within '+OPEN_TIMEOUT+' ms. This page is using fallback storage.'),OPEN_TIMEOUT);
try{
 const req=window.indexedDB.open('StoryWorkshopSharedWork',1);
 req.onupgradeneeded=()=>{for(const store of['books','attempts'])if(!req.result.objectStoreNames.contains(store))req.result.createObjectStore(store)};
 req.onblocked=()=>fallback('database-blocked','Another page is preventing the database from opening.');
 req.onerror=()=>fallback('database-error',req.error||'Database opening failed.');
 req.onsuccess=()=>{
  const connection=req.result;if(!acceptDatabase||settled){lateDatabaseClosed=true;try{connection.close()}catch{}status();return}
  db=connection;connection.onversionchange=()=>{if(db===connection){closeDatabase();mode=fallbackMode();lastError='The database changed in another page; new work is using fallback storage.';status()}else try{connection.close()}catch{}};
  Promise.all([all(connection,'books'),all(connection,'attempts')]).then(([savedBooks,savedRecords])=>{if(!acceptDatabase||settled){lateDatabaseClosed=true;try{connection.close()}catch{}return}for(const[k,v]of savedBooks)books.set(k,v);for(const[k,v]of savedRecords)records.set(k,v);mode='device database';lastError=null;loadLocal(localRecords());finishReady('database-ready')}).catch(e=>fallback('database-read-error',e));
 };
}catch(e){fallback('database-unavailable',e)}
window.addEventListener('storage',e=>{if(!e.newValue||!e.key?.startsWith(journal))return;const key=e.key.slice(journal.length);if(!key.startsWith(prefix)&&!key.startsWith(recovered))return;try{ingest(key,e.newValue)}catch(error){lastError=String(error);status()}});
window.ReaderStore={ready,getItem,setItem,selectAttempt,async flush(){await Promise.allSettled([...pending]);return statusValue()},subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn)},listRecoverable,getRecoverable(key){return key.startsWith(recovered)?record(key)||local('getItem',journal+key).value||local('getItem',key).value:null},get status(){return statusValue()},get stats(){return{attempts:[...records.keys()].filter(k=>k.startsWith(prefix)).length,sharedBooks:books.size,recoverable:listRecoverable().length}},version:'2.0-bounded-startup'};
})();

