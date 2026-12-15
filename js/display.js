// Text size and the night display. At night (or always, if chosen) pt switches to dark, high-contrast colours and
// at least the "large" text size, so it can be read in the dark without glasses.

import { setting } from './settings.js';

const STEPS = ['normal', 'large', 'xlarge'];

function minutes(hhmm) {
  const [h, m] = String(hhmm || '0:0').split(':').map(Number);
  return h * 60 + m;
}

export function isNight(now = new Date()) {
  const mode = setting('nightDisplay');
  if (mode === 'always') return true;
  if (mode !== 'night') return false;
  const start = minutes(setting('nightStart'));
  const end = minutes(setting('nightEnd'));
  const current = now.getHours() * 60 + now.getMinutes();
  return start > end ? current >= start || current < end : current >= start && current < end;
}

export function applyDisplay() {
  const night = isNight();
  let size = STEPS.includes(setting('textSize')) ? setting('textSize') : 'normal';
  if (night && size === 'normal') size = 'large';

  const root = document.documentElement;
  const changed = root.dataset.size !== size || !!root.dataset.night !== night;
  root.dataset.size = size;
  if (night) root.dataset.night = '1';
  else delete root.dataset.night;

  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.dataset.day ??= meta.content;
    meta.content = night ? '#000000' : meta.dataset.day;
  }
  if (changed) document.dispatchEvent(new CustomEvent('pt:display'));
}

export function watchDisplay() {
  applyDisplay();
  setInterval(applyDisplay, 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') applyDisplay(); });
  document.addEventListener('pt:settings', applyDisplay);
}
