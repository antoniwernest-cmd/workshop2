(function(){'use strict';
const $=s=>document.querySelector(s), app=$('#app'), levels=['E','F','G','M','N','P'], books=new Map(),library=(window.READING_LIBRARY||[]).slice().sort((a,b)=>a.title.localeCompare(b.title,'en',{sensitivity:'base',numeric:true})),tileTypes=new Set(['fill','match','parts','spelling','endings','diagram']);
const christmasStoryIds=new Set(['a-gate-for-the-sea','apple-farm-and-tractor-ride','visiting-the-trading-card-show','trading-card-show-part-2','snowshoeing','ice-fishing','museum','obstacle-course','collecting-rocks','before-the-shiny-ribbon']);
const christmasPdfPath=location.pathname.toLowerCase();
const christmasPdfBase=christmasPdfPath.includes('/final1/workshop1/')?'../':christmasPdfPath.includes('/consolidated-leveled-stories-efgmnp-dec11/')&&!christmasPdfPath.includes('/final1/')?'final1/':'';
const headphoneIcon='<span class="headphone-icon" aria-hidden="true">🎧</span>';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let selected=library[0],level='E',libraryPage=0,readerName='Grey Rock',session=null,view='library',previewOriginal=null,teacherEnabled=false,directions=false,selectedTile=null,questionIndex=0,spellIndex=0,contextPage=0,highlighter=false,highlight=-1,playing=null,resizeTimer,loadSequence=0,toastTimer,picSequence=0,revisiting=false,singleLayouts=new Set(),wholeStory=null,wholeStorySequence=0,lockSaveFailed=false,attemptUsesTemporaryStorage=false;
const overrideKey='storyWorkshopAuditFillUnlocked';
const freshAfterResetKey='storyWorkshopFreshAfterReset';
let freshAfterReset=(()=>{try{return sessionStorage.getItem(freshAfterResetKey)==='1'}catch{return false}})();
function resetButton(){return '<button type="button" class="reset-story" data-reset-story>Reset</button>'}
function landingIllustration(){return '<div class="picture"><img src="assets/new-art/girl-listening-story-computer-v1.webp" alt="A girl wearing headphones listens to a story on a computer" draggable="false"></div>'}
function glossaryPictureAction(attribute='data-action="glossary"'){return '<span class="glossary-picture-action"><button type="button" class="small glossary-access" '+attribute+'>Glossary</button><img class="press-hand" src="assets/ui/press-hand-3d-v1.webp" alt=""><span class="glossary-press-label" aria-hidden="true">Press me</span></span>'}
function requestStoryReset(){
 let dialog=document.getElementById('story-reset-dialog');
 if(!dialog){
  dialog=document.createElement('dialog');dialog.id='story-reset-dialog';dialog.setAttribute('aria-labelledby','story-reset-title');
  dialog.innerHTML='<h2 id="story-reset-title">Start a new story or level?</h2><div class="reset-dialog-actions"><button type="button" data-reset-no>No</button><button type="button" data-reset-yes>Yes</button></div>';
  document.body.appendChild(dialog);
  dialog.querySelector('[data-reset-no]').onclick=()=>dialog.close();
  dialog.querySelector('[data-reset-yes]').onclick=()=>{
   // Reset is navigation; storage must never block returning to the library.
   try{ReaderAudio.stop()}catch{}
   playing=null;
   try{comprehensionOverlay?.rc?.destroy({save:false})}catch{try{comprehensionOverlay?.remove()}catch{}}
   comprehensionOverlay=null;
   try{closeWholeStory(false)}catch{}
   for(const id of ['visual-glossary','large-lesson-picture','story-picture-dialog','word-picture-dialog','teacher','audit-fill-dialog']){
    try{const open=document.getElementById(id);if(open?.open)open.close()}catch{}
   }
   loadSequence++;session=null;previewOriginal=null;freshAfterReset=true;
   try{sessionStorage.setItem(freshAfterResetKey,'1')}catch{}
   dialog.close();renderLibrary();
  };
 }
 dialog.showModal();dialog.querySelector('[data-reset-no]').focus();
}
document.addEventListener('click',event=>{if(!event.target.closest?.('[data-reset-story]'))return;event.preventDefault();event.stopPropagation();requestStoryReset()},true);
let overrideEnabled=(()=>{
 try{
  const saved=localStorage.getItem(overrideKey);
  if(saved!==null)return saved==='1';
  if(sessionStorage.getItem(overrideKey)==='1'){
   localStorage.setItem(overrideKey,'1');
   return true;
  }
  return false;
 }catch{}
 try{return sessionStorage.getItem(overrideKey)==='1'}catch{return false}
})();
function overrideControls(whole=false){
 const fillLabel=whole&&session?.current?.type!=='readaloud'?'Fill activity':'Fill page';
 const control=overrideEnabled
  ?'<button type="button" class="audit-override" data-audit-end aria-label="End teacher override">End override</button><button type="button" class="audit-fill" data-audit-fill aria-label="'+fillLabel+' with answers" title="'+(whole&&session?.current?.type!=='readaloud'?'Fill the current activity and show it':'Fill this page; then use Lock &amp; save')+'">'+fillLabel+'</button>'
  :'<button type="button" class="audit-override" data-audit-unlock aria-label="Teacher answer override" title="Teacher answer override">Override</button>';
 return '<span class="audit-fill-controls">'+resetButton()+control+'</span>';
}
function updateOverrideViews(){
 comprehensionOverlay?.rc?.refreshAuditControls?.();
 if(wholeStory)renderWholeStory();
 else if(view==='reading')renderReading();
 else renderLibrary();
}
function saveOverride(enabled){
 overrideEnabled=enabled;
 try{localStorage.setItem(overrideKey,enabled?'1':'0')}catch{}
 try{if(enabled)sessionStorage.setItem(overrideKey,'1');else sessionStorage.removeItem(overrideKey)}catch{}
}
function endOverride(){saveOverride(false);updateOverrideViews()}
window.addEventListener('storage',event=>{
 if(event.key!==overrideKey)return;
 overrideEnabled=event.newValue==='1';
 try{if(overrideEnabled)sessionStorage.setItem(overrideKey,'1');else sessionStorage.removeItem(overrideKey)}catch{}
 updateOverrideViews();
});
function openOverride(){
 let dialog=document.getElementById('audit-fill-dialog');
 if(!dialog){
  dialog=document.createElement('dialog');
  dialog.id='audit-fill-dialog';
  dialog.innerHTML='<form method="dialog" class="audit-fill-form"><label>Override code <input name="code" inputmode="numeric" type="password" maxlength="3" autocomplete="off" required></label><p class="audit-fill-error" role="alert"></p><div><button value="cancel" formnovalidate>Cancel</button> <button type="submit" value="unlock">Unlock</button></div><footer class="reset-modal-footer">'+resetButton()+'</footer></form>';
  document.body.appendChild(dialog);
  dialog.querySelector('form').addEventListener('submit',event=>{
   if(event.submitter?.value==='cancel')return;
   event.preventDefault();
   const input=dialog.querySelector('input');
   if(input.value!=='259'){dialog.querySelector('.audit-fill-error').textContent='Try the teacher code again.';input.select();return}
   saveOverride(true);
   dialog.close();
   updateOverrideViews();
  });
 }
 dialog.querySelector('input').value='';
 dialog.querySelector('.audit-fill-error').textContent='';
 dialog.showModal();
 dialog.querySelector('input').focus();
}
// Teacher audit fills every item in the current activity, including its numbered pages.
function visibleAuditItems(){return session.current.items.map(item=>item.id)}
async function fillVisiblePage(whole=false){
 if(!overrideEnabled)return;
 if(!session?.teacherFillPage||view!=='reading'){toast('Open an activity to fill its answers.');return}
 if(whole){
  const w=wholeStory;if(!w||w.target!==session)return;
  ReaderAudio.stop();playing=null;const result=session.teacherFillStory();
  if(!result.ok){toast(result.reason||'The story pages could not be marked.');return}
  w.items.forEach((_,n)=>w.heard.add(n));w.teacherFilled=true;
  questionIndex=spellIndex=0;selectedTile=null;contextPage=Math.max(0,session.current?.chapter||0);
  renderWholeStory();try{Promise.resolve(ReaderStore.flush()).catch(()=>{})}catch{}return;
 }
 if(session.state.completedAt){toast('Choose an unfinished activity to fill its answers.');return}
 let ids=visibleAuditItems();
 if(whole&&wholeStory?.target!==session)return;
 ReaderAudio.stop();playing=null;
 const result=session.teacherFillPage({itemIds:ids});
 if(!result.ok){toast(result.reason||'This page could not be filled.');return}
 // Show the ready action immediately; storage synchronization continues in the
 // background and is still awaited by the student's explicit Lock & save.
 try{Promise.resolve(ReaderStore.flush()).catch(()=>{})}catch{}
 if(whole&&session.current.type==='readaloud')renderWholeStory();
 else {if(whole)closeWholeStory(false);renderReading();toast(session.complete(session.current.id)?'Activity filled. Press Lock & save.':'Activity filled. Check the remaining work.')}
}
const spokenText=v=>String(Array.isArray(v)?v.join(' '):v??'').normalize('NFC').replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/\s+/g,' ').trim();
window.ReadingData={register(book){books.set(book.id+':'+book.level,book);if(books.size>8)books.delete(books.keys().next().value)}};
function palette(p){for(const[k,v]of Object.entries(p||{}))document.documentElement.style.setProperty('--'+({background:'bg'}[k]||k),v)}
function resolveMedia(p){const m=window.READING_MEDIA_ALIASES||{};for(let n=0;n<5&&m[p];n++)p=m[p];return p}
function inlineSvgArtwork(p,extra=''){const art=window.SVG_ARTWORK?.[p];if(!art)return '';const prefix='inline-art-'+(++picSequence)+'-',inner=art.innerSVG.replace(/(\bid=)(["'])(.*?)\2/g,(_,key,q,id)=>key+q+prefix+id+q).replace(/url\(\s*#([^\s)]+)\s*\)/g,(_,id)=>'url(#'+prefix+id+')').replace(/((?:xlink:)?href=)(["'])#([^"']+)\2/g,(_,key,q,id)=>key+q+'#'+prefix+id+q),attrs=Object.entries(art.attributes||{}).filter(([key])=>!['viewBox','width','height','xmlns','role'].includes(key)).map(([key,value])=>' '+key+'="'+esc(value)+'"').join('');const box=art.viewBox.trim().split(/[ ,]+/).map(Number),clip=prefix+'viewport';return '<svg class="inline-artwork" data-svg-artwork="'+esc(p)+'" viewBox="'+esc(art.viewBox)+'" '+extra+attrs+' role="img" aria-label="Story illustration"><defs><clipPath id="'+clip+'"><rect x="'+box[0]+'" y="'+box[1]+'" width="'+box[2]+'" height="'+box[3]+'"/></clipPath></defs><g clip-path="url(#'+clip+')">'+inner+'</g></svg>'}
function pictureKey(p){return typeof p==='string'?'image|'+p:p?.atlas?['atlas',p.atlas,p.columns||1,p.rows||1,p.index||0].join('|'):null}
function clearPicture(p){const clearer=window.READING_PICTURE_CLARITY?.[pictureKey(p)];if(!clearer)return p;if(!p?.pointer||typeof clearer!=='object'||clearer.pointer)return clearer;const before=p.crop||[0,0,100,100],after=clearer.crop||[0,0,100,100],target=p.pointer.map((v,n)=>before[n]+before[n+2]*v/100);return{...clearer,pointer:target.map((v,n)=>Math.max(4,Math.min(96,(v-after[n])/after[n+2]*100)))}}
function picturePointer(p,box){if(!Array.isArray(p?.pointer)||p.pointer.length!==2)return '';const[x,y,w,h]=box,tx=x+w*p.pointer[0]/100,ty=y+h*p.pointer[1]/100,s=w*.016,head=w*.055,top=ty-h*.26,neck=ty-h*.1,id='meaning-pointer-'+(++picSequence),d='M'+(tx-s)+' '+top+'H'+(tx+s)+'V'+neck+'H'+(tx+head)+'L'+tx+' '+ty+'L'+(tx-head)+' '+neck+'H'+(tx-s)+'Z';return '<defs><linearGradient id="'+id+'" x1="0" y1="0" x2="1" y2=".8"><stop stop-color="#ff8577"/><stop offset=".5" stop-color="#ed302a"/><stop offset="1" stop-color="#a80f22"/></linearGradient></defs><path d="'+d+'" transform="translate('+w*.004+' '+h*.008+')" fill="#173c4c" opacity=".3"/><path d="'+d+'" fill="url(#'+id+')" stroke="white" stroke-width="'+w*.005+'" stroke-linejoin="round" role="img" aria-label="Pointer to this part"/>'}
function contextWordPicture(term,bid){if(!term||!window.READING_CONTEXT_WORDS?.includes(term)||window.READING_WORD_PICTURES?.[bid+'|'+term]||window.READING_WORD_PICTURES?.[term])return null;const b=session?.book?.id===bid?session.book:books.get(bid+':'+level);if(!b)return null;const person=b.characters?.find(c=>c.name.toLowerCase()===term||c.name.toLowerCase().split(' ').includes(term));if(person?.picture)return{picture:person.picture,context:false};const index=Math.max(0,Math.min(b.chapters.length-1,session?.state.bookId===bid?(session.current?.chapter||0):0)),page=b.chapters[index];return page?{picture:window.ReadingPictureSupport?.page(b,page,index)?.picture||page.picture,context:true}:null}
function pictureFrame(inner,cls,context){return '<div class="picture '+cls+(context?' context-word-picture':'')+'">'+(context?'<span class="context-picture-label">In this story</span>':'')+inner+'</div>'}
function pic(p,cls='',word='',bookId=''){const term=typeof word==='string'?word.toLowerCase().trim():'',bid=bookId||session?.state.bookId||selected?.id,support=contextWordPicture(term,bid);p=support?.picture||window.READING_WORD_PICTURES?.[bid+'|'+term]||window.READING_WORD_PICTURES?.[term]||p;p=clearPicture(p);if(p?.pictures)return pictureFrame(p.pictures.map(x=>pic(x)).join(''),'picture-pair '+cls,support?.context);if(typeof p==='string')p=resolveMedia(p);else if(p?.atlas)p={...p,atlas:resolveMedia(p.atlas)};if(!p)return pictureFrame('',cls,support?.context);if(typeof p==='string')return pictureFrame(inlineSvgArtwork(p)||'<img src="'+esc(p)+'" alt="Story illustration" draggable="false">',cls,support?.context);
 const dim=window.IMAGE_DIMENSIONS?.[p.atlas]||[1200,800];
 const box=ReaderCore.atlasPictureBounds(p,dim[0],dim[1]),clip='crop-'+(++picSequence);return pictureFrame('<svg viewBox="'+box.join(' ')+'" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Story illustration"><defs><clipPath id="'+clip+'"><rect x="'+box[0]+'" y="'+box[1]+'" width="'+box[2]+'" height="'+box[3]+'"/></clipPath></defs><image href="'+esc(p.atlas)+'" width="'+dim[0]+'" height="'+dim[1]+'" preserveAspectRatio="none" clip-path="url(#'+clip+')"/>'+picturePointer(p,box)+'</svg>',cls,support?.context)}
window.ReadingPictureSupport?.configure({pic});
function storyWords(text,book){return window.ReadingPictureSupport?.decorate(text,book)??esc(text)}
function lessonPicture(p,cls='',word='',bookId=''){
 if(!p&&!word)return '';
 if(!independent())return pic(p,cls,word,bookId);
 const payload=encodeURIComponent(JSON.stringify({picture:p,word,bookId:bookId||session?.state.bookId||selected?.id}));
 return '<div class="lesson-picture '+cls+'"><div class="picture-open" role="button" tabindex="0" data-zoom-picture="'+esc(payload)+'" aria-label="Make picture bigger">'+pic(p,'',word,bookId)+'</div><button type="button" class="picture-enlarge" data-zoom-picture="'+esc(payload)+'" aria-label="Make picture bigger"><img class="press-hand" src="assets/ui/press-hand-3d-v1.webp" alt=""><span>Bigger</span></button></div>';
}
function openLessonPicture(button){
 const spec=JSON.parse(decodeURIComponent(button.dataset.zoomPicture));let d=document.getElementById('large-lesson-picture');
 if(!d){d=document.createElement('dialog');d.id='large-lesson-picture';d.className='large-lesson-picture';d.setAttribute('aria-label','Large story picture');document.body.appendChild(d);d.addEventListener('click',e=>{if(e.target.closest('[data-close-large-picture]')||e.target===d)d.close()});d.addEventListener('close',()=>d.opener?.isConnected&&d.opener.focus({preventScroll:true}))}
 d.opener=button;d.innerHTML='<header><strong>Picture</strong><button type="button" data-close-large-picture>Back to activity ×</button></header><div class="large-picture-art">'+pic(spec.picture,'',spec.word,spec.bookId)+'</div><footer class="reset-modal-footer">'+resetButton()+'</footer>';if(!d.open)d.showModal();d.querySelector('button').focus({preventScroll:true});
}
function eventPicture(b,a,i,c){
 if(!independent())return cardPicture(b,a,i,c);if(b.id==='a-gate-for-the-sea'&&a.type==='endings'){const n=a.items.indexOf(i);return{atlas:'assets/diagrams-3d/sandcastle-before-after-wide.webp',columns:2,rows:1,index:a.causeEffect?(n<2?0:1):(n<3?0:1)}}
 if(independent()&&/^Who\b/i.test(i.prompt||'')){const actor=b.characters.find(x=>x.name===i.answer||x.name.endsWith(' '+i.answer));if(actor?.picture)return actor.picture}
 if(independent()){const word=b.vocabulary.find(x=>String(i.answer).toLowerCase().replace(/^(a|an|the) /,'').replace(/[.!?]$/,'')===x.word.toLowerCase());if(word?.picture)return window.READING_WORD_PICTURES?.[b.id+'|'+word.word]||window.READING_WORD_PICTURES?.[word.word]||word.picture}
 if(i.picture)return i.picture;
 if(Number.isInteger(i.visualChapter))return b.chapters[Math.max(0,Math.min(i.visualChapter,b.chapters.length-1))].picture;
 const norm=x=>String(x||'').toLowerCase().replace(/[“”‘’.,!?]/g,'').replace(/\s+/g,' ').trim();
 const joined=norm((i.beginning||'')+' '+(i.answer||i.ending||'')),evidence=norm(i.evidence);
 const page=b.chapters.find(x=>{const t=norm(x.text.join(' '));return joined.length>12&&t.includes(joined)||evidence.length>12&&t.includes(evidence)});
 return page?.picture||cardPicture(b,a,i,c);
}
document.addEventListener('click',e=>{if(app.dataset.dragEnded)return;const button=e.target.closest?.('[data-zoom-picture]');if(!button)return;e.preventDefault();e.stopPropagation();openLessonPicture(button)},true);
document.addEventListener('keydown',e=>{if(['Enter',' '].includes(e.key)&&e.target.matches('[data-zoom-picture]:not(button)')){e.preventDefault();e.target.click()}});
function pagePicture(book,chapter,index){const found=book.chapters?.indexOf(chapter)??-1,n=Number.isInteger(index)?index:found>=0?found:Math.max(0,contextPage);if(['N','P'].includes(book.level)&&book.id==='a-gate-for-the-sea'&&n>=Math.floor(book.chapters.length/2))return{...chapter,picture:'assets/diagrams-3d/sandcastle-before-after-wide.svg'};return window.ReadingPictureSupport?.page(book,chapter,index)??chapter}
function pictureHint(text,book){return window.ReadingPictureSupport?.hint(text,book)?'<span class="picture-word-hint picture-word-near-art">Tap <span class="picture-word-cue">dotted words</span> to see pictures.</span>':''}
function buttonPicture(key){const p=window.READER_BUTTON_PICTURES?.[key];return p?'<span class="button-picture" aria-hidden="true">'+pic(p)+'</span>':''}
function activityPicture(a){return buttonPicture(a.type==='parts'&&/compound/i.test(a.label)?'compound':a.type)}
function fitWordControls(){const s=session;if(!s)return;const grid=$('.parts-grid');if(grid){const n=s.current.items.length,w=grid.clientWidth,h=grid.clientHeight;let best={score:-1,cols:3,rows:2};for(let rows=1;rows<=3;rows++){const cols=Math.ceil(n/rows),cw=(w-(cols-1)*8)/cols,ch=(h-(rows-1)*8)/rows,score=Math.min(cw-16,ch-86);if(cw>=130&&score>best.score)best={score,cols,rows}}grid.style.gridTemplateColumns='repeat('+best.cols+',minmax(0,1fr))';grid.style.gridTemplateRows='repeat('+best.rows+',minmax(0,1fr))'}const work=$('.spell-work'),area=$('.spelling-body');if(work&&area){const i=s.current.items[Math.min(spellIndex,s.current.items.length-1)],units=soundUnits(i),n=Math.max(1,units.filter(ReaderCore.isSpellingLetter).length+(s.current.soundCards?ReaderCore.spellingDistractors(i,units).length:0)),w=work.clientWidth,h=area.clientHeight,u=Math.max(32,Math.min(80,Math.floor((w-32-8*(n-1))/n),Math.floor((h-100)/2.2)));work.style.setProperty('--letter-size',u+'px')}}
function levelButtons(){return '<nav class="levels" aria-label="Reading level">'+(view==='library'?'<span class="level-do-not-change">Do not change</span>':'')+levels.map(x=>'<button class="level '+(x===level?'active':'')+'" data-level="'+x+'" aria-pressed="'+(x===level)+'"'+(view==='library'&&x!=='E'?' disabled title="Unavailable on this page"':'')+'>'+x+'</button>').join('')+'</nav>'}
function storyTitle(story){return ['M','N','P'].includes(level)&&story?.id==='room-to-board'?'Room on the Bus':story?.title||'Story Workshop'}
function christmasOptions(){return [...christmasStoryIds].map((id,n)=>{const x=library.find(story=>story.id===id);return x?'<option value="'+esc(x.id)+'" '+(selected.id===x.id?'selected':'')+'>'+(n+1)+'. '+esc(storyTitle(x))+'</option>':''}).join('')}
function topbar(){return '<header class="topbar"><button class="brand flat" data-action="library">STORY<br>WORKSHOP</button><div class="title"><div class="eyebrow">'+(view==='library'?'Choose a story · six reading pathways':'Level '+level+' · '+esc(readerName))+'</div><h1>'+esc(view==='library'?'Story Workshop':storyTitle(selected))+'</h1></div>'+levelButtons()+(view==='reading'?(['E','F','G'].includes(level)?'<button class="small whole-story-access" data-action="full-story" title="Read and hear every page of the complete story">📖 Read &amp; hear</button>':(independent()||level==='M')?'<button class="small whole-story-access" data-action="full-story" title="Read every page of the complete story">📖 Read story</button>':'')+'<button class="small" data-action="library">Stories</button><button class="small" data-action="stop">■ Stop</button>':'')+'<button class="small" data-action="teacher">Teacher</button></header>'}
function renderLibrary(preserveLevel=false){view='library';if(!preserveLevel)level='E';palette(selected.palette);
 app.innerHTML='<div class="shell">'+topbar()+'<section class="landing" aria-label="Story setup"><div class="landing-welcome"><div class="landing-mark">'+landingIllustration()+(['E','F','G'].includes(level)?glossaryPictureAction():'')+'</div><h2>Choose a story</h2><p>Pick your story and reader ID.</p></div><div class="landing-controls"><label class="story-picker">Find a story<select id="story-select" aria-label="Find a story">'+library.map(x=>'<option value="'+esc(x.id)+'" '+(selected.id===x.id?'selected':'')+'>'+esc(storyTitle(x))+'</option>').join('')+'</select></label><label class="christmas-picker"><span class="christmas-picker-heading"><svg class="christmas-hat" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><defs><linearGradient id="christmas-hat-red" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ff6a6a"/><stop offset=".58" stop-color="#db293f"/><stop offset="1" stop-color="#a51429"/></linearGradient><linearGradient id="christmas-hat-white" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#dbe7e9"/></linearGradient></defs><path d="M8 33C12 21 19 12 28 8c8-4 13-2 14 3-6-1-10 1-11 4 1 6 5 11 7 18Z" fill="url(#christmas-hat-red)" stroke="#a51f32" stroke-width="1.3" stroke-linejoin="round"/><path d="M11 30c5 1 18 1 25 0 4-.5 6 2 6 5s-2 5-5 5H10c-3 0-5-2-5-5s3-5 6-5Z" fill="url(#christmas-hat-white)" stroke="#b7c8cb" stroke-width="1.3"/><circle cx="41" cy="12" r="5" fill="url(#christmas-hat-white)" stroke="#b7c8cb" stroke-width="1.1"/><path d="M13 26c4-8 8-12 13-14" fill="none" stroke="#ff9a9d" stroke-width="2" stroke-linecap="round" opacity=".75"/></svg><span>Christmas Break Stories</span></span><select id="christmas-story-select" aria-label="Christmas Break Stories"><option value="">Choose a Christmas Break Story…</option>'+christmasOptions()+'</select></label><label class="reader-picker"><span class="reader-picker-heading">Reader ID <span class="reader-do-not-change">Do not change</span></span><select id="reader-name" aria-label="Reader ID">'+readerOptions()+'</select></label><div class="landing-actions"><button class="primary" data-action="start">Begin story →</button></div><div class="christmas-parent-links"><a href="'+christmasPdfBase+'Christmas-Parent-Picture-Vocabulary-Level-E.pdf" target="_blank" rel="noopener">Christmas picture vocabulary (PDF)</a><a href="'+christmasPdfBase+'Christmas-Parent-Answer-Guide-Level-E.pdf" target="_blank" rel="noopener">Christmas answer guide (PDF)</a></div><p class="landing-note">'+'Begin story starts a new attempt on page 1. Earlier work is kept.'+'</p></div></section><footer class="audit-page-footer">'+overrideControls()+'</footer></div>';
}
function chooseStory(id){const n=library.findIndex(x=>x.id===id);if(n<0)return;selected=library[n];libraryPage=Math.floor(n/8);renderLibrary()}
function readerOptions(){let names=['Grey Rock'];try{names.push(...JSON.parse(preference('storyWorkshopReaders','[]')))}catch{}names=[...new Set(names.concat(readerName))];return names.map(x=>'<option value="'+esc(x)+'" '+(readerName===x?'selected':'')+'>'+esc(x)+'</option>').join('')+'<option value="__add__">Add a reader…</option>'}
function sid(){return readerName.trim().toLowerCase().replace(/\s+/g,' ')||'student'}
function chooseSavedAttempt(){const key='consolidatedReading_v1:'+selected.id+':'+level+':'+sid(),active=preference('storyWorkshopActive:'+key,key),choice=ReaderStore.selectAttempt?.(key,active);if(choice?.ok===false){ReaderStore.selectAttempt?.(key,key);remember('storyWorkshopActive:'+key,key)}return key}
function hasSaved(){try{return !!ReaderStore.getItem(chooseSavedAttempt())}catch{return false}}
const preferences=new Map();
function preference(key,fallback=null){if(preferences.has(key))return preferences.get(key);try{return localStorage.getItem(key)??fallback}catch{return fallback}}
function remember(key,value){preferences.set(key,value);try{localStorage.setItem(key,value);return true}catch{return false}}
async function loadBook(story=selected,storyLevel=level){const key=story.id+':'+storyLevel;if(books.has(key))return books.get(key);return new Promise((resolve,reject)=>{const script=document.createElement('script');let settled=false;function finish(error){if(settled)return;settled=true;clearTimeout(timeout);script.remove();if(error)reject(error);else if(books.has(key))resolve(books.get(key));else reject(Error('Story data did not load. Please try again.'))}const timeout=setTimeout(()=>finish(Error('The story did not finish opening. Please try Begin story again.')),5000);script.src='data/'+story.id+'/'+storyLevel+'.js?v=20261219-reading-review';script.onload=()=>finish();script.onerror=()=>finish(Error('The story file could not open. Keep this HTML file with its data and assets folders.'));document.head.appendChild(script)})}
async function start(preview=false,fresh=false,resumeReload=false){
 const seq=++loadSequence,story=selected,storyLevel=level,button=$('[data-action="start"]');
 if(button){button.disabled=true;button.textContent='Opening story…'}const resetButton=$('[data-action="new-story"]');if(resetButton)resetButton.disabled=true;app.setAttribute('aria-busy','true');$('.start-error')?.remove();
 try{
  readerName=$('#reader-name')?.value.trim()||readerName||'Grey Rock';const requestedSid=sid();remember('storyWorkshopName',readerName);
  const loading=loadBook(story,storyLevel).then(book=>({book}),error=>({error}));
  await ReaderStore.ready;
  if(seq!==loadSequence||story.id!==selected.id||storyLevel!==level||sid()!==requestedSid)return false;
  let previous=null;try{previous=JSON.parse(ReaderStore.getItem(chooseSavedAttempt())||'null')}catch{}
  const restored=previous?.bookId===story.id&&previous?.level===storyLevel&&previous?.sid===requestedSid&&previous?.snapshot;
  const result=await loading;if(result.error&&(!restored||preview||fresh))throw result.error;const canonical=result.book||null;let book=canonical||previous.snapshot;
  if(seq!==loadSequence||story.id!==selected.id||storyLevel!==level||sid()!==requestedSid)return false;
  ReaderAudio.stop();playing=null;closeWholeStory(false);let upgraded=false;
  let attemptStorage=ReaderStore;
  if(!preview&&fresh){attemptStorage=prepareFreshAttempt(canonical,requestedSid,previous)}else if(!preview&&restored&&canonical){const upgrade=await upgradeSavedAttempt(previous,canonical);upgraded=upgrade.changed;}
  if(seq!==loadSequence||story.id!==selected.id||storyLevel!==level||sid()!==requestedSid)return false;
  if(!preview&&restored&&!canonical)book=previous.snapshot;
  session=ReaderCore.create({book,sid:requestedSid,preview,storage:attemptStorage,onChange:()=>{},teacherAuditAllowed:()=>overrideEnabled});
  if(!preview){attemptUsesTemporaryStorage=attemptStorage!==ReaderStore;lockSaveFailed=attemptUsesTemporaryStorage||ReaderStore.status.mode==='memory only'}
  // Start the story reading view on page 1 without changing completed listens.
  if(!resumeReload&&session.current?.type==='readaloud'&&session.state.selectedReadPage)session.setReadPage(0);
  view='reading';revisiting=false;selectedTile=null;questionIndex=spellIndex=0;contextPage=Math.max(0,session.current?.chapter||0);
  try{history.replaceState(null,'','#'+story.id+'/'+storyLevel)}catch{}
  renderReading();if(!resumeReload&&!preview&&session.current?.type!=='readaloud')await openWholeStory();if(upgraded)toast('The complete story is ready. Your earlier attempt and completed work are kept.');else if(result.error)toast('Saved work opened. The complete-story file is unavailable; reopen it to try again.');return true;
 }catch(e){
  const host=$('.landing-controls');if(host){const message=document.createElement('p');message.className='start-error';message.setAttribute('role','alert');message.textContent=e.message||'The story could not open. Please try again.';host.appendChild(message)}else toast(e.message||'The story could not open. Please try again.');return false;
 }finally{if(seq===loadSequence){app.removeAttribute('aria-busy');const current=$('[data-action="start"]');if(current){current.disabled=false;current.textContent='Begin story →'}const reset=$('[data-action="new-story"]');if(reset)reset.disabled=false}}
}
function prepareFreshAttempt(book,reader,previous){
 if(!book)throw Error('The story file must open before starting again.');
 const original='consolidatedReading_v1:'+book.id+':'+book.level+':'+reader,seed=ReaderCore.create({book,sid:reader,preview:true}).state;
 seed.freshStart={at:new Date().toISOString(),fromAttemptId:previous?.attemptId||null};
 try{ReaderStore.selectAttempt(original,original);ReaderStore.setItem(original,JSON.stringify(seed));
  const primary=ReaderStore.getItem(original),main=primary?JSON.parse(primary):null,target=main?.attemptId===seed.attemptId?{key:original}:ReaderStore.listRecoverable().find(x=>x.originalKey===original&&x.attemptId===seed.attemptId);
  if(!target||!ReaderStore.selectAttempt(original,target.key).ok)throw Error('The new story could not be selected.');
  remember('storyWorkshopActive:'+original,target.key);
  return ReaderStore;
 }catch(error){
  // Keep the new attempt usable in memory even when browser storage is unavailable.
  let current=JSON.stringify(seed);
  return {getItem:key=>key===original?current:null,setItem:(key,value)=>{if(key===original)current=value}};
 }
}
async function upgradeSavedAttempt(previous,canonical){
 if(previous.completedAt||!window.ReaderCurriculumUpgrade)return{changed:false};
 const original='consolidatedReading_v1:'+canonical.id+':'+canonical.level+':'+previous.sid;
 const selectedKey=preference('storyWorkshopActive:'+original,original),sourceKey=selectedKey===original?original:ReaderStore.listRecoverable().some(x=>x.key===selectedKey&&x.originalKey===original)?selectedKey:original;
 const source=sourceKey===original?ReaderStore.getItem(original):ReaderStore.getRecoverable(sourceKey);
 if(!source||JSON.parse(source).attemptId!==previous.attemptId)throw Error('Your saved attempt could not be verified. Reopen the story before updating it.');
 const result=ReaderCurriculumUpgrade.upgrade({oldState:previous,book:canonical,core:ReaderCore,pictureIdentity:({picture})=>{if(typeof picture==='string')return resolveMedia(picture);if(picture?.atlas)return{...picture,atlas:resolveMedia(picture.atlas)};return picture}});
 if(!result.ok)throw Error('Your existing work is safe. The updated story could not be prepared: '+result.summary.reason);
 if(!result.changed)return{changed:false};
 // Reuse an already upgraded branch rather than creating a second fresh branch
 // when the teacher deliberately reopens the original saved attempt.
 let target=ReaderStore.listRecoverable().find(item=>{if(item.originalKey!==original)return false;const value=ReaderStore.getRecoverable(item.key);if(!value)return false;const state=JSON.parse(value);return state.migration?.fromAttemptId===previous.attemptId&&JSON.stringify(state.snapshot)===JSON.stringify(canonical)});
 if(!target){
  // Clear the active route before writing: different-attempt ingest archives the
  // incoming canonical attempt while leaving the original primary untouched.
  ReaderStore.selectAttempt(original,original);ReaderStore.setItem(original,JSON.stringify(result.state));await ReaderStore.flush();
  target=ReaderStore.listRecoverable().find(item=>item.originalKey===original&&item.attemptId===result.state.attemptId);
  // A primary may be absent when only a recovered original was available.
  if(!target){const value=ReaderStore.getItem(original),state=value?JSON.parse(value):null;if(state?.attemptId===result.state.attemptId)target={key:original};}
 }
 const retained=sourceKey===original?(ReaderStore.selectAttempt(original,original),ReaderStore.getItem(original)):ReaderStore.getRecoverable(sourceKey);
 if(!retained||JSON.parse(retained).attemptId!==previous.attemptId||JSON.stringify(JSON.parse(retained))!==JSON.stringify(JSON.parse(source))){ReaderStore.selectAttempt(original,sourceKey);throw Error('The earlier saved attempt needs recovery. Its updated branch was not selected.');}
 if(!target||!ReaderStore.selectAttempt(original,target.key).ok){ReaderStore.selectAttempt(original,sourceKey);throw Error('Your earlier work is safe. The updated attempt could not be selected.');}
 remember('storyWorkshopActive:'+original,target.key);return{changed:true,key:target.key,summary:result.summary};
}
function saveStatusText(a){if(session?.preview)return 'Preview · pupil work is protected.';const s=ReaderStore.status;if(lockSaveFailed||s.mode==='memory only')return 'Temporary session · saving is unavailable in this browser.';if(s.pending)return 'Saving on this device…';return saved(a)?'Saved ✓ · You can revisit your work.':'Saved on this device ✓'}
function saved(a){return session.complete(a)&&!!session.state.locks[a.id]&&Number(session.state.locks[a.id].revision||0)>Number(session.state.lockResets[a.id]||0)}
function shortLabel(a){if(independent()){const labels={'grade3-patterns':'Story clues','grade3-cause-effect':'Cause & effect','grade3-features':'Headings & index','grade3-predictions':'What next?','grade3-strategies':'Reading help','grade3-main':'Main idea','advanced-contractions':'Short forms','advanced-grammar':'Sentences'};if(labels[a.id])return labels[a.id]}return a.label.replace('Match words to pictures','Match pictures').replace('Complete the sentences','Finish sentences').replace('Match sentence endings','Sentence endings').replace('Put the story in order','Story order').replace('Listen to 6 sentences','6 listening sentences').replace('Read 6 new sentences','6 silent sentences').replace('Listen to 10 words','10 listening words').replace('Hear the names','Names').replace('Think with evidence','Think & explain')}
function independentPageTabs(b){if(b.chapters.length*33+360>innerWidth)return '<button class="chapter-button" data-reading-page="'+Math.max(0,contextPage-1)+'" '+(contextPage===0?'disabled':'')+' aria-label="Previous story page">←</button><select class="reading-page-picker" data-reading-picker aria-label="Choose a story page">'+b.chapters.map((c,n)=>'<option value="'+n+'" '+(n===contextPage?'selected':'')+'>'+(n+1)+'. '+esc(c.title)+'</option>').join('')+'</select><button class="chapter-button" data-reading-page="'+Math.min(b.chapters.length-1,contextPage+1)+'" '+(contextPage===b.chapters.length-1?'disabled':'')+' aria-label="Next story page">→</button>';return b.chapters.map((c,n)=>'<button class="chapter-button '+(contextPage===n?'current':'')+'" data-reading-page="'+n+'" title="'+esc(c.title)+'" aria-label="Read story page '+(n+1)+'">'+(n+1)+'</button>').join('')}
function narrativeQuestion(a){return a.type==='questions'&&!a.curriculumSkill&&!a.advancedSkill}
function chapterReady(n){return session.state.snapshot.activities.filter(a=>a.chapter<n&&a.chapter>=0).every(saved)&&(session.state.snapshot.activities.filter(a=>a.type==='readaloud').every(saved))}
function renderReading(){if(!session)return;view='reading';app.dataset.level=level;const b=session.state.snapshot,a=session.current;palette(b.palette);if(session.state.completedAt&&!session.preview&&!revisiting)return renderFinished();const intro=a.type==='readaloud',chapter=Math.max(0,a.chapter),visible=b.activities.filter(x=>(independent()||x.chapter===chapter)&&x.type!=='readaloud'),diagram=b.activities.find(x=>x.type==='diagram');
 const navigation='<nav class="chapter-nav" aria-label="Reading chapters"><span class="chapter-label">'+(intro?'After the story':independent()?'Story pages':'Chapters')+'</span>'+(intro?'':independent()?independentPageTabs(b):b.chapters.map((c,n)=>({c,n})).filter(({n})=>b.activities.some(x=>x.chapter===n&&x.type!=='readaloud')).map(({c,n})=>'<button class="chapter-button '+(chapter===n?'current':'')+'" data-chapter="'+n+'" '+(!session.preview&&!chapterReady(n)?'disabled':'')+' title="'+esc(c.title)+'">'+(n+1)+'</button>').join(''))+'<button class="small" data-action="comprehension">Questions</button>'+(!intro&&['E','F','G'].includes(level)?'<span class="chapter-glossary">'+glossaryPictureAction()+'</span>':'')+'<button class="small" style="margin-left:auto" data-action="story-picture">'+buttonPicture('story-picture')+'Story picture</button>'+(diagram?'<button class="small" data-open="'+diagram.id+'" '+(!session.canOpen(diagram.id)?'disabled':'')+'>'+buttonPicture('diagram')+'Diagram '+(saved(diagram)?'💎 ✓':'')+'</button>':'')+'</nav><nav class="activity-nav" aria-label="Numbered activities">'+visible.map(x=>'<button class="activity-button '+(x.id===a.id?'active ':'')+(saved(x)?'saved':'')+'" data-open="'+x.id+'" '+(!session.canOpen(x.id)?'disabled':'')+' aria-current="'+(x.id===a.id?'step':'false')+'">'+activityPicture(x)+'<span>'+x.number+'. '+esc(shortLabel(x))+'</span>'+(saved(x)?' <span class="badge">💎 ✓</span>':'')+'</button>').join('')+'</nav>';
 app.innerHTML='<div class="shell">'+topbar()+'<section class="reading '+(session.preview?'is-preview ':'')+(intro?'intro-reading':'')+'">'+(session.preview?'<div class="preview-banner"><span>Teacher preview · pupil work is protected</span><button class="small" data-action="prev-preview">← Back</button><button class="small" data-action="next-preview">Next →</button><button class="small" data-action="finish-preview">Finish preview</button></div>':'')+navigation+'<div class="activity-heading"><h2>'+ (a.number?a.number+'. ':'')+esc(intro?'Read & hear the whole story':a.label)+'</h2><p id="activity-progress">'+progress(a)+'</p><button class="small" data-action="directions" '+(!directions?'disabled':'')+' title="Teacher code 259 enables optional voice directions">'+headphoneIcon+' Voice directions'+(directions?'':' off')+'</button></div><section class="workspace" data-type="'+a.type+'">'+body(a,b)+'</section><footer class="footer"><p><strong>'+ (a.number?'Activity '+a.number+' of '+b.activities.filter(x=>x.number).length:'Before the numbered activities')+'</strong><br><span id="save-status">'+esc(saveStatusText(a))+'</span><br><span class="next-step">Next: '+esc((b.activities.find(x=>b.activities.indexOf(x)>b.activities.indexOf(a)&&!saved(x))||{}).label||'Finish story')+'</span></p><div class="save-action">'+overrideControls()+'<span class="lock-spin" '+(!(session.preview||session.complete(a))?'hidden':'')+' aria-label="Ready to lock and save">🔒</span><button class="primary" data-action="lock" aria-describedby="activity-progress" title="'+(session.preview||session.complete(a)?'Lock and save this activity':'Complete this activity to enable Lock &amp; save')+'" '+(!(session.preview||session.complete(a))?'disabled':'')+'>'+ (session.activities.at(-1).id===a.id?'Lock & save · Finish':'Lock & save →')+'</button></div></footer></section></div>';
 wireDrop();layout();positionGlossaryNearPicture();fitDiagramConnectors();updatePlayback();showAuditOverrides(a);}
function positionGlossaryNearPicture(){
 const body=document.querySelector('.workspace[data-type="spelling"] .spelling-body'),picture=body?.querySelector(':scope > .picture'),action=document.querySelector('.chapter-glossary .glossary-picture-action');
 if(!body||!picture||!action)return;
 const slot=document.createElement('div');slot.className='glossary-inline-art';picture.before(slot);slot.append(picture,action);document.querySelector('.chapter-glossary')?.remove();
}
function showAuditOverrides(activity){
 if(!session.teacherOverride)return;
 for(const item of activity.items){
  if(!session.teacherOverride(activity.id,item.id))continue;
  const card=[...document.querySelectorAll('[data-audio-card],[data-play]')].find(element=>element.dataset.audioCard===item.id||element.dataset.play===item.id);
  if(card){const note=document.createElement('span');note.className='audit-filled-note';note.textContent='Teacher filled';(card.querySelector('.rlu-word-foot')||card.querySelector('button')||card).appendChild(note)}
 }
}
function progress(a){if(['names','words','listen','readaloud'].includes(a.type)){let needed=a.type==='words'?2:1,count=a.items.reduce((s,i)=>s+Math.min(needed,session.listenCount(a.id,i.id)),0),filled=a.items.filter(i=>session.teacherOverride?.(a.id,i.id)).length;return count+' of '+a.items.length*needed+(a.type==='words'?' full listens':a.type==='listen'?' sentences heard':' heard fully')+(filled?' · '+filled+' teacher filled':'')}
 if(a.sixQuestionPage)return a.items.filter(i=>i.choices.includes(session.response(a.id,i.id))).length+' of 6 questions answered';
 if(a.type==='fill')return a.items.filter(i=>session.response(a.id,i.id)).length+' of '+a.items.length+' gaps filled · headphones optional';return session.complete(a)?'Complete · ready to lock & save':instruction(a)}
function instruction(a){if(a.causeEffect)return 'Drag each result beside what made it happen.';if(a.soundCards)return 'Drag sound cards to build each pictured word.';return ({questions:'Read the story and choose an answer.',sentences:'Read and choose the missing ending.',review:'Use the story to check each answer.',thinking:'Use clues in the story to choose an answer.',order:'Think about causes and results. Choose each event in order.',match:'Drag whole words to the picture pads.',parts:'Drag Beginnings to Start and Endings to End.',fill:'Drag words into all '+a.items.length+' gaps. One word is extra.',spelling:'Drag letters to build each pictured word.',endings:'Drag each ending beside its beginning.',diagram:'Drag each label to the pad connected to its picture.',silent:'Read each sentence silently, then mark it read.'})[a.type]||'Play each recording all the way through.'}
let passagePart=0,passagePartKey='';
function passage(c,b,context=false,audioControls=''){
 c=pagePicture(b,c);
 let partControls='';
 if(independent()&&!c.studyMaterial&&!audioControls){
  const key=[b.id,b.level,contextPage,c.title].join('|');if(key!==passagePartKey){passagePart=0;passagePartKey=key}
  const max=session?.current?.sixQuestionPage?(innerWidth<=1100&&innerWidth>innerHeight?24:32):innerWidth<850?45:innerWidth<1150?30:60, chunks=[];let words=[];
  for(const paragraph of c.text)for(const sentence of paragraph.split(/(?<!Mr\.)(?<!Mrs\.)(?<!Ms\.)(?<!Dr\.)(?<=[.!?])\s+(?=[“"A-Z])/)){
   const next=sentence.trim().split(/\s+/);if(words.length&&words.length+next.length>max){chunks.push(words.join(' '));words=[]}words.push(...next)
  }if(words.length)chunks.push(words.join(' '));
  if(chunks.length>1){passagePart=Math.min(passagePart,chunks.length-1);c={...c,text:[chunks[passagePart]]};partControls='<div class="passage-part-controls"><button class="small" data-passage-part="-1" '+(passagePart===0?'disabled':'')+'>← Text</button><span>Part '+(passagePart+1)+' of '+chunks.length+'</span><button class="small" data-passage-part="1" '+(passagePart===chunks.length-1?'disabled':'')+'>Text →</button></div>'}
 }

 const pages=c.studyMaterial?'<span class="study-navigation">'+(c.studyPages>1?'<button class="small" data-study-page="-1" '+(c.studyPage===0?'disabled':'')+' aria-label="Previous study page">←</button><span>'+(c.studyPage+1)+'/'+c.studyPages+'</span><button class="small" data-study-page="1" '+(c.studyPage===c.studyPages-1?'disabled':'')+' aria-label="Next study page">→</button>':'')+'<button class="small" data-action="show-story-pages">Story pages</button></span>':context&&b.chapters.length>1?'<span class="passage-page"><button class="small" data-context="-1" '+(contextPage<=0?'disabled':'')+' aria-label="Read the earlier story page">←</button><span>'+(contextPage+1)+'/'+b.chapters.length+'</span><button class="small" data-context="1" '+(contextPage>=b.chapters.length-1?'disabled':'')+' aria-label="Read the next story page">→</button></span>':'';
 const lines=c.text.map((p,n)=>'<p>'+p.split(/(?<!Mr\.)(?<!Mrs\.)(?<!Ms\.)(?<!Dr\.)(?<=[.!?])\s+(?=[“"A-Z])/).map((line,j)=>'<span class="line '+(highlight===n*100+j?'highlight':'')+'" data-line="'+(n*100+j)+'">'+storyWords(line,b)+'</span> ').join('')+'</p>').join('');
 return '<article class="passage"><div class="passage-tools"><strong>'+esc(c.title)+'</strong><small class="passage-word-count">'+c.text.join(' ').trim().split(/\s+/).length+' words</small>'+pages+(c.canStudy&&!c.studyMaterial?'<button class="small" data-action="show-study-text">Study text</button>':'')+'<button class="small '+(highlighter?'orange':'')+'" data-action="highlighter" aria-label="Highlight one story line">▰ Highlight</button></div>'+partControls+audioControls+'<div class="passage-text '+(highlighter?'highlighting':'')+'">'+lines+'</div><div class="passage-art">'+lessonPicture(c.picture)+'</div></article>';
}
function narrationPage(b,item,n){const chapter=b.chapters?.[n],value=item.text??chapter?.text??'',paragraphs=Array.isArray(value)?value:chapter&&spokenText(chapter.text)===spokenText(value)?chapter.text:[String(value)];return{title:item.title||chapter?.title||'Page '+(n+1),text:paragraphs,picture:pagePicture(b,{text:paragraphs,picture:item.picture||chapter?.picture||b.cover},n).picture}}
function sentenceBody(a,b){
 const listening=a.type==='listen';
 const usedPictures=new Set();
 const cards=a.items.map((item,index)=>{
  const done=listening?session.listenCount(a.id,item.id):session.response(a.id,item.id);
  const control=listening?'data-play':'data-silent';
  const label=(listening?'<span class="sentence-headphone">'+headphoneIcon+'</span>':'')+'<span class="sentence-words">'+esc(item.text)+'</span>';
  const picture=b.level==='M'?unusedPicture(cardPicture(b,a,item,b.chapters[Math.max(0,a.chapter)]),usedPictures):null;
  const image=picture?'<span class="sentence-thumb" aria-hidden="true">'+pic(picture)+'</span>':'';
  return '<button class="sentence-card'+(image?' has-sentence-picture':'')+(done?' heard':'')+'" '+control+'="'+item.id+'"><span class="num">'+(index+1)+'</span><span class="sentence-copy">'+label+'</span>'+image+'<span class="sentence-mark">'+(done?'✓':listening?'':'○')+'</span></button>';
 });
 const grid='<div class="sentence-grid">'+cards.join('')+'</div>';
 if(listening||b.id!=='a-gate-for-the-sea')return grid;
 return '<div class="silent-reading-body"><figure class="reading-companion" aria-label="Mei reading an open picture book">'+pic('assets/characters-3d/mei-reading-v1.webp')+'<figcaption>Mei reads</figcaption></figure>'+grid+'</div>';
}
function body(a,b){if(a.type==='readaloud'){let p=Math.min(session.state.selectedReadPage||0,a.items.length-1),item=a.items[p],page=narrationPage(b,item,p),audioControls='<div class="read-controls passage-audio"><button class="primary" data-play="'+item.id+'">'+headphoneIcon+' '+(session.listenCount(a.id,item.id)?'Replay page':'Hear this page')+'</button><span>'+ (session.listenCount(a.id,item.id)?'Heard fully ✓':'Listen all the way through')+'</span></div>';return '<div class="activity-body"><div class="read-split">'+passage(page,b,false,audioControls)+'<div class="read-art">'+lessonPicture(page.picture)+'<div class="picture-help-row">'+(['E','F','G'].includes(level)?glossaryPictureAction()+pictureHint(page.text,b):'')+'</div></div></div><div class="read-controls"><button data-read-nav="back" data-read-page="'+(p-1)+'" '+(p===0?'disabled':'')+'>← Back</button><div class="page-dots">'+a.items.map((i,n)=>'<button class="'+(n===p?'current ':'')+(session.listenCount(a.id,i.id)?'orange':'')+'" data-read-nav="number" data-read-page="'+n+'" aria-label="Story page '+(n+1)+'">'+(n+1)+(session.listenCount(a.id,i.id)?' ✓':'')+'</button>').join('')+'</div><button data-read-nav="next" data-read-page="'+(p+1)+'" '+(p===a.items.length-1?'disabled':'')+'>Next page →</button></div></div>'}
 if(a.type==='words')return ReaderListeningUI.words({activity:a,listenCount:session.listenCount,pic,esc});
 if(a.type==='names'){
  const columns=a.items.length<=5?a.items.length:3;
  const layout='--name-cols:'+columns+';--name-rows:'+Math.ceil(a.items.length/columns)+';--name-portrait-cols:'+Math.min(2,a.items.length)+';--name-portrait-rows:'+Math.ceil(a.items.length/2);
  const cards=a.items.map(item=>{
   const heard=session.listenCount(a.id,item.id)>=1;
   return '<article class="audio-card'+(heard?' heard':'')+'" data-audio-card="'+item.id+'">'+pic(item.picture)+'<button data-play="'+item.id+'">'+headphoneIcon+' '+esc(item.text||item.word||item.name)+'<span class="count">'+(heard?'1/1':'0/1')+'</span></button></article>';
  });
  return '<div class="cards names" style="'+layout+'">'+cards.join('')+'</div>';
 }
 if(['listen','silent'].includes(a.type))return sentenceBody(a,b);
 if(a.type==='fill'){
  const usedPictures=new Set();
  const chapter=b.chapters[Math.max(0,a.chapter)];
  const items=a.items.map(item=>({...item,picture:unusedPicture(b.level==='M'?cardPicture(b,a,item,chapter):item.picture,usedPictures)}));
  return ReaderListeningUI.fill({activity:{...a,items},bank,pad,pic:(picture,cls)=>pic(picture,cls),esc});
 }
 if(a.type==='match')return '<div class="activity-body">'+bank(a,'words')+'<aside class="match-context" hidden>'+pic(b.chapters[Math.max(0,a.chapter)].picture)+'<p>'+b.chapters[Math.max(0,a.chapter)].text.map(esc).join(' ')+'</p></aside><div class="match-grid">'+a.items.map(i=>'<article class="match-card">'+pic(i.picture,'',i.word||i.answer||i.text||i.name)+pad(a,i.id,'words','Drop whole word')+'</article>').join('')+'</div></div>';
 if(a.type==='parts')return '<div class="activity-body">'+bank(a,'start','Beginnings')+'<div class="parts-grid">'+a.items.map((i,n)=>'<article class="match-card part-card"><div class="part-picture-cue"><span>'+(n+1)+'.</span><button type="button" class="audio-support" data-support="'+i.id+'" aria-label="Optional: hear word '+(n+1)+'" title="Optional: hear word '+(n+1)+'">'+headphoneIcon+'</button></div>'+pic(i.picture,'',i.word||i.answer||i.text||i.name)+'<div class="two-pads">'+pad(a,i.id+':start','start','Start')+pad(a,i.id+':end','end','End')+'</div></article>').join('')+'</div>'+bank(a,'end','Endings')+'</div>';
 if(a.type==='spelling'){let i=a.items[Math.min(spellIndex,a.items.length-1)];return '<div class="activity-body"><nav class="q-nav" aria-label="Six spelling words">'+a.items.map((x,n)=>'<button class="'+(n===spellIndex?'current ':'')+(session.spellingWordComplete(a.id,x.id)?'orange':'')+'" data-spell="'+n+'"><span class="spell-nav-picture">'+pic(x.picture,'',x.word||x.answer)+'</span><span>Word '+(n+1)+'</span></button>').join('')+'</nav><div class="spelling-body">'+pic(i.picture,'',i.word||i.answer||i.text||i.name)+'<div class="spell-work"><div class="letter-slots">'+soundUnits(i).map((ch,n)=>ReaderCore.isSpellingLetter(ch)?pad(a,i.id+':'+n,'letters',''):'<span class="spell-separator" aria-label="'+(ch.trim()?'Punctuation':'Word space')+'">'+(ch.trim()?esc(ch):'␣')+'</span>').join('')+'</div><button class="small" data-support="'+i.id+'">'+headphoneIcon+' Hear the word</button>'+bank(a,'letters',null,i)+'</div></div></div>'}
 if(a.type==='endings')return endingBody(a,b);
 if(a.type==='diagram')return diagramActivity(a,b);
 return questionBody(a,b);}
function diagramActivity(a,b){
 const show=window.READING_DIAGRAM_PRESENTATION?.[session.state.bookId];
 const items=a.items.map((item,n)=>({item,n,point:show?.points?.[String(item.answer||item.word).toLowerCase()]||item.point}));
 if(!items.every(x=>Array.isArray(x.point)&&x.point.length===2))return '<div class="activity-body diagram-activity diagram-object-activity">'+bank(a,'words')+'<div class="diagram-board-grid">'+a.items.map((i,n)=>'<div class="diagram-object-card"><div class="diagram-board-art" aria-label="Picture '+(n+1)+'">'+pic(i.picture,'',i.answer||i.word,b.id)+'</div><span class="diagram-board-leader" aria-hidden="true"></span><div class="diagram-line" data-diagram-index="'+(n+1)+'"><span class="dot-num">'+(n+1)+'</span>'+pad(a,i.id,'words','Label '+(n+1))+'</div></div>').join('')+'</div></div>';

 const ordered=items.slice().sort((x,y)=>x.point[0]-y.point[0]),left=ordered.slice(0,Math.ceil(items.length/2)).sort((x,y)=>x.point[1]-y.point[1]),right=ordered.slice(Math.ceil(items.length/2)).sort((x,y)=>x.point[1]-y.point[1]);
 const column=list=>'<div class="diagram-callouts">'+list.map(({item,n})=>'<div class="diagram-line" data-diagram-index="'+(n+1)+'"><span class="dot-num">'+(n+1)+'</span>'+pad(a,item.id,'words','Label '+(n+1))+'</div>').join('')+'</div>';
 return '<div class="activity-body diagram-activity diagram-connected">'+bank(a,'words')+'<div class="diagram-body diagram-connected-body"><svg class="diagram-connectors" aria-hidden="true"></svg>'+column(left)+'<div class="diagram-image diagram-model">'+diagramArtwork(a)+'</div>'+column(right)+'</div></div>';
}
function fitDiagramConnectors(){
 const grid=$('.diagram-board-grid');if(grid){const n=grid.children.length,w=grid.clientWidth,h=grid.clientHeight;let best={score:-1,cols:n,rows:1};for(let rows=1;rows<=Math.min(3,n);rows++){const cols=Math.ceil(n/rows),score=Math.min((w-(cols-1)*8)/cols,(h-(rows-1)*8)/rows-66);if(score>best.score)best={score,cols,rows}}grid.style.gridTemplateColumns='repeat('+best.cols+',minmax(0,1fr))';grid.style.gridTemplateRows='repeat('+best.rows+',minmax(0,1fr))'}
 const box=$('.diagram-connected-body');if(!box)return;const art=box.querySelector('.diagram-model svg'),view=art?.viewBox?.baseVal;if(view?.height){const width=Math.min(box.parentElement.clientWidth,box.clientHeight*view.width/view.height+300);box.style.width=Math.max(0,width)+'px'}const svg=box.querySelector('.diagram-connectors'),rect=box.getBoundingClientRect();svg.setAttribute('viewBox','0 0 '+rect.width+' '+rect.height);svg.replaceChildren();
 for(const row of box.querySelectorAll('[data-diagram-index]')){const pin=box.querySelector('[data-pin="'+row.dataset.diagramIndex+'"]'),pad=row.querySelector('.pad');if(!pin||!pad)continue;const p=pin.getBoundingClientRect(),q=pad.getBoundingClientRect();const tx=p.left+p.width/2-rect.left,ty=p.top+p.height/2-rect.top,fromLeft=q.left+q.width/2<p.left+p.width/2,fx=(fromLeft?q.right:q.left)-rect.left,fy=q.top+q.height/2-rect.top;const line=document.createElementNS('http://www.w3.org/2000/svg','polyline');line.setAttribute('points',[[fx,fy],[tx,ty]].map(p=>p.join(',')).join(' '));line.dataset.connectIndex=row.dataset.diagramIndex;svg.appendChild(line)}
}
function diagramArtwork(a){const show=window.READING_DIAGRAM_PRESENTATION?.[session.state.bookId];if(show&&a.items.every(i=>show.points[String(i.answer||i.word).toLowerCase()]))a={...a,picture:show.picture,items:a.items.map(i=>({...i,point:show.points[String(i.answer||i.word).toLowerCase()]}))};if(typeof a.picture!=='string')return pic(a.picture);const picture=resolveMedia(a.picture),dim=window.IMAGE_DIMENSIONS?.[picture]||window.IMAGE_DIMENSIONS?.[a.picture]||[1536,1024],w=dim[0],h=dim[1],r=Math.min(w,h)*.0375,shine='diagram-pin-'+(++picSequence),background=inlineSvgArtwork(picture,'x="0" y="0" width="'+w+'" height="'+h+'"')||'<image href="'+esc(picture)+'" width="'+w+'" height="'+h+'"/>';return '<div class="picture"><svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="Numbered story diagram"><defs><linearGradient id="'+shine+'" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="white" stop-opacity=".28"/><stop offset=".48" stop-color="white" stop-opacity="0"/><stop offset="1" stop-color="black" stop-opacity=".2"/></linearGradient></defs>'+background+a.items.map((i,n)=>{const p=i.point||[20+n*13,30+n*8],x=Math.min(w-r*1.15,Math.max(r*1.15,p[0]/100*w)),y=Math.min(h-r*1.15,Math.max(r*1.15,p[1]/100*h));return '<g class="diagram-pin" data-pin="'+(n+1)+'"><circle cx="'+x+'" cy="'+(y+r*.16)+'" r="'+r+'" fill="#102e35" fill-opacity=".42"/><circle class="diagram-pin-face" cx="'+x+'" cy="'+y+'" r="'+r+'" fill="var(--header)" stroke="#fffdf4" stroke-width="'+r*.12+'"/><circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="url(#'+shine+')"/><text x="'+x+'" y="'+(y+r*.4)+'" text-anchor="middle" font-family="Andika, Arial, sans-serif" font-weight="800" font-size="'+r*1.34+'" fill="white">'+(n+1)+'</text></g>'}).join('')+'</svg></div>'}
function diagramPoints(a){const defaults=[[25,22],[50,37],[68,55],[35,70],[76,78],[50,15]];return a.items.map((i,n)=>{let p=i.point;if(p){p=p[0]>100||p[1]>100?[p[0]/10,p[1]/6.2]:p}else p=defaults[n%defaults.length];return '<span class="dot-num point" style="left:'+p[0]+'%;top:'+p[1]+'%">'+(n+1)+'</span>'}).join('')}
function renderGlossaryPage(d){
 const words=window.READING_GLOSSARIES?.[d.dataset.story]||[],pageSize=12,total=Math.max(1,Math.ceil(words.length/pageSize)),page=Math.max(0,Math.min(Number(d.dataset.glossaryPage)||0,total-1));
 d.dataset.glossaryPage=String(page);const base=Math.floor(words.length/total),remainder=words.length%total,first=page*base+Math.min(page,remainder),length=base+(page<remainder?1:0),shown=words.slice(first,first+length),count=shown.length,cols=count<=3?count:count===4?2:count<=6?3:count<=8?4:count===9?3:4,rows=Math.ceil(count/cols);
 d.innerHTML='<header><div><h2 id="glossary-title">Picture glossary</h2><p>'+esc(selected.title)+' · '+words.length+' picture words</p></div><button type="button" data-close-glossary>Close ×</button></header><div class="glossary-grid" data-count="'+count+'" style="--glossary-columns:'+cols+';--glossary-rows:'+rows+'">'+shown.map(i=>'<figure class="glossary-card">'+pic(i.picture,'',i.pictureExact?'':(i.word||i.answer||i.text||i.name),d.dataset.story)+'<figcaption><strong>'+esc(i.word)+'</strong><button type="button" class="audio-support" data-glossary-word="'+esc(i.word)+'" aria-label="Hear '+esc(i.word)+'">'+headphoneIcon+'</button></figcaption></figure>').join('')+'</div><footer class="glossary-footer"><nav class="glossary-pagination" aria-label="Glossary pages"><button type="button" data-glossary-page="'+(page-1)+'" '+(page===0?'disabled':'')+'>← Previous</button><span role="status">Page '+(page+1)+' of '+total+' · Words '+(first+1)+'–'+(first+count)+' of '+words.length+'</span><button type="button" data-glossary-page="'+(page+1)+'" '+(page===total-1?'disabled':'')+'>Next words →</button></nav>'+resetButton()+'</footer>';
}
function openGlossary(){
 if(!['E','F','G'].includes(level))return;const words=window.READING_GLOSSARIES?.[selected.id]||[];if(!words.length){toast('The picture glossary could not open.');return}
 let d=document.getElementById('visual-glossary');
 if(!d){
  d=document.createElement('dialog');d.id='visual-glossary';d.className='visual-glossary';d.setAttribute('aria-labelledby','glossary-title');document.body.appendChild(d);
  d.addEventListener('click',e=>{
   const close=e.target.closest('[data-close-glossary]');if(close||e.target===d){d.close();return}
   const nav=e.target.closest('button[data-glossary-page]');if(nav){if(nav.disabled)return;ReaderAudio.stop();d.dataset.glossaryPage=nav.dataset.glossaryPage;renderGlossaryPage(d);d.querySelector('button[data-glossary-page]:not([disabled])')?.focus({preventScroll:true});return}
   const button=e.target.closest('[data-glossary-word]');if(!button)return;const item=window.READING_GLOSSARIES?.[d.dataset.story]?.find(i=>i.word===button.dataset.glossaryWord);if(!item)return;
   const scope='glossary:'+d.dataset.story+':'+item.word,update=()=>d.querySelectorAll('[data-glossary-word]').forEach(el=>{const active=ReaderAudio.activeScope==='glossary:'+d.dataset.story+':'+el.dataset.glossaryWord;el.setAttribute('aria-pressed',String(active));el.classList.toggle('audio-playing',active)});
   ReaderAudio.play({src:item.audio?resolveMedia(item.audio):undefined,text:item.word,scope,textSpeech:'glossary',allowSpeechFallback:true,onComplete:update,onState:update,onError:()=>{update();toast('The word could not play. Try the headphones again.')}});
  });
  d.addEventListener('close',()=>{if(String(ReaderAudio.activeScope||'').startsWith('glossary:'))ReaderAudio.stop();if(d.glossaryOpener?.isConnected)d.glossaryOpener.focus();else $('[data-action="glossary"]')?.focus()});
 }
 d.glossaryOpener=document.activeElement;d.dataset.story=selected.id;d.dataset.glossaryPage='0';renderGlossaryPage(d);if(!d.open)d.showModal();
}

let useStudyText=true,studyPage=0;
function originalStoryPassage(b,c){const n=Math.max(0,b.chapters.indexOf(c)>=0?b.chapters.indexOf(c):contextPage);return{...c,text:b.chapters[n].text}}
function firstContextPage(b,index){let n=Math.max(0,Math.min(index,b.chapters.length-1));while(n>0&&/\s*·\s*continued(?:\s*\d+)?$/i.test(b.chapters[n].title))n--;return n}
function studyPassage(a,b,c,item){if(!independent())return c;const original=originalStoryPassage(b,c),practice=['grade3-predictions','advanced-contractions','advanced-grammar'].includes(a.id)&&a.practiceText;if(!practice)return original;const title=practice.title,text=practice.text;if(!text?.some(Boolean))return original;if(!useStudyText)return{...original,canStudy:true};const chunks=[];let words=[];for(const part of text){for(const sentence of part.match(/[^.!?]+[.!?]+|[^.!?]+$/g)||[part]){const next=sentence.trim().split(/\s+/);if(words.length&&words.length+next.length>(innerWidth<850?45:innerWidth<1150?30:60)){chunks.push(words.join(' '));words=[]}words.push(...next)}}if(words.length)chunks.push(words.join(' '));studyPage=Math.max(0,Math.min(studyPage,chunks.length-1));return{title,text:[chunks[studyPage]],picture:original.picture,studyMaterial:true,canStudy:true,studyPages:chunks.length,studyPage}}
function studyPanel(a){if(independent())return '';if(!a.practiceText)return '';const first=a.id==='grade3-predictions'?a.practiceText.text[0]:a.id==='grade3-main'?'Compare the opening and result in the reading panel.':'Read the practice lines in the reading panel.';return '<section class="practice-panel"><p>'+esc(first)+'</p></section>'}

function indexPageLinks(pages){const ranges=[];for(const p of pages){const last=ranges.at(-1);if(last&&p===last[1]+1)last[1]=p;else ranges.push([p,p])}return ranges.map(([first,last])=>'<button class="small" data-index-page="'+first+'" title="Read page '+(first+1)+'">'+(first+1)+(last>first?'–'+(last+1):'')+'</button>').join(' ')}
function featurePanel(a){if(a.textFeatures){const f=a.textFeatures;return '<section class="feature-panel" aria-label="Text features"><div><strong>Contents</strong>'+f.contents.map(x=>'<button class="small" data-index-page="'+x.page+'">'+esc(x.title.replace(/(?:\s*[·-]\s*continued)+/gi,''))+' · '+(x.page+1)+'</button>').join('')+'</div><div><strong>Index</strong>'+f.index.map(x=>'<span>'+esc(x.word)+' '+indexPageLinks(x.pages)+'</span>').join('')+'</div></section>'}return studyPanel(a)}
let pendingTeacherDownload=false;
async function downloadTeacherPdf(){if(!session)return;if(!teacherEnabled){pendingTeacherDownload=true;teacherDialog();return}const button=$('[data-action="assessment-pdf"]');if(button){button.disabled=true;button.textContent='Building PDF…'}try{await ReaderStore.flush();await ReaderPDF.download(previewOriginal||session,readerName);toast('Detailed teacher PDF downloaded.')}catch(error){toast(error.message||'The PDF could not be created.')}finally{if(button?.isConnected){button.disabled=false;button.textContent='Download detailed teacher PDF'}}}

const comprehensionCache=new Map();let comprehensionOverlay=null;
function readComprehension(attemptId=session?.state.attemptId){if(!attemptId)return{};if(comprehensionCache.has(attemptId))return JSON.parse(JSON.stringify(comprehensionCache.get(attemptId)));try{return JSON.parse(preference('consolidatedComprehension_v1:'+attemptId,'{}'))}catch{return{}}}
function saveComprehension(attemptId,data,persistent=true){const copy=JSON.parse(JSON.stringify(data));comprehensionCache.set(attemptId,copy);if(persistent)remember('consolidatedComprehension_v1:'+attemptId,JSON.stringify(copy));return copy}
function comprehensionPromptVoice(text,meta,attemptId){const generic=spokenText(ReadingComprehension.BANK.find(q=>q.id===meta.questionId)?.prompt||''),whole=spokenText(text).replace(/_+/g,'blank'),rest=generic&&whole.startsWith(generic)?whole.slice(generic.length).trim():'',segments=rest&&rest!==generic?[generic,rest]:[whole];let cancelled=false,resolveDone,rejectDone;
 const finished=new Promise((resolve,reject)=>{resolveDone=resolve;rejectDone=reject});function next(n){if(cancelled){resolveDone({cancelled:true});return}if(n===segments.length){resolveDone({ok:true});return}const prompt=segments[n];ReaderAudio.play({src:resolveMedia(window.READING_QUESTION_AUDIO?.[spokenText(prompt)]),text:prompt,scope:'comprehension:'+attemptId+':'+meta.questionId+':'+n+':prompt',textSpeech:'prompt',onComplete:()=>next(n+1),onError:rejectDone})}next(0);return{finished,cancel(){cancelled=true;ReaderAudio.stop();resolveDone({cancelled:true})}}
}
function openComprehension(){if(!session||!window.ReadingComprehension)return;comprehensionOverlay?.rc?.destroy();ReaderAudio.stop();playing=null;const attemptId=session.state.attemptId,source=session;
 let previewComprehension=source.preview?readComprehension(attemptId):null;
 const readState=()=>source.preview?JSON.parse(JSON.stringify(previewComprehension)):readComprehension(attemptId);
 const writeState=data=>{if(source.preview){previewComprehension=JSON.parse(JSON.stringify(data));return previewComprehension}return saveComprehension(attemptId,data,true)};
 ReadingComprehension.configure({pic:(picture,cls)=>pic(picture,cls,'',source.book.id),playPrompt:(text,meta)=>comprehensionPromptVoice(text,meta,attemptId)});
 comprehensionOverlay=ReadingComprehension.open({book:source.book,reader:{id:source.state.sid,name:readerName},attemptKey:attemptId,preview:!!source.preview,teacherMode:teacherEnabled,auditEnabled:()=>overrideEnabled,onAuditUnlock:openOverride,onAuditEnd:endOverride,onReset:requestStoryReset,readState,writeState,onGlossary:['E','F','G'].includes(level)?()=>openGlossary():null,onClose:()=>{ReaderAudio.stop();comprehensionOverlay=null;updatePlayback()},onDownloadPdf:async payload=>{const data=payload?.state||payload;if(data?.taskSnapshot)writeState(data);await ReaderPDF.downloadQuestions(source,readerName)}});
}
document.addEventListener('change',e=>{if(!e.target.matches('[data-reading-picker]')||!session)return;ReaderAudio.stop();playing=null;contextPage=Number(e.target.value);useStudyText=false;highlight=-1;renderReading()});
function independent(){return ['N','P'].includes(level)}
function soundUnits(i){return i.letters?.map(x=>typeof x==='string'?x:x.text)||Array.from(i.answer)}
function cardPicture(b,a,i,c){const p=window.READING_CARD_VISUALS?.[[b.id,b.level,a.id,i.id].join('|')];return p&&p.prompt===(i.prompt||i.beginning||i.text||(a.type==='fill'?(i.before||'')+'___'+(i.after||''):'')||'')&&p.answer===String(i.answer??i.ending??'')?p.picture:i.picture||c.picture}
function fragmentButton(text,label){return '<button type="button" class="audio-support fragment-audio" data-fragment="'+esc(text)+'" aria-label="'+esc(label)+'" title="'+esc(label)+'">'+headphoneIcon+'</button>'}
function playFragment(text){if(!['E','F','G'].includes(level))return;const scope=session.current.id+':fragment:'+text;playing={scope,activity:session.current.id};const state=()=>{document.querySelectorAll('[data-fragment]').forEach(el=>{const active=ReaderAudio.activeScope===session.current.id+':fragment:'+el.dataset.fragment;el.classList.toggle('audio-playing',active);el.setAttribute('aria-pressed',String(active))})};ReaderAudio.play({src:resolveMedia(window.READING_QUESTION_AUDIO?.[spokenText(text)]),text,scope,allowSpeechFallback:false,onComplete:()=>{playing=null;state()},onError:()=>{playing=null;state();toast('Recording could not play. Try this headphone again.')},onState:state})}
function promptHeadphones(id){return '<button type="button" class="audio-support question-headphones" data-prompt="'+esc(id)+'" aria-label="Hear the question only" title="Hear the question only">'+headphoneIcon+'</button>'}
function endingBank(a){return bank(a,'words')}
function illustrationId(picture){
 const image=clearPicture(picture);
 if(typeof image==='string'){
  const src=resolveMedia(image),art=window.SVG_ARTWORK?.[src];
  return art?art.viewBox+'|'+art.innerSVG:src;
 }
 if(image?.pictures)return image.pictures.map(illustrationId).join('|');
 if(!image?.atlas)return '';
 const src=resolveMedia(image.atlas);
 const dim=window.IMAGE_DIMENSIONS?.[src]||[1200,800];
 return [src,...ReaderCore.atlasPictureBounds(image,...dim).map(value=>Math.round(value*1000)/1000)].join('|');
}
function unusedPicture(picture,seen){
 const id=illustrationId(picture);
 if(!id||seen.has(id))return null;
 seen.add(id);
 return picture;
}
function endingBody(a,b){
 const seen=new Set();
 const chapter=b.chapters[Math.max(0,Math.min(a.chapter,b.chapters.length-1))];
 const single=a.causeEffect&&a.items.length<=3;
 const cards=a.items.map((item,index)=>{
  const picture=unusedPicture(eventPicture(b,a,item,chapter),seen);
  const art=picture?'<div class="ending-picture">'+lessonPicture(picture)+'</div>':'';
  return '<article class="ending-row'+(art?'':' no-ending-picture')+'">'+art+'<div class="ending-row-main"><span class="ending-starter"><span class="ending-number">'+(index+1)+'. '+promptHeadphones(item.id)+'</span>'+esc(item.beginning)+'</span> '+pad(a,item.id,'words',a.causeEffect?'Drop result':'Drop ending')+'</div></article>';
 });
 return '<div class="activity-body ending-activity '+(a.causeEffect?'cause-effect-activity':'')+'">'+endingBank(a)+'<div class="endings-list" style="--ending-rows:'+(single?a.items.length:Math.ceil(a.items.length/2))+';--ending-cols:'+(single?1:2)+';--ending-count:'+a.items.length+'">'+cards.join('')+'</div></div>';
}

function sixQuestionBody(a,b){contextPage=Math.max(0,Math.min(contextPage,b.chapters.length-1));const focused=a.items[Math.min(questionIndex,5)];if(useStudyText&&Number.isInteger(focused.visualChapter))contextPage=firstContextPage(b,focused.visualChapter);const c=originalStoryPassage(b,b.chapters[contextPage]);return '<div class="question-split six-question-page">'+passage(c,b,true)+'<div class="answer-area"><div class="question-items six-question-grid">'+a.items.map((i,n)=>'<section class="question-card" aria-label="Question '+(n+1)+'"><div class="prompt"><button class="question-context '+(n===questionIndex?'current ':'')+(session.response(a.id,i.id)?'orange':a.items.length>1?'pending-question':'')+'" data-question="'+n+'" aria-label="Read the story part for question '+(n+1)+'">'+(n+1)+'</button>'+promptHeadphones(i.id)+'<span>'+esc(i.prompt)+'</span></div><div class="choices" role="group" aria-label="Answers for question '+(n+1)+'">'+i.choices.map((x,k)=>'<button class="'+(session.response(a.id,i.id)===x?'chosen':'')+'" data-choice="'+i.id+'" data-value="'+k+'">'+esc(x)+'</button>').join('')+'</div></section>').join('')+'</div></div></div>'}
function questionBody(a,b){if(independent()&&a.sixQuestionPage)return sixQuestionBody(a,b);contextPage=Math.max(0,Math.min(contextPage,b.chapters.length-1));const focused=a.items[Math.min(questionIndex,a.items.length-1)];if(independent()&&useStudyText&&Number.isInteger(focused.visualChapter))contextPage=firstContextPage(b,focused.visualChapter);if(!independent()&&a.context!=='whole'&&a.type!=='questions')contextPage=a.chapter;let c=b.chapters[contextPage];if(a.textFeatures){const h=a.textFeatures.contents.find(x=>x.page===contextPage);if(h)c={...c,title:h.title}}let one=independent()||singleLayouts.has(layoutKey())||window.innerWidth<900||(a.items.length>3&&a.type!=='review')||a.type==='order',items=one?[a.items[Math.min(questionIndex,a.items.length-1)]]:a.items;c=studyPassage(a,b,c,a.items[Math.min(questionIndex,a.items.length-1)]);const pictures=new Set([illustrationId(c.picture)]);
 return '<div class="question-split '+(narrativeQuestion(a)?'source-questions ':'')+(a.items.every(i=>i.choices.every(x=>x.length<34))?'short-answers':'')+'">'+passage(c,b,a.context==='whole'||a.type==='questions')+'<div class="answer-area"><nav class="q-nav" aria-label="Question numbers">'+a.items.map((i,n)=>'<button class="'+(one&&n===questionIndex?'current ':'')+(session.response(a.id,i.id)?'orange':a.items.length>1?'pending-question':'')+'" data-question="'+n+'">'+(n+1)+(session.response(a.id,i.id)?' ✓':'')+'</button>').join('')+'</nav>'+featurePanel(a)+'<div class="question-items '+(items.length>1&&a.type!=='review'?'multi':'')+'">'+items.map(i=>'<section class="question-card"><div class="prompt"><span>'+esc((i.emoji?i.emoji+' ':'')+(i.wh?i.wh+' · ':'')+i.prompt)+'</span>'+promptHeadphones(i.id)+'</div>'+(['sentences','order'].includes(a.type)?dropdown(a,i):'<div class="choices">'+i.choices.map((x,n)=>'<button class="'+(session.response(a.id,i.id)===x?'chosen':'')+'" data-choice="'+i.id+'" data-value="'+n+'">'+esc(x)+'</button>').join('')+'</div>')+'<div class="question-picture">'+lessonPicture(unusedPicture(eventPicture(b,a,i,c),pictures))+'</div></section>').join('')+'</div></div></div>'}
function dropdown(a,i){const selected=session.response(a.id,i.id);return '<div class="select-box" data-select-box="'+i.id+'"><button class="dropdown-trigger" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls="options-'+i.id+'" data-dropdown="'+i.id+'"><span>'+esc(selected||'Choose…')+'</span><span aria-hidden="true">▾</span></button><div id="options-'+i.id+'" class="dropdown-options" role="listbox" aria-label="'+esc(i.prompt)+'" hidden>'+i.choices.map((v,n)=>'<button role="option" aria-selected="'+(selected===v)+'" data-dropdown-choice="'+i.id+'" data-value="'+n+'">'+esc(v)+'</button>').join('')+'</div></div>'}
function toggleDropdown(el){const box=el.closest('.select-box'),list=box.querySelector('.dropdown-options'),opening=list.hidden;document.querySelectorAll('.dropdown-options').forEach(x=>x.hidden=true);document.querySelectorAll('.dropdown-trigger').forEach(x=>x.setAttribute('aria-expanded','false'));if(opening){list.hidden=false;el.setAttribute('aria-expanded','true');const area=el.closest('.answer-area').getBoundingClientRect(),ws=document.querySelector('.workspace').getBoundingClientRect(),r=el.getBoundingClientRect();list.style.width=Math.max(220,area.width)+'px';list.style.left=area.left+'px';list.style.top=Math.max(ws.top+5,Math.min(r.bottom+5,ws.bottom-list.getBoundingClientRect().height-5))+'px'}}
function bank(a,kind,label,onlyItem){let ts=Array.isArray(a.bank)?a.bank:a.bank?.[kind]||[],used=new Set(Object.values(session.state.answers[a.id]||{}).filter(x=>x&&typeof x==='object').map(x=>x.tokenId));if(onlyItem&&a.type==='spelling'){ts=session.spellingBank(a.id,onlyItem.id).map(t=>({id:t.tokenId,text:t.text,kind:t.kind}));used=new Set()}
 let mixed=ts.map((t,n)=>({t,n,key:((n*7+3)%Math.max(1,ts.length))})).sort((a,b)=>a.key-b.key);return '<div class="tile-bank '+(kind==='end'?'end':'')+'" data-bank-target="'+kind+'">'+(label?'<span class="pool-label">'+label+'</span>':'')+mixed.map(({t,n})=>{if(typeof t==='string')t={id:kind+'-'+n,text:t};return '<button class="tile '+(kind==='end'?'end ':'')+(used.has(t.id)?'used ':'')+'" data-token="'+esc(t.id)+'" data-kind="'+kind+'" data-text="'+esc(t.text)+'" aria-label="'+esc((label||'Tile')+' '+t.text)+'">'+esc(t.text)+'</button>'}).join('')+'</div>'}
function pad(a,id,kind,hint){const r=session.response(a.id,id);return '<div class="pad '+(kind==='end'?'end ':'')+(r?'filled':'')+'" data-slot="'+esc(id)+'" data-kind="'+kind+'" tabindex="0" role="button" aria-label="'+esc((hint||'Letter pad')+(r?' '+r.text:''))+'">'+((kind==='start'||kind==='end')?buttonPicture(kind):'')+(r?'<button class="tile '+(kind==='end'?'end':'')+'" data-from-slot="'+esc(id)+'" data-kind="'+kind+'" data-text="'+esc(r.text)+'">'+esc(r.text)+'</button>'+'':'<span class="hint">'+esc(hint)+'</span>')+'</div>'}
function refresh(){
 const a=session.current;
 $('#activity-progress').textContent=progress(a);
 const ready=session.preview||session.complete(a),lock=$('[data-action="lock"]');
 lock.disabled=!ready;
 lock.hidden=false;
 lock.title=ready?'Lock and save this activity':'Complete this activity to enable Lock & save';
 $('.lock-spin').hidden=!ready;
 $('#save-status').textContent=saveStatusText(a);
 for(const button of document.querySelectorAll('.answer-area [data-question]')){
  const index=Number(button.dataset.question),item=a.items[index];
  if(!item)continue;
  const done=!!session.response(a.id,item.id);
  button.classList.toggle('pending-question',a.items.length>1&&!done);
  button.setAttribute('aria-label','Question '+(index+1)+(done?', answered':', answer needed'));
 }
}
function itemPlaybackScope(a,id,support=false,prompt=false){return(support&&a.type==='fill'?'fill-support:':'')+a.id+':'+id+(support?':support':prompt?':prompt':'')}
function playItem(id,support=false,prompt=false){let a=session.current,i=a.items.find(x=>x.id===id);if(!i)return;if(prompt&&ReaderAudio.activeScope===itemPlaybackScope(a,id,false,true)){ReaderAudio.stop();playing=null;updatePlayback();return}const fillSupport=support&&a.type==='fill',scope=itemPlaybackScope(a,id,support,prompt),text=fillSupport?ReaderListeningUI.fillSupportText(i):prompt?String(i.prompt||(i.beginning?i.beginning+' blank':'')).replace(/_+/g,'blank'):(i.text||i.word||i.name),src=prompt?resolveMedia(window.READING_QUESTION_AUDIO?.[spokenText(text)]):fillSupport?((typeof i.supportAudio==='string'||i.supportAudio?.bank)&&spokenText(i.supportText)===spokenText(text)?resolveMedia(i.supportAudio):resolveMedia(window.READING_QUESTION_AUDIO?.[spokenText(text)])):resolveMedia(i.audio);playing={scope,activity:a.id,item:id};ReaderAudio.play({src,text,scope,textSpeech:prompt?'prompt':fillSupport?'fill':null,onComplete:r=>{if(!support&&!prompt)session.heard(a.id,id,r.eventId);playing=null;if(session.current.id===a.id){if(support||prompt)updatePlayback();else renderReading()}},onError:()=>{playing=null;toast(prompt||fillSupport&&!src?'Voice could not play. Try the headphone button again.':'Recording could not play. Press replay to try again.');updatePlayback()},onState:()=>updatePlayback()});updatePlayback()}
function playDirections(){if(!teacherEnabled||!directions)return;const scope='directions:'+session.current.id;playing={scope,activity:session.current.id};ReaderAudio.play({text:instruction(session.current),scope,textSpeech:'directions',onComplete:()=>{playing=null;updatePlayback()},onError:()=>{playing=null;toast('Voice could not play. Try the headphone button again.');updatePlayback()},onState:()=>updatePlayback()});updatePlayback()}
function updatePlayback(){document.querySelectorAll('[data-play],[data-support],[data-prompt],[data-action="directions"]').forEach(el=>{const id=el.dataset.play||el.dataset.support||el.dataset.prompt,scope=el.dataset.action==='directions'?'directions:'+session.current.id:itemPlaybackScope(session.current,id,!!el.dataset.support,!!el.dataset.prompt);const active=ReaderAudio.activeScope===scope;el.setAttribute('aria-pressed',String(active));el.classList.toggle('audio-playing',active);if(active)el.style.outline='4px solid #ae6bc0';else el.style.outline=''})}
function navigate(id){const previous=session.current.id;if(session.open(id).ok){if(previous!==id){ReaderAudio.stop();playing=null;useStudyText=true;studyPage=0;if(session.current.type==='readaloud'&&session.state.selectedReadPage)session.setReadPage(0);}revisiting=!!session.state.completedAt;selectedTile=null;questionIndex=spellIndex=0;contextPage=Math.max(0,session.current.chapter);highlight=-1;renderReading()}}
function chooseTile(el){selectedTile=el.dataset.fromSlot?{from:{slot:el.dataset.fromSlot},kind:el.dataset.kind}:{from:{bank:el.dataset.kind,tokenId:el.dataset.token,text:el.dataset.text},kind:el.dataset.kind};document.querySelectorAll('.selected-tile').forEach(x=>x.classList.remove('selected-tile'));el.classList.add('selected-tile');$('#announcer').textContent=el.dataset.text+' selected. Choose a matching pad.'}
function placeAt(el){if(!selectedTile)return;const r=session.place({activityId:session.current.id,from:selectedTile.from,toSlot:el.dataset.slot,kind:selectedTile.kind});if(r.ok){selectedTile=null;updateTiles()}else if(r.reason==='no-unused-equivalent-copy')toast('That tile is already on a pad. Drag it from its pad to move it.');else if(r.reason==='activity-saved'||r.reason==='completed-attempt')toast('This activity is already locked and saved.');else toast(el.dataset.kind==='end'?'Choose an Endings tile for an End pad.':el.dataset.kind==='start'?'Choose a Beginnings tile for a Start pad.':'Choose a tile for this pad.')}
function updateTiles(){const focusedSlot=document.activeElement?.dataset.slot;const a=session.current;document.querySelectorAll('[data-slot]').forEach(el=>{el.outerHTML=pad(a,el.dataset.slot,el.dataset.kind,el.dataset.kind==='start'?'Start':el.dataset.kind==='end'?'End':el.dataset.kind==='letters'?'':independent()&&a.type==='endings'?(a.causeEffect?'Drop result':'Drop ending'):'Drop word')});const used=new Set(Object.values(session.state.answers[a.id]||{}).filter(x=>x&&typeof x==='object').map(x=>x.tokenId));document.querySelectorAll('[data-token]').forEach(el=>{el.classList.toggle('used',used.has(el.dataset.token));el.classList.remove('selected-tile')});if(a.type==='spelling'){const i=a.items[spellIndex],el=document.querySelector('.spell-work .tile-bank');if(el)el.outerHTML=bank(a,'letters',null,i);for(const[x,n]of a.items.map((x,n)=>[x,n]))document.querySelector('[data-spell="'+n+'"]')?.classList.toggle('orange',session.spellingWordComplete(a.id,x.id))}if(focusedSlot)document.querySelector('[data-slot="'+focusedSlot+'"]')?.focus({preventScroll:true});fitEndingRows();fitDiagramConnectors();refresh()}
let tileDrag=null,tileDragBound=false;
function wireDrop(){
 const sameContext=()=>tileDrag&&tileDrag.session===session&&tileDrag.activity===session.current.id;
 if(tileDragBound){if(tileDrag&&!sameContext())app.dispatchEvent(new Event('cancel-tile-drag'));return}
 tileDragBound=true;
 const clearHighlights=()=>document.querySelectorAll('.drop-ready').forEach(x=>x.classList.remove('drop-ready'));
 function clean(cancel=false){const d=tileDrag;tileDrag=null;d?.ghost?.remove();clearHighlights();if(d)try{if(app.hasPointerCapture(d.pointer))app.releasePointerCapture(d.pointer)}catch{}if(cancel){selectedTile=null;document.querySelectorAll('.selected-tile').forEach(x=>x.classList.remove('selected-tile'))}}
 function moveGhost(e){const d=tileDrag;if(d?.ghost){d.ghost.style.left=(e.clientX-d.offsetX)+'px';d.ghost.style.top=(e.clientY-d.offsetY)+'px'}}
 function targetAt(e){
  const hit=document.elementFromPoint(e.clientX,e.clientY),pad=hit?.closest('[data-slot]'),bank=hit?.closest('[data-bank-target]');
  if(pad)return{pad};if(bank)return{bank};
  const g=tileDrag?.ghost?.getBoundingClientRect();if(!g)return{};
  const cx=g.x+g.width/2,cy=g.y+g.height/2,candidates=[];
  for(const el of app.querySelectorAll('[data-slot]')){const r=el.getBoundingClientRect();if(!r.width||!r.height)continue;const dx=Math.max(r.left-cx,0,cx-r.right),dy=Math.max(r.top-cy,0,cy-r.bottom);if(Math.hypot(dx,dy)>18)continue;const area=Math.max(0,Math.min(g.right,r.right)-Math.max(g.left,r.left))*Math.max(0,Math.min(g.bottom,r.bottom)-Math.max(g.top,r.top)),score=area/Math.min(g.width*g.height,r.width*r.height);if(score>=.2)candidates.push({el,score,distance:Math.hypot(cx-(r.x+r.width/2),cy-(r.y+r.height/2))})}
  candidates.sort((a,b)=>b.score-a.score||a.distance-b.distance);
  if(candidates[1]&&Math.abs(candidates[0].score-candidates[1].score)<.03&&Math.abs(candidates[0].distance-candidates[1].distance)<4)return{};
  return{pad:candidates[0]?.el};
 }
 app.onpointerdown=e=>{const el=e.target.closest('[data-token],[data-from-slot]');if(!el||el.disabled||e.button!==0||e.isPrimary===false)return;clean();const r=el.getBoundingClientRect();tileDrag={el,session,activity:session.current.id,pointer:e.pointerId,x:e.clientX,y:e.clientY,offsetX:e.clientX-r.x,offsetY:e.clientY-r.y,width:r.width,height:r.height,moving:false}};
 app.onpointermove=e=>{const d=tileDrag;if(!d||e.pointerId!==d.pointer)return;if(!sameContext()){clean(true);return}if(!d.moving&&Math.hypot(e.clientX-d.x,e.clientY-d.y)>7){d.moving=true;try{app.setPointerCapture(e.pointerId)}catch{}chooseTile(d.el);d.selection=selectedTile;const css=getComputedStyle(d.el);d.ghost=document.createElement('div');d.ghost.className='tile drag-ghost';d.ghost.textContent=d.el.dataset.text;Object.assign(d.ghost.style,{width:d.width+'px',height:d.height+'px',maxWidth:'none',padding:'0',boxSizing:'border-box',transform:'none',font:css.font});document.body.appendChild(d.ghost)}if(d.moving){selectedTile=d.selection;moveGhost(e);clearHighlights();const t=targetAt(e);if(t.pad?.dataset.kind===d.selection.kind)t.pad.classList.add('drop-ready');e.preventDefault()}};
 app.onpointerup=e=>{const d=tileDrag;if(!d||d.pointer!==e.pointerId)return;if(!sameContext()){clean(true);return}if(d.moving){moveGhost(e);const t=targetAt(e);selectedTile=d.selection;clean();if(t.pad)placeAt(t.pad);else if(t.bank&&t.bank.dataset.bankTarget===d.selection.kind&&d.selection.from.slot){session.place({activityId:session.current.id,from:d.selection.from,toSlot:null,kind:d.selection.kind});selectedTile=null;renderReading()}e.preventDefault();app.dataset.dragEnded='yes';setTimeout(()=>delete app.dataset.dragEnded,100)}else clean()};
 app.onpointercancel=e=>{if(tileDrag?.pointer===e.pointerId)clean(true)};
 app.onlostpointercapture=e=>{if(e.target===app&&tileDrag?.pointer===e.pointerId)clean(true)};
 app.ondragstart=e=>{if(e.target.closest('[data-token],[data-from-slot]'))e.preventDefault()};
 app.addEventListener('cancel-tile-drag',()=>clean(true));
 window.addEventListener('blur',()=>clean(true));window.addEventListener('keydown',e=>{if(e.key==='Escape'&&tileDrag)clean(true)});
}

async function lockAndAdvance(fromWhole=false){
 if(!session)return;
 const active=session,old=active.current;
 if(fromWhole)closeWholeStory(false);
 const result=active.lockAndNext();
 if(result.ok){
  if(result.finished&&result.preview){finishPreview();return}
  if(!active.preview)lockSaveFailed=attemptUsesTemporaryStorage||result.persisted===false||ReaderStore.status.mode==='memory only';
  if(result.finished&&!result.preview)revisiting=false;
  questionIndex=spellIndex=0;selectedTile=null;contextPage=Math.max(0,active.current?.chapter||0);
  renderReading();
 }else{
  if(old?.id!==active.current?.id){questionIndex=spellIndex=0;selectedTile=null;contextPage=Math.max(0,active.current?.chapter||0)}
  renderReading();toast(result.reason==='incomplete'?'Complete the remaining items on this page.':result.reason||'Complete the visible activity first.');
 }
 // Preview never writes pupil data; do not let storage block its navigation.
 // In a pupil attempt show the next screen promptly while the existing store
 // finishes the save; its status continues to report pending or failure.
 if(!active.preview)try{
  const status=await ReaderStore.flush();
  if(session===active&&status?.mode==='memory only')lockSaveFailed=true;
  if(session===active&&view==='reading'){
   if(active.state.completedAt&&!document.querySelector('dialog[open]'))renderReading();
   else if($('#save-status'))$('#save-status').textContent=saveStatusText(active.current);
  }
  if(session===active&&lockSaveFailed)toast('Saving is unavailable. Your work is temporary.');
 }catch{
  if(session===active){lockSaveFailed=true;if(active.state.completedAt&&!document.querySelector('dialog[open]'))renderReading();else if($('#save-status'))$('#save-status').textContent=saveStatusText(active.current);toast('Saving is unavailable. Your work is temporary.')}
 }
}

app.addEventListener('click',async e=>{if(app.dataset.dragEnded)return;const el=e.target.closest('button,[data-slot],[data-line]');if(!el||el.disabled)return;
 if(el.hasAttribute('data-audit-unlock')){openOverride();return}if(el.hasAttribute('data-audit-end')){endOverride();return}if(el.hasAttribute('data-audit-fill')){await fillVisiblePage();return}
 if(el.dataset.level){const next=el.dataset.level;if(view==='reading'&&session){if(next===level)return;const preview=!!session.preview;ReaderAudio.stop();playing=null;closeWholeStory(false);session.persist();level=next;session=null;renderLibrary(true);await start(preview,!preview);return}level=next;renderLibrary();return}
 if(el.dataset.story){chooseStory(el.dataset.story);return}
 if(el.dataset.page){libraryPage+=Number(el.dataset.page);renderLibrary();return}
 if(el.dataset.open){navigate(el.dataset.open);return}
 if(el.dataset.chapter!==undefined){const n=Number(el.dataset.chapter);const a=session.activities.find(x=>x.chapter===n&&x.type!=='readaloud');if(a)navigate(a.id);return}
 if(el.dataset.action==='show-story-pages'||el.dataset.action==='show-study-text'){useStudyText=el.dataset.action==='show-study-text';renderReading();return}if(el.dataset.action==='comprehension'){openComprehension();return}if(el.dataset.action==='comprehension'){openComprehension();return}if(el.dataset.action==='glossary'){openGlossary();return}if(el.dataset.action==='assessment-pdf'){downloadTeacherPdf();return}if(el.dataset.indexPage!==undefined){useStudyText=false;contextPage=Number(el.dataset.indexPage);highlight=-1;renderReading();return}if(el.dataset.fragment){playFragment(el.dataset.fragment);return}if(el.dataset.play){playItem(el.dataset.play);return}if(el.dataset.support){playItem(el.dataset.support,true);return}if(el.dataset.prompt){playItem(el.dataset.prompt,false,true);return}
 if(el.dataset.passagePart!==undefined){passagePart=Math.max(0,passagePart+Number(el.dataset.passagePart));renderReading();return}if(el.dataset.readingPage!==undefined){ReaderAudio.stop();playing=null;contextPage=Number(el.dataset.readingPage);useStudyText=false;highlight=-1;renderReading();return}if(el.dataset.readPage!==undefined){const n=Number(el.dataset.readPage),a=session.current;if(a.type!=='readaloud'||!Number.isInteger(n)||n<0||n>=a.items.length)return;const changed=n!==(session.state.selectedReadPage||0);if(changed){ReaderAudio.stop();playing=null;session.setReadPage(n)}renderReading();if(el.dataset.readNav==='number'||changed&&el.dataset.readNav==='next')playItem(a.items[n].id);return}
 if(el.dataset.silent){let a=session.current;session.answer(a.id,el.dataset.silent,!session.response(a.id,el.dataset.silent));renderReading();return}
 if(el.dataset.dropdown){toggleDropdown(el);return}if(el.dataset.dropdownChoice){const a=session.current,i=a.items.find(x=>x.id===el.dataset.dropdownChoice);questionIndex=a.items.indexOf(i);session.answer(a.id,i.id,i.choices[Number(el.dataset.value)]);el.closest('.select-box').outerHTML=dropdown(a,i);document.querySelector('[data-question="'+a.items.indexOf(i)+'"]')?.classList.add('orange');refresh();layout();return}if(el.dataset.choice){const a=session.current,i=a.items.find(x=>x.id===el.dataset.choice);session.answer(a.id,i.id,i.choices[Number(el.dataset.value)]);document.querySelectorAll('[data-choice="'+i.id+'"]').forEach(x=>x.classList.toggle('chosen',Number(x.dataset.value)===Number(el.dataset.value)));document.querySelector('[data-question="'+a.items.indexOf(i)+'"]')?.classList.add('orange');refresh();return}
 if(el.dataset.question!==undefined){if(questionIndex!==Number(el.dataset.question)){ReaderAudio.stop();playing=null}useStudyText=true;studyPage=0;questionIndex=Number(el.dataset.question);renderReading();return}if(el.dataset.spell!==undefined){spellIndex=Number(el.dataset.spell);selectedTile=null;renderReading();return}
 if(el.dataset.studyPage){studyPage+=Number(el.dataset.studyPage);renderReading();return}if(el.dataset.context){ReaderAudio.stop();playing=null;useStudyText=false;contextPage+=Number(el.dataset.context);highlight=-1;renderReading();return}
 if(el.dataset.token||el.dataset.fromSlot){chooseTile(el);return}if(el.dataset.slot){placeAt(el);return}
 if(el.dataset.line!==undefined&&highlighter){highlight=Number(el.dataset.line);renderReading();return}
 switch(el.dataset.action){case'library':ReaderAudio.stop();playing=null;closeWholeStory(false);session?.persist();session=null;renderLibrary();break;case'start':{const opened=await start(false,true);if(opened&&freshAfterReset){freshAfterReset=false;try{sessionStorage.removeItem(freshAfterResetKey)}catch{}}break}case'new-story':requestStoryReset();break;case'full-story':openWholeStory();break;case'stop':ReaderAudio.stop();playing=null;updatePlayback();break;case'lock':await lockAndAdvance();break;case'highlighter':highlighter=!highlighter;renderReading();break;case'teacher':teacherDialog();break;case'story-picture':storyPicture();break;case'directions':playDirections();break;case'finish-preview':finishPreview();break;case'prev-preview':case'next-preview':{let index=session.activities.indexOf(session.current),n=Math.max(0,Math.min(session.activities.length-1,index+(el.dataset.action==='next-preview'?1:-1)));navigate(session.activities[n].id);break}}
});
app.addEventListener('input',e=>{if(e.target.id==='reader-name'&&e.target.tagName==='INPUT'){readerName=e.target.value;const btn=$('[data-action="start"]');if(btn)btn.textContent='Begin story →'}});
app.addEventListener('change',e=>{if(e.target.id==='christmas-story-select'){if(e.target.value){chooseStory(e.target.value);$('#christmas-story-select')?.focus()}return}if(e.target.id==='story-select'){chooseStory(e.target.value);$('#story-select')?.focus();return}if(e.target.id==='reader-name'){if(e.target.value==='__add__'){const entered=prompt('Reader ID');if(entered&&entered.trim()){readerName=entered.trim();let names=[];try{names=JSON.parse(preference('storyWorkshopReaders','[]'))}catch{}remember('storyWorkshopReaders',JSON.stringify([...new Set([...names,readerName])]))}renderLibrary()}else{readerName=e.target.value;const btn=$('[data-action="start"]');btn.textContent='Begin story →'}return}if(e.target.dataset.answer){session.answer(session.current.id,e.target.dataset.answer,e.target.value);refresh();const n=session.current.items.findIndex(i=>i.id===e.target.dataset.answer);const nav=$('[data-question="'+n+'"]');nav?.classList.add('orange')}});
app.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-slot]')){e.preventDefault();placeAt(e.target)}if(['ArrowDown','ArrowUp'].includes(e.key)&&e.target.dataset.dropdown){e.preventDefault();toggleDropdown(e.target);e.target.closest('.select-box').querySelector('[role=option]')?.focus()}if(e.key==='Escape'){document.querySelectorAll('.dropdown-options').forEach(x=>x.hidden=true);document.querySelectorAll('.dropdown-trigger').forEach(x=>x.setAttribute('aria-expanded','false'));selectedTile=null;document.querySelectorAll('.selected-tile').forEach(x=>x.classList.remove('selected-tile'))}});
function wholeStoryLock(){
 const ready=!!session&&(session.preview||(!session.state.completedAt&&session.complete(session.current)));
 const hint=session?.state.completedAt?'This story is complete.':ready?'Lock and save the current activity':'Complete the current activity to enable Lock & save';
 return '<span class="whole-story-save"><span class="lock-spin" '+(!ready?'hidden':'')+' aria-label="Ready to lock and save">🔒</span><button type="button" class="primary" data-whole-action="lock" title="'+esc(hint)+'" '+(!ready?'disabled':'')+'>Lock &amp; save →</button></span>';
}
function wholeStoryDialog(){let d=$('#whole-story-dialog');if(d)return d;d=document.createElement('dialog');d.id='whole-story-dialog';d.className='whole-story-dialog';d.setAttribute('aria-label','Read and hear the whole story');document.body.appendChild(d);
 d.addEventListener('close',()=>{if(String(ReaderAudio.activeScope||'').startsWith('whole-story:'))ReaderAudio.stop();wholeStory=null;wholeStorySequence++;if(d.returnToActivity!==false&&session&&view==='reading'){renderReading();$('[data-action="full-story"]')?.focus()}});
 d.addEventListener('click',e=>{const el=e.target.closest('button,[data-whole-line]');if(!el||el.disabled)return;if(el.hasAttribute('data-audit-unlock')){openOverride();return}if(el.hasAttribute('data-audit-end')){endOverride();return}if(el.hasAttribute('data-audit-fill')){fillVisiblePage(true);return}if(el.dataset.wholePage!==undefined){const n=Number(el.dataset.wholePage);if(!wholeStory||!Number.isInteger(n)||n<0||n>=wholeStory.items.length)return;const changed=n!==wholeStory.page;if(changed){ReaderAudio.stop();wholeStory.page=n;wholeStory.highlight=-1;wholeStory.error=null}renderWholeStory();if(el.dataset.wholeNav==='number'||changed&&el.dataset.wholeNav==='next')playWholeStoryPage();}else if(el.dataset.wholeAction==='lock'){lockAndAdvance(true);return}else if(el.dataset.wholeAction==='glossary')openGlossary();else if(el.dataset.wholeAction==='close')closeWholeStory();else if(el.dataset.wholeAction==='play')playWholeStoryPage();else if(el.dataset.wholeAction==='stop'){ReaderAudio.stop();renderWholeStory();}else if(el.dataset.wholeAction==='highlight'){wholeStory.highlighter=!wholeStory.highlighter;renderWholeStory();}else if(el.dataset.wholeLine!==undefined&&wholeStory?.highlighter){wholeStory.highlight=Number(el.dataset.wholeLine);renderWholeStory();}});
 return d;
}
function closeWholeStory(returnToActivity=true){wholeStorySequence++;const d=$('#whole-story-dialog');if(d?.open){d.returnToActivity=returnToActivity;d.close()}else wholeStory=null;}
async function openWholeStory(){if(!session)return;const target=session,story=library.find(x=>x.id===target.state.bookId);if(!story)return;const sequence=++wholeStorySequence,d=wholeStoryDialog();ReaderAudio.stop();playing=null;d.returnToActivity=true;d.innerHTML='<div class="whole-story-loading"><h2>Opening the complete story…</h2><button data-whole-action="close">Back to activity</button></div>';if(!d.open)d.showModal();
 try{const canonical=await loadBook(story,target.state.level);if(sequence!==wholeStorySequence||session!==target||!d.open)return;const items=canonicalNarration(canonical);
  const page=0;wholeStory={book:canonical,items,page,target,heard:new Set(),highlighter:false,highlight:-1,error:null};renderWholeStory();
 }catch(error){if(sequence!==wholeStorySequence||!d.open)return;d.innerHTML='<div class="whole-story-loading"><h2>The complete story could not open.</h2><p>'+esc(error.message)+'</p><button data-whole-action="close">Back to activity</button></div>';}
}
function canonicalNarration(book){const narration=book.activities.find(a=>a.type==='readaloud')?.items||[],fullText=spokenText(book.chapters.flatMap(c=>c.text)),spoken=spokenText(narration.map(i=>i.text));if(narration.length&&spoken===fullText)return narration;const recordings=[...narration,...(book.readAloud||[])];return book.chapters.map((c,n)=>{const match=recordings.find(i=>spokenText(i.text)===spokenText(c.text));return{id:'page-'+n,title:c.title,text:c.text,picture:c.picture,audio:match?.audio};});}
function matchingIntroItem(target,item,index){const a=target?.activities.find(a=>a.type==='readaloud');if(!a)return null;const equal=i=>spokenText(i.text)===spokenText(item.text);return equal(a.items[index]||{})?{a,item:a.items[index]}:(a.items.find(equal)?{a,item:a.items.find(equal)}:null)}
function wholePageHeard(w,item,index){const match=matchingIntroItem(w.target,item,index);return w.heard.has(index)||!!match&&(w.target.listenCount(match.a.id,match.item.id)>0||w.target.teacherOverride?.(match.a.id,match.item.id))}
function wholePageTeacherFilled(w,item,index){const match=matchingIntroItem(w.target,item,index);return !!match&&!!w.target.teacherOverride?.(match.a.id,match.item.id)}
function renderWholeStory(){const w=wholeStory,d=$('#whole-story-dialog');if(!w||!d?.open)return;const item=w.items[w.page],page=narrationPage(w.book,item,w.page),heard=wholePageHeard(w,item,w.page),count=w.items.filter((i,n)=>wholePageHeard(w,i,n)).length,scope='whole-story:'+w.book.id+':'+w.book.level+':'+w.page;
 if(['M','N','P'].includes(w.book.level)){renderIndependentStory(w,d,page);return}
 const paragraphs=page.text.map((p,n)=>'<p>'+String(p).split(/(?<=[.!?])\s+(?=[“"A-Z])/).map((line,j)=>'<span class="line '+(w.highlight===n*100+j?'highlight':'')+'" data-whole-line="'+(n*100+j)+'">'+storyWords(line,w.book)+'</span> ').join('')+'</p>').join('');
 d.innerHTML='<div class="whole-story-shell" data-level="'+esc(w.book.level)+'"><header class="whole-story-header"><div><div class="eyebrow">Complete story · Level '+esc(w.book.level)+'</div><h2>'+esc(w.book.title)+'</h2></div>'+'<button data-whole-action="close">Back to activity</button></header><div class="whole-story-tools"><strong>'+esc(page.title)+'</strong><span>Page '+(w.page+1)+' of '+w.items.length+'</span><button class="small '+(w.highlighter?'orange':'')+'" data-whole-action="highlight">▰ Highlight</button></div><div class="whole-story-reading"><article class="whole-story-passage"><div class="whole-story-playback"><button class="primary" data-whole-action="play" aria-pressed="'+(ReaderAudio.activeScope===scope)+'">'+headphoneIcon+' '+(heard?'Replay page':'Hear this page')+'</button><button data-whole-action="stop">■ Stop</button><span class="whole-story-listen-state '+(heard?'completion':'')+'" role="status">'+esc(w.error||(wholePageTeacherFilled(w,item,w.page)||w.teacherFilled?'Counted as listened · teacher filled ✓':heard?'Heard fully ✓':'Listen all the way through'))+'</span></div><div class="whole-story-text '+(w.highlighter?'highlighting':'')+'">'+paragraphs+'</div></article><div class="whole-story-art">'+lessonPicture(page.picture)+'<div class="picture-help-row">'+(['E','F','G'].includes(w.book.level)?glossaryPictureAction('data-whole-action="glossary"')+pictureHint(page.text,w.book):'')+'</div></div></div><nav class="whole-story-navigation" aria-label="Whole-story pages"><button data-whole-nav="back" data-whole-page="'+(w.page-1)+'" '+(w.page===0?'disabled':'')+'>← Back</button><div class="page-dots">'+w.items.map((i,n)=>'<button data-whole-nav="number" data-whole-page="'+n+'" aria-label="Whole-story page '+(n+1)+'" aria-current="'+(n===w.page?'page':'false')+'" class="'+(n===w.page?'current ':'')+(wholePageHeard(w,i,n)?'orange':'')+'">'+(n+1)+(wholePageHeard(w,i,n)?' ✓':'')+'</button>').join('')+'</div><button data-whole-nav="next" data-whole-page="'+(w.page+1)+'" '+(w.page===w.items.length-1?'disabled':'')+'>Next page →</button></nav><footer class="audit-story-footer"><p class="whole-story-note">'+count+' of '+w.items.length+' pages counted as listened'+(w.teacherFilled?' · Teacher filled; next activity unlocked.':'.')+'</p>'+overrideControls(true)+wholeStoryLock()+'</footer></div>';fitWholeStory();
}
function renderIndependentStory(w,d,page){
 const paragraphs=page.text.map((p,n)=>'<p>'+String(p).split(/(?<!Mr\.)(?<!Mrs\.)(?<!Ms\.)(?<!Dr\.)(?<=[.!?])\s+(?=[“"A-Z])/).map((line,j)=>'<span class="line '+(w.highlight===n*100+j?'highlight':'')+'" data-whole-line="'+(n*100+j)+'">'+esc(line)+'</span> ').join('')+'</p>').join('');
 d.setAttribute('aria-label','Read the complete story');
 d.innerHTML='<div class="whole-story-shell independent-story-shell" data-level="'+esc(w.book.level)+'"><header class="whole-story-header"><div><div class="eyebrow">Complete story · Level '+esc(w.book.level)+'</div><h2>'+esc(w.book.title)+'</h2></div>'+'<button data-whole-action="close">Continue activities →</button></header><div class="whole-story-tools"><strong>'+esc(page.title)+'</strong><span>Page '+(w.page+1)+' of '+w.items.length+'</span><button class="small '+(w.highlighter?'orange':'')+'" data-whole-action="highlight">▰ Highlight</button></div><div class="whole-story-reading"><article class="whole-story-passage"><div class="whole-story-text '+(w.highlighter?'highlighting':'')+'">'+paragraphs+'</div></article><div class="whole-story-art">'+lessonPicture(page.picture)+'</div></div><nav class="whole-story-navigation" aria-label="Story pages"><button data-whole-nav="back" data-whole-page="'+(w.page-1)+'" '+(w.page===0?'disabled':'')+'>← Back</button><div class="page-dots">'+w.items.map((i,n)=>'<button data-whole-nav="number" data-whole-page="'+n+'" aria-label="Story page '+(n+1)+'" aria-current="'+(n===w.page?'page':'false')+'" class="'+(n===w.page?'current':'')+'">'+(n+1)+'</button>').join('')+'</div><button data-whole-nav="next" data-whole-page="'+(w.page+1)+'" '+(w.page===w.items.length-1?'disabled':'')+'>Next page →</button></nav><footer class="audit-story-footer"><p class="whole-story-note">Use the page buttons to read the whole story. Read story opens it again.</p>'+overrideControls(true)+wholeStoryLock()+'</footer></div>';fitWholeStory();
}
function fitWholeStory(){fitLessonPictures();const d=$('#whole-story-dialog');if(!d?.open)return;const reading=d.querySelector('.whole-story-reading'),text=d.querySelector('.whole-story-text');if(!reading||!text)return;if(['E','F','G'].includes(wholeStory?.book.level)&&window.ReadingPictureSupport){ReadingPictureSupport.fit(reading,text,reading.querySelector('.whole-story-art'));return}reading.classList.remove('text-wide');text.style.fontSize='';if(text.scrollHeight>text.clientHeight+2)reading.classList.add('text-wide');let size=parseFloat(getComputedStyle(text).fontSize);while(text.scrollHeight>text.clientHeight+2&&size>18){size-=.5;text.style.fontSize=size+'px';}}
function playWholeStoryPage(){const w=wholeStory;if(!w||['M','N','P'].includes(w.book.level))return;const index=w.page,item=w.items[index],scope='whole-story:'+w.book.id+':'+w.book.level+':'+index;w.error=null;ReaderAudio.play({src:resolveMedia(item.audio),text:spokenText(item.text),scope,onComplete:r=>{if(wholeStory!==w||w.target!==session)return;w.heard.add(index);const match=matchingIntroItem(w.target,item,index);if(match&&!w.target.state.completedAt)w.target.heard(match.a.id,match.item.id,r.eventId);renderWholeStory();},onError:()=>{if(wholeStory!==w)return;w.error='Press replay to hear the complete page.';renderWholeStory();},onState:()=>{const button=$('#whole-story-dialog [data-whole-action="play"]');if(button)button.setAttribute('aria-pressed',String(ReaderAudio.activeScope===scope));}});renderWholeStory();}
function storyPicture(){let d=document.getElementById('story-picture-dialog');if(!d){d=document.createElement('dialog');d.id='story-picture-dialog';d.className='art-dialog';document.body.appendChild(d)}const b=session.state.snapshot,c=pagePicture(b,b.chapters[independent()?contextPage:session.current.type==='readaloud'?Math.min(session.state.selectedReadPage||0,b.chapters.length-1):Math.max(0,session.current.chapter)]);d.innerHTML='<div class="art-dialog-body"><header><strong>'+esc(c.title)+'</strong><button data-close-art>Back to activity</button></header><div class="art-picture-and-glossary">'+pic(c.picture)+(['E','F','G'].includes(level)?glossaryPictureAction('data-art-glossary'):'')+'</div><footer class="reset-modal-footer">'+resetButton()+'</footer></div>';d.querySelector('[data-close-art]').onclick=()=>d.close();if(d.querySelector('[data-art-glossary]'))d.querySelector('[data-art-glossary]').onclick=openGlossary;d.showModal()}
function teacherDialog(){let d=$('#teacher');d.innerHTML='<form method="dialog"><h2>Teacher tools</h2>'+(teacherEnabled?teacherTools():'<label>Teacher code <input id="audit-code" inputmode="numeric" type="password" maxlength="3" autocomplete="off"></label><p id="audit-message">Unlock preview and optional spoken directions.</p><div class="dialog-actions"><button value="cancel">Close</button><button type="button" id="audit-unlock" class="primary">Unlock tools</button></div>')+'<footer class="reset-modal-footer">'+resetButton()+'</footer></form>';d.oncancel=()=>{pendingTeacherDownload=false};d.querySelector('[value=cancel]')?.addEventListener('click',()=>{pendingTeacherDownload=false});d.showModal();$('#audit-unlock')?.addEventListener('click',()=>{if($('#audit-code').value==='259'){teacherEnabled=true;d.close();if(pendingTeacherDownload){pendingTeacherDownload=false;downloadTeacherPdf()}else teacherDialog()}else $('#audit-message').textContent='Check the teacher code.'});$('#audit-code')?.focus();$('#begin-preview')?.addEventListener('click',async()=>{d.close();previewOriginal=session;await start(true)});$('#toggle-directions')?.addEventListener('click',()=>{directions=!directions;if(!directions&&(String(ReaderAudio.activeScope||'').endsWith(':prompt')||String(ReaderAudio.activeScope||'').startsWith('directions:'))){ReaderAudio.stop();playing=null}d.close();view==='reading'?renderReading():renderLibrary()});$('#teacher-results')?.addEventListener('click',()=>{d.close();showResults()});$('#teacher-recovered')?.addEventListener('click',()=>{d.close();showRecovered()})}
function teacherTools(){return '<div class="teacher-actions"><p>Audit code accepted. Preview does not change pupil answers, listens or locks.</p><button type="button" id="begin-preview" class="primary">Preview this story · Level '+level+'</button><button type="button" id="toggle-directions">Voice directions: '+(directions?'on':'off')+'</button>'+(session?'<button type="button" id="teacher-results">View this reader’s saved work</button>':'')+(ReaderStore.listRecoverable?.().length?'<button type="button" id="teacher-recovered">Recovered saved work ('+ReaderStore.listRecoverable().length+')</button>':'')+'<button value="cancel">Close tools</button></div>'}
function showRecovered(index=0){const items=ReaderStore.listRecoverable?.()||[];if(!items.length){toast('There is no recovered work to open.');return}index=Math.max(0,Math.min(index,items.length-1));const item=items[index],d=$('#teacher');d.innerHTML='<form method="dialog"><h2>Recovered saved work</h2><p>The original attempt remains saved. Choose which attempt to open.</p><h3>'+esc(item.title)+'</h3><p>Reader: '+esc(item.sid)+' · Level '+esc(item.level)+'</p><div class="teacher-actions"><button type="button" id="open-recovered" class="primary">Resume recovered work</button><button type="button" id="open-original">Open original saved work</button></div><div class="dialog-actions"><button type="button" id="previous-recovered" '+(index===0?'disabled':'')+'>← Previous</button><span>'+(index+1)+' / '+items.length+'</span><button type="button" id="next-recovered" '+(index===items.length-1?'disabled':'')+'>Next →</button></div><p><button value="cancel">Close</button></p><footer class="reset-modal-footer">'+resetButton()+'</footer></form>';d.showModal();$('#open-recovered').onclick=()=>openSavedAttempt(item,item.key);$('#open-original').onclick=()=>openSavedAttempt(item,item.originalKey);$('#previous-recovered').onclick=()=>{d.close();showRecovered(index-1)};$('#next-recovered').onclick=()=>{d.close();showRecovered(index+1)}}
async function openSavedAttempt(item,key){try{session?.persist();await ReaderStore.flush();const original=item.originalKey||'consolidatedReading_v1:'+item.bookId+':'+item.level+':'+item.sid;const choice=ReaderStore.selectAttempt(original,key||original);if(!choice?.ok)throw Error('That saved attempt is not available.');const state=JSON.parse(ReaderStore.getItem(original)||'null'),story=library.find(x=>x.id===state?.bookId);if(!story||!levels.includes(state.level)||!state.snapshot)throw Error('That saved story could not open.');ReaderAudio.stop();selected=story;level=state.level;if(sid()!==state.sid)readerName=state.sid;remember('storyWorkshopActive:'+original,key||original);session=ReaderCore.create({book:state.snapshot,sid:state.sid,storage:ReaderStore,onChange:()=>{},teacherAuditAllowed:()=>overrideEnabled});previewOriginal=null;revisiting=false;questionIndex=spellIndex=0;selectedTile=null;contextPage=Math.max(0,session.current?.chapter||0);$('#teacher').close();renderReading()}catch(e){toast(e.message||'The saved attempt could not open.')}}
function finishPreview(){ReaderAudio.stop();session?.finishPreview();if(previewOriginal){session=previewOriginal;previewOriginal=null;view='reading';renderReading()}else{session=null;renderLibrary()}}
function reportResponse(a,i){if(a.type==='parts')return ['start','end'].map(k=>session.response(a.id,i.id+':'+k)?.text||'—').join(' + ');if(a.type==='spelling')return soundUnits(i).map((ch,n)=>ReaderCore.isSpellingLetter(ch)?session.response(a.id,i.id+':'+n)?.text||'＿':ch).join('');const value=session.response(a.id,i.id);return value&&typeof value==='object'?value.text:value===true?'Read silently ✓':value||'No response yet'}
function showResults(){const b=session.state.snapshot,a=session.current;const score=session.score();let w=window.open('','_blank');if(!w){toast('Allow the saved-work window to open.');return}w.document.write('<!doctype html><meta charset="utf-8"><title>Saved reading work</title><style>body{font:18px Arial;max-width:950px;margin:35px auto;padding:20px;color:#173d3e}article{border-bottom:1px solid #aaa;padding:15px 0}li{margin:8px 0}h2{color:#266c64}</style><h1>'+esc(b.title)+' · Level '+level+'</h1><p>'+esc(readerName)+' · '+esc(score.correct+' of '+score.total+' assessed answers match the key. '+score.lockedActivities+' of '+score.totalActivities+' activities are locked and saved.')+'</p><p>Letter levels describe this classroom pathway; they are not formal certification.</p>'+b.chapters.map(c=>'<article><h2>'+esc(c.title)+'</h2>'+c.text.map(p=>'<p>'+esc(p)+'</p>').join('')+'</article>').join('')+b.activities.map(x=>'<article><h2>'+esc(x.label)+(saved(x)?' · Saved ✓':'')+'</h2><ol>'+x.items.map(i=>'<li>'+esc(i.prompt||i.text||i.word||i.name||i.beginning)+'<br>Response: '+esc(reportResponse(x,i))+(i.answer?'<br>Key: '+esc(i.answer):'')+'<br>Full listens: '+session.listenCount(x.id,i.id)+'</li>').join('')+'</ol></article>').join(''));w.document.close()}
function renderFinished(){const b=session.state.snapshot,st=ReaderStore.status,temporary=lockSaveFailed||st.mode==='memory only',pending=!!st.pending;app.innerHTML='<div class="shell">'+topbar()+'<section class="workspace"><div class="finished"><div class="finished-picture">'+pic(b.cover)+(['E','F','G'].includes(level)?glossaryPictureAction():'')+'</div><div><div class="eyebrow">'+(temporary?'Work is temporary':pending?'Saving your work…':'All required activities locked and saved')+'</div><h2>Story complete! 💎</h2><p>'+esc(readerName)+(temporary?', saving is unavailable in this browser.':pending?', your work is saving.':independent()?', your story answers are saved.':', your reading, word work and diagram are saved.')+'</p><button class="primary" data-action="library">Choose another story →</button><p><button data-action="comprehension">Comprehension questions (optional)</button></p><p><button data-action="assessment-pdf">Download detailed teacher PDF</button></p></div></div></section><footer class="audit-page-footer">'+overrideControls()+'</footer></div>';}
function toast(text){$('.toast')?.remove();const x=document.createElement('div');x.className='toast';x.setAttribute('role','status');x.textContent=text;document.body.appendChild(x);clearTimeout(toastTimer);toastTimer=setTimeout(()=>x.remove(),3500)}
function fitLessonPictures(){document.querySelectorAll('.lesson-picture').forEach(box=>{const art=box.querySelector('.picture-open'),svg=art.querySelector('svg'),img=art.querySelector('img'),button=box.querySelector('.picture-enlarge'),view=svg?.viewBox?.baseVal,ratio=view?.width&&view?.height?view.width/view.height:img?.naturalWidth&&img?.naturalHeight?img.naturalWidth/img.naturalHeight:1;const width=Math.max(20,Math.min(box.clientWidth-button.offsetWidth-7,box.clientHeight*ratio));art.style.flex='0 1 '+width+'px';art.style.width=width+'px';if(img&&!img.complete)img.addEventListener('load',fitLessonPictures,{once:true})})}
function fitEndingRows(){const list=document.querySelector('.endings-list');if(!list)return;list.style.gridTemplateRows='';const css=getComputedStyle(list),rows=css.gridTemplateRows.split(' ').length,heights=Array(rows).fill(0);[...list.children].forEach((card,n)=>{const c=getComputedStyle(card),main=card.querySelector('.ending-row-main');heights[n%rows]=Math.max(heights[n%rows],Math.ceil(main.scrollHeight+parseFloat(c.paddingTop)+parseFloat(c.paddingBottom)+2))});const gap=parseFloat(css.rowGap)||0,needed=heights.reduce((a,b)=>a+b,0)+gap*Math.max(0,rows-1);list.style.gridTemplateRows=needed>list.clientHeight+1?'repeat('+rows+',minmax(0,1fr))':heights.map(h=>'minmax('+h+'px,1fr)').join(' ')}
function layoutKey(){return session.state.bookId+':'+level+':'+session.current.id+':'+innerWidth+':'+innerHeight}
function fitCardFont(container,{row,copy,property,minimum,preferred}){
 const cards=[...container.querySelectorAll(row)].map(card=>{
  const style=getComputedStyle(card);
  return {card,text:card.querySelector(copy),padding:parseFloat(style.paddingTop)+parseFloat(style.paddingBottom)};
 });
 const fits=()=>cards.every(({card,text,padding})=>text.scrollWidth<=text.clientWidth+1&&text.getBoundingClientRect().height<=card.clientHeight-padding+1);
 const setSize=size=>container.style.setProperty(property,size+'px');
 setSize(preferred);
 if(fits())return preferred;
 let low=minimum,high=preferred-1,best=low;
 while(low<=high){
  const middle=Math.floor((low+high)/2);
  setSize(middle);
  if(fits()){best=middle;low=middle+1}
  else high=middle-1;
 }
 setSize(best);
 return best;
}
function fitSentenceActivities(){
 const grid=$('.sentence-grid'),fill=$('.reader-listening-ui.rlu-fill');
 if(grid){
  const options={row:'.sentence-card',copy:'.sentence-copy',property:'--sentence-text-size',minimum:18,preferred:Math.min(36,Math.max(26,Math.floor(innerWidth/36)))};
  grid.classList.remove('compact-sentence-art');
  const size=fitCardFont(grid,options);
  if(size<24&&grid.querySelector('.has-sentence-picture')){
   grid.classList.add('compact-sentence-art');
   fitCardFont(grid,options);
  }
 }
 if(fill)fitCardFont(fill,{row:'.rlu-fill-row',copy:'.rlu-fill-sentence',property:'--fill-text-size',minimum:17,preferred:Math.min(31,Math.max(24,Math.floor(innerWidth/44)))});
 const activity=grid||fill;
 if(activity&&document.fonts?.status==='loading')document.fonts.ready.then(()=>{if(activity.isConnected)fitSentenceActivities()});
}
function fitSixQuestionLayout(){
 const page=document.querySelector('.six-question-page');if(!page)return;
 const grid=page.querySelector('.six-question-grid'),cards=[...grid.children],source=page.querySelector('.passage'),art=source?.querySelector('.passage-art');
 if(cards.length!==6)return;
 const portrait=innerHeight>innerWidth,colsList=portrait?[1,2,3]:[2,3],width=page.clientWidth;
 let best=null;
 if(art)art.style.display='';
 for(const fraction of [.21,.18,.24,.27,.30])for(const cols of colsList){
  const sourceWidth=Math.max(180,Math.min(330,Math.round(width*fraction)));
  page.style.gridTemplateColumns=sourceWidth+'px minmax(0,1fr)';
  grid.style.gridTemplateColumns='repeat('+cols+',minmax(0,1fr))';
  grid.style.gridTemplateRows='repeat('+Math.ceil(6/cols)+',max-content)';
  const gap=parseFloat(getComputedStyle(grid).rowGap)||0,heights=Array(Math.ceil(6/cols)).fill(0);
  let overflow=0,lines=0;
  cards.forEach((card,n)=>{
   const css=getComputedStyle(card),prompt=card.querySelector('.prompt'),choices=card.querySelector('.choices');
   const height=Math.ceil(prompt.getBoundingClientRect().height+choices.getBoundingClientRect().height+(parseFloat(css.rowGap)||0)+parseFloat(css.paddingTop)+parseFloat(css.paddingBottom)+2);
   heights[Math.floor(n/cols)]=Math.max(heights[Math.floor(n/cols)],height);
   for(const button of choices.children){overflow+=Math.max(0,button.scrollWidth-button.clientWidth-1);lines+=button.getBoundingClientRect().height/parseFloat(getComputedStyle(button).lineHeight);}
  });
  const needed=heights.reduce((a,b)=>a+b,0)+gap*(heights.length-1),available=grid.clientHeight;
  const sourceText=source.querySelector('.passage-text'),sourceTools=[...source.children].filter(e=>e!==sourceText&&e!==art).reduce((n,e)=>n+e.getBoundingClientRect().height,0),sourceCss=getComputedStyle(source);
  const textNeeded=sourceText.getBoundingClientRect().height+sourceTools+parseFloat(sourceCss.paddingTop)+parseFloat(sourceCss.paddingBottom)+(parseFloat(sourceCss.rowGap)||0)*(source.children.length-2);
  const shortage=Math.max(0,needed-available)+Math.max(0,textNeeded-source.clientHeight);
  const score=shortage*1000+overflow*1000+lines*2+Math.abs(fraction-.24)*10+(portrait&&cols!==1?20:0);
  if(!best||score<best.score)best={score,shortage,overflow,sourceWidth,cols,heights,available,gap};
 }
 page.style.gridTemplateColumns=best.sourceWidth+'px minmax(0,1fr)';
 grid.style.gridTemplateColumns='repeat('+best.cols+',minmax(0,1fr))';
 const free=Math.max(0,best.available-best.heights.reduce((a,b)=>a+b,0)-best.gap*(best.heights.length-1));
 grid.style.gridTemplateRows=best.heights.map(h=>(h+free/best.heights.length)+'px').join(' ');
 page.dataset.sixColumns=String(best.cols);page.dataset.sixOverflow=String(Math.ceil(best.shortage+best.overflow));
 if(art){const rect=art.getBoundingClientRect();if(rect.height<58)art.style.display='none';}
}
function layout(){fitSentenceActivities();fitSixQuestionLayout();fitWordControls();fitEndingRows();const endings=$('.ending-activity');if(endings)fitCardFont(endings,{row:'.ending-row',copy:'.ending-row-main',property:'--ending-text-size',minimum:17,preferred:Math.min(26,Math.max(21,Math.floor(innerWidth/51)))});let cards=[...document.querySelectorAll('.question-card')];if(!session.current.sixQuestionPage&&cards.length>1&&cards.some(c=>c.scrollHeight>c.clientHeight+3)){singleLayouts.add(layoutKey());document.querySelector('.workspace').innerHTML=body(session.current,session.state.snapshot);cards=[...document.querySelectorAll('.question-card')]}for(const c of cards){const artwork=c.querySelector('.question-picture');if(artwork&&c.scrollHeight>c.clientHeight+3)artwork.style.display='none'}let grid=$('.match-grid');if(grid){const n=session.current.items.length,w=grid.clientWidth,h=grid.parentElement.clientHeight-grid.parentElement.querySelector('.tile-bank').getBoundingClientRect().height-10;let best={score:-1,cols:3,rows:3};for(let rows=1;rows<=3;rows++){let cols=Math.ceil(n/rows),cw=(w-(cols-1)*10)/cols,ch=(h-(rows-1)*10)/rows-48,score=Math.min(cw,ch);if(score>best.score)best={score,cols,rows}}const context=grid.parentElement.querySelector('.match-context'),free=h-best.rows*(best.score+48)-(best.rows-1)*10;if(context){context.hidden=free<110;context.style.flexBasis=Math.min(180,Math.max(0,free-10))+'px';const text=context.querySelector('p');if(!context.hidden&&text.scrollHeight>context.getBoundingClientRect().height-12)context.hidden=true}grid.style.gridTemplateColumns='repeat('+best.cols+',minmax(0,1fr))';grid.style.gridTemplateRows='repeat('+best.rows+',minmax(0,1fr))'}
 const diagrams=$('.diagram-concepts');if(diagrams){const portrait=innerWidth<=850&&innerHeight>innerWidth;diagrams.classList.toggle('diagram-inset-grid',portrait);diagrams.style.gridTemplateColumns=portrait?'repeat(3,minmax(0,1fr))':'1fr';diagrams.style.gridTemplateRows='repeat('+(portrait?Math.ceil(session.current.items.length/3):session.current.items.length)+',minmax(0,1fr))'}
 document.querySelectorAll('.passage').forEach(p=>{const txt=p.querySelector('.passage-text'),art=p.querySelector('.passage-art');if(txt&&art){const fitText=session.current.type!=='readaloud';if(fitText)txt.style.fontSize='';art.style.display='';if(!independent()&&txt.scrollHeight>p.clientHeight-65)art.style.display='none';if(fitText&&txt.scrollHeight>txt.clientHeight+2){if(!independent())art.style.display='none';let size=parseFloat(getComputedStyle(txt).fontSize);while(txt.scrollHeight>txt.clientHeight+2&&size>(independent()?20:18)){size=Math.max(independent()?20:18,size-.25);txt.style.fontSize=size+'px'}}}});
 fitLessonPictures();const intro=$('.workspace[data-type="readaloud"] .read-split');if(intro){intro.classList.remove('text-wide');const text=intro.querySelector('.passage-text');if(['E','F','G'].includes(level)&&window.ReadingPictureSupport)ReadingPictureSupport.fit(intro,text,intro.querySelector('.read-art'));else if(text&&text.scrollHeight>text.clientHeight+2)intro.classList.add('text-wide');}
}
document.addEventListener('click',e=>{if(!e.target.closest('.select-box')){document.querySelectorAll('.dropdown-options').forEach(x=>x.hidden=true);document.querySelectorAll('.dropdown-trigger').forEach(x=>x.setAttribute('aria-expanded','false'))}});
window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(view==='reading'){renderReading()}fitWholeStory()},120)});window.addEventListener('beforeunload',()=>{session?.persist();try{if(view==='reading'&&session&&!session.preview)sessionStorage.setItem('storyWorkshopReloadResume',JSON.stringify({id:session.book.id,level:session.book.level,reader:readerName}));else sessionStorage.removeItem('storyWorkshopReloadResume')}catch{}});
const hash=decodeURIComponent(location.hash.slice(1)).split('/');if(hash[0]&&library.some(x=>x.id===hash[0]))selected=library.find(x=>x.id===hash[0]);renderLibrary();
let reloadResumeAllowed=true;app.addEventListener('click',()=>{reloadResumeAllowed=false},{capture:true,once:true});app.addEventListener('change',()=>{reloadResumeAllowed=false},{capture:true,once:true});
ReaderStore.ready.then(()=>{const b=document.querySelector('[data-action="start"]');if(b&&!b.disabled)b.textContent='Begin story →';try{const nav=performance.getEntriesByType('navigation')[0],saved=JSON.parse(sessionStorage.getItem('storyWorkshopReloadResume')||'null');sessionStorage.removeItem('storyWorkshopReloadResume');if(reloadResumeAllowed&&view==='library'&&loadSequence===0&&nav?.type==='reload'&&saved&&library.some(x=>x.id===saved.id)&&levels.includes(saved.level)){selected=library.find(x=>x.id===saved.id);level=saved.level;readerName=String(saved.reader||'Grey Rock');renderLibrary(true);if(hasSaved())start(false,false,true);else toast('Saved work could not be found. Choose a story to begin.')}}catch{}});ReaderStore.subscribe(s=>{const el=document.getElementById('save-status');if(el&&session&&!session.preview)el.textContent=saveStatusText(session.current)});
window.StoryWorkshop={readComprehension,openComprehension,get session(){return session},get view(){return view},start,open:navigate,get library(){return library},select(id,L){selected=library.find(x=>x.id===id);level=L||'E';renderLibrary(true)},layout};
})();

