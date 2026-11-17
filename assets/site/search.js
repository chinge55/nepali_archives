(function(){
 var q=document.getElementById('q'),R=document.getElementById('results'),
     H=document.getElementById('hint'),FT=document.getElementById('ft'),
     BASE=(R&&R.getAttribute('data-base'))||(FT&&FT.getAttribute('data-base'))||'';
 // Scoped mode (author/collection/genre pages): tier-1 filters the on-page works
 // list, tier-2 passes a Pagefind filter. Home (no scope attrs) keeps the global behavior.
 var SCOPE=null,authorSelect=document.getElementById('metre-author');
 if(FT){var sa=FT.getAttribute('data-scope-author'),sc=FT.getAttribute('data-scope-collection'),
   sg=FT.getAttribute('data-scope-genre'),sm=FT.getAttribute('data-scope-metre');
   if(sa||sc||sg||sm){SCOPE={};if(sa)SCOPE.author=sa;if(sc)SCOPE.collection=sc;if(sg)SCOPE.genre=sg;if(sm)SCOPE.metre=sm;}}
 var idx=null,indexPromise=null;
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
     idx=d.works; for(var k=0;k<idx.length;k++){var w=idx[k];
       w._r=norm(w.r);w._s=norm(w.s);w._c=norm(w.c);w._a=norm(w.a);w._ch=norm(w.ch);}
   }).catch(function(e){indexPromise=null;throw e;});
   return indexPromise.then(cb);
 }
 function escapeHtml(s){return String(s||'').replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
 var G=__GENRE_MAP__;
 function dev(n){return String(n).replace(/[0-9]/g,function(d){return '\u0966\u0967\u0968\u0969\u096a\u096b\u096c\u096d\u096e\u096f'[d];});}
 function renderWorks(list){
   var rows=list.slice(0,60).map(function(w){
     var sub=w.d||[w.a,w.c].filter(Boolean).join(' \u00b7 ');
     var wm=(w.g&&G[w.g]?'<span class="chip g-'+w.g+'">'+G[w.g]+'</span>':'')+
            '<span class=rt>'+(w.m?'~'+dev(w.m)+' \u092e\u093f\u0928\u0947\u091f':'\u091b\u094b\u091f\u094b')+'</span>'+
            (w.f?'<span class=scan title="PDF उपलब्ध">PDF</span>':'');
     return '<li><a class=row-link href="'+BASE+w.p+'"><span class=wmeta>'+wm+'</span>'+w.t+(w.r?' <span class=r>'+w.r+'</span>':'')+
            (sub?'<span class=snip>'+sub.replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];})+'</span>':'')+'</a></li>';}).join('');
   R.innerHTML=rows;
   H.textContent=list.length+' शीर्षक';
 }

 // ---- scoped tier-1: live-filter the works list already on the page ----
 var LIS=null;
 function domFilter(qn,qraw){
   if(!LIS) LIS=[].map.call(document.querySelectorAll('ul.works li'),function(li){
     var group=li.closest('[data-author]');
     return {li:li,t:li.textContent||'',n:norm(li.textContent||''),author:group&&group.getAttribute('data-author')};});
   var shown=0;
   LIS.forEach(function(o){
     var hit=(!qn||(qraw&&o.t.indexOf(qraw)>=0)||scoreField(qn,o.n)>0)&&(!authorSelect||!authorSelect.value||authorSelect.value===o.author);
     o.li.style.display=hit?'':'none'; if(hit)shown++;
   });
   [].forEach.call(document.querySelectorAll('.group'),function(g){   // hide emptied genre groups
     g.style.display=g.querySelector('ul.works li:not([style*="none"])')?'':'none';
   });
   H.textContent=qn?(shown+' कृति मिल्यो'):'';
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
 function bridge(tok){ var key=xnorm(tok), L=key.charAt(0).toLowerCase();
   if(!/[a-z]/.test(L)) return Promise.resolve([]);
   return getShard(L).then(function(map){
     if(map[key]) return map[key].slice(0,6);
     var keys=Object.keys(map),i,pre=[];
     for(i=0;i<keys.length;i++) if(keys[i].lastIndexOf(key,0)===0) pre.push(keys[i]);
     if(pre.length){ pre.sort(function(a,b){return a.length-b.length;});
       var out=[]; for(i=0;i<pre.length&&out.length<6;i++) out=out.concat(map[pre[i]]); return out.slice(0,6); }
     if(key.length>=3){ var t=tol(key.length),best=99,bk=null;
       for(i=0;i<keys.length;i++){ var d=lev(key,keys[i],t); if(d<best){best=d;bk=keys[i];} }
       if(bk&&best<=t) return map[bk].slice(0,6); }
     return [];
   });
 }
 // Keep ambiguity until searching the corpus. A bounded beam avoids the
 // exponential product of all spellings without discarding whole query words.
 function buildQueries(qraw){
   var quoted=/^["“][\s\S]*["”]$/.test(qraw.trim());
   var toks=norm(qraw).match(/[a-z]+|[0-9]+|[\u0900-\u0963\u0966-\u097f]+/g)||[];
   if(!toks.length)return Promise.resolve({queries:[],groups:[],quoted:quoted});
   return Promise.all(toks.map(function(t){return isDev(t)||/^[0-9]+$/.test(t)?Promise.resolve([t.normalize('NFC')]):bridge(t);})).then(function(per){
     if(per.some(function(c){return !c.length;}))return {queries:[],groups:per,quoted:quoted};
     var beam=[{words:[],cost:0}];
     per.forEach(function(candidates){
       var next=[];
       beam.forEach(function(b){candidates.forEach(function(c,i){next.push({words:b.words.concat(c),cost:b.cost+i});});});
       next.sort(function(a,b){return a.cost-b.cost;});beam=next.slice(0,24);
     });
     var seen={};
     return {queries:beam.map(function(b){return b.words.join(' ');}).filter(function(q){if(seen[q])return false;seen[q]=true;return true;}),groups:per,quoted:quoted};
   });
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
   var start=m.index+m[0].length-m[1].length,end=start+m[1].length;
   var left=Math.max(0,start-90),right=Math.min(text.length,end+140);
   if(left)while(left<start&&!/\s/.test(text.charAt(left)))left++;
   if(right<text.length)while(right<text.length&&!/\s/.test(text.charAt(right)))right++;
   d.phrase=m[1];
   d.excerpt=(left?'… ':'')+escapeHtml(text.slice(left,start))+'<mark>'+escapeHtml(m[1])+'</mark>'+escapeHtml(text.slice(end,right))+(right<text.length?' …':'');
   return d;
 }
 var ftSeq=0;
 function fullText(qraw,my){
   if(my!==ftSeq)return;
   if(!isDev(qraw)&&norm(qraw).length<2){FT.innerHTML='';return;}
   Promise.all([pagefind(),buildQueries(qraw)]).then(function(a){
     var pf=a[0],plan=a[1];if(my!==ftSeq)return;
     if(!pf)throw new Error('Full-text index unavailable');
     if(!plan.queries.length){renderFT([]);return;}
     var opts=SCOPE?{filters:SCOPE}:undefined;
     return Promise.all(plan.queries.map(function(s){return pf.search(s,opts);})).then(function(arr){
       if(my!==ftSeq)return;
       var seen=new Map();
       arr.forEach(function(res){if(res&&res.results)res.results.forEach(function(r){
         var old=seen.get(r.id);if(!old||(r.score||0)>(old.score||0))seen.set(r.id,r);
       });});
       var merged=Array.from(seen.values()).sort(function(a,b){return (b.score||0)-(a.score||0);});
       var pattern=phrasePattern(plan.groups);
       return Promise.all(merged.slice(0,40).map(function(r){return r.data().then(function(d){return phraseResult(d,pattern);});})).then(function(ds){
         if(my!==ftSeq)return;
         if(plan.quoted)ds=ds.filter(function(d){return !!d.phrase;});
         ds.sort(function(a,b){return Number(!!b.phrase)-Number(!!a.phrase);});
         renderFT(ds.slice(0,10));
       });
     });
   }).catch(function(){if(my!==ftSeq)return;
     pfP=null;
     FT.innerHTML='<p class=ftmsg>पाठभित्र खोजी लोड भएन। फेरि प्रयास गर्नुहोस्। <button type="button" class="search-retry">फेरि खोज्ने · Retry</button></p>';
     FT.querySelector('button').onclick=search;
   });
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
 function renderFT(ds){
   if(!ds||!ds.length){FT.innerHTML='<p class=ftmsg>पाठभित्र केही फेला परेन।</p>';return;}
   var h='<h2 class=fthead>पाठभित्र खोजी</h2><ul class=ftlist>';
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
   if(authorSelect&&SCOPE){if(authorSelect.value)SCOPE.author=authorSelect.value;else delete SCOPE.author;}
   if(ftTimer)clearTimeout(ftTimer);
   FT.innerHTML=qn?'<p class=ftmsg>पाठभित्र खोज्दै…</p>':'';
   if(!qn){
     if(SCOPE){domFilter('','');}else{R.innerHTML='';H.textContent=idx?(idx.length+' कृति'):'';}
     FT.innerHTML=''; return;
   }
   if(SCOPE){
     domFilter(qn,qraw);                          // tier-1: narrow the visible list
   }else{
     load(function(){
       if(my!==ftSeq)return;
       var hit=[],k;
       for(k=0;k<idx.length;k++){var sc=score(idx[k],qn,qraw); if(sc>0)hit.push([sc,idx[k]]);}
       hit.sort(function(a,b){return b[0]-a[0];});
       renderWorks(hit.map(function(x){return x[1];}));
     }).catch(function(){if(my===ftSeq)H.textContent='शीर्षक लोड भएन — फेरि खोज्नुहोस्।';});
   }
   ftTimer=setTimeout(function(){fullText(qraw,my);},250);
 }
 q.addEventListener('input',search);
 if(authorSelect)authorSelect.addEventListener('change',search);
 q.addEventListener('focus',function(){if(SCOPE)return;load(function(){if(!q.value)H.textContent=idx.length+' कृति';}).catch(function(){H.textContent='शीर्षक लोड भएन — फेरि खोज्नुहोस्।';});});
 // deep link: /?q=term (e.g. a word clicked on the stats page) runs the search on load
 var dl=location.search.match(/[?&]q=([^&]*)/);
 if(dl){ try{q.value=decodeURIComponent(dl[1].replace(/\+/g,' '));}catch(e){} q.focus(); search(); }
})();
