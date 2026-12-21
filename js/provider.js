// provider/index.html (served at /provider/): for physios and other clinicians. Keep a library of exercise plans in this browser, adjust one in the
// consult, and hand it to the patient as a QR code, link or printed handout. The plan travels inside the link
// (after the #), so nothing is uploaded and no patient details are involved.

import { h, svg, $, toast, downloadBlob } from './dom.js';
import { initI18n, applyTranslations, t } from './i18n.js';
import { icon } from './icons.js';
import { sheet } from './dialogs.js';
import { getValue, setValue } from './db.js';
import { loadSettings, setting } from './settings.js';
import { watchDisplay } from './display.js';
import { starterRoutine, blankStep, cleanRoutine, routineSeconds, shareLink, qrLink } from './routine.js';
import { editRoutineSheet, stepLibrary } from './routine-editor.js';
import { describeStep } from './player.js';
import { qrCode } from './qr.js';
import { dayKey } from './summary.js';
import './arm.js';

const PLANS_KEY = 'clinicianPlans';
const APP_URL = new URL('../', import.meta.url).href;

let plans = [];

async function loadPlans() {
  plans = (await getValue(PLANS_KEY)) || [];
  if (!plans.length) {
    plans = [{ ...starterRoutine(), sessions: 3 }];
    await savePlans();
  }
}

async function savePlans() {
  await setValue(PLANS_KEY, plans);
}

function duration(seconds) {
  return t('routine.duration', { minutes: Math.floor(seconds / 60), seconds: String(seconds % 60).padStart(2, '0') });
}

function qrSvg(text, className = 'qr') {
  const code = qrCode(text);
  const quiet = 4;
  const size = code.size + quiet * 2;
  let d = '';
  for (let y = 0; y < code.size; y++) {
    for (let x = 0; x < code.size; x++) if (code.dark(x, y)) d += `M${x + quiet} ${y + quiet}h1v1h-1z`;
  }
  return svg('svg', { class: className, viewBox: `0 0 ${size} ${size}`, role: 'img', 'aria-label': t('provider.qrLabel'), 'shape-rendering': 'crispEdges' },
    svg('rect', { width: size, height: size, fill: '#ffffff' }),
    svg('path', { d, fill: '#000000' }));
}

async function edit(plan, isNew = false) {
  const result = await editRoutineSheet(plan, {
    clinician: true,
    title: isNew ? t('provider.newPlan') : t('provider.editPlan'),
    canDelete: !isNew,
    onDelete: async () => {
      plans = plans.filter((p) => p.id !== plan.id);
      await savePlans();
      return 'deleted';
    },
    library: stepLibrary(plans),
  });
  if (result && result !== 'deleted') {
    const index = plans.findIndex((p) => p.id === result.id);
    if (index >= 0) plans[index] = result;
    else plans.unshift(result);
    await savePlans();
    toast(t('provider.saved'));
    render();
    return result;
  }
  if (result === 'deleted') {
    toast(t('provider.deleted'));
    render();
  }
  return null;
}

async function duplicate(plan) {
  const copy = { ...structuredClone(plan), id: crypto.randomUUID(), name: t('provider.copyName', { name: plan.name }) };
  await edit(copy, true);
}

function printHandout(plan, url) {
  const report = $('#report');
  report.replaceChildren(h('article', { class: 'handout' },
    h('h1', {}, plan.name),
    plan.note && h('p', { class: 'handout-note' }, plan.note),
    plan.sessions && h('p', { class: 'strong' }, t('provider.handoutSessions', { count: plan.sessions })),
    h('table', {},
      h('thead', {}, h('tr', {}, [t('provider.col.step'), t('editor.reps'), t('editor.on'), t('editor.off'), t('editor.effort'), t('editor.note')].map((c) => h('th', {}, c)))),
      h('tbody', {}, plan.steps.map((s, i) => h('tr', {},
        h('td', {}, s.label || t('player.stepN', { n: i + 1 })), h('td', {}, s.reps), h('td', {}, s.on), h('td', {}, s.off), h('td', {}, `${s.effort}%`), h('td', {}, s.note))))),
    h('p', {}, t('routine.totals', { steps: plan.steps.length, time: duration(routineSeconds(plan)) })),
    h('div', { class: 'handout-qr' },
      qrSvg(url, 'qr qr-print'),
      h('div', {},
        h('h2', {}, t('provider.handoutScan')),
        h('p', {}, t('provider.handoutHow')),
        h('p', { class: 'handout-privacy' }, t('provider.handoutPrivacy')))),
  ));
  // Browsers name a saved PDF after the page title, so use the plan's name.
  const title = document.title;
  document.title = plan.name || t('provider.title');
  document.body.classList.add('printing');
  const done = () => {
    document.body.classList.remove('printing');
    document.title = title;
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  window.print();
}

async function share(plan) {
  const [url, qrUrl] = await Promise.all([shareLink(plan, APP_URL), qrLink(plan, APP_URL)]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast(t('share.copied'));
    } catch {
      toast(t('provider.copyFailed'));
    }
  };
  const systemShare = async () => {
    try {
      await navigator.share({ title: plan.name, text: t('share.text', { name: plan.name }), url });
    } catch (err) {
      if (err.name !== 'AbortError') copy();
    }
  };
  await sheet({
    title: t('provider.shareTitle', { name: plan.name }),
    className: 'sheet-tall sheet-share',
    body: [
      h('div', { class: 'qr-box' }, qrSvg(qrUrl)),
      h('p', { class: 'small center' }, t('provider.scanHelp')),
      h('div', { class: 'button-column' },
        h('button', { type: 'button', class: 'btn', onclick: copy }, t('provider.copyLink')),
        navigator.share && h('button', { type: 'button', class: 'btn', onclick: systemShare }, icon('share'), t('provider.shareLink')),
        h('button', { type: 'button', class: 'btn', onclick: () => printHandout(plan, qrUrl) }, t('provider.print'))),
      h('p', { class: 'muted small' }, t('provider.privacyLink')),
    ],
    actions: [{ label: t('common.done'), value: true, kind: 'primary' }],
  });
}

function exportPlans() {
  const data = JSON.stringify({ format: 'pt-plans', version: 1, exportedAt: new Date().toISOString(), plans }, null, 2);
  downloadBlob(new Blob([data], { type: 'application/json' }), `pt-plans-${dayKey(Date.now())}.json`);
}

function importPlans() {
  const input = h('input', { type: 'file', accept: '.json,application/json' });
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data?.format !== 'pt-plans' || !Array.isArray(data.plans)) throw new Error('format');
      const incoming = data.plans.map(cleanRoutine).filter(Boolean);
      for (const plan of incoming) {
        const index = plans.findIndex((p) => p.id === plan.id);
        if (index >= 0) plans[index] = plan;
        else plans.push(plan);
      }
      await savePlans();
      toast(t('provider.imported', { count: incoming.length }));
      render();
    } catch {
      toast(t('provider.importFailed'));
    }
  }, { once: true });
  input.click();
}

function planCard(plan) {
  return h('li', { class: 'card plan' },
    h('h2', { class: 'routine-name' }, plan.name),
    h('p', { class: 'muted small' },
      t('routine.totals', { steps: plan.steps.length, time: duration(routineSeconds(plan)) }),
      plan.sessions ? ` · ${t('provider.perDay', { count: plan.sessions })}` : ''),
    h('ol', { class: 'routine-steps compact' }, plan.steps.map((step, i) =>
      h('li', {}, h('strong', {}, step.label || t('player.stepN', { n: i + 1 })), h('span', {}, describeStep(step))))),
    plan.note && h('p', { class: 'routine-note' }, plan.note),
    h('div', { class: 'button-row' },
      h('button', { type: 'button', class: 'btn primary', onclick: () => share(plan) }, icon('share'), t('provider.share')),
      h('button', { type: 'button', class: 'btn', onclick: () => edit(plan) }, icon('edit'), t('exercise.edit')),
      h('button', { type: 'button', class: 'btn', onclick: () => duplicate(plan) }, icon('plus'), t('provider.duplicate'))));
}

function render() {
  const fresh = () => ({ id: crypto.randomUUID(), name: t('routine.newName'), steps: [blankStep()] });
  $('#view').replaceChildren(
    h('section', { class: 'card' },
      h('p', {}, t('provider.intro')),
      h('p', { class: 'muted small' }, t('provider.privacy'))),
    h('button', {
      type: 'button',
      class: 'btn primary big',
      onclick: async () => { const plan = await edit(fresh(), true); if (plan) share(plan); },
    }, icon('plus'), t('provider.newPlan')),
    h('h2', { class: 'section-title' }, t('provider.plans', { count: plans.length })),
    h('ul', { class: 'plans' }, plans.map(planCard)),
    h('section', { class: 'card settings-section' },
      h('h2', { class: 'section-title' }, t('provider.library')),
      h('p', { class: 'small' }, t('provider.libraryHelp')),
      h('div', { class: 'button-row' },
        h('button', { type: 'button', class: 'btn', onclick: exportPlans }, t('provider.export')),
        h('button', { type: 'button', class: 'btn', onclick: importPlans }, t('provider.import')))),
    h('p', { class: 'muted small center' }, h('a', { href: APP_URL }, t('provider.backToApp'))),
  );
}

async function start() {
  await loadSettings();
  watchDisplay();
  await initI18n(setting('language') === 'auto' ? null : setting('language'));
  applyTranslations();
  document.title = t('provider.title');
  await loadPlans();
  $('#app').hidden = false;
  render();
  navigator.serviceWorker?.register(new URL('../sw.js', import.meta.url)).catch(() => {});
}

start().catch((err) => {
  console.error(err);
  document.body.append(h('p', { class: 'noscript' }, 'This page could not start.'));
});
