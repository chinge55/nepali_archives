(function(){
 var here=document.currentScript.src,root=document.documentElement,mq=matchMedia('(prefers-color-scheme:dark)');
 function eff(){return root.getAttribute('data-theme')||(mq.matches?'dark':'light');}
 var b=document.getElementById('themed');
 if(b){
   var sync=function(){
     var dark=eff()==='dark';
     var drawing=dark
       ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>'
       : '<path d="M20.5 13A8.5 8.5 0 0 1 11 3.5 8.5 8.5 0 1 0 20.5 13Z"/>';
     b.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+drawing+'</svg>';
     b.setAttribute('aria-label',dark?'उज्यालो बनाउनुहोस्':'अँध्यारो बनाउनुहोस्');
   };
   sync();
   b.addEventListener('click',function(){
     var n=eff()==='dark'?'light':'dark';
     root.setAttribute('data-theme',n);
     try{localStorage.setItem('theme',n);}catch(e){}
     sync();});
   if(mq.addEventListener) mq.addEventListener('change',function(){if(!root.getAttribute('data-theme'))sync();});
   // A page prepared ahead, or kept for Back, may hold an older theme choice.
   var reread=function(){
     var t=null;try{t=localStorage.getItem('theme');}catch(e){}
     if(t==='dark'||t==='light')root.setAttribute('data-theme',t);
     sync();
   };
   document.addEventListener('prerenderingchange',reread);
   addEventListener('pageshow',function(e){if(e.persisted)reread();});
 }
 // Play the 16 original frames. Rest on the still mark between hover replays.
 var brand=document.querySelector('.brand'),motion=matchMedia('(prefers-reduced-motion:reduce)');
 if(brand && window.CSS && (CSS.supports('mask-image','url("")') || CSS.supports('-webkit-mask-image','url("")'))){
   var mark=brand.querySelector('.brand-mark'),logoTick=0,replayTimer=0,mouseOver=false,sheets=null,sheetsReady=false;
   // Most visits never hover, so the frames are fetched only when first needed.
   var loadLogo=function(){
     if(sheets)return;
     sheets=Promise.all(['mark','book'].map(function(name){
       var image=new Image();
       image.crossOrigin='anonymous';   // the request mode CSS masks use, so the fetch is shared
       image.src=new URL('logo-hover-'+name+'.svg',here).href;
       return image.decode();
     })).then(function(){
       sheetsReady=true;brand.classList.add('brand-moving');
       if(mouseOver || brand.matches(':focus-visible'))playLogo();
     }).catch(function(){sheets=null;});
   };
   var replayPauseMs=900;
   var stopLogo=function(){
     cancelAnimationFrame(logoTick);logoTick=0;
     clearTimeout(replayTimer);replayTimer=0;
     if(mark)mark.style.removeProperty('--logo-position');
   };
   var playLogo=function(){
     if(!mark || motion.matches || logoTick || replayTimer || document.hidden)return;
     if(!sheetsReady){loadLogo();return;}
     var started=null,last=-1;
     var frame=function(now){
       if(started===null)started=now;
       var n=Math.floor((now-started)/70);
       if(n>=16){
         stopLogo();
         if(mouseOver)replayTimer=setTimeout(function(){
           replayTimer=0;
           playLogo();
         },replayPauseMs);
         return;
       }
       if(n!==last){mark.style.setProperty('--logo-position',(n*100/15)+'%');last=n;}
       logoTick=requestAnimationFrame(frame);
     };
     logoTick=requestAnimationFrame(frame);
   };
   brand.addEventListener('pointerenter',function(e){
     if(e.pointerType==='mouse'){mouseOver=true;playLogo();}
   });
   var endHover=function(e){
     if(e.pointerType==='mouse'){mouseOver=false;stopLogo();}
   };
   brand.addEventListener('pointercancel',endHover);
   brand.addEventListener('focus',function(){if(brand.matches(':focus-visible'))playLogo();});
   brand.addEventListener('blur',function(){if(!mouseOver)stopLogo();});
   var syncLogo=function(){
     if(motion.matches || document.hidden)stopLogo();
     else if(mouseOver && brand.matches(':hover'))playLogo();
   };
   if(motion.addEventListener)motion.addEventListener('change',syncLogo);
   document.addEventListener('visibilitychange',syncLogo);
   addEventListener('pagehide',stopLogo);
 }
 // With a mouse, prepare the page behind a link while the pointer rests on it, so it opens at
 // once. Touch screens are left out: there a browser would have to guess. So are the writing
 // tools (large word lists), scans, downloads and search links, which would run a search.
 if(matchMedia('(hover:hover) and (pointer:fine)').matches){
   var link=document.createElement('link'),rules=document.createElement('script');
   if(HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules')){
     rules.type='speculationrules';
     rules.textContent=JSON.stringify({prerender:[{source:'document',eagerness:'moderate',where:{and:[
       {href_matches:'/*'},
       {not:{href_matches:['/type/*','/kavita-lekhan/*','/chhanda/*','/kundali/*','/docs/*',
         '/*/pdf/*','/*.pdf','/*.epub','/*.txt']}},
       {not:{selector_matches:'[href^="#"],[href*="?"],[download],[target=_blank]'}}
     ]}}]});
     document.head.appendChild(rules);
   }else if(link.relList.supports('prefetch')){   // Firefox
     var resting=0,asked={};
     document.addEventListener('pointerover',function(e){
       clearTimeout(resting);
       var a=e.pointerType==='mouse' && e.target.closest('a[href]');
       if(!a || a.origin!==location.origin || a.search || a.pathname===location.pathname || asked[a.pathname] ||
          !/(\/|\.html)$/.test(a.pathname))return;
       resting=setTimeout(function(){
         link=document.createElement('link');
         link.rel='prefetch';link.href=a.href.split('#')[0];
         asked[a.pathname]=true;document.head.appendChild(link);
       },100);
     },{passive:true});
   }
 }
 // Keep reading and download links on the chosen edition; navigation is explicit.
 document.querySelectorAll('.pdf-choice').forEach(function(picker){
   var select=picker.querySelector('select'),controls=picker.querySelector('.pdf-choice-controls');
   var syncEdition=function(){
     var option=select.options[select.selectedIndex];
     picker.querySelector('.pdf-choice-view').href=option.value;
     picker.querySelector('.pdf-choice-download').href=option.getAttribute('data-download');
   };
   select.addEventListener('change',syncEdition);
   addEventListener('pageshow',syncEdition);
   syncEdition();
   controls.hidden=false;
   picker.querySelector('.pdf-choice-fallback').hidden=true;
 });
 var bar=document.getElementById('prog');
 if(bar){
   var pend=false,upd=function(){pend=false;
     var h=document.documentElement,m=h.scrollHeight-h.clientHeight,y=h.scrollTop||document.body.scrollTop;
     bar.style.width=(m>0?(y/m*100):0)+'%';};
   addEventListener('scroll',function(){if(!pend){pend=true;requestAnimationFrame(upd);}},{passive:true});
   addEventListener('resize',upd); upd();
 }
 // Arrived from a search result (?pagefind-highlight=…) → load Pagefind's highlighter,
 // which marks + scrolls to the match inside [data-pagefind-body]. Otherwise pages stay JS-free.
 if(location.search.indexOf('pagefind-highlight=')>=0){
   import('/pagefind/pagefind-highlight.js').then(function(m){
     var P=m&&(m.default||window.PagefindHighlight); if(!P) return;
     new P({highlightParam:'pagefind-highlight',markOptions:{
       className:'pagefind-highlight',separateWordSearch:false,acrossElements:true,
       exclude:['[data-pagefind-ignore]','[data-pagefind-ignore] *']
     }});
     setTimeout(function(){var f=document.querySelector('mark.pagefind-highlight');
       if(f) f.scrollIntoView({block:'center'});},60);   // land on the matched passage
   }).catch(function(){});
 }
})();
