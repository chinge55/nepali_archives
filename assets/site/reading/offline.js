// Offline copies. Each work has its own cache, completed by a record written last;
// styles, fonts and scripts are shared. sw.js serves them when the network cannot.
const PREFIX = 'reading-offline:';
const SHARED = 'reading-offline-shared';
const root = new URL('../../', import.meta.url);
const recordUrl = path => new URL('reading/offline-record/' + path, root).href;

export const supported = 'caches' in globalThis && 'serviceWorker' in navigator;

/** The {path, title, author, pages, bytes} record of a complete copy, or null. */
export async function offlineCopy(path) {
  if (!supported || !await caches.has(PREFIX + path)) return null;
  const record = await (await caches.open(PREFIX + path)).match(recordUrl(path));
  return record ? record.json() : null;
}

export async function offlineCopies() {
  if (!supported) return [];
  const names = (await caches.keys()).filter(name => name.startsWith(PREFIX));
  return (await Promise.all(names.map(name => offlineCopy(name.slice(PREFIX.length))))).filter(Boolean);
}

export async function removeOffline(path) {
  if (!supported) return;
  await caches.delete(PREFIX + path);
  if ((await caches.keys()).some(name => name.startsWith(PREFIX))) return;
  await caches.delete(SHARED);
  await (await navigator.serviceWorker.getRegistration(root.href))?.unregister();
}

async function get(url, signal, options = {}) {
  const response = await fetch(url, {signal, ...options});
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response;
}

const keep = (body, response) => new Response(body, {
  headers: {'Content-Type': response.headers.get('Content-Type') || 'application/octet-stream'},
});

async function pool(items, task) {
  const queue = [...items];
  await Promise.all(Array.from({length: 4}, async () => {
    while (queue.length) await task(queue.shift());
  }));
}

const local = url => url.origin === root.origin && url.href.startsWith(root.href);

// Explanations need the network, so their scripts are not kept. Their stylesheet is:
// a missing one would hold back the whole page on a stalled connection.
function pageAssets(html, base) {
  const page = new DOMParser().parseFromString(html, 'text/html');
  const links = page.querySelectorAll('link[rel~=stylesheet][href], link[rel~=icon][href], script[src]');
  const urls = [...links].map(el => new URL(el.getAttribute('href') || el.getAttribute('src'), base))
    .filter(url => local(url) && !/\/reader-assistance\/.*\.js$/.test(url.pathname));
  // Reading modules import each other from one content-hashed folder.
  for (const url of [...urls]) {
    if (/\/reading\/[^/]+\/\w+\.js$/.test(url.pathname)) {
      urls.push(...['store.js', 'offline.js'].map(name => new URL(name, url)));
    }
  }
  return {page, urls: urls.map(url => url.href)};
}

async function keepAssets(urls, signal) {
  const cache = await caches.open(SHARED);
  let bytes = 0;
  await pool(urls, async url => {
    const response = await get(url, signal);
    const body = await response.blob();
    bytes += body.size;
    await cache.put(url, keep(body, response));
    if (!new URL(url).pathname.endsWith('.css')) return;
    // Fonts and logo drawings: a missing one changes appearance, not the text.
    const found = [...(await body.text()).matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)]
      .map(match => new URL(match[1], url)).filter(local).map(item => item.href);
    for (const item of new Set(found)) {
      try {
        const asset = await get(item, signal);
        const data = await asset.blob();
        bytes += data.size;
        await cache.put(item, keep(data, asset));
      } catch (error) {
        if (signal?.aborted || error.name === 'QuotaExceededError') throw error;
      }
    }
  });
  return bytes;
}

async function activate() {
  await navigator.serviceWorker.register(new URL('sw.js', root), {scope: root.pathname});
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(reject, 15000, new Error('service worker')); });
  try { await Promise.race([navigator.serviceWorker.ready, late]); } finally { clearTimeout(timer); }
}

/** Keep a work, all its sections and what they need to display. */
export async function saveOffline({path, title, author}, {signal, progress = () => {}} = {}) {
  await caches.delete(PREFIX + path);
  const cache = await caches.open(PREFIX + path);
  try {
    await activate();
    signal?.throwIfAborted();
    const work = new URL(path, root).href;
    const assets = new Set();
    let bytes = 0, done = 0;
    const keepPage = async (url, target) => {
      const response = await get(url, signal, {cache: 'no-cache'});
      const html = await response.text();
      const found = pageAssets(html, url);
      found.urls.forEach(item => assets.add(item));
      await target.put(url, keep(html, response));
      bytes += new Blob([html]).size;
      return found.page;
    };
    const page = await keepPage(work, cache);
    const sections = [...page.querySelectorAll('ol.toc a[href]')]
      .map(el => new URL(el.getAttribute('href'), work).href).filter(url => url.startsWith(work));
    const total = sections.length + 1;
    progress(++done, total);
    await pool(new Set(sections), async url => {
      await keepPage(url, cache);
      progress(++done, total);
    });
    await keepPage(new URL('reading-list/', root).href, await caches.open(SHARED));
    bytes += await keepAssets(assets, signal);
    signal?.throwIfAborted();
    const record = {path, title, author, pages: total, bytes};
    await cache.put(recordUrl(path), new Response(JSON.stringify(record), {headers: {'Content-Type': 'application/json'}}));
    return record;
  } catch (error) {
    await removeOffline(path);
    throw error;
  }
}
