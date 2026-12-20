/* Shared reading state, completion and transactional tile rules. No UI dependencies. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.ReaderCore=api;})(typeof globalThis!=='undefined'?globalThis:this,function(root){
'use strict';
const AUDIO=new Set(['readaloud','names','words','listen']),CHOICES=new Set(['questions','sentences','review','thinking','order']),TILES=new Set(['fill','match','parts','spelling','endings','diagram']);
const clone=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v)),uid=()=>root.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),freeze=x=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.freeze(x);Object.values(x).forEach(freeze);}return x;};
const isSpellingLetter=ch=>typeof ch==='string'&&/^\p{L}+$/u.test(ch);
const soundAlternatives={b:'p',p:'b',d:'t',t:'d',k:'g',g:'k',sh:'ch',ch:'sh',th:'sh',ee:'ea',ea:'ee',ay:'ai',ai:'ay',oi:'oy',oy:'oi',ow:'ou',ou:'ow',oa:'ow',oo:'ou'};
function spellingDistractors(item,units){
 const used=new Set(units.map(unit=>unit.toLowerCase()));
 const word=String(item.word||item.answer).toLowerCase();
 if(word==='toy')return ['s','ay'].filter(unit=>!used.has(unit));
 const alternatives=units.map(unit=>soundAlternatives[unit.toLowerCase()]).filter(Boolean);
 const extra=[...alternatives,'s','m','n','p','t','sh','ay'].find(unit=>!used.has(unit));
 return extra?[extra]:[];
}
function create(options){
 if(!options?.book?.id||!options.book.level||!options.sid)throw Error('ReaderCore needs book.id, book.level and sid');
 const supplied=clone(options.book),preview=!!options.preview,key='consolidatedReading_v1:'+supplied.id+':'+supplied.level+':'+options.sid;
 let storage=options.storage,storageMode=preview?'preview':'local',storageError=null,clock=Date.now()*1000,session;
 const memory=new Map(),fallback={getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v)};
 if(!preview&&!storage){try{storage=root.localStorage;}catch(e){storageError=String(e);}}if(!storage){storage=fallback;if(!preview)storageMode='memory';}
 const revision=()=>clock=Math.max(Date.now()*1000,clock+1);
 const emit=()=>{if(typeof options.onChange==='function')options.onChange(session);};
 const event=(type,detail)=>state.events.push({id:uid(),at:revision(),type,detail:clone(detail)});
 const read=()=>{if(preview)return null;try{const value=storage.getItem(key);return value?JSON.parse(value):null;}catch(e){storageError=String(e);return null;}};
 let state=read();
 if(!state?.snapshot||state.bookId!==supplied.id||state.level!==supplied.level||state.sid!==options.sid){
  state={schemaVersion:1,bookId:supplied.id,level:supplied.level,sid:options.sid,attemptId:uid(),createdAt:new Date().toISOString(),currentId:supplied.activities?.[0]?.id||null,cursor:supplied.activities?.[0]?.id||null,cursorRevision:revision(),answers:{},answerEdits:{},receipts:{},locks:{},lockResets:{},completedAt:null,selectedReadPage:0,readPageRevision:0,snapshot:supplied,snapshotRevision:revision(),events:[],archivedResponses:[],snapshotHistory:[],legacy:clone(supplied.legacy||[])};
 }
 for(const name of ['answers','answerEdits','receipts','locks','lockResets'])state[name]||={};
 state.teacherOverrides||={};
 for(const name of ['events','archivedResponses','snapshotHistory','legacy'])state[name]||=[];
 state.currentId||=state.cursor||state.snapshot.activities?.[0]?.id||null;state.cursor=state.currentId;
 clock=Math.max(clock,state.snapshotRevision||0,state.cursorRevision||0,...Object.values(state.locks).map(l=>l.revision||0),...Object.values(state.lockResets).map(Number),...Object.values(state.answerEdits).flatMap(x=>Object.values(x).map(e=>e.at||0)));
 freeze(state.snapshot);
 const activities=()=>state.snapshot.activities||[],activity=id=>typeof id==='object'?activities().find(a=>a.id===id.id):activities().find(a=>a.id===id),item=(a,id)=>a?.items?.find(i=>i.id===id);
 const answers=id=>state.answers[id]||{},response=(a,i)=>answers(typeof a==='object'?a.id:a)[i];
 function required(a){return a.type==='words'?2:1;}
 function count(aid,iid){return Object.keys(state.receipts[aid]?.[iid]||{}).length;}
 function teacherOverride(aid,iid){return !!state.teacherOverrides?.[aid]?.[iid];}
 function validChoices(i){return Array.isArray(i?.choices)&&i.choices.length===3&&i.choices.every(v=>typeof v==='string')&&new Set(i.choices).size===3;}
 function expectedParts(i){return Array.isArray(i.parts)?i.parts:Array.isArray(i.units)?i.units:Array.isArray(i.answer)?i.answer:[i.beginning??i.start??i.answer?.start,i.ending??i.end??i.answer?.end];}
 function letters(i){const value=i.letters?.map(l=>typeof l==='string'?l:l.text)||[...(String(i.answer??i.word??''))];return value;}
 function slotSpecs(a){
  const result=new Map();for(const i of a?.items||[]){
   if(a.type==='parts'){const values=expectedParts(i);result.set(i.id+':start',{kind:'start',answer:values[0],item:i});result.set(i.id+':end',{kind:'end',answer:values[1],item:i});}
   else if(a.type==='spelling')letters(i).forEach((v,n)=>{if(isSpellingLetter(v))result.set(i.id+':'+n,{kind:'letters',answer:v,item:i});});
   else result.set(i.id,{kind:'words',answer:i.answer??i.ending??i.word??i.text,item:i});
  }return result;
 }
 function bankTokens(a){
  const banks=Array.isArray(a.bank)?{words:a.bank}:a.bank||{},result=[];
  for(const [bank,list]of Object.entries(banks)){if(!Array.isArray(list))continue;list.forEach((v,i)=>{const t=typeof v==='string'?{id:bank+'-'+i,text:v}:v;if(t&&typeof t.text==='string')result.push({tokenId:String(t.id??bank+'-'+i),text:t.text,kind:t.kind||bank,bank});});}
  // Each spelling word owns its complete letter inventory. Keep legacy bank
  // tokens valid for saved responses, but do not draw new letters from that
  // shared pool: another word must never use up this word's copies.
  if(a.type==='spelling')for(const i of a.items||[]){
   const units=letters(i);
   units.forEach((text,n)=>{if(isSpellingLetter(text))result.push({tokenId:'spelling:'+i.id+':'+n+':'+encodeURIComponent(text),text,kind:'letters',bank:'letters',itemId:i.id});});
   if(a.soundCards)spellingDistractors(i,units).forEach((text,n)=>{
    result.push({tokenId:'spelling:'+i.id+':extra:'+n+':'+encodeURIComponent(text),text,kind:'letters',bank:'letters',itemId:i.id,distractor:true});
   });
  }
  return result;
 }
 function validTile(a,slot,value){const spec=slotSpecs(a).get(slot);return !!spec&&!!value&&typeof value==='object'&&typeof value.text==='string'&&value.kind===spec.kind&&bankTokens(a).some(t=>t.tokenId===value.tokenId&&t.text===value.text&&t.kind===value.kind&&(!t.itemId||t.itemId===spec.item.id));}
 function spellingBank(aid,iid){
  const a=activity(aid),i=item(a,iid);
  if(a?.type!=='spelling'||!i)return [];
  const remaining=new Map;
  for(const text of letters(i))if(isSpellingLetter(text))remaining.set(text,(remaining.get(text)||0)+1);
  const values=Object.values(answers(a.id)).filter(v=>v&&typeof v==='object');
  const copies=new Map;
  for(const v of values)copies.set(v.tokenId,(copies.get(v.tokenId)||0)+1);
  for(const [slot,spec] of slotSpecs(a))if(spec.item.id===iid){
   const v=response(a.id,slot);
   if(validTile(a,slot,v)&&copies.get(v.tokenId)===1&&remaining.has(v.text))remaining.set(v.text,Math.max(0,remaining.get(v.text)-1));
  }
  const available=[];
  for(const t of bankTokens(a)){
   if(t.itemId!==iid||copies.has(t.tokenId))continue;
   if(t.distractor){available.push(t);continue}
   if((remaining.get(t.text)||0)>0){
    available.push(t);
    remaining.set(t.text,remaining.get(t.text)-1);
   }
  }
  return available;
 }
 function spellingWordComplete(aid,iid){const a=activity(aid);if(a?.type!=='spelling')return false;const slots=[...slotSpecs(a)].filter(([,spec])=>spec.item.id===iid).map(([slot])=>slot),values=slots.map(slot=>response(a.id,slot));return slots.length>0&&slots.every(slot=>validTile(a,slot,response(a.id,slot)))&&new Set(values.map(v=>v?.tokenId)).size===values.length;}
 function complete(id){
  const a=activity(id);if(!a||!Array.isArray(a.items)||!a.items.length)return false;
  if(AUDIO.has(a.type))return a.items.every(i=>count(a.id,i.id)>=required(a)||teacherOverride(a.id,i.id));
  if(a.type==='silent')return a.items.every(i=>response(a.id,i.id)===true);
  if(CHOICES.has(a.type))return a.items.every(i=>validChoices(i)&&typeof response(a.id,i.id)==='string'&&i.choices.includes(response(a.id,i.id)));
  if(TILES.has(a.type)){const specs=slotSpecs(a),values=[...specs.keys()].map(s=>response(a.id,s));return specs.size>0&&[...specs.keys()].every(s=>validTile(a,s,response(a.id,s)))&&new Set(values.map(t=>t.tokenId)).size===values.length;}
  return false;
 }
 const locked=id=>!!state.locks[id]&&Number(state.locks[id].revision||0)>Number(state.lockResets[id]||0);
 const saved=id=>locked(id)&&complete(id);
 const firstUnfinished=()=>activities().find(a=>!saved(a.id));
 function canOpen(id){const a=activity(id);if(!a)return false;if(preview||state.completedAt)return true;const first=firstUnfinished();return !first||activities().indexOf(a)<=activities().indexOf(first);}
 function stopAudio(){if(typeof options.onNavigate==='function')options.onNavigate(session);else root.ReaderAudio?.stop?.();}
 function setCursor(id){if(state.currentId!==id){stopAudio();state.currentId=id;state.cursor=id;state.cursorRevision=revision();}}
 function edit(aid,iid,value){state.answers[aid]||={};state.answerEdits[aid]||={};if(value===null||value===undefined)delete state.answers[aid][iid];else state.answers[aid][iid]=clone(value);state.answerEdits[aid][iid]={at:revision(),value:clone(value??null)};}
 function unionById(a,b){return [...new Map([...a,...b].map(x=>[x.id||JSON.stringify(x),x])).values()];}
 function merge(other){
  if(!other||other.attemptId!==state.attemptId)return;
  if((other.snapshotRevision||0)>(state.snapshotRevision||0)){state.snapshot=freeze(clone(other.snapshot));state.snapshotRevision=other.snapshotRevision;}
  for(const [aid,items]of Object.entries(other.answerEdits||{}))for(const[iid,e]of Object.entries(items)){
   const local=state.answerEdits[aid]?.[iid];if(!local||(e.at||0)>(local.at||0)){state.answerEdits[aid]||={};state.answerEdits[aid][iid]=clone(e);state.answers[aid]||={};if(e.value===null||e.value===undefined)delete state.answers[aid][iid];else state.answers[aid][iid]=clone(e.value);}
  }
  // Early compatible snapshots may have answers without field edit metadata.
  for(const[aid,items]of Object.entries(other.answers||{}))for(const[iid,value]of Object.entries(items))if(!state.answerEdits[aid]?.[iid]&&state.answers[aid]?.[iid]===undefined){state.answers[aid]||={};state.answers[aid][iid]=clone(value);}
  for(const[aid,items]of Object.entries(other.receipts||{})){state.receipts[aid]||={};for(const[iid,receipts]of Object.entries(items))state.receipts[aid][iid]={...receipts,...state.receipts[aid][iid]};}
  for(const[aid,items]of Object.entries(other.teacherOverrides||{})){
   state.teacherOverrides[aid]||={};
   for(const[iid,entry]of Object.entries(items))if((entry?.revision||0)>(state.teacherOverrides[aid][iid]?.revision||0))state.teacherOverrides[aid][iid]=clone(entry);
  }
  for(const[id,rev]of Object.entries(other.lockResets||{}))state.lockResets[id]=Math.max(Number(state.lockResets[id]||0),Number(rev||0));
  for(const[id,l]of Object.entries(other.locks||{}))if((l.revision||0)>(state.locks[id]?.revision||0))state.locks[id]=clone(l);
  for(const[id,l]of Object.entries(state.locks))if((l.revision||0)<=Number(state.lockResets[id]||0))delete state.locks[id];
  if((other.cursorRevision||0)>(state.cursorRevision||0)){state.currentId=other.currentId||other.cursor;state.cursor=state.currentId;state.cursorRevision=other.cursorRevision;}
  if((other.readPageRevision||0)>(state.readPageRevision||0)){state.selectedReadPage=other.selectedReadPage;state.readPageRevision=other.readPageRevision;}
  state.completedAt=state.completedAt||other.completedAt||null;
  for(const field of ['events','archivedResponses','snapshotHistory','legacy'])state[field]=unionById(state[field]||[],other[field]||[]);
  clock=Math.max(clock,other.snapshotRevision||0,other.cursorRevision||0,...Object.values(other.locks||{}).map(l=>l.revision||0),...Object.values(other.lockResets||{}).map(Number),...Object.values(other.answerEdits||{}).flatMap(x=>Object.values(x).map(e=>e.at||0)));
 }
 function sync(){if(!preview)merge(read());}
 function persist(){
  if(preview)return{ok:true,persistent:false,preview:true};
  sync();repairInternal();state.updatedAt=new Date().toISOString();state.storageError=storageError;
  const json=JSON.stringify(state);memory.set(key,json);
  try{storage.setItem(key,json);storageError=null;return{ok:true,persistent:storageMode!=='memory'};}catch(e){storageError=String(e);state.storageError=storageError;storageMode='memory';return{ok:false,persistent:false,reason:'storage-error',error:storageError};}
 }
 function resetLock(id,reason){state.lockResets[id]=revision();delete state.locks[id];event('lock-reopened',{activityId:id,reason});}
 function repairTileAnswers(a){
  if(!TILES.has(a.type)||!state.answers[a.id])return false;
  const specs=slotSpecs(a),tokens=bankTokens(a),byId=new Map(tokens.map(t=>[t.tokenId,t])),used=new Set(),pending=[];let repaired=false;
  const valid=(slot,value)=>{const spec=specs.get(slot),t=byId.get(value?.tokenId);return !!spec&&!!t&&value.text===t.text&&value.kind===spec.kind&&t.kind===spec.kind&&(!t.itemId||t.itemId===spec.item.id);};
  const retainOriginal=(slot,value,reason)=>{state.archivedResponses.push({id:uid(),at:new Date().toISOString(),activityId:a.id,itemId:slot,value:clone(value),reason});repaired=true;};
  // Removed pads must not hide a bank copy. Keep their original responses in
  // history, and write a field tombstone so an older tab cannot restore them.
  for(const[slot,value]of Object.entries(answers(a.id)))if(!specs.has(slot)){retainOriginal(slot,value,'Saved tile belonged to a pad that is no longer present.');edit(a.id,slot,null);}
  // Keep the latest valid placement of each physical tile first. A per-field
  // merge from two tabs can otherwise leave every pad looking filled while
  // two pads secretly share one tile ID, permanently disabling Lock & save.
  const entries=[...specs.keys()].filter(slot=>response(a.id,slot)!==undefined&&response(a.id,slot)!==null).sort((x,y)=>(state.answerEdits[a.id]?.[y]?.at||0)-(state.answerEdits[a.id]?.[x]?.at||0));
  for(const slot of entries){const value=response(a.id,slot);if(valid(slot,value)&&!used.has(value.tokenId))used.add(value.tokenId);else pending.push([slot,value]);}
  for(const[slot,value]of pending){
   const spec=specs.get(slot),text=typeof value==='string'?value:value?.text,kind=typeof value==='object'?value?.kind:spec.kind;
   const replacement=(!kind||kind===spec.kind)&&tokens.find(t=>t.text===text&&t.kind===spec.kind&&!used.has(t.tokenId)&&(!t.itemId||t.itemId===spec.item.id));
   retainOriginal(slot,value,replacement?'Saved tile copy repaired without changing its visible answer.':'Saved tile could not be used on this pad; only this pad was reopened.');
   if(replacement){used.add(replacement.tokenId);edit(a.id,slot,{tokenId:replacement.tokenId,text:replacement.text,kind:replacement.kind});}else edit(a.id,slot,null);
  }
  if(repaired)event('saved-tiles-repaired',{activityId:a.id});return repaired;
 }
 function repairInternal(){
  if(preview||state.completedAt)return false;let changed=false;
  for(const a of activities())if(repairTileAnswers(a))changed=true;
  for(const a of activities())if(locked(a.id)&&!complete(a.id)){resetLock(a.id,'Remaining visible responses or completed recordings are required.');changed=true;}
  const first=firstUnfinished();if(!activity(state.currentId)||!canOpen(state.currentId)){setCursor(first?.id||activities()[0]?.id||null);changed=true;}
  return changed;
 }
 function mutable(a){if(!a)return{ok:false,reason:'unknown-activity'};if(state.completedAt&&!preview)return{ok:false,reason:'completed-attempt'};if(!canOpen(a.id))return{ok:false,reason:'activity-locked'};if(locked(a.id)&&!preview)return{ok:false,reason:'activity-saved'};return null;}
 function changed(type,detail){event(type,detail);const result=persist();emit();return result;}
 function answer(aid,iid,value){
  sync();repairInternal();const a=activity(aid),error=mutable(a);if(error)return error;
  const i=item(a,iid);if(!i)return{ok:false,reason:'unknown-item'};
  if(CHOICES.has(a.type)){if(!validChoices(i))return{ok:false,reason:'requires-three-choices'};if(value!==null&&value!==''&&!(typeof value==='string'&&i.choices.includes(value)))return{ok:false,reason:'invalid-choice'};}
  else if(a.type==='silent'){if(![true,false,null].includes(value))return{ok:false,reason:'invalid-acknowledgement'};value=value===true?true:null;}
  else if(TILES.has(a.type)){const spec=slotSpecs(a).get(iid);if(!spec)return{ok:false,reason:'unknown-slot'};return place({activityId:aid,from:{bank:spec.kind,tokenId:value?.tokenId,text:typeof value==='string'?value:value?.text},toSlot:iid});}
  else return{ok:false,reason:'use-completed-playback'};
  edit(aid,iid,value===''?null:value);const stored=changed('answer',{activityId:aid,itemId:iid});return{ok:true,persisted:stored.ok};
 }
 function teacherFillPage({itemIds}={}){
  if(typeof options.teacherAuditAllowed!=='function'||!options.teacherAuditAllowed())return{ok:false,reason:'teacher-override-required'};
  sync();
  repairInternal();
  const a=activity(state.currentId),error=mutable(a);
  if(error)return error;
  if(!Array.isArray(itemIds)||!itemIds.length)return{ok:false,reason:'no-visible-items'};
  const ids=[...new Set(itemIds)];
  if(ids.some(id=>!item(a,id)))return{ok:false,reason:'unknown-item'};
  const selected=new Set(ids),edits=[];
  if(CHOICES.has(a.type)){
   for(const id of ids){
    const i=item(a,id);
    if(!validChoices(i)||!i.choices.includes(i.answer))return{ok:false,reason:'invalid-answer-key',itemId:id};
    edits.push([id,i.answer]);
   }
  }else if(a.type==='silent'){
   for(const id of ids)edits.push([id,true]);
  }else if(TILES.has(a.type)){
   const specs=slotSpecs(a),tokens=bankTokens(a);
   const targets=[...specs].filter(([,spec])=>selected.has(spec.item.id));
   if(!targets.length)return{ok:false,reason:'no-answer-slots'};
   const used=new Set([...specs].filter(([,spec])=>!selected.has(spec.item.id)).map(([slot])=>response(a.id,slot)?.tokenId).filter(Boolean));
   for(const[slot,spec]of targets){
    const token=tokens.find(t=>t.text===spec.answer&&t.kind===spec.kind&&!used.has(t.tokenId)&&(!t.itemId||t.itemId===spec.item.id));
    if(!token)return{ok:false,reason:'answer-tile-unavailable',itemId:spec.item.id,slot};
    used.add(token.tokenId);
    edits.push([slot,{tokenId:token.tokenId,text:token.text,kind:token.kind}]);
   }
  }else if(!AUDIO.has(a.type))return{ok:false,reason:'unsupported-activity'};

  for(const[slot,value]of edits){
   const previous=response(a.id,slot);
   if(same(previous,value))continue;
   if(previous!==undefined&&previous!==null)state.archivedResponses.push({id:uid(),at:new Date().toISOString(),activityId:a.id,itemId:slot,value:clone(previous),reason:'Teacher override filled the correct answer.'});
   edit(a.id,slot,value);
  }
  if(AUDIO.has(a.type)){
   state.teacherOverrides[a.id]||={};
   for(const id of ids)if(count(a.id,id)<required(a)){
    state.teacherOverrides[a.id][id]={revision:revision(),at:new Date().toISOString(),reason:'Teacher audit override'};
   }
  }
  const stored=changed('teacher-filled-page',{activityId:a.id,itemIds:ids,answers:edits.length,audioOverride:AUDIO.has(a.type)});
  return{ok:stored.ok,persisted:stored.ok,remaining:!complete(a.id)};
 }
 function teacherFillStory(){
  if(typeof options.teacherAuditAllowed!=='function'||!options.teacherAuditAllowed())return{ok:false,reason:'teacher-override-required'};
  sync();repairInternal();const a=activities().find(x=>x.type==='readaloud');
  if(!a)return{ok:true,noListeningRequirement:true};
  if(state.completedAt&&!preview)return{ok:true,alreadyCompleted:true};
  state.teacherOverrides[a.id]||={};
  for(const i of a.items)if(count(a.id,i.id)<required(a)&&!teacherOverride(a.id,i.id))state.teacherOverrides[a.id][i.id]={revision:revision(),at:new Date().toISOString(),reason:'Teacher marked story pages listened during audit'};
  const stored=changed('teacher-filled-story',{activityId:a.id,itemIds:a.items.map(i=>i.id),audioOverride:true});
  if(state.currentId===a.id){const next=lockAndNext();return {...next,persisted:stored.ok&&next.persisted!==false};}
  return{ok:true,persisted:stored.ok};
 }
 function heard(aid,iid,eventId){
  sync();repairInternal();const a=activity(aid);if(!a||!AUDIO.has(a.type)||!item(a,iid))return{ok:false,reason:'not-listening-item'};
  if(state.completedAt&&!preview)return{ok:false,reason:'completed-attempt'};if(!canOpen(aid))return{ok:false,reason:'activity-locked'};if(typeof eventId!=='string'||!eventId.trim())return{ok:false,reason:'completion-event-required'};
  state.receipts[aid]||={};state.receipts[aid][iid]||={};if(state.receipts[aid][iid][eventId])return{ok:true,duplicate:true};
  state.receipts[aid][iid][eventId]={at:revision()};const stored=changed('audio-completed',{activityId:aid,itemId:iid,eventId});return{ok:true,persisted:stored.ok,count:count(aid,iid)};
 }
 function place({activityId,from,toSlot,kind}){
  sync();repairInternal();const a=activity(activityId),error=mutable(a);if(error)return error;if(!TILES.has(a.type))return{ok:false,reason:'not-tile-activity'};
  const specs=slotSpecs(a),sourceSlot=from?.slot,source=sourceSlot?response(a.id,sourceSlot):null,targetSpec=specs.get(toSlot);
  if(sourceSlot===toSlot&&source&&validTile(a,sourceSlot,source))return{ok:true,unchanged:true};
  if(sourceSlot&&!source)return{ok:false,reason:'empty-source'};
  // Return a placed token to its bank; the rest of the work remains unchanged.
  if(sourceSlot&&(toSlot===null||toSlot===undefined)){edit(a.id,sourceSlot,null);changed('tile-returned',{activityId,sourceSlot});return{ok:true};}
  if(!targetSpec)return{ok:false,reason:'unknown-slot'};
  if(a.type==='spelling'&&sourceSlot&&specs.get(sourceSlot)?.item.id!==targetSpec.item.id)return{ok:false,reason:'different-spelling-word'};
  let token;
  if(sourceSlot){if(!validTile(a,sourceSlot,source))return{ok:false,reason:'invalid-source'};token=clone(source);}
  else{
   const bank=from?.bank;if(!['start','end','words','letters'].includes(bank))return{ok:false,reason:'unknown-bank'};
   const candidates=bankTokens(a).filter(t=>t.bank===bank),requested=candidates.find(t=>from.tokenId!==undefined?t.tokenId===String(from.tokenId):t.text===from.text);
   if(!requested)return{ok:false,reason:'unknown-token'};
   const used=new Map(Object.entries(answers(a.id)).filter(([s,v])=>specs.has(s)&&v&&typeof v==='object').map(([s,v])=>[v.tokenId,s]));
   const available=a.type==='spelling'?spellingBank(a.id,targetSpec.item.id):candidates;
   const currentValue=response(a.id,toSlot);if(a.type==='spelling'&&currentValue?.text===requested.text&&validTile(a,toSlot,currentValue))return{ok:true,unchanged:true};
   token=available.find(t=>t.text===requested.text&&t.kind===requested.kind&&!used.has(t.tokenId));
   if(!token){if(used.get(requested.tokenId)===toSlot&&sourceSlot===undefined)return{ok:true,unchanged:true};return{ok:false,reason:'no-unused-equivalent-copy'};}
   token={tokenId:token.tokenId,text:token.text,kind:token.kind};
  }
  if(token.kind!==targetSpec.kind||(kind!==undefined&&kind!==token.kind))return{ok:false,reason:'incompatible-kind'};
  const existing=response(a.id,toSlot);
  if(sourceSlot&&existing&&!validTile(a,toSlot,existing))return{ok:false,reason:'invalid-destination'};
  if(sourceSlot&&existing&&existing.kind!==specs.get(sourceSlot)?.kind)return{ok:false,reason:'incompatible-swap'};
  // All validation occurs before the first field edit. Bank drops never move a token from another pad.
  if(sourceSlot){if(existing)edit(a.id,sourceSlot,existing);else edit(a.id,sourceSlot,null);}
  edit(a.id,toSlot,token);const stored=changed('tile-placed',{activityId,sourceSlot:sourceSlot||null,toSlot,tokenId:token.tokenId});return{ok:true,persisted:stored.ok};
 }
 function open(id,{force=false}={}){sync();repairInternal();if(!activity(id))return{ok:false,reason:'unknown-activity'};if(!(preview&&force)&&!canOpen(id))return{ok:false,reason:'activity-locked'};setCursor(id);changed('activity-opened',{activityId:id});return{ok:true};}
 function lockAndNext(){
  sync();if(repairInternal())persist();const a=activity(state.currentId);if(!a)return{ok:false,reason:'unknown-activity'};
  if(preview){const next=activities()[activities().indexOf(a)+1];if(next){setCursor(next.id);emit();return{ok:true,next:next.id,preview:true};}return finishPreview();}
  if(state.completedAt)return{ok:true,finished:true,completedAt:state.completedAt};
  if(!complete(a.id))return{ok:false,reason:'incomplete',activityId:a.id};
  if(!locked(a.id))state.locks[a.id]={at:new Date().toISOString(),revision:revision()};
  const next=firstUnfinished();if(next)setCursor(next.id);else{stopAudio();state.completedAt=new Date().toISOString();}
  const stored=changed('lock-and-next',{activityId:a.id,next:next?.id||null,finished:!next});
  return{ok:true,activityId:a.id,next:next?.id||null,finished:!next,persisted:stored.ok};
 }
 function score(){
  const rows=activities().map(a=>{
   let items=[];
   if(CHOICES.has(a.type))items=a.items.map(i=>({id:i.id,response:response(a.id,i.id),answer:i.answer,answered:validChoices(i)&&i.choices.includes(response(a.id,i.id)),correct:response(a.id,i.id)===i.answer}));
   else if(TILES.has(a.type))items=[...slotSpecs(a)].map(([slot,s])=>({id:slot,response:response(a.id,slot)?.text,answer:s.answer,answered:validTile(a,slot,response(a.id,slot)),correct:validTile(a,slot,response(a.id,slot))&&response(a.id,slot).text===s.answer}));
   return{id:a.id,type:a.type,assessed:CHOICES.has(a.type)||TILES.has(a.type),total:items.length,answered:items.filter(i=>i.answered).length,correct:items.filter(i=>i.answered&&i.correct).length,complete:complete(a.id),saved:saved(a.id),items};
  });
  return{total:rows.reduce((n,r)=>n+r.total,0),answered:rows.reduce((n,r)=>n+r.answered,0),correct:rows.reduce((n,r)=>n+r.correct,0),completeActivities:rows.filter(r=>r.complete).length,lockedActivities:rows.filter(r=>r.saved).length,totalActivities:rows.length,done:!!state.completedAt,activities:rows};
 }
 function finishPreview(){if(!preview)return{ok:false,reason:'not-preview'};stopAudio();state.previewFinished=true;emit();return{ok:true,finished:true,preview:true};}
 function setReadPage(index){sync();const a=activities().find(a=>a.type==='readaloud');if(!a||!Number.isInteger(index)||index<0||index>=a.items.length)return{ok:false,reason:'invalid-page'};if(index!==state.selectedReadPage)stopAudio();state.selectedReadPage=index;state.readPageRevision=revision();changed('read-page',{index});return{ok:true};}
 function updateBook(next){
  sync();if(preview)return{ok:false,reason:'preview-snapshot'};if(state.completedAt)return{ok:false,reason:'completed-attempt-frozen'};
  if(next?.id!==state.bookId||next.level!==state.level)return{ok:false,reason:'different-book'};
  const old=state.snapshot,newActivities=[],oldMap=new Map(activities().map(a=>[a.id,a]));
  state.snapshotHistory.push({id:uid(),at:new Date().toISOString(),snapshot:clone(old)});
  for(const a of next.activities||[]){
   const prior=oldMap.get(a.id);if(prior&&saved(a.id)){newActivities.push(clone(prior));continue;}
   if(prior)for(const i of prior.items||[]){const value=response(a.id,i.id),replacement=(a.items||[]).find(x=>x.id===i.id);if(value!==undefined&&!same(i,replacement)){state.archivedResponses.push({id:uid(),at:new Date().toISOString(),activityId:a.id,itemId:i.id,value:clone(value),previousItem:clone(i),reason:'Curriculum item changed; original semantic response retained.'});if(CHOICES.has(a.type)&&(!replacement||!validChoices(replacement)||!replacement.choices.includes(value)))edit(a.id,i.id,null);}}
   newActivities.push(clone(a));
  }
  // Preserve removed activities and their original work; no historical responses disappear.
  for(const a of old.activities||[])if(!newActivities.some(n=>n.id===a.id))newActivities.push(clone(a));
  const chapters=[...(old.chapters||[])];for(const c of next.chapters||[])if(!chapters.some(x=>x.id===c.id))chapters.push(clone(c));
  state.snapshot=freeze({...clone(old),version:next.version,activities:newActivities,chapters});state.snapshotRevision=revision();repairInternal();
  const first=firstUnfinished();if(first&&!canOpen(state.currentId))setCursor(first.id);changed('curriculum-updated',{version:next.version});return{ok:true};
 }
 const validation=()=>activities().flatMap(a=>{const errors=[];if(!a.id||!a.items?.length)errors.push({activityId:a.id,reason:'missing-id-or-items'});if(CHOICES.has(a.type))for(const i of a.items)if(!validChoices(i)||!i.choices.includes(i.answer))errors.push({activityId:a.id,itemId:i.id,reason:'three-distinct-semantic-choices-and-answer-required'});const ids=(a.items||[]).map(i=>i.id);if(new Set(ids).size!==ids.length)errors.push({activityId:a.id,reason:'duplicate-item-id'});return errors;});
 session={get state(){return state;},get book(){return state.snapshot;},get activities(){return activities();},get current(){return activity(state.currentId)||null;},get currentId(){return state.currentId;},get key(){return key;},get preview(){return preview;},get persistence(){return{mode:storageMode,error:storageError};},get curriculumUpdateAvailable(){return !same(supplied.version,state.snapshot.version);},get validation(){return validation();},activity,answer,response,heard,listenCount:count,teacherOverride,teacherFillPage,teacherFillStory,complete,canOpen,open,lockAndNext,persist,repair(){sync();const repaired=repairInternal();if(repaired){persist();emit();}return{ok:true,repaired};},score,finishPreview,setReadPage,place,spellingBank,spellingWordComplete,updateBook};
 repairInternal();persist();return session;
}
const sharedCastAtlases=new Set([
 'assets/media/0b4c24d926c3587ef12f39.webp',
 'assets/media/8148fb4f21ac08a00f04b8.webp'
]);
function atlasPictureBounds(picture,imageWidth,imageHeight){
 const columns=picture.columns||1,rows=picture.rows||1,index=picture.index||0;
 const column=index%columns,row=Math.floor(index/columns);
 let width=imageWidth/columns,height=imageHeight/rows;
 let x=column*width,y=row*height;
 const crop=picture.crop;
 if(Array.isArray(crop)&&crop.length===4){
  // Some saved portraits repeat the selected cell in whole-atlas percentages.
  // Other crops are details within the cell and still need to be applied.
  const atlasCell=[column*100/columns,row*100/rows,100/columns,100/rows];
  const matches=expected=>crop.every((value,i)=>Math.abs(value-expected[i])<1e-6);
  const repeatsCell=columns*rows>1&&matches(atlasCell);
  // These older cast atlases also carried a central strip of the top row.
  // The entire cell is the portrait, including the top of the head.
  const sharedCastStrip=sharedCastAtlases.has(picture.atlas)&&columns===3&&rows===2&&row===0&&matches([atlasCell[0],100/6,100/3,100/3]);
  if(!repeatsCell&&!sharedCastStrip){
   x+=width*crop[0]/100;
   y+=height*crop[1]/100;
   width*=crop[2]/100;
   height*=crop[3]/100;
  }
 }
 return [x+width*.012,y+height*.012,width*.976,height*.976];
}
return{create,isSpellingLetter,spellingDistractors,atlasPictureBounds,version:'1.2.0-saved-tile-recovery'};
});

