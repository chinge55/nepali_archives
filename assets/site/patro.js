(function(){
  // The month beside the day turns in place. Another month is taken from the twelve below it, or from the page of
  // its year; without this script the buttons lead to that page.
  var sheet=document.querySelector('.pt-sheet'),nav=sheet&&sheet.querySelector('.pt-turn');
  if(!nav||!window.fetch||!window.Promise)return;
  var up=nav.getAttribute('data-up'),years=nav.getAttribute('data-years').split(' ').map(Number),
      home=nav.getAttribute('data-at').split('-').map(Number),want=home,docs={},names=[],
      now=nav.querySelector('.now'),first=[].slice.call(sheet.children,1);
  if(document.querySelector('.pt-year'))docs[home[0]]=Promise.resolve(document);
  function get(y){
    if(!docs[y]){
      docs[y]=fetch(up+y+'/').then(function(r){if(!r.ok)throw r;return r.text();})
        .then(function(t){return new DOMParser().parseFromString(t,'text/html');});
      docs[y].catch(function(){delete docs[y];});
    }
    return docs[y];
  }
  function same(a,b){return a[0]===b[0]&&a[1]===b[1];}
  function step(at,by){var m=at[1]-1+by;return [at[0]+Math.floor(m/12),(m+12)%12+1];}
  function open(at){return years.indexOf(at[0])>=0||same(at,home);}
  function href(at){return up+at[0]+'/#m'+at[1];}
  function digits(n){return String(n).replace(/\d/g,function(d){return '०१२३४५६७८९'[d];});}
  function put(nodes,at){
    while(sheet.lastChild!==nav)sheet.removeChild(sheet.lastChild);
    nodes.forEach(function(n){sheet.appendChild(n);});
    [['.pv',-1,'अघिल्लो'],['.nx',1,'अर्को']].forEach(function(d){
      var a=nav.querySelector(d[0]),to=step(at,d[1]),name=names[to[1]-1];
      a.hidden=!open(to);a.setAttribute('href',href(to));a.setAttribute('aria-label',d[2]+' महिना, '+name);a.firstChild.textContent=name;
    });
    if(!up)now.hidden=same(at,home);
    nav.querySelector('.pt-said').textContent=names[at[1]-1]+' '+digits(at[0]);
  }
  function turn(at){
    want=at;
    get(years.indexOf(at[0])>=0?at[0]:years[0]).then(function(d){
      if(want!==at)return;
      names=[].map.call(d.querySelectorAll('.pt-months a'),function(a){return a.textContent;});
      if(same(at,home)){put(first,at);return;}
      var leaf=d.getElementById('m'+at[1]).cloneNode(true),span=leaf.querySelector('caption span'),
          today=new Date(Date.now()+20700000).toISOString().slice(0,10),days=[];
      [].forEach.call(leaf.querySelectorAll('a'),function(a){
        var iso=a.getAttribute('href').match(/\d{4}-\d\d-\d\d/)[0];
        a.setAttribute('href',up+iso+'/');
        if(a.parentNode.tagName==='TD'){days.push(iso);if(iso===today)a.setAttribute('aria-current','date');}
      });
      var ad=span.textContent.split('–'),y0=days[0].slice(0,4),y1=days[days.length-1].slice(0,4);
      span.textContent=y0===y1?ad.join('–')+' '+digits(y1):ad[0]+' '+digits(y0)+' – '+ad[1]+' '+digits(y1);
      span.parentNode.firstChild.textContent=names[at[1]-1]+' '+digits(at[0])+' ';
      // The days of another year may come from another source: its page says which.
      var note=at[0]!==home[0]&&d.querySelector('.pt-all .pt-hint');
      if(note){note=note.cloneNode(true);note.className='pt-fasts';leaf.appendChild(note);}
      put([].slice.call(leaf.children),at);
    }).catch(function(){location.href=href(at);});
  }
  nav.addEventListener('click',function(e){
    var a=e.target.closest('a');
    if(!a||e.ctrlKey||e.metaKey||e.shiftKey||(up&&a===now))return;
    e.preventDefault();
    var to=a===now?home:step(want,a.classList.contains('pv')?-1:1);
    if(open(to))turn(to);
  });
  // The year is fetched as soon as a hand comes near, so that the first press already finds it.
  ['pointerover','touchstart','focusin'].forEach(function(on){nav.addEventListener(on,function(){get(years.indexOf(home[0])>=0?home[0]:years[0]).catch(function(){});},{once:true,passive:true});});
})();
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
