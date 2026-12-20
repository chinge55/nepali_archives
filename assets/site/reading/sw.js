// Registered only after a reader keeps a work offline. The network always comes
// first; saved copies are used when it fails, or is too slow to answer.
const PATIENCE = 4000;
let preferSavedUntil = 0;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', event => {
  const {request} = event;
  if (request.method !== 'GET' || request.headers.has('range')
      || new URL(request.url).origin !== self.location.origin) return;
  const page = request.mode === 'navigate';
  if (page || ['style', 'script', 'font', 'image'].includes(request.destination)) {
    event.respondWith(respond(request, page));
  }
});

async function respond(request, page) {
  // A search link adds ?pagefind-highlight to a page; asset versions must match.
  const saved = await caches.match(request, {ignoreSearch: page, ignoreVary: true});
  if (!saved) {
    try { return await fetch(request); } catch (error) {
      if (page) return unavailable();
      throw error;
    }
  }
  if (Date.now() < preferSavedUntil) return saved;
  const network = fetch(request).catch(() => null);
  const response = await Promise.race([network, new Promise(resolve => setTimeout(resolve, PATIENCE, null))]);
  if (response && response.status < 500) return response;
  preferSavedUntil = Date.now() + 30000; // Do not wait again for every font and style.
  return saved;
}

function unavailable() {
  const list = new URL('reading-list/', self.registration.scope).pathname;
  return new Response(`<!DOCTYPE html><html lang="ne"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>अफलाइन — नेपाली अभिलेख</title>
<style>:root{color-scheme:light dark;--bg:#fbfaf7;--fg:#1a1a1a;--link:#6a4b16}
@media(prefers-color-scheme:dark){:root{--bg:#15140f;--fg:#e7e3da;--link:#d8b15f}}
body{max-width:38rem;margin:15vh auto;padding:0 1.25rem;background:var(--bg);color:var(--fg);font:19px/1.85 "Noto Serif Devanagari",Georgia,serif}a{color:var(--link)}</style>
<h1>यो पृष्ठ अफलाइन उपलब्ध छैन</h1><p>इन्टरनेट जोडिएपछि फेरि प्रयास गर्नुहोस्।</p>
<p><a href="${list}">अफलाइन राखिएका कृति हेर्नुहोस्</a></p></html>`,
  {status: 503, headers: {'Content-Type': 'text/html; charset=utf-8'}});
}
