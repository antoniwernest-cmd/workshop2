(()=>{'use strict';
const pages=window.DIGRAPH_PAGES,archiveById=new Map((window.DIGRAPH_ARCHIVE||[]).map(p=>[p.id,p])),byId=new Map([...(window.DIGRAPH_ARCHIVE||[]),...pages].map(p=>[p.id,p])),vocabularyVersion="emerging-v1",$=s=>document.querySelector(s),audio=$('#audio'),storageKey='digraphSoundShifter.v1',roundSize=15;
let profile='shell',state,playing=null,serial=0,drag=null,suppressClick=false,voiceEnabled=false,teacherUnlocked=false,saving=false,dbPromise,clozeController,saveQueue=Promise.resolve();
const clone=x=>JSON.parse(JSON.stringify(x));
function openDatabase(){if(dbPromise)return dbPromise;dbPromise=new Promise(resolve=>{try{const req=indexedDB.open('DigraphSoundShifter',1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('states'))req.result.createObjectStore('states')};req.onsuccess=()=>resolve(req.result);req.onerror=()=>resolve(null);req.onblocked=()=>resolve(null)}catch{resolve(null)}});return dbPromise}
async function readDatabase(key){const db=await openDatabase();if(!db)return null;return new Promise(resolve=>{try{const tx=db.transaction('states','readonly'),req=tx.objectStore('states').get(key);req.onsuccess=()=>resolve(req.result??null);req.onerror=()=>resolve(null)}catch{resolve(null)}})}
async function writeDatabase(key,value,lastProfile){const db=await openDatabase();if(!db)return false;return new Promise(resolve=>{try{const tx=db.transaction('states','readwrite'),store=tx.objectStore('states');store.put(value,key);store.put(lastProfile,'last-profile');tx.oncomplete=()=>resolve(true);tx.onerror=()=>resolve(false);tx.onabort=()=>resolve(false)}catch{resolve(false)}})}
function persist(){const id=profile,snapshot=JSON.stringify(state);saveQueue=saveQueue.catch(()=>false).then(async()=>{if(await writeDatabase(storageKey+'.'+id,snapshot,id)){try{localStorage.setItem(storageKey+'.profile',id)}catch{}return true}try{localStorage.setItem(storageKey+'.'+id,snapshot);localStorage.setItem(storageKey+'.profile',id);return true}catch{return false}});return saveQueue}
function randomInt(max){if(crypto?.getRandomValues){const a=new Uint32Array(1),limit=Math.floor(4294967296/max)*max;do{crypto.getRandomValues(a)}while(a[0]>=limit);return a[0]%max}return Math.floor(Math.random()*max)}
function shuffled(list){const out=list.slice();for(let i=out.length-1;i>0;i--){const j=randomInt(i+1);[out[i],out[j]]=[out[j],out[i]]}return out}
function makeRound(preferred,previous=[]){
 const selected=[],used=new Set(),old=new Set(previous),families=new Map();
 function add(page){
  if(!page||selected.length>=roundSize||used.has(page.word))return;
  selected.push(page);
  used.add(page.word);
 }
 add(pages.find(page=>page.id===preferred));
 for(const page of pages){
  const family=page.letters+':'+page.sound;
  if(!families.has(family))families.set(family,[]);
  families.get(family).push(page);
 }
 const focus=new Set(['ow','ew','ay','ea','oa']);
 const groups=shuffled([...families.values()]).sort((a,b)=>Number(focus.has(b[0].letters))-Number(focus.has(a[0].letters)));
 for(const group of groups){
  if(selected.length>=roundSize)break;
  if(group.some(page=>used.has(page.word)))continue;
  const fresh=group.filter(page=>!old.has(page.id));
  add(shuffled(fresh.length?fresh:group)[0]);
 }
 for(const page of [...shuffled(pages.filter(page=>!old.has(page.id))),...shuffled(pages)]){
  if(selected.length>=roundSize)break;
  add(page);
 }
 const ids=shuffled(selected).map(page=>page.id);
 if(ids.includes(preferred))ids.unshift(...ids.splice(ids.indexOf(preferred),1));
 return ids;
}
function fresh(){return{version:1,roundVersion:3,vocabularyVersion,roundNumber:1,order:makeRound('ea-beach'),current:'ea-beach',records:{},roundRecords:{},roundHistory:[],roundStarted:false,roundStartedAt:new Date().toISOString(),shuffleCount:0}}
function primaryUnit(p){return p.sounds.find(s=>s.index===p.index&&s.letters===p.letters)||p.sounds[0]}
function unitCount(r,u){return Math.max(0,Number(r?.unitListens?.[u.key])||0)}
function complete(p,r){return !!r&&(r.teacherOverride===true||p.sounds.every(u=>unitCount(r,u)>=2))}
function normalize(p,r={}){r.unitListens=r.unitListens||{};for(const u of p.sounds){if(r.unitListens[u.key]===undefined)r.unitListens[u.key]=u.key===primaryUnit(p).key?Math.max(0,Number(r.listens)||0):0;else r.unitListens[u.key]=Math.max(0,Number(r.unitListens[u.key])||0)}if(r.locked&&!complete(p,r)){r.previousSaves=r.previousSaves||[];r.previousSaves.push({savedAt:r.savedAt||null,listens:r.listens||0,reason:'Additional sound requirements'});r.locked=false}return r}
function current(){return byId.get(state.current)}
function record(){const p=current();return state.roundRecords[p.id]||(state.roundRecords[p.id]=normalize(p))}
function syncRecord(){state.records[state.current]=clone(record())}
function locked(id){const r=state.roundRecords[id];return !!r?.locked&&complete(byId.get(id),r)}
function firstOpen(){const n=state.order.findIndex(id=>!locked(id));return n<0?state.order.length-1:n}
function roundComplete(){return state.order.every(locked)}
function canGo(id){return teacherUnlocked||state.order.indexOf(id)<=firstOpen()}
function preserveContexts(round){if(!round?.order)return;round.cloze=round.cloze||{answers:{},banks:[]};round.cloze.sentences=round.cloze.sentences||round.order.map(id=>(archiveById.get(id)||byId.get(id))?.cloze||'');}
function migrateVocabulary(){if(state.vocabularyVersion===vocabularyVersion)return;for(const h of state.roundHistory)preserveContexts(h);const oldOrder=state.order||[],oldRecords=state.roundRecords||state.records||{},hadWork=!!state.roundStarted||Object.values(oldRecords).some(r=>r.locked||r.listens||Object.values(r.unitListens||{}).some(Boolean))||Object.keys(state.cloze?.answers||{}).length>0;if(hadWork){const previous={round:state.roundNumber||1,order:oldOrder.slice(),records:clone(oldRecords),cloze:state.cloze?clone(state.cloze):null,startedAt:state.roundStartedAt,archivedAt:new Date().toISOString(),reason:'Earlier vocabulary edition'};preserveContexts(previous);state.roundHistory.push(previous);state.roundNumber=(state.roundNumber||1)+1;}state.legacyRecords=state.legacyRecords||clone(state.records||{});const retained=oldOrder.filter(id=>pages.some(p=>p.id===id));const selection=makeRound('ea-beach'),used=new Set(),order=[];for(const id of [...retained,...selection,...shuffled(pages).map(p=>p.id)]){const p=pages.find(x=>x.id===id);if(p&&!used.has(p.word)&&order.length<roundSize){order.push(id);used.add(p.word)}}state.order=order;state.roundRecords={};for(const id of order){const prior=oldRecords[id];if(prior)state.roundRecords[id]=clone(prior)}state.order.sort((a,b)=>Number(!!state.roundRecords[b]?.locked)-Number(!!state.roundRecords[a]?.locked));state.current=state.order.find(id=>!state.roundRecords[id]?.locked)||state.order[0];state.cloze=null;state.clozePage=0;state.stage='words';state.roundVersion=3;state.roundNumber=state.roundNumber||1;state.roundStartedAt=new Date().toISOString();state.roundStarted=Object.values(state.roundRecords).some(r=>r.locked||r.listens||Object.values(r.unitListens||{}).some(Boolean));state.vocabularyVersion=vocabularyVersion;}
function hasWordWork(records){
 return Object.values(records).some(record=>record.locked||record.listens||Object.values(record.unitListens||{}).some(Boolean));
}
function recordsFor(order,records){
 return Object.fromEntries(order.filter(id=>records[id]).map(id=>[id,clone(records[id])]));
}
function shortenUnansweredRound(){
 if(state.order.length!==30)return;
 const answered=Object.values(state.cloze?.answers||{}).some(Boolean);
 const savedPage=state.cloze?.locks?.some(Boolean);
 if(state.stage==='teacher'||state.cloze?.completedAt||answered||savedPage)return;

 const oldOrder=state.order;
 const oldRecords=state.roundRecords;
 const remaining=oldOrder.slice(roundSize);
 const remainingRecords=recordsFor(remaining,oldRecords);
 if(hasWordWork(remainingRecords))state.pendingRound={order:remaining,records:remainingRecords};

 state.order=state.roundStarted||hasWordWork(oldRecords)?oldOrder.slice(0,roundSize):makeRound(oldOrder[0],oldOrder);
 state.roundRecords=recordsFor(state.order,oldRecords);
 state.roundStarted=hasWordWork(state.roundRecords);
 state.cloze=null;
 state.clozePage=0;
 state.stage=roundComplete()?'cloze':'words';
 if(!state.order.includes(state.current)||!canGo(state.current))state.current=state.order[firstOpen()];
}
async function loadProfile(){
 let raw=await readDatabase(storageKey+'.'+profile);
 if(!raw)try{raw=localStorage.getItem(storageKey+'.'+profile)}catch{}
 let saved;
 try{saved=typeof raw==='string'?JSON.parse(raw):raw}catch{}
 state=saved?.version===1?saved:fresh();
 state.records=state.records||{};
 state.roundHistory=state.roundHistory||[];
 migrateVocabulary();
 const order=state.order;
 const validOrder=Array.isArray(order)&&[roundSize,30].includes(order.length)&&new Set(order).size===order.length&&order.every(id=>byId.has(id));
 if(state.roundVersion!==3||!validOrder){
  state.legacyRecords=state.legacyRecords||clone(state.records);
  state.previousOrder=order||[];
  state.order=makeRound(state.current);
  state.current=state.order[0];
  state.roundRecords=recordsFor(state.order,state.records);
  state.roundVersion=3;
  state.roundNumber=state.roundNumber||1;
  state.roundStartedAt=state.roundStartedAt||new Date().toISOString();
  state.roundStarted=hasWordWork(state.roundRecords);
  state.stage='words';
  state.cloze=null;
  state.clozePage=0;
 }
 state.roundRecords=state.roundRecords||recordsFor(state.order,state.records);
 for(const id of state.order)if(state.roundRecords[id])normalize(byId.get(id),state.roundRecords[id]);
 shortenUnansweredRound();
 if(!state.order.includes(state.current)||!canGo(state.current))state.current=state.order[firstOpen()];
 state.stage=state.stage||'words';
 if(state.stage!=='words'){
  if(!roundComplete()){
   state.stage='words';
   state.current=state.order[firstOpen()];
  }else if(clozeController.complete())state.stage='teacher';
  else state.stage='cloze';
 }
 $('#profile').value=profile;
 await persist();
}
function widget(key){return document.querySelector('[data-unit="'+key+'"]')}
function setShift(key,x){const b=widget(key)?.querySelector('.shifter');if(!b)return;const n=Math.max(0,Math.min(1,x));if(n===0){b.style.transition='none';b.style.setProperty('--shift',0);void b.offsetWidth;b.style.removeProperty('transition')}else b.style.setProperty('--shift',n)}
const palettes=[['#d2fff6','#62d2c3','#277f75','#154943'],['#fff4ba','#f2ce55','#98732b','#574010'],['#ffedba','#f5a451','#a65b20','#633411'],['#f2e7ff','#c9a6f1','#79519e','#412a63']];
function colour(key,n){const b=widget(key)?.querySelector('.shifter');if(!b)return;const colours=palettes[n%palettes.length];['--knob-light','--knob-main','--knob-dark','--knob-text'].forEach((name,i)=>b.style.setProperty(name,colours[i]));b.dataset.shiftColour=['teal','gold','orange','purple'][n%palettes.length]}
function earnedColours(){if(!state)return;const p=current(),r=record();for(const u of p.sounds)colour(u.key,unitCount(r,u))}
function stop(message){serial++;playing=null;audio.pause();audio.removeAttribute('src');audio.load();audio.onended=null;audio.onerror=null;if(drag){const b=widget(drag.key)?.querySelector('.shifter');if(b?.hasPointerCapture(drag.pointer))b.releasePointerCapture(drag.pointer);drag=null}document.querySelectorAll('.shifter').forEach(b=>{b.classList.remove('dragging');setShift(b.dataset.key,0)});document.querySelectorAll('.machine').forEach(m=>m.classList.remove('playing'));document.querySelectorAll('mark').forEach(m=>m.classList.remove('speaking'));earnedColours();if(window.speechSynthesis)speechSynthesis.cancel();if(message)$('#status').textContent=message}
function renderWord(){const p=current();let text='',end=0;for(const u of p.sounds){text+=p.word.slice(end,u.index)+'<mark data-mark="'+u.key+'">'+u.letters+'</mark>';end=u.index+u.letters.length}text+=p.word.slice(end);$('#word').innerHTML=text;$('#word').setAttribute('aria-label',p.word);$('#kind').textContent=p.sounds.length>1?'Two sound shifters':p.kind}
function renderShifters(){const p=current();$('#shifters').classList.toggle('two',p.sounds.length>1);$('#shifters').innerHTML=p.sounds.map(u=>'<section class="sound-machine" data-unit="'+u.key+'" aria-label="'+u.letters+' sound shifter"><div class="sound-title"><strong>'+u.letters+'</strong><span>'+u.label+'</span></div><div class="machine"><div class="machine-label">SOUND SHIFTER <span aria-hidden="true">●</span></div><div class="shift-deck"><div class="track"><span>Ready</span><span>Right →</span></div><button class="shifter" data-key="'+u.key+'" aria-label="Move '+u.letters+' right to hear only the '+u.label+'. Keyboard: Right Arrow, Enter or Space."><span class="shaft"></span><span class="knob"><span>'+u.letters+'</span><small aria-hidden="true">◖))</small></span></button></div><div class="machine-bottom"><span>Medium pace</span><span class="lamp" aria-hidden="true"></span></div></div><div class="unit-count" aria-live="polite">0 / 2 right shifts</div></section>').join('')}
function updatePicture(){const p=current(),show=complete(p,record()),img=$('#picture');$('.picture-card').classList.toggle('awaiting-picture',!show);$('.picture-card').classList.toggle('heard',show);$('#read-first').hidden=show;img.hidden=!show;if(show){img.alt=p.alt;if(img.getAttribute('src')!==p.picture)img.src=p.picture}else{img.removeAttribute('src');img.alt=''}$('#picture-note').textContent=show?'Picture revealed! Read the word again.':'The picture appears after every shifter finishes twice.'}
function updateProgress(){
 const p=current(),r=record(),done=complete(p,r),pos=state.order.indexOf(p.id),count=state.order.filter(locked).length,total=p.sounds.length*2,heard=p.sounds.reduce((n,u)=>n+Math.min(2,unitCount(r,u)),0),size=state.order.length;
 $('#total').textContent=count+' / '+size+' saved';$('#bank-info').textContent=pages.length+' cards · 65 familiar words';$('#progress').value=count;$('#position').textContent='Question '+(pos+1)+' of '+size;
 $('#back').disabled=saving||pos===0;$('#next').disabled=saving||pos===size-1||(!teacherUnlocked&&!locked(p.id));$('#save').disabled=saving||!done;$('#save').classList.toggle('saved',locked(p.id));$('#save').textContent=saving?'Saving…':locked(p.id)?'✓ Locked & saved →':'Lock & save →';$('#ready-lock').hidden=!done;
 $('#shift-total').textContent=heard+' / '+total+' complete sounds';$('#reveal-note').textContent=done?'Picture revealed. Lock & save to continue.':'Each shifter needs two complete right shifts.';$('#save-hint').textContent=pos===size-1?'Save this word to open the cloze assessment.':'Complete every sound counter before moving on.';
 $('#shuffle').disabled=saving||(!teacherUnlocked&&state.roundStarted);$('#shuffle-note').textContent=state.roundStarted?'Complete the round and call your teacher.':roundSize+' different words from '+pages.length+' practice cards.';$('#cloze-btn').disabled=saving||(!teacherUnlocked&&!roundComplete());$('#page-select').disabled=saving;$('#profile').disabled=saving;
 $('#page-select').innerHTML=state.order.map((id,i)=>{const q=byId.get(id);return'<option value="'+id+'"'+(id===p.id?' selected':'')+(!canGo(id)?' disabled':'')+'>'+(i+1)+'. '+q.word+(locked(id)?' 💎 ✓':complete(q,state.roundRecords[id])?' ◖))':'')+'</option>'}).join('');
 for(const u of p.sounds){const box=widget(u.key);box.classList.toggle('complete',unitCount(r,u)>=2);box.querySelector('.unit-count').textContent=Math.min(2,unitCount(r,u))+' / 2 right shifts'+(unitCount(r,u)>=2?' ✓':'')}
 $('#preview-bar').hidden=!teacherUnlocked;updatePicture();earnedColours();
}
const auditFillKey='storyWorkshopAuditFillUnlocked';
let auditFillUnlocked=false;
try{
 const saved=localStorage.getItem(auditFillKey);
 auditFillUnlocked=saved==='1'||saved===null&&sessionStorage.getItem(auditFillKey)==='1';
 if(saved===null&&auditFillUnlocked)localStorage.setItem(auditFillKey,'1');
}catch{try{auditFillUnlocked=sessionStorage.getItem(auditFillKey)==='1'}catch{}}
function updateAuditFill(){
 const button=$('#audit-fill');
 const override=$('#audit-override');
 button.hidden=!auditFillUnlocked;
 button.disabled=!state||saving||state.stage==='teacher'||(state.stage==='words'?locked(state.current):!!state.cloze?.locks?.[state.clozePage||0]);
 override.textContent=auditFillUnlocked?'End override':'Override';
 override.setAttribute('aria-label',auditFillUnlocked?'End teacher override':'Teacher fill override');
}
$('#audit-override').onclick=()=>{
 if(auditFillUnlocked){
  auditFillUnlocked=false;
  try{localStorage.setItem(auditFillKey,'0')}catch{}
  try{sessionStorage.removeItem(auditFillKey)}catch{}
  updateAuditFill();
  return;
 }
 $('#audit-fill-code').value='';$('#audit-fill-message').textContent='';$('#audit-fill-dialog').showModal();$('#audit-fill-code').focus();
};
$('#audit-fill-cancel').onclick=()=>$('#audit-fill-dialog').close();
$('#audit-fill-form').onsubmit=event=>{
 event.preventDefault();
 if($('#audit-fill-code').value!=='259'){$('#audit-fill-message').textContent='Try the teacher code again.';return}
 auditFillUnlocked=true;
 try{localStorage.setItem(auditFillKey,'1')}catch{}
 try{sessionStorage.setItem(auditFillKey,'1')}catch{}
 $('#audit-fill-dialog').close();
 updateAuditFill();
};
window.addEventListener('storage',event=>{
 if(event.key!==auditFillKey)return;
 auditFillUnlocked=event.newValue==='1';
 updateAuditFill();
});
$('#audit-fill').onclick=()=>{
 if(!auditFillUnlocked||saving)return;
 stop();
 if(state.stage==='cloze'){clozeController.fillForTeacher();return}
 if(state.stage!=='words'||locked(state.current))return;
 const result=record();
 result.teacherOverrideHistory=result.teacherOverrideHistory||[];
 result.teacherOverrideHistory.push({at:new Date().toISOString(),unitListens:clone(result.unitListens)});
 result.teacherOverride=true;
 state.roundStarted=true;
 syncRecord();
 render();
 $('#status').textContent='Teacher override. Press Lock & save to continue.';
};
function render(){state.stage=state.stage||'words';if(state.stage!=='words'){clozeController.render();updateAuditFill();return}$('.app').classList.remove('call-teacher');$('#word-area').hidden=false;$('#cloze-area').hidden=true;$('#teacher-screen').hidden=true;$('#save-strip').hidden=false;$('#footer').hidden=false;$('#page-select').hidden=false;$('#cloze-btn').hidden=false;$('#progress').max=state.order.length;$('#lesson-title').textContent='Read first. Shift twice. See the picture!';$('#lesson-directions').textContent='Move each shifter right twice. Let every sound finish.';renderWord();renderShifters();const p=current(),r=record();$('#status').textContent=complete(p,r)?'Picture revealed. You can lock and save.':'Read the word first. Move each shifter right twice.';updateProgress();earnedColours();updateAuditFill()}
function go(id){if(!byId.has(id)||!state.order.includes(id)||id===state.current||saving)return;if(!canGo(id)){$('#status').textContent='Complete this question and lock & save first.';$('#page-select').value=state.current;return}stop();syncRecord();state.current=id;persist();render()}
function next(){const n=state.order.indexOf(state.current);if(n<state.order.length-1){if(teacherUnlocked||locked(state.current))go(state.order[n+1]);else $('#status').textContent='Complete this question and lock & save first.'}}
function playSound(key){
 const p=current(),u=p.sounds.find(x=>x.key===key);if(!u||saving||playing?.key===key)return;
 stop();const ticket=serial,id=p.id,rec=record();state.roundStarted=true;persist();playing={key,id,ticket};audio.src='assets/sounds/'+u.sound+'.wav?v=20261216-ow-v2';audio.playbackRate=1;audio.preservesPitch=true;setShift(key,1);widget(key).querySelector('.machine').classList.add('playing');document.querySelector('[data-mark="'+key+'"]').classList.add('speaking');$('#status').textContent='Listen: '+u.label+'.';updateProgress();colour(key,unitCount(rec,u)+1);
 audio.onerror=()=>{if(ticket===serial)stop('The sound could not load. Move right to try again.')};
 audio.onended=()=>{if(ticket!==serial||state.current!==id||playing?.key!==key)return;let played=0;for(let n=0;n<audio.played.length;n++)played+=audio.played.end(n)-audio.played.start(n);if(!audio.ended||!Number.isFinite(audio.duration)||audio.currentTime<audio.duration-.07||played<audio.duration*.88){stop('Let the whole sound finish, then try again.');return}rec.unitListens[key]=unitCount(rec,u)+1;rec.listens=unitCount(rec,primaryUnit(p));rec.heard=rec.listens>0;rec.lastHeard=new Date().toISOString();if(complete(p,rec)&&!rec.revealedAt)rec.revealedAt=rec.lastHeard;playing=null;setShift(key,0);widget(key).querySelector('.machine').classList.remove('playing');document.querySelector('[data-mark="'+key+'"]').classList.remove('speaking');syncRecord();persist();updateProgress();$('#status').textContent=complete(p,rec)?'All sounds finished twice. Picture revealed!':'Sound finished. Complete the counts on each shifter.'};
 const result=audio.play();if(result)result.catch(()=>{if(ticket===serial)stop('Move the shifter right again to start the sound.')});
}
const shifters=$('#shifters');
shifters.addEventListener('pointerdown',e=>{const b=e.target.closest('.shifter');if(!b||e.button!==0||drag||saving||playing?.key===b.dataset.key)return;drag={key:b.dataset.key,pointer:e.pointerId,x:e.clientX,travel:Math.max(1,b.closest('.shift-deck').clientWidth*.66),moved:false,fraction:0};b.setPointerCapture(e.pointerId);b.classList.add('dragging')});
shifters.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.pointer)return;const dx=e.clientX-drag.x;if(Math.abs(dx)>7)drag.moved=true;drag.fraction=Math.max(0,Math.min(1,dx/drag.travel));if(drag.moved)setShift(drag.key,drag.fraction)});
function release(e,cancelled=false){if(!drag||e.pointerId!==drag.pointer)return;const d=drag,b=widget(d.key).querySelector('.shifter');drag=null;b.classList.remove('dragging');if(b.hasPointerCapture(e.pointerId))b.releasePointerCapture(e.pointerId);if(cancelled){setShift(d.key,0);suppressClick=true;setTimeout(()=>suppressClick=false,0);return}const finalDistance=e.clientX-d.x;if(Math.abs(finalDistance)>7)d.moved=true;d.fraction=Math.max(d.fraction,Math.max(0,Math.min(1,finalDistance/d.travel)));if(d.moved){suppressClick=true;if(d.fraction>=.75)playSound(d.key);else{setShift(d.key,0);$('#status').textContent='Move the shifter all the way to the right.'}setTimeout(()=>suppressClick=false,0)}}
shifters.addEventListener('pointerup',e=>release(e));shifters.addEventListener('pointercancel',e=>release(e,true));shifters.addEventListener('click',e=>{const b=e.target.closest('.shifter');if(!b||suppressClick)return;if(e.detail===0)playSound(b.dataset.key);else if(!playing)$('#status').textContent='Drag the knob to the right to hear the sound.'});shifters.addEventListener('keydown',e=>{const b=e.target.closest('.shifter');if(!b)return;if(['ArrowRight','Enter',' '].includes(e.key)){e.preventDefault();if(!e.repeat)playSound(b.dataset.key)}if(e.key==='ArrowLeft'||e.key==='Escape'){e.preventDefault();stop('Stopped. Move right to hear the sound.')}});shifters.addEventListener('keyup',e=>{if(e.target.closest('.shifter')&&['Enter',' '].includes(e.key))e.preventDefault()});
$('#stop').onclick=()=>stop('Stopped. Let each sound finish to count it.');$('#back').onclick=()=>{if(state.stage==='cloze'){clozeController.back();return}const n=state.order.indexOf(state.current);if(n>0)go(state.order[n-1])};$('#next').onclick=()=>state.stage==='cloze'?clozeController.next():next();$('#page-select').onchange=e=>go(e.target.value);$('#cloze-btn').onclick=()=>clozeController.open();
$('#save').onclick=async()=>{
 if(state.stage==='cloze'){await clozeController.save();return}
 if(saving||!complete(current(),record()))return;
 stop();
 saving=true;
 const entry=record();
 const prior=clone(entry);
 entry.locked=true;
 entry.savedAt=new Date().toISOString();
 entry.firstSavedAt=entry.firstSavedAt||prior.savedAt||entry.savedAt;
 entry.lockVersion=3;
 syncRecord();
 updateProgress();
 if(roundComplete()){
  state.stage='cloze';
  state.clozePage=0;
 }
 const ok=await persist();
 saving=false;
 if(!ok){
  state.roundRecords[state.current]=prior;
  state.stage='words';
  syncRecord();
  updateProgress();
  $('#status').textContent='Progress could not be saved. Please try Lock & save again.';
  return;
 }
 if(state.stage==='cloze'){render();return}
 const following=state.order[state.order.indexOf(state.current)+1];
 if(following&&canGo(following))go(following);
 else if(state.order[firstOpen()]!==state.current)go(state.order[firstOpen()]);
 else updateProgress();
};
async function shuffleRound(){
 if(saving||(!teacherUnlocked&&state.roundStarted))return;
 stop();
 const previous=state.order.slice();
 const nextRound=state.pendingRound||{order:makeRound(null,previous),records:{}};
 const nextStarted=hasWordWork(nextRound.records);
 const prior=state;
 const history={round:state.roundNumber,order:previous,records:clone(state.roundRecords),cloze:clone(clozeController.initialize()),startedAt:state.roundStartedAt,archivedAt:new Date().toISOString()};
 state={...state,order:nextRound.order,roundRecords:nextRound.records,cloze:null,clozePage:0,stage:'words',roundHistory:[...state.roundHistory,history],roundNumber:(state.roundNumber||1)+1,roundStartedAt:new Date().toISOString(),roundStarted:nextStarted,shuffleCount:(state.shuffleCount||0)+1,pendingRound:null};
 state.current=state.order[firstOpen()];
 if(roundComplete())state.stage='cloze';
 saving=true;
 const ok=await persist();
 saving=false;
 if(!ok){state=prior;render();$('#pdf-status').textContent='The round could not be saved. Try again.';return false}
 render();
 if(!nextStarted)$('#status').textContent='A fresh mixed round of '+roundSize+'. Read the word first.';
 return true;
}
$('#shuffle').onclick=shuffleRound;
function resetTeacher(){teacherUnlocked=false;voiceEnabled=false;$('#voice-enabled').checked=false;$('#directions').disabled=true;$('#teacher-tools').hidden=true;$('#unlock-form').hidden=false;$('#pin').value=''}
$('#profile').onchange=async e=>{if(saving)return;const selected=e.target.value;stop();$('#profile').disabled=true;syncRecord();await persist();profile=selected;resetTeacher();await loadProfile();$('#profile').disabled=false;render()};
$('#teacher').onclick=()=>{stop();$('#report-round').innerHTML='<option value="current">Current round '+state.roundNumber+'</option>'+state.roundHistory.map(h=>'<option value="'+h.round+'">Earlier round '+h.round+'</option>').join('');$('#teacher-dialog').showModal();if(!teacherUnlocked)$('#pin').focus()};
$('#unlock-form').onsubmit=e=>{e.preventDefault();if($('#pin').value==='259'){teacherUnlocked=true;$('#teacher-tools').hidden=false;$('#unlock-form').hidden=true;render()}else $('#pin-status').textContent='Try the teacher code again.'};
$('#finish-preview').onclick=()=>{stop();resetTeacher();if(!roundComplete()){state.stage='words';state.current=state.order[firstOpen()]}else if(state.stage==='cloze'){const n=clozeController.initialize().locks.findIndex(x=>!x);state.clozePage=Math.max(0,n);if(n<0)state.stage='teacher'}persist();render()};
$('#voice-enabled').onchange=e=>{voiceEnabled=teacherUnlocked&&e.target.checked;$('#directions').disabled=!voiceEnabled;if(!voiceEnabled)stop()};
$('#directions').onclick=()=>{if(!voiceEnabled)return;stop();const directions=state.stage==='cloze'?'Read each sentence. Drag a word into every gap. One word is extra. Lock and save when every gap is filled.':'Read the word first. Move every shifter to the right twice. Let each sound finish. Then look at the picture. Lock and save to open the next question.';const u=new SpeechSynthesisUtterance(directions);u.lang='en-US';u.rate=.95;speechSynthesis.speak(u)};
$('#print').onclick=()=>{stop();window.print()};
function openResetStory(){
 $('#reset-story-status').textContent='';
 $('#reset-story-dialog').showModal();
 $('#reset-story-no').focus();
}
$('#reset-story').onclick=openResetStory;
document.querySelectorAll('[data-reset-story]').forEach(button=>button.addEventListener('click',openResetStory));
$('#reset-story-no').onclick=()=>$('#reset-story-dialog').close();
$('#reset-story-form').onsubmit=event=>{
 event.preventDefault();
 try{stop()}catch{}
 try{sessionStorage.setItem('storyWorkshopFreshAfterReset','1')}catch{}
 location.assign(new URL('../index.html',location.href).href);
};
$('#teacher-new-round').onclick=async()=>{if(!teacherUnlocked||!await shuffleRound())return;resetTeacher();$('#teacher-dialog').close();render()};
$('#export').onclick=()=>{const cell=x=>'"'+String(x??'').replaceAll('"','""')+'"',rows=[['Round','Word','Sound spelling','Sound','Full listens','Picture revealed','Locked and saved','Last heard','Saved at']];function addRound(round,records){for(const [id,r]of Object.entries(records)){const p=byId.get(id);if(!p)continue;for(const u of p.sounds)rows.push([round,p.word,u.letters,u.label,unitCount(r,u),complete(p,r)?'Yes':'No',r.locked?'Yes':'No',r.lastHeard,r.savedAt])}}for(const h of state.roundHistory)addRound(h.round,h.records);addRound(state.roundNumber,state.roundRecords);if(state.legacyRecords)for(const [id,r]of Object.entries(state.legacyRecords)){const p=byId.get(id);if(p)rows.push(['Earlier work',p.word,p.letters,p.label,r.listens||0,'Earlier requirements',r.locked?'Yes':'No',r.lastHeard,r.savedAt])}const blob=new Blob(['\uFEFF'+rows.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Digraph-Sound-Shifter-'+profile+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});window.addEventListener('pagehide',()=>{stop();if(state){syncRecord();persist()}});window.addEventListener('keydown',e=>{if(e.key==='Escape')stop()});
clozeController=createDigraphCloze({state:()=>state,audit:()=>teacherUnlocked,wordsComplete:roundComplete,stop,persist,render,shuffled,reader:()=>profile[0].toUpperCase()+profile.slice(1),setSaving:value=>{saving=value;for(const selector of ['#profile','#back','#next','#page-select','#teacher'])$(selector).disabled=value}});
(async()=>{const fromDB=await readDatabase('last-profile');let last=fromDB;try{last=last||localStorage.getItem(storageKey+'.profile')}catch{}if([...$('#profile').options].some(o=>o.value===last))profile=last;await loadProfile();$('#profile').disabled=false;render();$('#loading').hidden=true;$('.app').hidden=false})().catch(()=>{$('#loading').textContent='Please reload to open the sound shifters.'});
})();
