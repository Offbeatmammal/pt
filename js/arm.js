// Arm → confirm, instead of a second dialog. A button with data-arm="<what will happen>":
//   First tap:  arms it (danger colour, label "<label> — tap again") and shows what will happen in a small bubble
//               beside it, announced once.
//   Second tap: goes ahead; the button's own click handler runs.
// Tapping elsewhere, resizing or waiting 8 seconds disarms it.

import { t } from './i18n.js';

const DISARM_AFTER_MS = 8000;

function placeBubble(bubble, button) {
  const margin = 8;
  const r = button.getBoundingClientRect();
  const b = bubble.getBoundingClientRect();
  const above = r.top - margin - b.height >= margin;
  const top = above ? r.top - margin - b.height : r.bottom + margin;
  const left = Math.min(Math.max(margin, r.left), window.innerWidth - margin - b.width);
  bubble.style.setProperty('top', `${Math.round(top)}px`);
  bubble.style.setProperty('left', `${Math.round(left)}px`);
}

document.addEventListener('click', (e) => {
  const button = e.target.closest('button[data-arm]');
  if (!button || button.classList.contains('armed')) return;
  e.preventDefault();
  e.stopPropagation();

  const original = button.textContent;
  button.classList.add('armed');
  button.textContent = t('arm.label', { label: original.trim() });

  // Inside a modal <dialog>, only the dialog's own content is visible above the backdrop.
  const host = button.closest('dialog') || document.body;
  const bubble = document.createElement('div');
  bubble.className = 'arm-bubble';
  bubble.setAttribute('role', 'status');
  bubble.textContent = t('arm.bubble', { what: button.dataset.arm.replace(/[.\s]*$/, '') });
  host.append(bubble);
  placeBubble(bubble, button);

  const stop = new AbortController();
  const disarm = () => {
    stop.abort();
    clearTimeout(timer);
    bubble.remove();
    button.classList.remove('armed');
    button.textContent = original;
  };
  const timer = setTimeout(disarm, DISARM_AFTER_MS);
  const { signal } = stop;
  // On click, not pointerdown: disarming relabels the button, and a layout shift mid-tap would move what's under the finger.
  document.addEventListener('click', (event) => { if (!button.contains(event.target)) disarm(); }, { signal, capture: true });
  window.addEventListener('resize', disarm, { signal, once: true });
  button.closest('dialog')?.addEventListener('close', disarm, { signal, once: true });
}, true);
