(function(){
 var box=document.getElementById('author-filter'),q=document.getElementById('q'),
     hint=document.getElementById('author-hint');
 if(!box||!q)return;
 // Fold Latin accents only: Nepali vowel signs are letters.
 function norm(s){return s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();}
 function dev(n){return String(n).replace(/[0-9]/g,function(d){return '०१२३४५६७८९'[d];});}
 var rows=[].map.call(document.querySelectorAll('li[data-names]'),function(li){
   return {li:li,names:norm(li.getAttribute('data-names'))};});
 function filter(){
   var words=norm(q.value).split(' ').filter(Boolean),shown=0;
   rows.forEach(function(row){
     var hit=words.every(function(w){return row.names.indexOf(w)>=0;});
     row.li.hidden=!hit;if(hit)shown++;
   });
   [].forEach.call(document.querySelectorAll('.author-section'),function(section){
     section.hidden=!section.querySelector('li[data-names]:not([hidden])');
   });
   hint.textContent=!words.length?'':shown?dev(shown)+' लेखक':'यो नामका लेखक फेला परेनन्।';
 }
 box.hidden=false;
 q.addEventListener('input',filter);
 if(q.value)filter(); // restored by the browser's Back button
})();
