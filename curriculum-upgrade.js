/* Pure migration from an unfinished saved ReaderCore snapshot to a canonical book.
 * The caller MUST retain the original record under a separate recoverable key first.
 * No storage, audio playback, UI, or ReaderCore.updateBook calls occur here. */
(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports){
  let core;try{core=require('./core.js');}catch(_){try{core=require('../runtime/core.js');}catch(__){}}
  module.exports=factory(core);
 }else root.ReaderCurriculumUpgrade=factory(root.ReaderCore);
})(typeof globalThis!=='undefined'?globalThis:this,function(defaultCore){
'use strict';
const AUDIO=new Set(['readaloud','names','words','listen']);
const CHOICES=new Set(['questions','sentences','review','thinking','order']);
const TILES=new Set(['fill','match','parts','spelling','endings','diagram']);
const clone=value=>value===undefined?undefined:JSON.parse(JSON.stringify(value));
const own=(object,key)=>Object.prototype.hasOwnProperty.call(object||{},key);
const text=value=>(Array.isArray(value)?value.join('\n'):String(value??'')).normalize('NFC').replace(/[\u2018\u2019]/g,"'").replace(/[\u201c\u201d]/g,'"').replace(/\s+/g,' ').trim();
function stable(value){if(value===undefined)return null;if(Array.isArray(value))return value.map(stable);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().filter(k=>value[k]!==undefined).map(k=>[k,stable(value[k])]));return value;}
const key=value=>JSON.stringify(stable(value));
const spoken=i=>text(i.text??i.word??i.name);
const effectiveLock=(state,id)=>!!state.locks?.[id]&&Number(state.locks[id].revision||0)>Number(state.lockResets?.[id]||0);
function parts(i){return Array.isArray(i.parts)?i.parts:Array.isArray(i.units)?i.units:Array.isArray(i.answer)?i.answer:[i.beginning??i.start??i.answer?.start,i.ending??i.end??i.answer?.end];}
function letters(i){return i.letters?.map(v=>typeof v==='string'?v:v.text)||Array.from(String(i.answer??i.word??''));}
function slots(a,i){if(a.type==='parts')return parts(i).map((_,n)=>({id:i.id+(n?':end':':start'),kind:n?'end':'start',index:n}));if(a.type==='spelling')return letters(i).map((_,n)=>({id:i.id+':'+n,kind:'letters',index:n}));return[{id:i.id,kind:'words',index:0}];}
function choicesValid(i){return Array.isArray(i.choices)&&i.choices.length===3&&i.choices.every(v=>typeof v==='string'&&text(v))&&new Set(i.choices.map(text)).size===3&&i.choices.includes(i.answer);}
function upgrade(options){
 const old=options?.oldState,book=options?.book,core=options?.core||defaultCore;
 const fail=reason=>({ok:false,changed:false,state:null,summary:{status:'rejected',reason,requiresSourceArchive:false}});
 if(!old?.snapshot||!old.sid||!old.attemptId||!book?.id||!book.level)return fail('Saved snapshot, student, attempt ID and canonical book are required.');
 if(old.bookId!==book.id||old.level!==book.level||old.snapshot.id!==book.id||old.snapshot.level!==book.level)return fail('The canonical book must have the same story ID and letter level.');
 // Completed work is an historical record, regardless of curriculum or validation changes.
 if(old.completedAt)return{ok:true,changed:false,state:clone(old),summary:{status:'completed-frozen',requiresSourceArchive:false,fromAttemptId:old.attemptId}};
 if(key(old.snapshot)===key(book))return{ok:true,changed:false,state:clone(old),summary:{status:'already-current',requiresSourceArchive:false,fromAttemptId:old.attemptId}};
 if(!core?.create)return fail('ReaderCore.create is required.');
 const date=new Date(typeof options.now==='function'?options.now():options.now??Date.now());
 if(!Number.isFinite(date.getTime()))return fail('Invalid migration date.');
 const at=date.toISOString();
 let next,previous;
 try{
  // Preview guarantees that Core never touches localStorage, ReaderStore or the player.
  next=core.create({book:clone(book),sid:old.sid,preview:true});
  previous=core.create({book:clone(old.snapshot),sid:old.sid,preview:true});
  Object.assign(previous.state,clone(old));
 }catch(error){return fail('ReaderCore could not create an isolated validation session: '+error.message);}
 const known=a=>AUDIO.has(a.type)||CHOICES.has(a.type)||TILES.has(a.type)||a.type==='silent';
 const activityIds=(book.activities||[]).map(a=>a.id);
 const errors=[...next.validation];
 if(new Set(activityIds).size!==activityIds.length)errors.push({reason:'duplicate-activity-id'});
 for(const a of book.activities||[])if(!known(a))errors.push({activityId:a.id,reason:'unsupported-activity-type'});
 if(!activityIds.length||errors.length)return{...fail('The canonical curriculum is not valid.'),summary:{status:'rejected',reason:'The canonical curriculum is not valid.',validation:errors,requiresSourceArchive:false}};
 if(options.attemptId!==undefined&&(typeof options.attemptId!=='string'||!options.attemptId.trim()||options.attemptId===old.attemptId))return fail('A supplied new attempt ID must be nonempty and different from the original.');
 const state=next.state;
 if(options.attemptId)state.attemptId=options.attemptId;
 if(state.attemptId===old.attemptId)state.attemptId+='-curriculum-upgrade';
 state.createdAt=at;
 const summary={status:'upgraded',requiresSourceArchive:true,fromAttemptId:old.attemptId,toAttemptId:state.attemptId,fromVersion:old.snapshot.version??null,toVersion:book.version??null,transferred:{receipts:0,answers:0,placements:0,locks:0},retainedOnlyInSource:{receipts:0,answers:0},reopenedLocks:[],archivedResponses:0,remainingActivities:[],selectedReadPage:0,currentId:null};
 const usedItems=new Set(),usedResponses=new Set(),usedReceipts=new Set(),usedTokens=new Set(),provenance=new Map();
 const coord=(aid,iid)=>JSON.stringify([aid,iid]);
 const origin=(aid,oldAid)=>{if(!provenance.has(aid))provenance.set(aid,new Set());provenance.get(aid).add(oldAid);};
 function picture(i,a,b,phase){
  const value=i.picture??(a.type==='diagram'?a.picture:null)??null;
  if(typeof options.pictureIdentity==='function')return stable(options.pictureIdentity({picture:clone(value),item:clone(i),activity:clone(a),book:b,phase}));
  return stable(value);
 }
 function identity(i,a,b,phase){
  const pic=picture(i,a,b,phase);
  if(AUDIO.has(a.type))return spoken(i)?key([a.type,spoken(i)]):null;
  if(CHOICES.has(a.type))return choicesValid(i)?key([a.type,text(i.prompt??i.text),i.choices.map(text).sort(),text(i.answer),text(i.wh),pic]):null;
  if(a.type==='silent')return spoken(i)?key([a.type,spoken(i),pic]):null;
  if(a.type==='parts')return key([a.type,text(i.word??i.text??i.answer),parts(i).map(text),pic]);
  if(a.type==='spelling')return key([a.type,text(i.word??i.answer),letters(i).map(text),pic]);
  if(a.type==='fill')return key([a.type,text(i.text??i.prompt??[i.before,i.answer,i.after].join(' ')),text(i.before),text(i.after),text(i.answer??i.word),pic]);
  if(a.type==='endings')return key([a.type,text(i.beginning??i.start),text(i.ending??i.answer),pic]);
  if(a.type==='match')return key([a.type,text(i.answer??i.word??i.text),pic]);
  if(a.type==='diagram')return key([a.type,text(i.answer??i.word??i.text),pic,stable(i.point??i.anchor??null)]);
  return null;
 }
 const oldItems=[];
 for(const a of previous.activities)for(const i of a.items||[])oldItems.push({a,i,identity:identity(i,a,old.snapshot,'old'),index:oldItems.length});
 const oldSlotItems=new Map();
 for(const row of oldItems)for(const s of TILES.has(row.a.type)?slots(row.a,row.i):[{id:row.i.id}])oldSlotItems.set(coord(row.a.id,s.id),row);
 for(const a of next.activities)for(const i of a.items||[]){
  const signature=identity(i,a,book,'new');
  if(!signature)continue;
  const candidates=oldItems.filter(r=>r.identity===signature&&!usedItems.has(r.index)).sort((l,r)=>(Number(r.a.id===a.id)-Number(l.a.id===a.id))||(Number(r.i.id===i.id)-Number(l.i.id===i.id))||(l.index-r.index));
  const row=candidates[0];if(!row)continue;
  usedItems.add(row.index);
  if(AUDIO.has(a.type)){
   const receipts=old.receipts?.[row.a.id]?.[row.i.id]||{};
   for(const [eventId,receipt]of Object.entries(receipts)){
    if(!eventId.trim())continue;
    const result=next.heard(a.id,i.id,eventId);
    if(result.ok&&!result.duplicate){state.receipts[a.id][i.id][eventId]=clone(receipt);summary.transferred.receipts++;usedReceipts.add(key([row.a.id,row.i.id,eventId]));origin(a.id,row.a.id);}
   }
  }else if(CHOICES.has(a.type)){
   const value=old.answers?.[row.a.id]?.[row.i.id];
   // Semantic strings only: an old numeric index must never become a new answer.
   if(typeof value!=='string'||!row.i.choices.includes(value))continue;
   const replacement=i.choices.find(v=>text(v)===text(value));
   if(replacement===undefined)continue;
   if(next.answer(a.id,i.id,replacement).ok){usedResponses.add(coord(row.a.id,row.i.id));summary.transferred.answers++;origin(a.id,row.a.id);}
  }else if(a.type==='silent'){
   if(old.answers?.[row.a.id]?.[row.i.id]===true&&next.answer(a.id,i.id,true).ok){usedResponses.add(coord(row.a.id,row.i.id));summary.transferred.answers++;origin(a.id,row.a.id);}
  }else if(TILES.has(a.type)){
   const priorSlots=slots(row.a,row.i),newSlots=slots(a,i);
   for(let n=0;n<newSlots.length;n++){
    const prior=priorSlots[n],target=newSlots[n];if(!prior||prior.kind!==target.kind)continue;
    const value=old.answers?.[row.a.id]?.[prior.id],token=key([row.a.id,value?.tokenId]);
    if(!value||typeof value!=='object'||typeof value.text!=='string'||value.kind!==prior.kind||usedTokens.has(token))continue;
    // Same-position validation is a non-mutating check against the actual old bank and pad type.
    if(!previous.place({activityId:row.a.id,from:{slot:prior.id},toSlot:prior.id}).ok)continue;
    const result=next.place({activityId:a.id,from:{bank:target.kind,text:value.text},toSlot:target.id,kind:target.kind});
    if(result.ok){usedTokens.add(token);usedResponses.add(coord(row.a.id,prior.id));summary.transferred.placements++;origin(a.id,row.a.id);}
   }
  }
 }
 // Only compact changed responses accompany the new attempt. The original complete
 // snapshot, receipts, reports, earlier archives and histories remain in its saved record.
 state.archivedResponses=[];
 for(const [aid,items]of Object.entries(old.answers||{}))for(const [iid,value]of Object.entries(items||{})){
  if(value===null||value===undefined||usedResponses.has(coord(aid,iid)))continue;
  const row=oldSlotItems.get(coord(aid,iid));
  const previousItem=row?Object.fromEntries(['id','prompt','text','word','name','answer','choices','parts','units','beginning','ending','letters','before','after','picture','point','anchor','wh'].filter(k=>own(row.i,k)).map(k=>[k,clone(row.i[k])])):null;
  state.archivedResponses.push({id:state.attemptId+':source-response:'+state.archivedResponses.length,at,sourceAttemptId:old.attemptId,activityId:aid,itemId:iid,type:row?.a.type??null,value:clone(value),previousItem,originalEdit:clone(old.answerEdits?.[aid]?.[iid]??null),reason:'Not transferred: changed, removed, invalid or ambiguous semantic requirement. The original saved attempt remains available.'});
  summary.retainedOnlyInSource.answers++;
 }
 for(const [aid,items]of Object.entries(old.receipts||{}))for(const[iid,receipts]of Object.entries(items||{}))for(const eventId of Object.keys(receipts||{}))if(!usedReceipts.has(key([aid,iid,eventId])))summary.retainedOnlyInSource.receipts++;
 summary.archivedResponses=state.archivedResponses.length;
 // Only a fully satisfied new activity sourced from one genuinely complete, saved
 // old activity may inherit its lock. New visible work always reopens the section.
 let revision=Math.max(date.getTime()*1000,state.snapshotRevision||0,state.cursorRevision||0,...Object.values(state.answerEdits).flatMap(v=>Object.values(v).map(e=>Number(e.at)||0)))+1;
 const fresh=()=>++revision;
 state.locks={};state.lockResets={};
 for(const a of next.activities){
  const sources=[...(provenance.get(a.id)||[])],oldActivity=sources.length===1?previous.activity(sources[0]):null;
  if(oldActivity&&effectiveLock(old,oldActivity.id)&&previous.complete(oldActivity.id)&&next.complete(a.id)){
   state.locks[a.id]={at:old.locks[oldActivity.id].at||at,revision:fresh(),migratedFrom:{attemptId:old.attemptId,activityId:oldActivity.id}};summary.transferred.locks++;
  }else{
   const counterparts=new Set([...sources,...previous.activities.filter(p=>p.id===a.id&&p.type===a.type).map(p=>p.id)]);
   if([...counterparts].some(id=>effectiveLock(old,id))){state.lockResets[a.id]=fresh();summary.reopenedLocks.push(a.id);}
  }
 }
 const oldRead=previous.activities.find(a=>a.type==='readaloud'),newRead=next.activities.find(a=>a.type==='readaloud');
 const selected=Number.isInteger(old.selectedReadPage)?old.selectedReadPage:0;
 const selectedText=oldRead?.items?.[selected]?spoken(oldRead.items[selected]):'';
 const mapped=selectedText?newRead?.items?.findIndex(i=>spoken(i)===selectedText):-1;
 state.selectedReadPage=mapped>=0?mapped:0;state.readPageRevision=fresh();summary.selectedReadPage=state.selectedReadPage;
 const saved=a=>effectiveLock(state,a.id)&&next.complete(a.id);
 summary.remainingActivities=next.activities.filter(a=>!saved(a)).map(a=>a.id);
 state.currentId=summary.remainingActivities[0]||next.activities.at(-1).id;
 state.cursor=state.currentId;state.cursorRevision=fresh();state.snapshotRevision=fresh();state.completedAt=null;
 state.events=[{id:state.attemptId+':curriculum-upgraded',at:fresh(),type:'curriculum-upgraded',detail:{fromAttemptId:old.attemptId,fromVersion:summary.fromVersion,toVersion:summary.toVersion,requiresSourceArchive:true}}];
 state.snapshotHistory=[];state.legacy=[];
 state.migration={type:'canonical-full-story',at,fromAttemptId:old.attemptId,fromVersion:summary.fromVersion,requiresSourceArchive:true};
 summary.currentId=state.currentId;
 return{ok:true,changed:true,state:clone(state),summary};
}
return{upgrade,version:'1.0.0'};
});
