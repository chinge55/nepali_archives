(function(){
  // Choosing a राशि opens its reading in place; the choice is kept in this browser.
  var grid=document.getElementById('zg');if(!grid)return;
  var tiles=[].slice.call(grid.querySelectorAll('.zt')),cards={};
  [].forEach.call(document.querySelectorAll('.pt-card'),function(c){cards[c.getAttribute('data-rashi')]=c;});
  function show(r){
    tiles.forEach(function(t){t.setAttribute('aria-pressed',String(t.getAttribute('data-rashi')===r));});
    for(var k in cards)cards[k].style.display=k===r?'block':'none';
  }
  grid.addEventListener('click',function(e){
    var t=e.target.closest('.zt');if(!t)return;
    var r=t.getAttribute('aria-pressed')==='true'?null:t.getAttribute('data-rashi');
    show(r);
    try{if(r)localStorage.setItem('patroRashi',r);else localStorage.removeItem('patroRashi');}catch(_){}
  });
  var saved=null;try{saved=localStorage.getItem('patroRashi');}catch(_){}
  show(saved&&cards[saved]?saved:null);
})();
