/* Persistent narration player. Completion evidence comes from actual media/utterance events. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.ReaderAudio=api;})(typeof globalThis!=='undefined'?globalThis:this,function(root){
'use strict';
function createPlayer(config={}){
 const env=config.environment||root;let element=config.element||null,active=null,generation=0;
 const id=()=>env.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
 const scopeKey=s=>typeof s==='string'?s:JSON.stringify(s);
 const safe=(fn,arg)=>{try{fn?.(arg);}catch(error){config.onCallbackError?.(error);}};
 function ensureElement(){
  if(!element){if(typeof config.createElement==='function')element=config.createElement();else if(env.document){element=env.document.createElement('audio');element.hidden=true;element.preload='auto';element.setAttribute('playsinline','');element.setAttribute('data-reader-player','persistent');}else return null;}
  // It is a direct body child, outside the app's replaceable render tree.
  if(env.document&&element.nodeType&&element.parentNode!==env.document.body&&env.document.body)env.document.body.appendChild(element);
  return element;
 }
 function state(name,detail={}){if(active)safe(active.onState,{state:name,scope:active.scope,...detail});}
 function clearSpeechStartTimer(a){if(a.speechStartTimer!==undefined){const owner=typeof env.clearTimeout==='function'?env:root;owner.clearTimeout?.(a.speechStartTimer);a.speechStartTimer=undefined;}}
 function cleanup(a){for(const[name,handler]of a.listeners||[])element?.removeEventListener(name,handler);a.listeners=[];clearSpeechStartTimer(a);}
 function stop(reason='stopped'){
  const old=active;generation++;active=null;if(old){cleanup(old);old.cancelled=true;old.resolve?.({ok:false,reason,scope:old.scope});}
  if(element){try{element.pause();}catch{}try{if(element.currentTime)element.currentTime=0;}catch{}}
  if(old?.speech)try{env.speechSynthesis?.cancel();}catch{}
  if(old)safe(old.onState,{state:reason,scope:old.scope});
 }
 function playedWhole(el){
  const d=Number(el.duration);if(!(Number.isFinite(d)&&d>0))return false;
  const ranges=el.played;if(!ranges?.length)return false;let covered=0;const gap=Math.min(.12,d*.05),tail=Math.min(.08,d*.03);
  try{for(let i=0;i<ranges.length;i++){const start=Number(ranges.start(i)),end=Number(ranges.end(i));if(start>covered+gap)return false;covered=Math.max(covered,end);}return covered>=d-tail&&Number(el.currentTime)>=d-tail;}catch{return false;}
 }
 function finish(a,kind){
  if(active!==a||a.cancelled||a.finished)return;
  a.finished=true;cleanup(a);const eventId=id(),result={ok:true,eventId,scope:a.scope,source:kind};
  // Clear active before callbacks; a callback may start the next recording.
  active=null;a.resolve(result);safe(a.onState,{state:'completed',...result});safe(a.onComplete,result);
 }
 function fail(a,error){
  if(active!==a||a.cancelled||a.finished)return;
  cleanup(a);active=null;const result={ok:false,reason:'playback-error',error:String(error?.message||error||'Recording could not play'),scope:a.scope};a.resolve(result);safe(a.onState,{state:'error',...result});safe(a.onError,result);
 }
 function speech(a,error){
  if(active!==a||a.cancelled)return;
  cleanup(a);try{element?.pause();}catch{}
  if(!a.text||!env.speechSynthesis||typeof env.SpeechSynthesisUtterance!=='function'){fail(a,error);return;}
  const utterance=new env.SpeechSynthesisUtterance(a.text);a.speech=utterance;a.speechStarted=false;state(a.textSpeech?'optional-speech':'speech-fallback');
  utterance.onstart=()=>{if(active===a){clearSpeechStartTimer(a);a.speechStarted=true;state('playing',{source:'speech'});}};
  utterance.onend=()=>{if(active===a&&a.speechStarted&&!a.cancelled)finish(a,'speech');else if(active===a)fail(a,'Speech ended without starting');};
  utterance.onerror=e=>{if(active===a)fail(a,e.error||'Speech failed');};
  // Some browsers accept speak() without firing any speech lifecycle event.
  // Required recording fallbacks need the same retryable timeout as optional speech.
  const owner=typeof env.setTimeout==='function'?env:root;a.speechStartTimer=owner.setTimeout?.(()=>{if(active===a&&!a.speechStarted){try{env.speechSynthesis.cancel();}catch{}fail(a,'Spoken audio did not start. Please try the headphone button again.');}},5000);
  try{env.speechSynthesis.speak(utterance);}catch(e){fail(a,e);}
 }
 function play({src,text='',scope,onComplete,onError,onState,allowSpeechFallback=true,textSpeech=null}={}){
  if(scope===undefined||scope===null)throw Error('ReaderAudio.play requires an activity/item scope');
  const key=scopeKey(scope);
  if(active&&active.key===key&&active.src===src&&active.text===text&&active.textSpeech===textSpeech)return active.handle;
  stop('interrupted');const el=ensureElement(),a={key,scope,src,text,textSpeech,onComplete,onError,onState,listeners:[],started:false,sought:false,cancelled:false,finished:false,generation:++generation};
  active=a;
  const completion=new Promise(resolve=>a.resolve=resolve);
  const handle=a.handle={scope,completion,stop:()=>{if(active===a)stop();}};state('loading');
  const optional=(textSpeech==='prompt'&&typeof scope==='string'&&scope.endsWith(':prompt'))||(textSpeech==='directions'&&typeof scope==='string'&&scope.startsWith('directions:'))||(textSpeech==='fill'&&typeof scope==='string'&&scope.startsWith('fill-support:')&&scope.endsWith(':support'))||(textSpeech==='glossary'&&typeof scope==='string'&&scope.startsWith('glossary:'));
  if(!src){
   // Deliberate text-only narration is restricted to optional, separately scoped
   // teacher directions/question prompts and student blank-only cloze support.
   // Required listening still needs a src.
   if(optional)speech(a,'Optional spoken support is unavailable');
   else fail(a,'A bundled recording is required. Text-only speech is limited to optional teacher narration and blank-only sentence support.');
   return handle;
  }
  if(!el){fail(a,'Audio playback is unavailable');return handle;}
  const current=()=>active===a&&!a.cancelled&&a.generation===generation;
  const listen=(name,fn)=>{const h=e=>{if(current())fn(e);};el.addEventListener(name,h);a.listeners.push([name,h]);};
  // Real browser media events have isTrusted=true. Dispatching an ended event cannot award credit.
  listen('playing',e=>{if(e.isTrusted===true){a.started=true;state('playing',{source:'recording'});}});
  listen('seeking',e=>{if(e.isTrusted===true){a.sought=true;state('seeking',{creditDisabled:true});}});
  listen('pause',()=>{if(!a.finished&&!el.ended)state('paused');});
  listen('timeupdate',e=>{if(e.isTrusted===true&&a.started&&!a.sought&&el.ended&&playedWhole(el))finish(a,'recording');});
  listen('ended',e=>{
   // A prior clip can leave a queued native ended event during an immediate
   // replay or a two-part question. It is not evidence about the new clip.
   if(e.isTrusted!==true||!a.started||el.ended!==true)return;
   if(!a.sought&&playedWhole(el))finish(a,'recording');
   else fail(a,a.sought?'Playback was moved. Replay the full recording to receive credit.':'The full recording was not heard. Please replay it.');
  });
  listen('error',()=>{if(allowSpeechFallback)speech(a,el.error||'Recording failed');else fail(a,el.error||'Recording failed');});
  const startRecording=resolved=>{if(!current())return;try{
   el.src=resolved;el.load?.();const started=el.play();
   if(started&&typeof started.catch==='function')started.catch(e=>{
    if(!current())return;
    // A permission/autoplay rejection needs a new user tap. It is not a missing-file fallback.
    if(e?.name==='NotAllowedError'||e?.name==='AbortError')fail(a,e);
    else if(allowSpeechFallback)speech(a,e);else fail(a,e);
   });
  }catch(e){if(current()){if(allowSpeechFallback)speech(a,e);else fail(a,e);}}};
  if(src&&typeof src==='object'&&src.bank){
   if(!optional){fail(a,'Packed audio is limited to optional spoken support.');return handle;}
   if(typeof env.ReadingPromptAudio?.resolve!=='function'){if(allowSpeechFallback)speech(a,'Question audio could not load.');else fail(a,'Question audio could not load.');return handle;}
   Promise.resolve().then(()=>env.ReadingPromptAudio.resolve(src)).then(startRecording).catch(e=>{if(current()){if(allowSpeechFallback)speech(a,e);else fail(a,e);}});
  }else startRecording(src);
  return handle;
 }
 return{play,stop,get activeScope(){return active?.scope??null;},get element(){return ensureElement();},get playing(){return !!active;},createPlayer,version:'1.1.0-optional-teacher-speech'};
}
return createPlayer();
});

