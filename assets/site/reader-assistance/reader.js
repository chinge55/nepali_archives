const meta = document.querySelector('script[data-reader-work]').dataset;
const work = document.querySelector('article .work');
const passages = [...(work?.querySelectorAll(':scope > .stanza:not(.snum)') || [])]
  .filter(p => /\p{L}/u.test(p.textContent));
const poem = ['kavita', 'balkavita', 'khandakavya', 'mahakavya'].includes(meta.genre);
const wholeLabel = poem ? 'पूरै कविताको व्याख्या' : 'पूरै कृतिको व्याख्या';

function button(className, text, label = text) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = className;
  el.textContent = text;
  el.setAttribute('aria-label', label);
  return el;
}

const whole = button('ra-whole', wholeLabel);
document.querySelector('article .page-heading').append(whole);
const passageButtons = [];
const visibleMargins = new Set();
function viewport() {
  const v = window.visualViewport;
  const left = v?.offsetLeft || 0, top = v?.offsetTop || 0;
  return {left, top, right: left + (v?.width || innerWidth), bottom: top + (v?.height || innerHeight)};
}

function register(trigger, handler) {
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-controls', 'reader-note');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.addEventListener('click', handler);
}

// Keep the visible controls and their sticky positioning available immediately.
// Only create the dialog and its listeners after an explicit click or selection.
let dialog;
function loadDialog() {
  if (!dialog) {
    dialog = import('./dialog.js').then(module => module.createDialog({
      firstSelection, meta, work, passages, whole, wholeLabel, button, register, passageButtons, viewport,
    })).catch(error => {
      dialog = null;
      console.error(error);
      const message = document.createElement('span');
      message.setAttribute('role', 'alert');
      message.textContent = 'व्याख्या खोल्न सकिएन। पृष्ठ पुनः लोड गर्नुहोस्।';
      whole.after(message);
      document.removeEventListener('selectionchange', firstSelection);
      for (const control of [whole, ...passageButtons]) control.disabled = true;
      return null;
    });
  }
  return dialog;
}

async function open(trigger, index) {
  const note = await loadDialog();
  note?.open(trigger, index);
}

function firstSelection() {
  const selection = getSelection();
  if (!selection?.rangeCount || selection.isCollapsed ||
      !work.contains(selection.anchorNode) || !work.contains(selection.focusNode)) return;
  loadDialog().then(note => note?.readSelection());
}
document.addEventListener('selectionchange', firstSelection);

let frame;
function schedule() {
  if (!visibleMargins.size || frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    releasePassageButtons(viewport());
  });
}
window.addEventListener('resize', schedule);
window.addEventListener('scroll', schedule, {passive: true});
window.visualViewport?.addEventListener('resize', schedule);
window.visualViewport?.addEventListener('scroll', schedule);

register(whole, () => open(whole, -1));
passages.forEach((p, index) => {
  const kind = work.classList.contains('prose') ? 'अनुच्छेद' : 'पद्यांश';
  const label = kind + ' ' + (index + 1).toLocaleString('ne-NP') + ' बुझ्नुहोस्';
  const icon = button('ra-passage', '', label);
  icon.title = label;
  icon.addEventListener('pointerenter', event => p.classList.toggle('ra-hover', event.pointerType !== 'touch'));
  icon.addEventListener('pointerleave', () => p.classList.remove('ra-hover'));
  // Empty of text so copying across passages preserves the original wording.
  icon.innerHTML = '<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><path d="M3.5 3.5v13M7 5h9M7 9h7M7 13h5"/></svg>';
  const margin = document.createElement('span');
  margin.className = 'ra-margin';
  margin.append(icon);
  p.append(margin);
  passageButtons.push(icon);
  register(icon, () => open(icon, index));
});
// Each margin ends exactly where the following passage's button starts.
function sizeMargins() {
  if (!passageButtons.length) return;
  const starts = passageButtons.map(b => b.parentElement.getBoundingClientRect().top);
  const end = work.getBoundingClientRect().bottom;
  passageButtons.forEach((b, i) => {
    b.parentElement.style.height = Math.max(0, (starts[i + 1] ?? end) - starts[i]) + 'px';
  });
  schedule();
}

function releasePassageButtons(v) {
  const boundary = v.top + (v.bottom - v.top) / 3;
  const changes = [];
  for (const margin of visibleMargins) {
    const rect = margin.getBoundingClientRect();
    const b = margin.firstElementChild;
    const height = b.offsetHeight;
    // Slide the outgoing button off over the last button-height of approach.
    // offsetTop includes native stickiness and excludes our visual transform.
    const remaining = rect.bottom - boundary;
    const fraction = Math.max(0, Math.min(1, 1 - remaining / height));
    const distance = Math.max(0, rect.top + b.offsetTop + height - v.top);
    const lift = Math.ceil(fraction * distance);
    const transform = lift ? 'translateY(-' + lift + 'px)' : '';
    if (b.style.transform !== transform) changes.push([b, transform]);
  }
  for (const [b, transform] of changes) b.style.transform = transform;
}
if (passageButtons.length) {
  work.classList.add('ra-enabled');
  sizeMargins();
  if (window.ResizeObserver) new ResizeObserver(sizeMargins).observe(work);
  window.addEventListener('resize', sizeMargins);
  document.fonts.ready.then(sizeMargins);
  // The last button has no successor; its native sticky margin ends with the work.
  const margins = passageButtons.slice(0, -1).map(b => b.parentElement);
  if (window.IntersectionObserver) {
    const observer = new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        if (isIntersecting) visibleMargins.add(target);
        else {
          visibleMargins.delete(target);
          target.firstElementChild.style.transform = '';
        }
      }
      schedule();
    });
    for (const margin of margins) observer.observe(margin);
  } else {
    for (const margin of margins) visibleMargins.add(margin);
    schedule();
  }
}
