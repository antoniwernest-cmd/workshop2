(()=>{'use strict';
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
function fontAdapter(){return{create(b){const source=Object.values(ANDIKA_PDF_FONTS).find(f=>f.length===b.length);if(!source)throw Error('Unknown font');const m=source.metrics,glyphForCodePoint=cp=>{const data=m.cmap[cp]||m.cmap[63];return{id:data[0],advanceWidth:data[1],codePoints:[cp]}};return{...m,characterSet:Object.keys(m.cmap).map(Number),glyphForCodePoint,layout:text=>({glyphs:Array.from(text,c=>glyphForCodePoint(c.codePointAt(0)))})}}}}
const split=(items,size)=>Array.from({length:Math.ceil(items.length/size)},(_,part)=>items.slice(part*size,(part+1)*size));
async function generate({kind,state,reader,sample=false}){
const order=state.order,total=order.length,cloze=state.cloze||{},records=state.roundRecords||{};
if(!total)throw Error('No words in this round');
const archive=window.DIGRAPH_ARCHIVE||[],currentIds=new Set(DIGRAPH_PAGES.map(p=>p.id)),archiveIds=new Set(archive.map(p=>p.id));
// A saved sentence takes priority. Some older rounds only stored the word IDs.
const archiveContext=order.some(id=>archiveIds.has(id)&&!currentIds.has(id));
const bank=new Map((archiveContext?[...DIGRAPH_PAGES,...archive]:[...archive,...DIGRAPH_PAGES]).map(p=>[p.id,p]));
const questions=order.map((id,n)=>{
 const p=bank.get(id);
 if(!p)throw Error('Unknown word in this round: '+id);
 return{n:n+1,p,sentence:cloze.sentences?.[n]||p.cloze||DIGRAPH_CLOZE[p.word],answer:cloze.answers?.[n]};
});
const questionPages=split(questions,6),wordPages=split(questions,15);
const range=qs=>qs[0].n+'-'+qs[qs.length-1].n;
function worksheetBank(qs,part){
 const ids=qs.map(q=>q.p.id),saved=cloze.banks?.[part],next=order[qs[qs.length-1].n%total];
 if(Array.isArray(saved)&&saved.length===ids.length+1&&new Set(saved).size===saved.length&&ids.every(id=>saved.includes(id))&&saved.every(id=>bank.has(id)))return saved;
 const extra=ids.includes(next)?[...bank.keys()].find(id=>!ids.includes(id)):next;
 return extra?[...ids,extra]:ids;
}
const{PDFDocument,rgb}=PDFLib,doc=await PDFDocument.create();
doc.registerFontkit(fontAdapter());
const regular=await doc.embedFont(bytes(ANDIKA_PDF_FONTS.regular.bytes),{subset:false}),bold=await doc.embedFont(bytes(ANDIKA_PDF_FONTS.bold.bytes),{subset:false}),ink=rgb(.09,.22,.2),muted=rgb(.36,.43,.39),line=rgb(.72,.8,.75),accent=rgb(.1,.4,.34),white=rgb(1,1,1);
let page,pageNo=0;
const clean=s=>String(s??'').replace(/[\u2010-\u2015]/g,'-');
function text(t,x,y,size=12,font=regular,color=ink){page.drawText(clean(t),{x,y,size,font,color})}
function lines(t,width,size=12,font=regular){const words=clean(t).split(/\s+/),out=[];let current='';for(const w of words){const next=current?current+' '+w:w;if(current&&font.widthOfTextAtSize(next,size)>width){out.push(current);current=w}else current=next}if(current)out.push(current);return out}
function wrap(t,x,y,width,size=12,font=regular,color=ink,leading=size*1.35){const ls=lines(t,width,size,font);ls.forEach((l,i)=>text(l,x,y-i*leading,size,font,color));return y-ls.length*leading}
function rule(y){page.drawLine({start:{x:42,y},end:{x:570,y},thickness:.7,color:line})}
function add(title,subtitle){page=doc.addPage([612,792]);pageNo++;page.drawRectangle({x:0,y:720,width:612,height:72,color:rgb(.9,.96,.92)});text(title,42,753,23,bold);text(subtitle,42,730,11,regular,muted);rule(47);text('Digraph Sound Shifter - Round '+state.roundNumber+(sample?' - sample round':''),42,30,9,regular,muted);text(String(pageNo),555,30,9,regular,muted);return page}
function capsule(x,y,width,height,color){const r=height/2;page.drawRectangle({x:x+r,y,width:width-2*r,height,color});page.drawEllipse({x:x+r,y:y+r,xScale:r,yScale:r,color});page.drawEllipse({x:x+width-r,y:y+r,xScale:r,yScale:r,color})}
function paperShifter(p,u,x,y,name){
 const body=x+27,width=91,start=body+12,one=body+44,two=body+77;
 text(u.letters,x+6,y-4,12,bold,accent);
 capsule(body,y-11,width,19,rgb(.33,.51,.46));capsule(body,y-8,width,19,rgb(.76,.88,.83));
 capsule(body+7,y-3,width-14,6,rgb(.2,.39,.34));
 for(const a of [start+15,one+15]){page.drawLine({start:{x:a,y:y+1},end:{x:a+8,y:y+1},thickness:1,color:ink});page.drawLine({start:{x:a+8,y:y+1},end:{x:a+5,y:y+4},thickness:1,color:ink});page.drawLine({start:{x:a+8,y:y+1},end:{x:a+5,y:y-2},thickness:1,color:ink})}
 page.drawEllipse({x:start,y:y-2,xScale:9,yScale:8,color:rgb(.12,.4,.35)});page.drawEllipse({x:start,y:y+2,xScale:9,yScale:8,color:rgb(.29,.71,.62)});page.drawEllipse({x:start-3,y:y+5,xScale:3,yScale:2,color:rgb(.76,.97,.91)});
 const form=doc.getForm();for(const [move,cx,color]of [[1,one,rgb(.96,.79,.32)],[2,two,rgb(.96,.58,.27)]]){
  page.drawEllipse({x:cx,y:y+1,xScale:9,yScale:9,color});text(String(move),cx-3,y+12,9,bold,ink);
  const field=form.createCheckBox(name+'_move'+move);field.addToPage(page,{x:cx-5.5,y:y-4.5,width:11,height:11,borderWidth:.7,borderColor:accent,backgroundColor:white,textColor:accent});field.acroField.dict.set(PDFLib.PDFName.of('TU'),PDFLib.PDFHexString.fromText(p.word+' - '+u.letters+' - right shift '+move));field.uncheck();
 }
}
function shifterBank(ids,part,top=608){const width=(528-18)/4,height=92;ids.forEach((id,n)=>{const p=bank.get(id),col=n%4,row=Math.floor(n/4),x=42+col*(width+6),y=top-row*(height+8);capsule(x,y-height-2,width,20,rgb(.68,.79,.74));page.drawRectangle({x,y:y-height+8,width,height:height-18,color:rgb(.94,.98,.95)});capsule(x,y-height,width,20,rgb(.94,.98,.95));capsule(x,y-20,width,20,rgb(.94,.98,.95));page.drawLine({start:{x:x+7,y:y-height+2},end:{x:x+width-7,y:y-height+2},thickness:.5,color:line});let size=17;while(bold.widthOfTextAtSize(p.word,size)>width-14)size-=.5;text(p.word,x+(width-bold.widthOfTextAtSize(p.word,size))/2,y-20,size,bold);p.sounds.forEach((u,i)=>paperShifter(p,u,x,y-(p.sounds.length>1?45+i*30:60),'shift_page'+(part+1)+'_word'+(n+1)+'_'+u.key));});return top-Math.ceil(ids.length/4)*(height+8)+6}
const score=questions.filter(q=>q.answer===q.p.id).length,answered=questions.filter(q=>q.answer).length;
if(kind==='worksheet')questionPages.forEach((qs,part)=>{
 add('Word Shifter Cloze','Student assessment - Page '+(part+1)+' of '+questionPages.length+' - '+qs.length+' marks');
 text('Name: ____________________   Date: ______________',42,691,15,bold);
 text('Move right twice. Say the sound. Tick 1 and 2.',42,666,13);
 text('Then read each sentence. Write a word in the gap.',42,647,13);
 text('Use each word once. One word is extra.',42,628,11);
 let y=shifterBank(worksheetBank(qs,part),part)-20;
 const rowHeight=qs.length<=3?94:52;
 for(const q of qs){
  text(q.n+'.',42,y,17,bold);wrap(q.sentence.replace('{word}','___________'),72,y,465,18);
  text('/1',548,y-22,10,regular,muted);rule(y-(rowHeight-18));y-=rowHeight;
 }
 text('Page score: ______ / '+qs.length,42,76,14,bold);
 text('Support:  Independent / With help',300,76,11,regular,muted);
});
if(kind==='key')wordPages.forEach((qs,part)=>{
 add('Teacher answer key',total+'-word cloze - Page '+(part+1)+' of '+wordPages.length);
 text('Award 1 mark for each correct word. Total: '+total+' marks.',42,691,13,bold);
 text('Model the sound; trace right twice and tick both shifter boxes.',42,670,11);
 text('Accept a suitable alternative if its grammar and meaning are correct.',42,651,10);
 let y=620;
 for(const q of qs){
  text(String(q.n),42,y,12,bold);text(q.p.word,72,y,14,bold,accent);
  wrap(q.sentence.replace('{word}',q.p.word),190,y,365,10,regular,ink,12);rule(y-20);y-=36;
 }
});
if(kind==='report'){
 add('Student cloze report','Detailed responses, marks and sound-listening evidence');
 text('Picture ID: '+reader,42,688,17,bold);text('Round: '+state.roundNumber,42,660,14);
 text('Automatic score: '+score+' / '+total,42,622,25,bold,accent);
 text('Answered: '+answered+' / '+total,42,592,15);text('Teacher final: ______ / '+total,300,592,13,bold);
 text('Cloze pages locked: '+questionPages.filter((_,n)=>cloze.locks?.[n]).length+' / '+questionPages.length,42,567,15);
 text('Word questions locked: '+order.filter(id=>records[id]?.locked).length+' / '+total,42,542,15);
 text('Report generated: '+new Date().toLocaleString('en-CA'),42,512,11);
 wrap('Marking: 1 point for the expected word; 0 for an incorrect or blank response. Listening completion is shown separately. The teacher may accept another suitable word.',42,475,528,13);
 text('Teacher notes / next steps',42,407,16,bold);for(let y=373;y>218;y-=31)rule(y);
 text('Words in this round',42,185,14,bold);wrap(questions.map(q=>q.p.word).join(', '),42,158,528,12);
 for(const qs of questionPages){
  const part=Math.floor((qs[0].n-1)/6)+1;
  const teacherFilled=cloze.teacherOverrides?.some(entry=>entry.page===part);
  add('Cloze responses and marks','Questions '+range(qs)+(teacherFilled?' - teacher filled':' - original text preserved'));
  let y=688;
  for(const q of qs){
   text(q.n+'.',42,y,14,bold);wrap(q.sentence.replace('{word}','___________'),70,y,495,14);
   const response=bank.get(q.answer)?.word||q.answer||'[blank]',correct=q.answer===q.p.id,detailY=y-34;
   text('Response: '+response,70,detailY,13,bold);text('Expected: '+q.p.word,286,detailY,13);
   text(correct?'1 / 1':'0 / 1',514,detailY,13,bold,correct?accent:ink);rule(y-56);y-=88;
  }
 }
 for(const qs of wordPages){
  add('Sound and saving evidence','Word questions '+range(qs));
  text('Each sound shifter requires two completed right shifts.',42,690,12);
  let y=652;
  for(const q of qs){
   const r=records[q.p.id]||{};
   text(q.n+'. '+q.p.word,42,y,13,bold);
   const counts=q.p.sounds.map(u=>u.letters+': '+(r.unitListens?.[u.key]||0)+' full sounds').join(' | ');
   text(counts,196,y,11);text(r.locked?'Locked':'Incomplete',489,y,10,bold);
   if(r.savedAt)text('Saved: '+r.savedAt+(r.teacherOverride?' - teacher override':'') ,196,y-14,8,regular,muted);
   rule(y-24);y-=37;
  }
 }
}
doc.setTitle('Digraph Sound Shifter - '+kind+' - Round '+state.roundNumber);
doc.setSubject('A '+total+'-item cloze assessment using the words learned in this round');
doc.setCreator('Digraph Sound Shifter');return doc.save()}
async function download(options){const result=await generate(options),blob=new Blob([result],{type:'application/pdf'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Digraph-Cloze-'+options.kind+'-round-'+options.state.roundNumber+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)}
window.DigraphPDF={generate,download};
})();
