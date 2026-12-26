import { h, $, $$, toast } from './dom.js';
import { initI18n, applyTranslations, t } from './i18n.js';
import { icon } from './icons.js';
import { loadSettings, setting, saveSetting } from './settings.js';
import { linkPads } from './pad-types.js';
import { countEntries } from './db.js';
import { routineFromHash, isShareHash } from './routine.js';
import './arm.js';
import * as install from './install.js';
import { SOURCE_URL } from './config.js';
import { watchDisplay } from './display.js';
import * as today from './views/today.js';
import * as exercise from './views/exercise.js';
import * as historyView from './views/history.js';
import * as settings from './views/settings.js';

const VIEWS = { today, exercise, history: historyView, settings };
const DAY = 24 * 60 * 60 * 1000;

let renderToken = 0;

function route() {
  const [name, param] = location.hash.replace(/^#/, '').split('/');
  return VIEWS[name] ? { name, param } : { name: 'today', param: null };
}

async function render({ keepScroll = false } = {}) {
  const token = ++renderToken;
  const { name, param } = route();
  const view = VIEWS[name];
  const nodes = await view.render(param);
  if (token !== renderToken) return;

  const main = $('#view');
  const scroll = window.scrollY;
  const listScroll = $('.today-list')?.scrollTop || 0;
  main.replaceChildren(...[nodes].flat(Infinity).filter(Boolean));
  main.dataset.view = name;
  document.body.dataset.view = name;
  $('#view-title').textContent = view.title();
  document.title = `${view.title()} · pt`;
  for (const tab of $$('.tab')) {
    if (tab.dataset.view === name) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  fitToday();
  if (keepScroll) {
    window.scrollTo(0, scroll);
    const list = $('.today-list');
    if (list) list.scrollTop = listScroll;
  } else if (name === 'settings' && param) {
    document.getElementById(`settings-${param}`)?.scrollIntoView();
  } else {
    window.scrollTo(0, 0);
  }
  await showBanner();
}

// Keep Today's head fixed and scroll only the list, unless that would leave the list too short to use
// (small screens, large text, a banner showing): then the whole page scrolls as normal.
const MIN_LIST_PX = 120;
function fitToday() {
  const body = document.body;
  body.removeAttribute('data-fixed-head');
  if (body.dataset.view !== 'today') return;
  body.dataset.fixedHead = '';
  const list = $('.today-list');
  if (!list || list.clientHeight < MIN_LIST_PX) body.removeAttribute('data-fixed-head');
}

let pending = null;
function rerender() {
  clearTimeout(pending);
  pending = setTimeout(() => render({ keepScroll: true }), 30);
}

// text: a string, or an array of paragraphs (strings or nodes).
function banner(text, actions) {
  const el = $('#banner');
  el.replaceChildren(...[text].flat().map((p) => h('p', {}, p)), h('div', { class: 'banner-actions' }, actions.map((a) =>
    h('button', { type: 'button', class: `btn small ${a.kind || ''}`, onclick: a.onclick }, a.label))));
  el.hidden = false;
  fitToday();
}

function hideBanner() {
  $('#banner').hidden = true;
  fitToday();
}

async function showBanner() {
  if ($('#banner').dataset.update) return;
  if (!setting('welcomed')) {
    const actions = [{ label: t('welcome.ok'), kind: 'primary', onclick: async () => { await saveSetting('welcomed', true); hideBanner(); } }];
    if (!install.isStandalone()) {
      actions.unshift(install.canPrompt()
        ? { label: t('welcome.install'), onclick: () => install.prompt() }
        : { label: t('welcome.howToInstall'), onclick: () => { location.hash = '#settings/install'; } });
    }
    banner([
      h('strong', {}, t('welcome.title')),
      t('welcome.what'),
      [t('welcome.text'), ' ', h('a', { href: SOURCE_URL, target: '_blank', rel: 'noopener noreferrer' }, t('welcome.more'))],
    ], actions);
    return;
  }
  const last = setting('lastBackupAt');
  const snoozed = setting('backupNudgeSnoozedAt');
  const stale = !last || Date.now() - last > 7 * DAY;
  const quiet = snoozed && Date.now() - snoozed < 3 * DAY;
  if (stale && !quiet && route().name !== 'settings' && (await countEntries()) >= 10) {
    banner(last ? t('nudge.backupAgain') : t('nudge.backupFirst'), [
      { label: t('nudge.later'), onclick: async () => { await saveSetting('backupNudgeSnoozedAt', Date.now()); hideBanner(); } },
      { label: t('nudge.now'), kind: 'primary', onclick: () => { hideBanner(); location.hash = '#settings/backup'; } },
    ]);
    return;
  }
  hideBanner();
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then((registration) => {
    const offerUpdate = (worker) => {
      $('#banner').dataset.update = '1';
      banner(t('update.ready'), [{
        label: t('update.reload'),
        kind: 'primary',
        onclick: () => worker.postMessage('skipWaiting'),
      }]);
    };
    if (registration.waiting && navigator.serviceWorker.controller) offerUpdate(registration.waiting);
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(worker);
      });
    });
  }).catch(() => {});

  // Reload when an update takes over, but not on a first visit, when the first worker simply starts controlling the
  // page (that would interrupt whatever the user has just opened).
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || !hadController) return;
    reloading = true;
    location.reload();
  });
}

async function handleSharedRoutine() {
  if (!isShareHash(location.hash)) return false;
  const shared = await routineFromHash(location.hash);
  window.history.replaceState(null, '', `${location.pathname}#exercise`);
  if (shared) await exercise.importSharedRoutine(shared);
  else toast(t('share.unreadable'));
  return true;
}

async function start() {
  await loadSettings();
  if (!setting('padsLinked')) await linkPads();
  watchDisplay();
  await initI18n(setting('language') === 'auto' ? null : setting('language'));
  applyTranslations();
  for (const slot of $$('[data-icon]')) slot.append(icon(slot.dataset.icon));
  await exercise.ensureRoutines();

  $('#app').hidden = false;
  await handleSharedRoutine();
  await render();

  window.addEventListener('hashchange', async () => {
    await handleSharedRoutine();
    render();
  });
  document.addEventListener('pt:data', rerender);
  window.addEventListener('resize', fitToday);
  document.addEventListener('pt:display', fitToday);
  document.addEventListener('pt:settings', rerender);
  document.addEventListener('pt:installable', () => {
    if (!setting('welcomed')) showBanner();
    if (route().name === 'settings') rerender();
  });

  if (install.isStandalone()) navigator.storage?.persist?.();
  registerServiceWorker();
}

start().catch((err) => {
  console.error(err);
  document.body.append(h('p', { class: 'noscript' }, 'pt could not start. Your saved data has not been changed.'));
});
