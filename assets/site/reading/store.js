// The reading list: works a reader chose to keep, held only in this browser.
const KEY = 'reading-list';
const WORK = /^authors\/[a-z0-9_-]+\/[a-z0-9_-]+\/$/;

export const isWork = path => typeof path === 'string' && WORK.test(path);
export const devanagari = value => String(value).replace(/\d/g, digit => '०१२३४५६७८९'[digit]);

/** Saved works, newest first. Unreadable or foreign entries are ignored. */
export function savedWorks() {
  try {
    const items = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(items)
      ? items.filter(item => isWork(item?.path) && typeof item.title === 'string')
      : [];
  } catch { return []; }
}

function write(items) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
    return true;
  } catch { return false; } // Storage may be blocked or full.
}

export const isSaved = path => savedWorks().some(item => item.path === path);

export function saveWork({path, title, author}) {
  const items = savedWorks();
  return items.some(item => item.path === path) || write([{path, title, author}, ...items]);
}

export const removeWork = path => write(savedWorks().filter(item => item.path !== path));

/** Follow changes made in another tab, and pages restored by Back. */
export function onChange(callback) {
  addEventListener('storage', event => { if (event.key === KEY || event.key === null) callback(); });
  addEventListener('pageshow', event => { if (event.persisted) callback(); });
}
