(function(){'use strict';
const early=new Set(['E','F','G']),cache=new Map();
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const normal=s=>String(Array.isArray(s)?s.join(' '):s??'').normalize('NFC').replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/\s+/g,' ').trim();
let renderPicture=null,opener=null,openerRoot='app';
function hash(text){let h=2166136261;for(const ch of normal(text)){h^=ch.charCodeAt(0);h=Math.imul(h,16777619)}return(h>>>0).toString(36)}
function entry(book){return early.has(book?.level)?window.READING_PAGE_SUPPORT?.stories?.[book.id]:null}
function page(book,current,index){const data=entry(book);if(!data)return current;const pages=data.pages?.[book.level]||[],signature=hash(current.text),n=Number.isInteger(index)?index:book.chapters?.indexOf(current),found=pages[n]?.hash===signature?pages[n]:pages.find(p=>p.hash===signature);return found?.picture?{...current,picture:found.picture}:current}
function matcher(book){const data=entry(book);if(!data)return null;const key=book.id;if(cache.has(key))return cache.get(key);const words=data.words||{},forms=new Map();for(const[word,item]of Object.entries(words))for(const form of item.forms||[word])if(form&&!forms.has(form.toLowerCase()))forms.set(form.toLowerCase(),word);const terms=[...forms.keys()].sort((a,b)=>b.length-a.length).map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));const value=terms.length?{words,forms,regex:new RegExp('\\b(?:'+terms.join('|')+')\\b','gi')}:null;cache.set(key,value);return value}
function decorate(text,book){const m=matcher(book);if(!m)return escape(text);let result='',end=0;for(const found of String(text).matchAll(m.regex)){const word=m.forms.get(found[0].toLowerCase());result+=escape(String(text).slice(end,found.index))+'<button type="button" class="picture-word" data-picture-word="'+escape(word)+'" data-picture-story="'+escape(book.id)+'" aria-haspopup="dialog" aria-label="See a picture of '+escape(found[0])+'">'+escape(found[0])+'</button>';end=found.index+found[0].length}return result+escape(String(text).slice(end))}
function hint(text,book){const m=matcher(book);if(!m)return '';m.regex.lastIndex=0;const found=m.regex.test(normal(text));m.regex.lastIndex=0;return found?'<p class="picture-word-hint">Tap an underlined word to see a picture.</p>':''}
function dialog(){let d=document.getElementById('word-picture-dialog');if(d)return d;d=document.createElement('dialog');d.id='word-picture-dialog';d.className='word-picture-dialog';d.setAttribute('aria-labelledby','word-picture-title');document.body.appendChild(d);d.addEventListener('click',e=>{if(e.target.closest('[data-close-word-picture]')||e.target===d)d.close()});d.addEventListener('close',()=>{const previous=opener;opener=null;const replacement=previous?.isConnected?previous:[...(document.getElementById(openerRoot)||document).querySelectorAll('[data-picture-word]')].find(x=>x.dataset.pictureWord===previous?.dataset.pictureWord&&x.dataset.pictureStory===previous?.dataset.pictureStory);replacement?.focus({preventScroll:true})});return d}
function open(button){const item=window.READING_PAGE_SUPPORT?.stories?.[button.dataset.pictureStory]?.words?.[button.dataset.pictureWord];if(!item?.picture||!renderPicture)return;const d=dialog();opener=button;openerRoot=button.closest('#whole-story-dialog')?'whole-story-dialog':'app';d.innerHTML='<header><h2 id="word-picture-title">'+escape(button.textContent)+'</h2><button type="button" data-close-word-picture aria-label="Close picture">Close ×</button></header><div class="word-picture-art">'+renderPicture(item.picture,'',item.pictureExact?'':button.dataset.pictureWord,button.dataset.pictureStory)+'</div>'+(item.definition?'<p class="word-picture-definition">'+escape(item.definition)+'</p>':'')+'<footer class="reset-modal-footer"><button type="button" class="reset-story" data-reset-story>Reset</button></footer>';if(!d.open)d.showModal();d.querySelector('[data-close-word-picture]').focus({preventScroll:true})}
document.addEventListener('click',e=>{const button=e.target.closest?.('[data-picture-word]');if(!button)return;e.preventDefault();e.stopPropagation();open(button)},true);
function fit(container,text,art){
 if(!container||!text||!art)return;
 container.classList.remove('text-wide');container.style.display='grid';text.style.fontSize='';text.style.lineHeight='';
 const portrait=innerWidth<=850&&innerHeight>innerWidth,pane=text.closest('.passage,.whole-story-passage');if(pane)pane.style.maxHeight='none';
 const base=Math.max(18,parseFloat(getComputedStyle(text).fontSize)),shares=portrait?[.48,.56,.64,.72]:[.52,.58,.64,.70,.74];
 for(let size=base;size>=18;size-=.5){text.style.fontSize=size+'px';for(const share of shares){container.style.gridTemplateColumns=portrait?'minmax(0,1fr)':'minmax(0,'+share+'fr) minmax(0,'+(1-share)+'fr)';container.style.gridTemplateRows=portrait?'minmax(0,'+share+'fr) minmax(0,'+(1-share)+'fr)':'minmax(0,1fr)';if(text.scrollHeight<=text.clientHeight+2&&text.scrollWidth<=text.clientWidth+2)return}}
 text.style.fontSize='18px';text.style.lineHeight='1.3';
}
// Small story-specific pictures use spare passage space only.  They never take
// space away from the words, controls, or the main page illustration.
function cuePictureIdentity(p){return typeof p==='string'?p:p?.atlas?JSON.stringify([p.atlas,p.columns||1,p.rows||1,p.index||0,p.crop||null]):null}
function cuePicturePath(p){return typeof p==='string'?p:p?.atlas||''}
function cueItems(book,text,main){
 const words=window.READING_PAGE_SUPPORT?.stories?.[book?.id]?.words||{},source=normal(text),hits=[];
 const appleArt='assets/new-art/apple-story-objects-atlas.webp';
 const appleItems=book?.id==='apple-farm-and-tractor-ride'?{apple:0,tractor:1,trailer:2}:{};
 const avoid=new Set(['wait','stay','stays','look','looked','round','open','inside','outside','middle','before','after','same','where','what','why','when']);
 for(const [word,original] of Object.entries(words)){
  // These otherwise generic pictures are misleading in the named story:
  // a blank card is not a trading card, a bare path is not a snowy trail,
  // and the aquarium photo is not the pony photograph.
  if((['visiting-the-trading-card-show','trading-card-show-part-2'].includes(book?.id)&&word==='card')||(book?.id==='snowshoeing'&&word==='trail')||(book?.id==='before-the-shiny-ribbon'&&['photo','coat'].includes(word)))continue;
  const item=Object.hasOwn(appleItems,word)?{...original,picture:{atlas:appleArt,columns:3,rows:1,index:appleItems[word]},pictureExact:true}:original;
  if(!item?.picture||avoid.has(word.toLowerCase()))continue;
  const path=cuePicturePath(item.picture);if(!/\.(?:webp|png|jpe?g)$/i.test(path)||main.has(path))continue;
  let first=Infinity;for(const form of item.forms||[word]){if(!form)continue;const quoted=String(form).replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),m=new RegExp('\\b'+quoted+'\\b','i').exec(source);if(m)first=Math.min(first,m.index)}
  if(Number.isFinite(first))hits.push({word,item,first});
 }
 hits.sort((a,b)=>{const ap=Object.hasOwn(appleItems,a.word),bp=Object.hasOwn(appleItems,b.word);return Number(bp)-Number(ap)||a.first-b.first||b.word.length-a.word.length});const seen=new Set(),chosen=[];
 for(const hit of hits){const id=cuePictureIdentity(hit.item.picture);if(!id||seen.has(id))continue;seen.add(id);chosen.push(hit);if(chosen.length===3)break}
 return chosen;
}
let cueFrame=0;
function updateStoryCues(){
 cueFrame=0;const book=window.StoryWorkshop?.session?.book;if(!book||!renderPicture)return;
 for(const pane of document.querySelectorAll('#whole-story-dialog[open] .whole-story-passage,.workspace[data-type="readaloud"] .read-split .passage')){
  const text=pane.querySelector('.whole-story-text,.passage-text'),paragraphs=text?.querySelectorAll('p');if(!text||!paragraphs?.length)continue;
  const last=paragraphs[paragraphs.length-1],pr=pane.getBoundingClientRect(),tr=last.getBoundingClientRect(),style=getComputedStyle(pane),free=pr.bottom-(parseFloat(style.paddingBottom)||0)-tr.bottom-12;
  let strip=pane.querySelector(':scope > .story-picture-cues');
  if(free<96||text.scrollHeight>text.clientHeight+2){if(strip)strip.hidden=true;continue}
  const other=pane.closest('.whole-story-reading,.read-split')?.querySelector('.whole-story-art,.read-art');
  const main=new Set([...other?.querySelectorAll('img[src],svg image[href]')||[]].map(el=>el.getAttribute('src')||el.getAttribute('href')).filter(Boolean));
  const chosen=cueItems(book,text.textContent,main),key=book.id+'|'+chosen.map(x=>x.word+':'+cuePictureIdentity(x.item.picture)).join('|');
  if(!chosen.length){if(strip)strip.hidden=true;continue}
  if(!strip){strip=document.createElement('div');strip.className='story-picture-cues';strip.setAttribute('aria-label','Pictures from this story');pane.appendChild(strip)}
  if(strip.dataset.key!==key){strip.dataset.key=key;strip.innerHTML=chosen.map(({word,item})=>'<figure class="story-picture-cue">'+renderPicture(item.picture,'',item.pictureExact?'':word,book.id)+'<figcaption>'+escape(word)+'</figcaption></figure>').join('')}
  strip.style.height=Math.min(230,Math.floor(free))+'px';strip.hidden=false;
 }
}
function scheduleStoryCues(){if(!cueFrame)cueFrame=requestAnimationFrame(updateStoryCues)}
if(typeof MutationObserver==='function'&&document.body){new MutationObserver(scheduleStoryCues).observe(document.body,{childList:true,subtree:true});window.addEventListener('resize',scheduleStoryCues);scheduleStoryCues()}
window.ReadingPictureSupport={configure({pic}){renderPicture=pic},page,decorate,hint,hash,fit,close(){document.getElementById('word-picture-dialog')?.close()}};
})();
