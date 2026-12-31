// Decorations only: the native textarea owns the text, caret and selection.
export function problemRanges(text, part, status, cells) {
  const ended = /^[\r\n/|।॥]/.test(text.slice(part.end));
  const range = syllable => ({ start: part.start + syllable.start, end: part.start + syllable.end });
  const last = cells.map(cell => cell.syllable).filter(Boolean).at(-1);
  // An unfinished line is normal while writing. Mark it only after a boundary.
  if (status === 'partial') return ended && last ? [range(last)] : [];
  if (status !== 'mismatch') return [];
  const merged = [];
  cells.forEach((cell, i) => {
    if (cell.kind !== 'off') return;
    // A missing syllable has no place of its own: the next one shows where it is missing.
    const syllable = cell.syllable || cells.slice(i + 1).find(c => c.syllable)?.syllable || (ended ? last : null);
    if (!syllable) return;
    const next = range(syllable), previous = merged.at(-1);
    if (previous && next.start <= previous.end) previous.end = Math.max(previous.end, next.end); else merged.push(next);
  });
  return merged;
}

// The hidden copy of the text gives the sheet its height, so that the page scrolls and the textarea never does.
export function createMarks(textarea, copy, layer) {
  let marks = [], frame;
  const node = () => copy.firstChild;
  function box(start, end) {
    const range = document.createRange(), length = node().length;
    range.setStart(node(), Math.min(start, length)); range.setEnd(node(), Math.min(end, length));
    const rects = range.getClientRects();
    return rects.length ? rects : [range.getBoundingClientRect()];
  }
  function draw() {
    frame = null;
    const origin = copy.getBoundingClientRect(), fragment = document.createDocumentFragment();
    for (const mark of origin.width ? marks : []) {
      const rects = [...box(mark.start, mark.end)].filter(rect => rect.width > .5);
      for (const rect of mark.sign ? rects.slice(-1) : rects) {
        const item = document.createElement(mark.sign ? 'i' : 'span');
        if (mark.sign) { item.className = 'ch-end' + (mark.off ? ' off' : ''); item.textContent = mark.sign; item.style.top = `${rect.top - origin.top + 3}px`; }
        else {
          item.className = 'ch-problem-underline'; item.dataset.start = mark.start; item.dataset.end = mark.end;
          item.style.cssText = `left:${rect.left - origin.left}px;top:${rect.bottom - origin.top - 3}px;width:${rect.width}px`;
        }
        fragment.append(item);
      }
    }
    layer.replaceChildren(fragment);
  }
  const schedule = () => { frame ||= requestAnimationFrame(draw); };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(schedule).observe(copy);
  document.fonts?.addEventListener('loadingdone', schedule);
  copy.textContent = '\u200b';
  return {
    follow(text) { const next = text + '\u200b'; if (copy.textContent !== next) copy.textContent = next; },
    // Stale analysis must never decorate a newer draft.
    update(text, next) { marks = text === textarea.value ? next : []; schedule(); },
    clear() { marks = []; layer.replaceChildren(); },
    // Where the line of the cursor ends. Measured by a letter, because a place between two letters belongs to the line
    // above when it is the first of its line, and has no box at all on a blank line: that one is counted from above.
    caret(position) {
      const text = node().data, broken = at => text[at] === '\n';
      let at = position;
      while (at > 0 && broken(at) && broken(at - 1)) at--;
      const style = getComputedStyle(copy), line = parseFloat(style.lineHeight);
      const bottom = !broken(at) ? box(at, at + 1)[0].bottom : at ? [...box(at - 1, at)].at(-1).bottom
        : copy.getBoundingClientRect().top + parseFloat(style.paddingTop) + line;
      return { bottom: bottom + (position - at) * line };
    },
  };
}
