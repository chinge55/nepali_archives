// The question of age before a work for adults. The answer lasts for this tab only: on a phone
// that a family shares, the next reader is asked again.
(function () {
  var gate = document.querySelector('.age'), KEY = 'archive-age';
  if (!gate) return;
  var part = function (name) { return gate.querySelector(name); };
  var after = document.querySelector('.after-age'), sealed = after && after.querySelector('[data-sealed]');
  var answer = null;
  try { answer = sessionStorage.getItem(KEY); } catch (e) {}

  function keep(value) {
    answer = value;
    try { value ? sessionStorage.setItem(KEY, value) : sessionStorage.removeItem(KEY); } catch (e) {}
  }
  function show(state) {
    gate.classList.remove('ask', 'no', 'open');
    gate.classList.add(state);
    part('.age-ask').hidden = state !== 'ask';
    part('.age-no').hidden = state !== 'no';
    part('.age-bar').hidden = state !== 'open';
    after.hidden = state !== 'open';
    if (state !== 'open' && sealed) sealed.textContent = '';
  }
  async function open() {
    if (sealed) {
      if (!window.DecompressionStream) throw new Error('old');
      var reply = await fetch(sealed.dataset.sealed);
      if (!reply.ok) throw new Error('missing');
      var html = await new Response(reply.body.pipeThrough(new DecompressionStream('gzip'))).text();
      if (answer !== 'yes') return;      // closed again while the text was on its way
      sealed.innerHTML = html;
    }
    show('open');
  }
  async function yes(asked) {
    keep('yes');
    var trouble = part('.age-trouble');
    if (asked) trouble.textContent = 'पाठ खुल्दै छ…';
    try {
      await open();
      trouble.textContent = '';
      if (asked) { gate.scrollIntoView(); part('.age-bar button').focus({ preventScroll: true }); }
    } catch (e) {
      show('ask');
      trouble.textContent = e.message === 'old'
        ? 'यो ब्राउजर पुरानो भएकाले पाठ खोल्न सकेन। नयाँ ब्राउजरमा हेर्नुहोस्।'
        : 'पाठ आउन सकेन। इन्टरनेट जाँचेर फेरि थिच्नुहोस्।';
    }
  }
  gate.addEventListener('click', function (event) {
    var button = event.target.closest('[data-age]');
    if (!button) return;
    if (button.dataset.age === 'yes') yes(true);
    else if (button.dataset.age === 'no') { keep('no'); show('no'); part('.age-no h2').focus(); }
    else { keep(null); show('ask'); part('[data-age=no]').focus(); }
  });
  gate.querySelectorAll('button').forEach(function (button) { button.disabled = false; });
  if (answer === 'yes') yes(false);
  else if (answer === 'no') show('no');
  // Back must not bring an open text to a reader who has answered otherwise since.
  addEventListener('pageshow', function (event) {
    if (!event.persisted) return;
    var now = null;
    try { now = sessionStorage.getItem(KEY); } catch (e) {}
    if (now === answer) return;
    answer = now;
    now === 'yes' ? yes(false) : show(now === 'no' ? 'no' : 'ask');
  });
})();
