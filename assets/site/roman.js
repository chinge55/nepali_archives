/* Roman Nepali display. The archive's text is never edited: each text node keeps
   its Devanagari source, and the RN button switches what the page shows. */
(function(global){
 'use strict';
 // ---- Spelling -----------------------------------------------------------
 var VOWELS={'अ':'a','आ':'a','इ':'i','ई':'i','उ':'u','ऊ':'u','ऋ':'ri','ॠ':'ri','ए':'e','ऐ':'ai','ओ':'o','औ':'au','ऑ':'o','ऍ':'e','ॲ':'a'};
 var SIGNS={'ा':'a','ि':'i','ी':'i','ु':'u','ू':'u','ृ':'ri','ॄ':'ri','े':'e','ै':'ai','ो':'o','ौ':'au','ॉ':'o','ॅ':'e','ॊ':'o','ॆ':'e'};
 var CONSONANTS={'क':'k','ख':'kh','ग':'g','घ':'gh','ङ':'ng','च':'ch','छ':'chh','ज':'j','झ':'jh','ञ':'n','ट':'t','ठ':'th','ड':'d','ढ':'dh','ण':'n',
  'त':'t','थ':'th','द':'d','ध':'dh','न':'n','प':'p','फ':'ph','ब':'b','भ':'bh','म':'m','य':'y','र':'r','ल':'l','व':'b','श':'sh','ष':'sh','स':'s','ह':'h','ळ':'l'};
 // Spellings the rules cannot know: unstressed endings, names and settled usage.
 var WORDS={};
 ('र ra|न na|म ma|त ta|छ chha|व wa|वा wa|तर tara|पर para|अब aba|जब jaba|तब taba|तल tala|किन kina|भन bhana|गर gara|हेर hera|सुन suna|बस basa|चल chala|लेख lekha|पढ padha|राख rakha|देख dekha|'+
  'अझ ajha|आज aaja|भित्र bhitra|बाहिर bahira|तिर tira|सित sita|सँग sanga|सङ्ग sanga|संग sanga|सुख sukha|शुभ shubha|मत mat|नव naba|कत kata|कता kata|हरेक harek|'+
  'यहाँ yaha|कहाँ kaha|जहाँ jaha|त्यहाँ tyaha|हुँ hu|तपाईं tapai|तपाईँ tapai|ॐ Om|ओम् Om|दुःख dukha|दु:ख dukha|अतः ata|'+
  'लिन lina|दिन din|जान jana|खान khana|हुन huna|रुन runa|आउन auna|गराउन garauna|बनाउन banauna|चैन chain|बेचैन bechain|सघन saghan|'+
  'देव Dev|देवी Devi|देवता devata|शिव Shiva|विष्णु Vishnu|राम Ram|सीता Sita|कृष्ण Krishna|राधा Radha|लक्ष्मी Laxmi|सरस्वती Saraswati|गणेश Ganesh|गङ्गा Ganga|गंगा Ganga|'+
  'नेपाल Nepal|नेपाली Nepali|नेपालभर Nepalbhar|काठमाडौँ Kathmandu|काठमाडौं Kathmandu|काठमाण्डौ Kathmandu|हिमाल himal|भारत Bharat|भारतीय Bharatiya|अङ्ग्रेजी Angreji|अंग्रेजी Angreji|संस्कृत Sanskrit|हिन्दी Hindi|रोमन Roman|'+
  'देवकोटा Devkota|लक्ष्मीप्रसाद Laxmi Prasad|भानुभक्त Bhanubhakta|आचार्य Acharya|लेखनाथ Lekhnath|पौड्याल Paudyal|भीमनिधि Bhimnidhi|तिवारी Tiwari|मोतीराम Motiram|भट्ट Bhatta|गोपालप्रसाद Gopal Prasad|रिमाल Rimal|'+
  'हृदयचन्द्रसिंह Hridaya Chandra Singh|प्रधान Pradhan|बाबुराम Baburam|गुरुप्रसाद Guru Prasad|मैनाली Mainali|जगन्नाथ Jagannath|उपाध्याय Upadhyaya|गुरागाञीं Guragain|गुरागाईं Guragain|शिलज Shilaj|बराल Baral|'+
  'मुना Muna|मदन Madan|मुनामदन Munamadan|शाकुन्तल Shakuntal|सुलोचना Sulochana|'+
  'नयाँ naya|तहाँ taha|सधैँ sadhai|सधैं sadhai|साउन saun|असोज asoj|शाह Shah|विसं BS|स्वयं swayam|एवं ewam|सं sam|अमृत amrit|टाइप type|मिनेट minute|डोमेन domain|डाक्टर doctor|अफलाइन offline|सेटिङ setting|निशुल्क nishulka|अनलाइन online|डाउनलोड download|ब्राउजर browser|इन्टरनेट internet|पृथ्वीनारायण Prithvi Narayan|पृथ्वी prithvi|गोरखा Gorkha|गोरखाली Gorkhali|ललितपुर Lalitpur|भक्तपुर Bhaktapur|कान्तिपुर Kantipur|वाग्मती Bagmati|मध्यम madhyam|'+
  'जीवन jiwan|परमेश्वर parameshwar|परमात्मा paramatma|सिंह singh|पुस्तक pustak|ब्राह्मण brahman|ब्राह्मणी brahmani|विकल्प bikalpa|जनवरी January|फेब्रुअरी February|मार्च March|अप्रिल April|मे May|जुन jun|जुलाई July|अगस्ट August|सेप्टेम्बर September|अक्टोबर October|नोभेम्बर November|डिसेम्बर December'
 ).split('|').forEach(function(pair){var at=pair.indexOf(' ');WORDS[pair.slice(0,at)]=pair.slice(at+1);});
 // Case endings and particles are read after the word they join: मन+मा, उस+को.
 var ENDINGS=['हरूसँग','द्वारा','भन्दा','सम्म','देखि','पछि','अघि','तर्फ','पुर','हरू','हरु','बाट','लाई','सँग','सित','तिर','पनि','भर','को','का','की','ले','मा','कै','मै','नै','लै'];
 var PIECE=/([क-हळ]़?)|([ा-ौॄॅॆॉॊ])|(्)|([अ-औॠऍॲऑ])|([ँंः])/g;

 function syllables(word){
  var list=[],joined=false,m;
  PIECE.lastIndex=0;
  while((m=PIECE.exec(word))){
   var last=list[list.length-1];
   if(m[1]){
    var base=m[1].charAt(0);
    if(joined&&last)last.c.push(base);
    else list.push({c:[base],v:null,dead:false,n:''});
    joined=false;
   }else if(m[2]){ if(last){last.v=SIGNS[m[2]];last.sign=m[2];} }
   else if(m[3]){ joined=true; }
   else if(m[4]){ list.push({c:[],v:VOWELS[m[4]],sign:m[4],dead:false,n:''});joined=false; }
   else if(last){ last.n=m[5]; }
   if(m[3]&&last&&PIECE.lastIndex>=word.length)last.dead=true;
  }
  return list;
 }
 function onset(letters,before,vowel,initial,guarded){
  var out='',i,c,next,r;
  for(i=0;i<letters.length;i++){
   c=letters[i];next=letters[i+1];
   if(c==='ज'&&next==='ञ'){out+='gy';i++;continue;}
   if(c==='ङ'&&/[कखगघ]/.test(next||'')){out+='n';continue;}
   if((c==='च'&&(next==='च'||next==='छ'))){out+='c';continue;}
   r=CONSONANTS[c];
   if(c==='व'){
    if(i>0)r=letters[i-1]==='र'||letters[i-1]==='म'||letters[i-1]==='व'||letters[i-1]==='ल'||letters[i-1]==='ब'?'b':'w';
    else if(!initial&&before&&!next&&(vowel==='a'||vowel===null)&&!guarded)r='w';
   }
   out+=r;
  }
  return out;
 }
 function keepsFinal(list,word){
  var last=list[list.length-1],n=list.length;
  if(last.c.length>1||n===1)return true;              // वसन्त, र
  if(/[यहछ]$/.test(word))return true;                  // समय, स्नेह, आउँछ
  if(n===2&&/ृ.$/.test(word))return true;                  // मृग
  if(n>2&&/[एे]र$/.test(word))return true;             // गरेर, भएर
  if(n>1&&/([एे]|[ऐै]|इ|उ)न$/.test(word)&&(n>2||/^(छै|हुन्नँ)/.test(word)))return true; // गरेन, छैन, आउन
  return false;
 }
 function spell(word,joins){
  var list=syllables(word),n=list.length,out='',i,s,next;
  if(!n)return '';
  // राज+कुमार, राज+नीति
  if(n>3&&/^राज[कदधनपभम]/.test(word))return 'raj'+spell(word.slice(3));
  var keepLast=list[n-1].v===null&&!list[n-1].dead&&!list[n-1].n&&keepsFinal(list,word);
  var single=n===2&&list[1].v===null&&!list[1].dead&&list[1].c.length===1&&!keepLast||n===1&&list[0].dead;
  for(i=0;i<n;i++){
   s=list[i];next=list[i+1];
   var before=i>0&&(list[i-1].v!==null||!list[i-1].mute);
   var long=(s.sign==='ा'||s.sign==='आ')&&(i===0&&(single||s.sign==='आ'&&n>1||s.n==='ँ'&&next));
   var final=i===n-1&&s.v===null&&!s.dead&&!s.n;
   var body=onset(s.c,before,final&&!keepLast?undefined:s.v,i===0,i===1&&list[0].c[0]==='व'||i>0&&list[i-1].n==='ं');
   // गौरव, भाव: a closing व is heard as v.
   if(final&&!keepLast&&s.c.length===1&&s.c[0]==='व')body='v';
   var vowel=s.v!==null?(long?'aa':s.v):'a';
   if(s.dead)vowel='';
   else if(final&&!keepLast){vowel='';s.mute=true;}
   // सर-कार, दर-बार: a second र or ल closes the first half of a longer word.
   else if(s.v===null&&!s.n&&i===1&&n>=4&&list[0].v===null&&list[0].c.length===1&&!list[0].n&&s.c.length===1&&/[रल]/.test(s.c[0])&&next.c.length===1&&!/[यवहरण]/.test(next.c[0])){vowel='';s.mute=true;}
   out+=body+vowel;
   if(s.n==='ं'||s.n==='ँ'&&next){
    var after=next&&next.c[0];
    if(!(s.n==='ँ'&&/[नमञणङ]/.test(after||'')))out+=/[पफबभमव]/.test(after||'')?'m':'n';
   }else if(s.n==='ँ')out+='n';
   else if(s.n==='ः'&&!next)out+='h';
  }
  return out.replace(/cchh/g,'chchh').replace(/cch(?!h)/g,'chch');
 }
 var cache=new Map();
 function romanWord(source){
  if(cache.has(source))return cache.get(source);
  var word=source.normalize('NFC').replace(/[\u200c\u200dऽ:]/g,''),out=WORDS[word],tail='',stem=word,again=true;
  while(out===undefined&&again){
   again=false;
   for(var i=0;i<ENDINGS.length;i++){
    var end=ENDINGS[i];
    // A one-letter stem is usually a whole word: काका, बाले, नै.
    if(stem.length-end.length>=2&&stem.slice(-end.length)===end&&!/्$/.test(stem.slice(0,-end.length))){
     var rest=stem.slice(0,-end.length);
     if(syllables(rest).length<2&&WORDS[rest]===undefined&&!/^(यस|उस)$/.test(rest))continue;
     tail=(end==='तिर'?'tira':end==='सित'?'sita':end==='सँग'?'sanga':end==='हरूसँग'?'harusanga':end==='सम्म'?'samma':spell(end))+tail;
     stem=rest;again=true;out=WORDS[stem];break;
    }
   }
  }
  out=(out===undefined?spell(stem):out)+tail;
  cache.set(source,out);
  return out;
 }
 var DIGITS='०१२३४५६७८९';
 var TOKEN=/(?:नि|दु|अन्त|पुन):(?=[क-ह])[\u0900-\u0963:]+|[\u0900-\u0963\u0971-\u097f\u200c\u200d]+|[०-९]+|[।॥]+|॰/g;
 /** Convert text; returns the result and the pieces that map it back. */
 function convert(text,capital){
  var out='',pieces=[],at=0,m;
  function plain(piece){
   out+=piece;
   if(/[.?!]["'”’)\]]*\s+$/.test(piece))capital=true;
   else if(/[A-Za-z0-9]/.test(piece))capital=false;
  }
  TOKEN.lastIndex=0;
  while((m=TOKEN.exec(text))){
   if(m.index>at){pieces.push([at,out.length]);plain(text.slice(at,m.index));}
   var t=m[0],r;
   pieces.push([m.index,out.length]);
   if(DIGITS.indexOf(t.charAt(0))>=0){r=t.replace(/[०-९]/g,function(d){return DIGITS.indexOf(d);});capital=false;}
   else if(/^[।॥]/.test(t)){
    // Beside ऽ or alone in a pattern this mark is a light syllable, not a full stop.
    if(/ऽ/.test(text)&&!/[क-ह]/.test(text))r=t;
    else{r='.';if(/\s$/.test(out)&&/[^\s.]\s+$/.test(out))out=out.replace(/\s+$/,'');capital=true;}
   }
   else if(t==='॰')r='.';
   else if(/^[ऽ\u200c\u200d]+$/.test(t))r=t;
   else{r=romanWord(t);if(capital&&r){r=r.charAt(0).toUpperCase()+r.slice(1);}if(r)capital=false;}
   out+=r;at=m.index+t.length;
  }
  if(at<text.length){pieces.push([at,out.length]);plain(text.slice(at));}
  pieces.push([text.length,out.length]);
  return {text:out,pieces:pieces,capital:capital};
 }
 var api={word:romanWord,text:function(text){return convert(text,true).text;}};
 global.NepaliRoman=api;
 if(typeof document==='undefined')return;
 // ---- Page --------------------------------------------------------------
 var KEY='script',root=document.documentElement,on=false,observer;
 var texts=new WeakMap(),attributes=new WeakMap(),ATTRS=['placeholder','title','aria-label'];
 // Editors and metre patterns work on Devanagari itself.
 var KEEP='script,style,noscript,textarea,svg,canvas,[contenteditable],[data-keep-script],#type-tool,.thelp,.page-type .lead,#chhanda-tool,.metre-pattern,.metre-reading,.metre-legend';
 var DEVANAGARI=/[\u0900-\u097f]/,RUN={B:1,I:1,EM:1,STRONG:1,SUP:1,SUB:1,MARK:1,SMALL:1,U:1};
 var INLINE={A:1,SPAN:1,B:1,I:1,EM:1,STRONG:1,SUP:1,SUB:1,MARK:1,SMALL:1,U:1,KBD:1,Q:1,TIME:1};

 // A capital opens a heading, line, label or sentence, not a word inside one.
 function opens(node){
  for(var el=node;el&&el!==document.body;el=el.parentNode){
   var prev=el.previousSibling;
   while(prev&&(prev.nodeType===8||!prev.textContent.trim()&&prev.nodeName!=='BR'))prev=prev.previousSibling;
   if(prev){
    var inline=prev.nodeType===3||RUN[prev.nodeName]||el===node&&INLINE[prev.nodeName]&&!prev.classList.contains('ln');
    return !inline||/[.?!।॥]["'”’\s]*$/.test(prev.textContent);
   }
   if(el!==node&&(!INLINE[el.nodeName]||el.className))return true;
  }
  return true;
 }
 function showText(node){
  var known=texts.get(node);
  if(!on){if(known){texts.delete(node);if(node.data===known.out)node.data=known.source;}return;}
  if(known&&known.out===node.data||!DEVANAGARI.test(node.data))return;
  known={source:node.data,capital:opens(node)};
  known.out=convert(known.source,known.capital).text;
  texts.set(node,known);
  if(known.out!==node.data)node.data=known.out;
 }
 function showAttributes(el){
  var known=attributes.get(el);
  for(var i=0;i<ATTRS.length;i++){
   var name=ATTRS[i],value=el.getAttribute(name);
   if(!on){if(known&&known[name]&&known[name].out===value)el.setAttribute(name,known[name].source);}
   else if(value&&DEVANAGARI.test(value)){
    if(!known)attributes.set(el,known={});
    known[name]={source:value,out:api.text(value)};
    if(known[name].out!==value)el.setAttribute(name,known[name].out);
   }
  }
  if(!on)attributes.delete(el);
 }
 function show(from){
  if(from.nodeType===3){if(from.parentNode&&!from.parentNode.closest(KEEP))showText(from);return;}
  if(from.nodeType!==1||from.parentNode&&from.parentNode.closest&&from.parentNode.closest(KEEP))return;
  var walker=document.createTreeWalker(from,5,{acceptNode:function(node){
   return node.nodeType===1&&node.matches(KEEP)?2:1;
  }});
  if(from.matches(KEEP))return;
  var batch=[],node=walker.currentNode;
  while(node){batch.push(node);node=walker.nextNode();}
  batch.forEach(function(item){item.nodeType===3?showText(item):showAttributes(item);});
 }
 function observe(){
  if(!observer)observer=new MutationObserver(function(changes){
   changes.forEach(function(change){
    if(change.type==='childList')change.addedNodes.forEach(show);
    else if(change.type==='characterData')show(change.target);
    else if(!change.target.closest(KEEP))showAttributes(change.target);
   });
   observer.takeRecords(); // Our own replacements.
  });
  observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:ATTRS});
 }
 /** The Devanagari source of an element or a selected range. */
 api.source=function(target){
  var range=target.startContainer?target:null,top=range?range.commonAncestorContainer:target;
  if(!on)return range?range.toString():top.textContent;
  var walker=document.createTreeWalker(top,4),node=top.nodeType===3?top:walker.nextNode(),out='';
  for(;node;node=walker.nextNode()){
   if(range&&!range.intersectsNode(node))continue;
   var start=range&&node===range.startContainer?range.startOffset:0;
   var end=range&&node===range.endContainer?range.endOffset:node.data.length;
   var known=texts.get(node);
   if(start>=end)continue;
   if(!known){out+=node.data.slice(start,end);continue;}
   if(start===0&&end===node.data.length){out+=known.source;continue;}
   // A partly selected word counts as the whole word.
   var from=0,to=known.source.length;
   convert(known.source,known.capital).pieces.forEach(function(piece){
    if(piece[1]<=start)from=piece[0];
    if(piece[1]>=end&&to===known.source.length)to=piece[0];
   });
   out+=known.source.slice(from,to);
  }
  return out;
 };

 var button=document.getElementById('script');
 function set(next){
  on=next;
  if(observer)observer.disconnect();
  if(on)root.setAttribute('data-script','roman');else root.removeAttribute('data-script');
  root.lang=on?'ne-Latn':'ne';
  show(document.body);
  if(on)observe();
  if(button){
   button.textContent=on?'ने':'RN';
   button.lang=on?'ne':'en';
   button.setAttribute('aria-label',on?'नेपालीमा हेर्नुहोस्':'Roman Nepali ma hernuhos');
   button.title=on?'नेपाली':'Roman Nepali';
  }
  root.removeAttribute('data-script-pending');
 }
 // Keep the line being read in place: Roman and Devanagari wrap differently.
 function change(next,mark){
  var top=mark&&mark.getBoundingClientRect().top;
  set(next);
  if(mark)scrollBy({top:mark.getBoundingClientRect().top-top,behavior:'instant'});
  dispatchEvent(new Event('resize')); // Progress bar and passage buttons re-measure.
 }
 function toggle(next){
  if(next===on)return;
  // Found before the transition starts: during it, the page cannot be hit-tested.
  var mark=scrollY>0&&document.elementFromPoint(innerWidth/2,innerHeight/3);
  if(mark&&!mark.closest('main'))mark=null;
  if(document.startViewTransition&&!matchMedia('(prefers-reduced-motion:reduce)').matches)
   document.startViewTransition(function(){change(next,mark);});
  else change(next,mark);
 }
 function saved(){try{return localStorage.getItem(KEY)==='roman';}catch(e){return false;}}
 api.start=function(){if(saved()&&!on)set(true);else root.removeAttribute('data-script-pending');};
 if(button)button.addEventListener('click',function(){
  var next=!on;
  try{next?localStorage.setItem(KEY,'roman'):localStorage.removeItem(KEY);}catch(e){}
  toggle(next);
 });
 addEventListener('storage',function(event){if(event.key===KEY||event.key===null)toggle(saved());});
 // A search match is marked in the Devanagari text first; ui.js then starts this.
 if(location.search.indexOf('pagefind-highlight=')<0)api.start();
})(typeof window==='undefined'?globalThis:window);
