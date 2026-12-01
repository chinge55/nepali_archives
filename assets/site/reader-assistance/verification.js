// Loaded only when the Worker requests a browser check for an uncached explanation.
let library;
let loadId = 0;
function verificationError(code, detail) {
  return Object.assign(new Error(detail), {code});
}

function loadTurnstile() {
  if (library) return library;
  if (typeof window.turnstile?.render === 'function') return Promise.resolve(window.turnstile);
  library = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const callback = 'naReaderTurnstileReady' + (++loadId);
    function cleanup() {
      clearTimeout(timer);
      delete window[callback];
      script.onload = script.onerror = null;
    }
    function fail(reason) {
      cleanup();
      script.remove();
      library = undefined;
      reject(verificationError('verification_script', reason));
    }
    const timer = setTimeout(() => fail('Timed out loading the Cloudflare verification script.'), 45000);
    window[callback] = () => {
      if (typeof window.turnstile?.render !== 'function') {
        fail('Cloudflare verification script did not initialize.');
        return;
      }
      cleanup();
      resolve(window.turnstile);
    };
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=' + callback;
    script.async = true;
    script.onerror = () => fail('The browser could not load the script from challenges.cloudflare.com.');
    document.head.append(script);
  });
  return library;
}

export async function verification(sitekey, status, signal) {
  status.textContent = 'नयाँ व्याख्याका लागि जाँच हुँदै छ…';
  const api = await loadTurnstile();
  signal.throwIfAborted();
  const box = document.createElement('div');
  status.after(box);
  let widget, cancelled, timer;
  try {
    return await new Promise((resolve, reject) => {
      const fail = detail => reject(verificationError('verification_challenge', detail));
      cancelled = () => reject(signal.reason);
      signal.addEventListener('abort', cancelled, {once:true});
      let lastCode = '';
      timer = setTimeout(() => fail('The browser check timed out.' + (lastCode ? ' Cloudflare code ' + lastCode : '')), 180000);
      widget = api.render(box, {
        sitekey, action:'literary_explain', size:'compact', retry:'auto',
        callback:resolve,
        'error-callback': code => {
          lastCode = /^\d{6}$/.test(String(code)) ? String(code) : '';
          if (['110100','110110','110200','400020','400070'].includes(lastCode)) {
            fail('Cloudflare rejected the widget configuration (' + lastCode + ').');
            return true;
          }
          status.textContent = 'ब्राउजर जाँच फेरि प्रयास हुँदै छ…';
          return false; // Let the widget retry transient errors while it is mounted.
        },
        'expired-callback':() => fail('The browser verification expired.'),
        'timeout-callback':() => fail('The interactive browser check timed out.'),
      });
    });
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancelled);
    if (widget !== undefined) api.remove(widget);
    box.remove();
  }
}
