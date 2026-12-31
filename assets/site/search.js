(function(){
 var q=document.getElementById('q'),R=document.getElementById('results'),
     H=document.getElementById('hint'),FT=document.getElementById('ft'),
     BASE=(R&&R.getAttribute('data-base'))||(FT&&FT.getAttribute('data-base'))||'';
 // Scoped mode (author/collection/genre pages): tier-1 filters the on-page works
 // list, tier-2 passes a Pagefind filter. Home (no scope attrs) keeps the global behavior.
 var SCOPE=null;
 if(FT){var sa=FT.getAttribute('data-scope-author'),sc=FT.getAttribute('data-scope-collection'),
   sg=FT.getAttribute('data-scope-genre'),sm=FT.getAttribute('data-scope-metre');
   if(sa||sc||sg||sm){SCOPE={};if(sa)SCOPE.author=sa;if(sc)SCOPE.collection=sc;if(sg)SCOPE.genre=sg;if(sm)SCOPE.metre=sm;}}
 var idx=null,indexPromise=null,notes={};
 function norm(s){return (s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();}
 function isDev(s){return /[\u0900-\u097f]/.test(s);}

 // Levenshtein distance, bounded: returns >max as soon as the best path exceeds max.
 function lev(a,b,max){
   var la=a.length,lb=b.length;
   if(Math.abs(la-lb)>max) return max+1;
   var prev=[],cur=[],i,j;
   for(j=0;j<=lb;j++) prev[j]=j;
   for(i=1;i<=la;i++){
     cur[0]=i; var rb=i;
     for(j=1;j<=lb;j++){
       var c=a.charCodeAt(i-1)===b.charCodeAt(j-1)?0:1;
       var v=prev[j-1]+c; var d=prev[j]+1; if(d<v)v=d; d=cur[j-1]+1; if(d<v)v=d;
       cur[j]=v; if(v<rb)rb=v;
     }
     if(rb>max) return max+1;
     var t=prev;prev=cur;cur=t;
   }
   return prev[lb];
 }
 function tol(n){return n<=5?1:(n<=9?2:3);}
 // fuzzy similarity of ONE query token to ONE field token (0 = no match)
 function tokenSim(a,b){
   if(a===b) return 64;
   if(b.lastIndexOf(a,0)===0) return 60;         // query token is a prefix (sund->sundari)
   if(b.indexOf(a)>=0) return 54;                // substring
   if(a.length<3) return 0;                      // no fuzzy on 1-2 char tokens
   var t=tol(a.length),d=lev(a,b,t);
   if(d<=t) return 56-d*14;                      // whole-token typo (pagl~pagal)
   if(b.length>a.length){                        // typo of just the word's start (ranks lower)
     d=lev(a,b.slice(0,a.length),t);
     if(d<=t) return 48-d*14;
   }
   return 0;
 }
 // every query token must match some field token within tolerance
 function tokScore(q,f){
   var qt=q.split(' ').filter(Boolean),ft=f.split(' ').filter(Boolean),a,b,tot=0;
   if(!qt.length||!ft.length) return 0;
   for(a=0;a<qt.length;a++){ var best=0;
     for(b=0;b<ft.length;b++){var s=tokenSim(qt[a],ft[b]); if(s>best)best=s;}
     if(!best) return 0; tot+=best; }
   return tot/qt.length;                          // 0..64; always below a real substring (72+)
 }
 function scoreField(q,f){
   if(!q||!f) return 0;
   if(f===q) return 100;                          // exact
   if(f.lastIndexOf(q,0)===0) return 92;          // whole-query prefix
   if((' '+f).indexOf(' '+q)>=0) return 86;       // query starts a word
   if(f.indexOf(q)>=0) return 72;                 // substring anywhere
   if(q.length<3 && q.indexOf(' ')<0) return 0;   // tiny single token: substring only
   return tokScore(q,f);                          // typo-tolerant fallback
 }
 function score(w,qn,qraw){
   var s=scoreField(qraw,w.t||'');               // Devanagari (raw)
   var a=scoreField(qn,w._r); if(a>s)s=a;
   a=scoreField(qn,w._s); if(a>s)s=a;
   a=scoreField(qn,w._c)-8; if(a>s)s=a;           // collection ranks a touch lower
   a=scoreField(qn,w._a)-6; if(a>s)s=a;           // author name
   a=scoreField(qn,w._ch)-10; if(a>s)s=a;          // reviewed metre names
   a=scoreField(qraw,w.ch||'')-10; if(a>s)s=a;
   return s;
 }
 function load(cb){
   if(idx){cb();return Promise.resolve();}
   if(!indexPromise) indexPromise=fetch(BASE+'search-index.json').then(function(r){
     if(!r.ok)throw new Error('Title index unavailable'); return r.json();
   }).then(function(d){
     idx=d.works; notes={at:BASE+'search-notes/'+d.notes+'/',per:d.per}; for(var k=0;k<idx.length;k++){var w=idx[k]; w._i=k;
       w._r=norm(w.r);w._s=norm(w.s);w._c=norm(w.c);w._a=norm(w.a);w._ch=norm(w.ch);}
   }).catch(function(e){indexPromise=null;throw e;});
   return indexPromise.then(cb);
 }
 function escapeHtml(s){return String(s||'').replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
 var G=__GENRE_MAP__;
 function dev(n){return String(n).replace(/[0-9]/g,function(d){return '\u0966\u0967\u0968\u0969\u096a\u096b\u096c\u096d\u096e\u096f'[d];});}
 // What a work is about comes in small pieces, for the rows on or near the screen, once the typing rests.
 // Until then its place is kept, so that nothing moves under a finger.
 function about(w){return w.d&&w.d.indexOf(w.a)?w.a+'\u0964 '+w.d:w.d||w.a;}
 function room(w){return Math.ceil((w.a.length+w.n+2)*7.4/Math.min(R.clientWidth||R.parentNode.clientWidth,560))*1.65;}
 function tell(row){
   var w=idx[row.dataset.i],n=Math.floor(w._i/notes.per);
   notes[n]=notes[n]||fetch(notes.at+n+'.json').then(function(r){if(!r.ok)throw Error(r.status);return r.json();})
     .then(function(d){d.forEach(function(text,k){idx[n*notes.per+k].d=text;});}).catch(function(){delete notes[n];});
   notes[n].then(function(){row.textContent=about(w);row.style.minHeight='';});
 }
 var inView=new IntersectionObserver(function(rows){rows.forEach(function(e){if(e.isIntersecting){inView.unobserve(e.target);tell(e.target);}});},{rootMargin:'300px'}),rest;
 var renderedRows;
 function renderWorks(list){
   var rows=list.slice(0,60).map(function(w){
     var sub=about(w);
     var wm=(w.g&&G[w.g]?'<span class="chip g-'+w.g+'">'+G[w.g]+'</span>':'')+
            (w.f?'<span class=scan title="PDF उपलब्ध">PDF</span> ':'')+
            (w.m>89?dev(Math.round(w.m/60))+' घण्टा':dev(w.m||1)+' मिनेट');
     return '<li><a class=row-link href="'+BASE+w.p+'"><span class=wmeta>'+wm+'</span>'+w.t+(w.r?' <span class=r>'+w.r+'</span>':'')+
            (sub?'<span class=snip'+(w.n&&!w.d?' data-i='+w._i+' style="min-height:'+room(w)+'em"':'')+'>'+escapeHtml(sub)+'</span>':'')+'</a></li>';}).join('');
   // Late suggestions should not reset focus in the existing title list.
   if(R.contains(document.activeElement))return;
   if(renderedRows!==rows){
     R.innerHTML=rows;renderedRows=rows;inView.disconnect();clearTimeout(rest);
     rest=setTimeout(function(){R.querySelectorAll('[data-i]').forEach(function(row){inView.observe(row);});},250);
   }
   H.textContent=dev(list.length)+' शीर्षक';
 }

 // ---- scoped tier-1: live-filter the works list already on the page ----
 var LIS=null;
 function domFilter(qn,qraw,pattern){
   if(!LIS) LIS=[].map.call(document.querySelectorAll('.lists .works li'),function(li){
     var title=li.querySelector('.wmeta')?.nextSibling?.textContent||'';
     return {li:li,title:title,t:li.textContent||'',n:norm(li.textContent||'')};});
   var shown=0;
   LIS.forEach(function(o){
     var hit=!qn||(qraw&&o.t.indexOf(qraw)>=0)||scoreField(qn,o.n)>0||(pattern&&pattern.test(o.title));
     o.li.style.display=hit?'':'none'; if(hit)shown++;
   });
   [].forEach.call(document.querySelectorAll('.group,.book'),function(g){   // hide emptied genres and books
     g.style.display=g.querySelector('.works li:not([style*="none"])')?'':'none';
   });
   H.textContent=qn?(dev(shown)+' कृति मिल्यो'):'';
   // Typed far down a list, the matches are above the reader: go to the first.
   var top=(document.querySelector('.lists')||FT).getBoundingClientRect().top; if(qn&&top<0&&document.activeElement===q)scrollBy({top:top-120,behavior:'instant'});
 }

 // ---- tier-2: full-text via Pagefind, bridged from roman when needed ----
 var pfP=null,pfAttempt=0;
 function pagefind(){ if(pfP) return pfP;
   var url=new URL(BASE+'pagefind/pagefind.js',location.href);
   // Browsers cache failed module imports; a retry needs a fresh module URL.
   if(pfAttempt++)url.searchParams.set('retry',String(pfAttempt));
   pfP=import(url.href).then(function(pf){
     // Nepali vowel signs are letters, not optional Latin accents.
     return pf.options({exactDiacritics:true}).then(function(){return pf;});
   }).catch(function(){pfP=null;return null;});
   return pfP; }
 var shard={};
 function getShard(L){ if(shard[L]) return shard[L];
   shard[L]=fetch(BASE+'searchroman/'+L+'.json').then(function(r){
     if(r.status===404)return {};if(!r.ok)throw new Error('Search dictionary unavailable');return r.json();
   }).catch(function(e){delete shard[L];throw e;});
   return shard[L]; }
 // xnorm(): the /type/ tool's normalization contract (pipeline translit_keys
 // .normalize / assets/type/engine.js — keep all three in sync). Shard keys are
 // built with the same fold, so naam/nam, chha/cha/xa, shabda/sabda hit exactly.
 var XSUB={ksh:'kC',chh:'C',ch:'C',gy:'J',sh:'s',ph:'P',ee:'i',oo:'u',c:'C',x:'C',f:'P',z:'j',w:'b',v:'b',q:'k'};
 var XRE=/ksh|chh|ch|gy|sh|ph|ee|oo|[cxfzwvq]/g;
 function xnorm(w){
   w=w.toLowerCase().replace(/[^a-z]/g,'').replace(XRE,function(m){return XSUB[m];});
   var o='',i;
   for(i=0;i<w.length;i++) if(w.charAt(i)!==o.charAt(o.length-1)) o+=w.charAt(i);
   if(o.length>1&&o.charAt(o.length-1)==='a') o=o.slice(0,-1);
   return o;
 }
 // roman token -> up to 6 Devanagari candidates (exact > prefix > fuzzy),
 // all matched on normalized keys
 function bridge(key,map){
     if(map[key]) return map[key].slice(0,6);
     var keys=Object.keys(map),i,pre=[];
     for(i=0;i<keys.length;i++) if(keys[i].lastIndexOf(key,0)===0) pre.push(keys[i]);
     if(pre.length){ pre.sort(function(a,b){return a.length-b.length;});
       var out=[]; for(i=0;i<pre.length&&out.length<6;i++) out=out.concat(map[pre[i]]); return out.slice(0,6); }
     if(key.length>=3){ var t=tol(key.length),best=99,bk=null;
       for(i=0;i<keys.length;i++){ var d=lev(key,keys[i],t); if(d<best){best=d;bk=keys[i];} }
       if(bk&&best<=t) return map[bk].slice(0,6); }
     return [];
 }
 // Preserve the dictionary's entire search budget. Additional spellings
 // have a separate, smaller budget and can only contribute verified phrases.
 function combinations(groups,limit){
   if(!groups.length||groups.some(function(g){return !g.length;}))return [];
   var beam=[{words:[],cost:0}];
   groups.forEach(function(candidates){
     var next=[];
     beam.forEach(function(b){candidates.forEach(function(c,i){next.push({words:b.words.concat(c),cost:b.cost+i});});});
     next.sort(function(a,b){return a.cost-b.cost;});beam=next.slice(0,limit);
   });
   return [...new Set(beam.map(b=>b.words.join(' ')))];
 }
 let typingPromise,typingAttempt=0;
 function typingAssets(){
   if(!typingPromise){
     const url=new URL(BASE+'type/loader.js?v=__TYPE_VERSION__&attempt='+typingAttempt++,location.href);
     typingPromise=import(url.href).then(m=>m.loadTypingEngine())
       .catch(()=>{typingPromise=null;return null;});
   }
   return typingPromise;
 }
 // Look up a printed form even when the Roman input omitted nasalization
 // or used a glide in a past tense ending. Never invent an archive spelling.
 function printedForms(forms,map,{engine,romanize}){
   const printed=d=>map[engine.normalize(romanize(d))]?.includes(d);
   const found=new Set();
   for(const form of forms){
     if(printed(form))found.add(form);
     const base=form.replace(/ाये$/u,'ाए');
     if(base!==form&&printed(base))found.add(base);
     for(const m of base.matchAll(/[अ-औा-ौ]/gu)){
       const nasal=base.slice(0,m.index+1)+'ँ'+base.slice(m.index+1);
       if(printed(nasal))found.add(nasal);
     }
   }
   return [...new Set([...found,...forms])];
 }
 // Use the same left context as the editors. A mixed query keeps each
 // literal token in place and punctuation still resets the subject.
 function expand(tokens,groups,assets){
   let prefix='';
   return tokens.map(({word,gap,map},i)=>{
     prefix+=gap;
     if(!map){prefix+=word;return groups[i];}
     const candidates=assets.engine.candidatesAt(word,prefix,prefix.length).map(c=>c.d);
     prefix+=candidates[0]||word;
     const forms=printedForms(candidates,map,assets);
     const joined=new Set();
     for(let j=0;j<Math.max(forms.length,groups[i].length);j++){
       if(forms[j])joined.add(forms[j]);
       if(groups[i][j])joined.add(groups[i][j]);
     }
     return [...joined];
   });
 }
 // Keep the original gap for the editor's context rules. Only Roman
 // tokens need a dictionary shard, shared by both search passes.
 function tokenize(raw){
   const tokens=[];
   let end=0;
   for(const m of raw.matchAll(/[a-z]+|[0-9]+|[\u0900-\u0963\u0966-\u097f]+/g)){
     const word=m[0].normalize('NFC');
     const key=/^[a-z]+$/.test(word)?xnorm(word):'';
     tokens.push({word,key,gap:raw.slice(end,m.index)});
     end=m.index+m[0].length;
   }
   return tokens;
 }
 async function archiveGroup(t){
   if(!t.key)return [t.word];
   t.map=await getShard(t.key[0].toLowerCase());
   return bridge(t.key,t.map);
 }
 function phrasePattern(groups){
   function quote(s){return s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');}
   var parts=groups.map(function(g){return '(?:'+g.map(function(w){
     return Array.from(w.replace(/[\u200c\u200d]/g,'')).map(quote).join('[\\u200c\\u200d]*');
   }).join('|')+')';});
   return new RegExp('(?:^|[^\\p{L}\\p{M}\\p{N}\\u200c\\u200d])('+parts.join('[^\\p{L}\\p{M}\\p{N}]+')+')(?=$|[^\\p{L}\\p{M}\\p{N}\\u200c\\u200d])','u');
 }
 // Check literal, adjacent source words before taking the first ten results.
 // Pagefind's frequency ranking can otherwise bury a quotation beneath long
 // pages containing common words such as र, even with exact diacritics enabled.
 function phraseResult(data,pattern){
   var text=data.content||'',m=pattern.exec(text);
   var d=Object.assign({},data);d.phrase='';
   if(!m)return d;
   var start=m.index+m[0].length-m[1].length;
   return cite(d,text,start,start+m[1].length);
 }
 // Show the words of the print with a little of what stands around them.
 function cite(d,text,start,end){
   var phrase=text.slice(start,end);
   var left=Math.max(0,start-90),right=Math.min(text.length,end+140);
   if(left)while(left<start&&!/\s/.test(text.charAt(left)))left++;
   if(right<text.length)while(right<text.length&&!/\s/.test(text.charAt(right)))right++;
   d.phrase=phrase;
   d.excerpt=(left?'… ':'')+escapeHtml(text.slice(left,start))+'<mark>'+escapeHtml(phrase)+'</mark>'+escapeHtml(text.slice(end,right))+(right<text.length?' …':'');
   return d;
 }
 var ftSeq=0;
 async function passages(pf,queries,groups,my){
   if(!queries.length||my!==ftSeq)return [];
   const opts=SCOPE?{filters:SCOPE}:undefined;
   const results=await Promise.all(queries.map(s=>pf.search(s,opts)));
   if(my!==ftSeq)return [];
   const seen=new Map();
   for(const res of results)for(const r of res?.results||[]){
     const old=seen.get(r.id);
     if(!old||(r.score||0)>(old.score||0))seen.set(r.id,r);
   }
   const merged=[...seen.values()].sort((a,b)=>(b.score||0)-(a.score||0));
   const pattern=phrasePattern(groups);
   return Promise.all(merged.slice(0,40).map(r=>r.data().then(d=>phraseResult(d,pattern))));
 }
 function titles(qn,qraw,my,pattern,prediction,like){
   if(SCOPE){domFilter(qn,qraw,pattern);return;}
   load(function(){
     if(my!==ftSeq)return;
     const hit=[];
     for(const w of idx){
       let sc=score(w,qn,qraw);
       // An exact predicted title beats a prefix (92), but stays below
       // a literal title (100) or author (94). Other readings beat typos.
       if(w.t===prediction)sc=Math.max(sc,93);
       else if(pattern&&pattern.test(w.t))sc=Math.max(sc,70);
       if(like)sc=Math.max(sc,96*like(w.t));
       if(sc>0)hit.push([sc,w]);
     }
     hit.sort((a,b)=>b[0]-a[0]);
     renderWorks(hit.map(x=>x[1]));
   }).catch(function(){if(my===ftSeq)H.textContent='शीर्षक लोड भएन — फेरि खोज्नुहोस्।';});
 }
 // A line of a poem, in whatever spelling it is remembered (near.js). It needs a small part of what
 // the large index loads, so a line in Nepali letters is looked up here alone. null: not available.
 let nearPromise;
 function nearLines(){
   return nearPromise||=import(new URL(BASE+'near.js?v=__NEAR_VERSION__',location.href).href)
     .catch(()=>{nearPromise=null;return null;});
 }
 function scopePaths(){
   if(!SCOPE)return null;
   return [...document.querySelectorAll('.lists .works li a.row-link,.lists .prosody-passages a')].map(a=>new URL(a.href).pathname.split('/authors/')[1]).filter(Boolean);
 }
 async function closestLines(groups,qn,qraw,my){
   const m=await nearLines();
   if(!m||my!==ftSeq)return null;
   const forms=groups.slice(0,14).map(g=>g.slice(0,3)),line=forms.map(g=>g[0]).join(' ');
   titles(qn,qraw,my,null,null,t=>m.titleLike(line,t));
   const found=await m.find(line,{forms,within:scopePaths(),alive:()=>my===ftSeq}).catch(()=>null);
   return found&&found.map(d=>Object.assign(cite({url:d.url,meta:{title:d.title}},d.text,d.start,d.end),{like:d.like}));
 }
 // The typing download is optional. A stalled import must not block a
 // no-match response indefinitely, and a later search can reuse the download.
 async function optionalAssets(typing){
   let timer;
   try{
     return await Promise.race([typing,new Promise(resolve=>{
       timer=setTimeout(()=>resolve(null),1500);
     })]);
   }finally{clearTimeout(timer);}
 }
 // A complete phrase from the archive always wins. For single words
 // retain the printed alternatives and fill any remaining slots.
 async function supplement({pf,typing,tokens,groups,queries,exact,qn,qraw,my}){
   const assets=await optionalAssets(typing);
   if(!assets||my!==ftSeq)return [];
   const extended=expand(tokens,groups,assets);
   groups.reading=extended;
   titles(qn,qraw,my,phrasePattern(extended),extended.map(g=>g[0]).join(' '));
   if(exact.length>=10||(exact.length&&tokens.length>1))return [];
   const extra=combinations(extended,24).filter(q=>!queries.includes(q)).slice(0,12);
   const added=await passages(pf,extra,extended,my);
   const seen=new Set(exact.map(d=>d.url));
   return added.filter(d=>d.phrase&&!seen.has(d.url));
 }
 async function fullText(qraw,my){
   if(my!==ftSeq)return;
   const qn=norm(qraw);
   if(!isDev(qraw)&&qn.length<2){FT.innerHTML='';return;}
   const quoted=/^["“][\s\S]*["”]$/.test(qraw);
   const tokens=tokenize(qn);
   // Pasted long passages keep the original archive-only search.
   const enhance=tokens.some(t=>t.key)&&tokens.length<=16&&tokens.every(t=>t.word.length<=32);
   const typing=enhance?typingAssets():null;
   FT.setAttribute('aria-busy','true');
   try{
     const nepali=!quoted&&tokens.length>0&&tokens.every(t=>isDev(t.word)),typed=tokens.map(t=>[t.word]);
     if(nepali&&tokens.length>1){
       const found=await closestLines(typed,qn,qraw,my);
       if(my!==ftSeq)return;
       if(found){renderFT(found.slice(0,10),found[0]);return;}
     }
     const [pf,groups]=await Promise.all([pagefind(),Promise.all(tokens.map(archiveGroup))]);
     if(my!==ftSeq)return;
     if(!pf)throw new Error('Full-text index unavailable');
     const queries=combinations(groups,24);
     const pages=await passages(pf,queries,groups,my);
     if(my!==ftSeq)return;
     const exact=pages.filter(d=>d.phrase);
     const other=quoted?[]:pages.filter(d=>!d.phrase);
     const original=exact.concat(other).slice(0,10);
     const seek=!exact.length&&!quoted;             // the closest lines may still come
     if(original.length||!typing&&!seek)renderFT(original);

     // The optional model or extra searches can fail independently.
     const verified=typing?await supplement({pf,typing,tokens,groups,queries,exact,qn,qraw,my}).catch(()=>[]):[];
     if(my!==ftSeq)return;
     const reading=groups.reading||groups;
     let near=[];
     // One word: the same word in the other spellings of the print comes after its own.
     if(nepali&&exact.length<10)near=(await closestLines(typed,qn,qraw,my)||[]).filter(d=>d.like===1&&!exact.some(e=>e.url===d.url));
     else if(seek&&!typed.every(([w])=>isDev(w))&&!verified.length&&reading.every(g=>g.length))near=await closestLines(reading,qn,qraw,my)||[];
     if(my!==ftSeq||FT.contains(document.activeElement))return;
     if(verified.length||near.length||!exact.length){
       const more=verified.concat(near),urls=new Set(more.map(d=>d.url));
       renderFT(exact.concat(more,other.filter(d=>!urls.has(d.url))).slice(0,10),!exact.length&&near[0]);
     }
   }catch{
     if(my!==ftSeq)return;
     pfP=null;
     FT.innerHTML='<p class=ftmsg>पाठभित्र खोजी लोड भएन। फेरि प्रयास गर्नुहोस्। <button type="button" class="search-retry">फेरि खोज्ने · Retry</button></p>';
     FT.querySelector('button').onclick=search;
   }finally{
     if(my===ftSeq)FT.removeAttribute('aria-busy');
   }
 }

 // append ?pagefind-highlight=… using the SURFACE words Pagefind marked in the excerpt
 // (the real on-page forms — not the stemmed query), so the work page can scroll+highlight.
 function hlUrl(url,excerpt){
   var seen={},m,re=/<mark>([\s\S]*?)<\/mark>/g;
   while((m=re.exec(excerpt))){
     var w=m[1].replace(/<[^>]*>/g,'').replace(/[^\u0900-\u097f ]/g,' ').trim();
     w.split(/\s+/).forEach(function(t){if(t)seen[t]=1;});
   }
   var ks=Object.keys(seen).slice(0,6);
   if(!ks.length) return url;
   var qp=ks.map(function(t){return 'pagefind-highlight='+encodeURIComponent(t);}).join('&');
   return url+(url.indexOf('?')<0?'?':'&')+qp;
 }
 // near: the first of the closest lines; the reader is told when it is not the line that was typed.
 function renderFT(ds,near){
   if(!ds||!ds.length){FT.innerHTML='<p class=ftmsg>पाठभित्र केही फेला परेन।</p>';return;}
   var h='<h2 class=fthead>पाठभित्र खोजी</h2>'+(near&&near.like<1?'<p class=ftmsg>ठ्याक्कै यही हरफ भेटिएन। '+(near.like?'सबैभन्दा नजिकका यी हुन्:':'यी पाठमा यसका शब्द छन्:')+'</p>':'')+'<ul class=ftlist>';
   ds.forEach(function(d){
     var t=(d.meta&&d.meta.title)||d.url;
     h+='<li><a class=ftlink href="'+escapeHtml(d.phrase?d.url+(d.url.indexOf('?')<0?'?':'&')+'pagefind-highlight='+encodeURIComponent(d.phrase):hlUrl(d.url,d.excerpt))+'"><span class=fttitle>'+escapeHtml(t)+'</span><p class=ex>'+d.excerpt+'</p></a></li>';
   });
   FT.innerHTML=h+'</ul>';
 }

 var ftTimer=null;
 function search(){
   var my=++ftSeq,qraw=q.value.trim(),qn=norm(qraw);
   document.body.classList.toggle('search-active',Boolean(qn));
   if(ftTimer)clearTimeout(ftTimer);
   FT.removeAttribute('aria-busy');
   FT.innerHTML=qn?'<p class=ftmsg>पाठभित्र खोज्दै…</p>':'';
   if(!qn){
     if(SCOPE){domFilter('','');}else{renderedRows='';R.innerHTML='';H.textContent=idx?(dev(idx.length)+' कृति'):'';}
     FT.innerHTML=''; return;
   }
   titles(qn,qraw,my);
   ftTimer=setTimeout(function(){fullText(qraw,my);},250);
 }
 q.addEventListener('input',search);
 q.addEventListener('focus',function(){if(SCOPE)return;load(function(){if(!q.value)H.textContent=dev(idx.length)+' कृति';}).catch(function(){H.textContent='शीर्षक लोड भएन — फेरि खोज्नुहोस्।';});});
 // deep link: /?q=term (e.g. a word clicked on the stats page) runs the search on load
 var dl=location.search.match(/[?&]q=([^&]*)/);
 if(dl){ try{q.value=decodeURIComponent(dl[1].replace(/\+/g,' '));}catch(e){} q.focus(); search(); }
})();
