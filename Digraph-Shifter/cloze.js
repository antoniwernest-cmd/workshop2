(()=>{
 'use strict';
 const $=selector=>document.querySelector(selector);
 const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
 const clone=value=>JSON.parse(JSON.stringify(value));
 const pageSize=6;

 window.createDigraphCloze=bridge=>{
  const words=new Map([...(window.DIGRAPH_ARCHIVE||[]),...DIGRAPH_PAGES].map(word=>[word.id,word]));
  const state=()=>bridge.state();
  const pageCount=()=>Math.ceil(state().order.length/pageSize);
  const startOf=page=>page*pageSize;
  const endOf=page=>Math.min(startOf(page)+pageSize,state().order.length);
  const sizeOf=page=>endOf(page)-startOf(page);
  let selection=null,drag=null,suppressClick=false,busy=false;

  function cloze(){
   const round=state();
   if(!round.cloze)round.cloze={answers:{},locks:[],banks:[],startedAt:new Date().toISOString()};
   const assessment=round.cloze;
   assessment.answers=assessment.answers||{};
   assessment.locks=assessment.locks||[];
   assessment.locks.length=pageCount();
   assessment.banks=assessment.banks||[];
   assessment.banks.length=pageCount();
   assessment.sentences=assessment.sentences||round.order.map(id=>{
    const word=words.get(id);
    return word.cloze||DIGRAPH_CLOZE[word.word];
   });
   for(let page=0;page<pageCount();page++){
    const ids=round.order.slice(startOf(page),endOf(page));
    const savedBank=assessment.banks[page];
    if(savedBank?.length!==ids.length+1||!ids.every(id=>savedBank.includes(id))){
     const extra=round.order[endOf(page)%round.order.length];
     assessment.banks[page]=bridge.shuffled([...ids,extra]);
    }
    const answered=ids.every((_,index)=>words.has(assessment.answers[startOf(page)+index]));
    assessment.locks[page]=!!assessment.locks[page]&&answered;
   }
   return assessment;
  }

  function complete(){return cloze().locks.every(Boolean)}
  function firstOpen(){
   const page=cloze().locks.findIndex(saved=>!saved);
   return page<0?pageCount()-1:page;
  }
  function canOpen(page){
   return Number.isInteger(page)&&page>=0&&page<pageCount()&&(bridge.audit()||page<=firstOpen());
  }
  function filled(page,assessment=cloze()){
   let count=0;
   for(let slot=startOf(page);slot<endOf(page);slot++)if(words.has(assessment.answers[slot]))count++;
   return count;
  }
  function setPage(page){
   if(busy||!canOpen(page))return;
   bridge.stop();
   selection=null;
   state().stage='cloze';
   state().clozePage=page;
   bridge.persist();
   bridge.render();
  }
  function open(page=0){
   if(!bridge.wordsComplete()&&!bridge.audit())return;
   setPage(Math.min(page,firstOpen()));
  }
  function tile(id,slot,locked){
   const word=escape(words.get(id).word);
   const source=slot===null?'':' data-from="'+slot+'"';
   return '<button class="word-tile" data-word="'+escape(id)+'"'+source+(locked?' disabled':'')+' aria-label="Move '+word+'">'+word+'</button>';
  }
  function sentence(assessment,slot,locked){
   const [before,after='']=assessment.sentences[slot].split('{word}');
   const id=assessment.answers[slot];
   const answer=words.get(id);
   const label=answer?', '+escape(answer.word):', empty';
   const content=answer?tile(id,slot,locked):'<span aria-hidden="true">_______</span>';
   return '<div class="cloze-row"><span class="cloze-num">'+(slot+1)+'.</span><div class="cloze-text"><span>'+escape(before)+'</span><span class="gap-group"><span class="cloze-pad '+(answer?'filled':'')+'" role="button" tabindex="'+(locked?'-1':'0')+'" data-slot="'+slot+'" aria-label="Sentence '+(slot+1)+' gap'+label+'">'+content+'</span><span>'+escape(after)+'</span></span></div></div>';
  }
  function render(){
   const round=state();
   const assessment=cloze();
   const call=round.stage==='teacher';
   const pages=pageCount();
   const totalWords=round.order.length;
   $('.app').classList.toggle('call-teacher',call);
   $('#word-area').hidden=true;
   $('#cloze-area').hidden=call;
   $('#teacher-screen').hidden=!call;
   $('#save-strip').hidden=call;
   $('#footer').hidden=call;
   $('#picture').hidden=true;
   $('#picture').removeAttribute('src');
   $('#kind').textContent=call?'Assessment complete':'Cloze assessment';
   $('#lesson-title').textContent=call?'Your teacher will check your work.':'Use the '+totalWords+' words you learned.';
   $('#lesson-directions').textContent=call?'Your answers have been saved.':'Read the sentences. Drag each word into a gap.';
   $('#total').textContent=assessment.locks.filter(Boolean).length+' / '+pages+' pages saved';
   $('#progress').max=pages;
   $('#progress').value=assessment.locks.filter(Boolean).length;
   $('#bank-info').textContent=totalWords+' words · '+totalWords+' cloze marks';
   $('#preview-bar').hidden=!bridge.audit();
   if(call)return;

   const page=canOpen(round.clozePage)?round.clozePage:firstOpen();
   round.clozePage=page;
   const locked=assessment.locks[page];
   const needed=sizeOf(page);
   const count=filled(page,assessment);
   const ready=count===needed;
   const finalPage=page===pages-1;
   const slots=Array.from({length:needed},(_,index)=>startOf(page)+index);
   const used=new Set(slots.map(slot=>assessment.answers[slot]));
   $('#cloze-area').classList.toggle('locked',locked);
   $('#cloze-pages').innerHTML=assessment.locks.map((saved,index)=>'<button data-cloze-page="'+index+'" class="'+(index===page?'current ':'')+(saved?'done':'')+'"'+(!canOpen(index)?' disabled':'')+'>'+(index+1)+(saved?' 💎':'')+'</button>').join('');
   $('#cloze-bank').innerHTML=assessment.banks[page].filter(id=>!used.has(id)).map(id=>tile(id,null,locked)).join('');
   $('#cloze-sentences').style.setProperty('--cloze-rows',needed);
   $('#cloze-sentences').innerHTML=slots.map(slot=>sentence(assessment,slot,locked)).join('');
   $('#cloze-status').textContent=locked?'This page is locked and saved.':count+' / '+needed+' gaps filled. '+(ready?'Ready to lock and save.':'Fill every gap. One word is extra.');
   $('#save').disabled=!ready;
   $('#save').classList.toggle('saved',locked);
   $('#save').textContent=locked?'✓ Locked & saved →':finalPage?'Lock & save · finish cloze':'Lock & save →';
   $('#ready-lock').hidden=!ready;
   $('#save-hint').textContent=finalPage?'The final save opens Call your teacher.':'Fill every gap, then lock and save.';
   $('#back').disabled=false;
   $('#next').disabled=finalPage||(!locked&&!bridge.audit());
   $('#position').textContent='Cloze '+(page+1)+' of '+pages;
   $('#page-select').hidden=true;
   $('#cloze-btn').hidden=true;
   $('#shuffle').disabled=!bridge.audit();
   $('#shuffle-note').textContent='Your teacher starts the next round.';
   $('#profile').disabled=false;
  }
  function choose(id,from){
   if(busy||cloze().locks[state().clozePage])return;
   selection={id,from};
   document.querySelectorAll('.word-tile').forEach(tile=>tile.classList.toggle('selected',tile.dataset.word===id));
   $('#cloze-status').textContent='Choose a sentence gap for '+words.get(id).word+'.';
  }
  function place(slot){
   const page=state().clozePage;
   const assessment=cloze();
   if(busy||!selection||assessment.locks[page]||slot<startOf(page)||slot>=endOf(page))return;
   const {id,from}=selection;
   if(from===slot){selection=null;render();return}
   const previous=assessment.answers[slot];
   if(from!==null){
    if(previous)assessment.answers[from]=previous;
    else delete assessment.answers[from];
   }
   assessment.answers[slot]=id;
   selection=null;
   bridge.persist();
   render();
   $('#cloze-status').textContent=filled(page)+' / '+sizeOf(page)+' gaps filled. Your placement is saved.';
  }

  $('#cloze-pages').onclick=event=>{
   const button=event.target.closest('[data-cloze-page]');
   if(button&&!button.disabled)setPage(Number(button.dataset.clozePage));
  };
  const area=$('#cloze-area');
  area.addEventListener('pointerdown',event=>{
   const target=event.target.closest('.word-tile');
   if(!target||target.disabled||event.button!==0||drag||busy)return;
   drag={pointer:event.pointerId,id:target.dataset.word,from:target.dataset.from===undefined?null:Number(target.dataset.from),x:event.clientX,y:event.clientY,moved:false,target};
   target.setPointerCapture(event.pointerId);
  });
  area.addEventListener('pointermove',event=>{
   if(!drag||drag.pointer!==event.pointerId)return;
   if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)>7)drag.moved=true;
   if(!drag.moved)return;
   const ghost=$('#cloze-ghost');
   ghost.hidden=false;
   ghost.textContent=words.get(drag.id).word;
   ghost.style.left=event.clientX+'px';
   ghost.style.top=event.clientY+'px';
   document.querySelectorAll('.cloze-pad').forEach(pad=>pad.classList.remove('drop-ready'));
   document.elementFromPoint(event.clientX,event.clientY)?.closest('.cloze-pad')?.classList.add('drop-ready');
  });
  function endDrag(event,cancelled=false){
   if(!drag||drag.pointer!==event.pointerId)return;
   const {target,pointer,id,from,moved}=drag;
   drag=null;
   $('#cloze-ghost').hidden=true;
   document.querySelectorAll('.cloze-pad').forEach(pad=>pad.classList.remove('drop-ready'));
   if(target.hasPointerCapture(pointer))target.releasePointerCapture(pointer);
   if(cancelled||!moved||busy)return;
   suppressClick=true;
   selection={id,from};
   const drop=document.elementFromPoint(event.clientX,event.clientY);
   const pad=drop?.closest('.cloze-pad');
   if(pad)place(Number(pad.dataset.slot));
   else{
    selection=null;
    if(drop?.closest('#cloze-bank')&&from!==null){
     delete cloze().answers[from];
     bridge.persist();
     render();
    }
   }
   setTimeout(()=>suppressClick=false,0);
  }
  area.addEventListener('pointerup',event=>endDrag(event));
  area.addEventListener('pointercancel',event=>endDrag(event,true));
  area.addEventListener('click',event=>{
   if(suppressClick&&event.detail>0)return;
   const tile=event.target.closest('.word-tile');
   if(tile&&!tile.disabled){
    choose(tile.dataset.word,tile.dataset.from===undefined?null:Number(tile.dataset.from));
    return;
   }
   const pad=event.target.closest('.cloze-pad');
   if(pad)place(Number(pad.dataset.slot));
  });
  area.addEventListener('keydown',event=>{
   const pad=event.target.closest('.cloze-pad');
   if(!pad||event.target.closest('.word-tile')||!['Enter',' '].includes(event.key))return;
   event.preventDefault();
   place(Number(pad.dataset.slot));
  });

  async function save(){
   const round=state();
   const page=round.clozePage;
   if(busy||filled(page)!==sizeOf(page))return;
   bridge.stop();
   busy=true;
   bridge.setSaving(true);
   $('#save').disabled=true;
   $('#save').textContent='Saving…';
   const assessment=cloze();
   const previous={locked:assessment.locks[page],saved:assessment.lastSavedAt,completed:assessment.completedAt,stage:round.stage};
   assessment.locks[page]=true;
   assessment.lastSavedAt=new Date().toISOString();
   if(complete()){
    round.stage='teacher';
    assessment.completedAt=assessment.completedAt||assessment.lastSavedAt;
   }else round.clozePage=Math.min(page+1,firstOpen());
   const saved=await bridge.persist();
   busy=false;
   bridge.setSaving(false);
   selection=null;
   if(!saved){
    assessment.locks[page]=previous.locked;
    assessment.lastSavedAt=previous.saved;
    assessment.completedAt=previous.completed;
    round.stage=previous.stage;
    round.clozePage=page;
   }
   bridge.render();
   if(!saved)$('#cloze-status').textContent='Progress could not be saved. Try Lock & save again.';
  }
  function back(){
   const round=state();
   const page=round.clozePage;
   if(page>0){setPage(page-1);return}
   round.stage='words';
   round.current=round.order.at(-1);
   bridge.persist();
   bridge.render();
  }
  function next(){
   const page=state().clozePage;
   if(cloze().locks[page]||bridge.audit())setPage(page+1);
  }
  function fillForTeacher(){
   const round=state(),assessment=cloze(),page=round.clozePage||0;
   if(busy||assessment.locks[page])return false;
   const previous={};
   for(let slot=startOf(page);slot<endOf(page);slot++){
    if(assessment.answers[slot])previous[slot]=assessment.answers[slot];
    assessment.answers[slot]=round.order[slot];
   }
   assessment.teacherOverrides=assessment.teacherOverrides||[];
   assessment.teacherOverrides.push({page:page+1,at:new Date().toISOString(),previous});
   selection=null;
   bridge.render();
   $('#cloze-status').textContent='Teacher filled this page. Press Lock & save to continue.';
   return true;
  }
  async function pdf(kind,sample=false){
   const target=$('#pdf-status');
   target.textContent='Preparing PDF…';
   try{
    cloze();
    let reportState=clone(state());
    const selected=$('#report-round').value;
    if(selected!=='current'){
     const old=state().roundHistory.find(round=>String(round.round)===selected);
     if(old)reportState={...reportState,roundNumber:old.round,order:old.order,roundRecords:old.records,cloze:old.cloze};
    }
    await DigraphPDF.download({kind,state:reportState,reader:bridge.reader(),sample});
    target.textContent='PDF downloaded.';
   }catch{target.textContent='The PDF could not be prepared. Please try again.'}
  }
  $('#worksheet').onclick=()=>pdf('worksheet');
  $('#pdf-assessment').onclick=()=>pdf('worksheet');
  $('#pdf-key').onclick=()=>pdf('key');
  $('#pdf-report').onclick=()=>pdf('report');
  $('#call-teacher').onclick=()=>$('#teacher').click();
  return {render,open,save,back,next,complete,initialize:cloze,pdf,fillForTeacher};
 };
})();
