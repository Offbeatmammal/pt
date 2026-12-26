import { h, toast, offerFile } from '../dom.js';
import { t, formatDateTime, formatNumber, formatTime } from '../i18n.js';
import { icon } from '../icons.js';
import { LANGUAGES } from '../languages.js';
import { sheet, confirmSheet, choiceSheet, passphraseSheet } from '../dialogs.js';
import { setting, saveSetting, units, loadSettings } from '../settings.js';
import { defaultUnits, fromMl, toMl, unitSymbol } from '../units.js';
import { remindersCalendar } from '../ics.js';
import * as backup from '../backup.js';
import { entriesForRange, shareCsv, shareXlsx, printReport } from '../export.js';
import { eraseEverything, countEntries } from '../db.js';
import { VERSION, SOURCE_URL, DONATE_URL, BITCOIN_ADDRESS } from '../config.js';
import * as install from '../install.js';
import { padSettings } from '../pads.js';
import { linkPads } from '../pad-types.js';

export const title = () => t('nav.settings');

let reportDays = 14;

// Steps to add pt to the home screen, per browser; the one for this device starts open.
function installSection() {
  if (install.isStandalone()) return null;
  const mine = install.platform();
  const guides = [
    ['ios', 'install.iosTitle', ['install.ios1', 'install.ios2', 'install.ios3']],
    ['android', 'install.androidTitle', ['install.android1', 'install.android2']],
    ['samsung', 'install.samsungTitle', ['install.samsung1', 'install.samsung2']],
    ['firefox', 'install.firefoxTitle', ['install.firefox1']],
  ];
  return section('install', t('install.title'),
    h('p', { class: 'small' }, t('welcome.what'), ' ',
      h('a', { href: SOURCE_URL, target: '_blank', rel: 'noopener noreferrer' }, t('welcome.more'))),
    h('p', { class: 'small' }, t('install.why')),
    install.canPrompt() && h('button', {
      type: 'button',
      class: 'btn primary',
      onclick: async () => { if (await install.prompt()) toast(t('install.done')); },
    }, t('install.now')),
    guides.map(([id, title, steps]) => h('details', { class: 'install-guide', open: id === mine },
      h('summary', {}, t(title)),
      h('ol', {}, steps.map((key) => h('li', {}, t(key)))))),
    h('p', { class: 'muted small' }, t('install.inAppBrowser')));
}

function support() {
  if (!DONATE_URL && !BITCOIN_ADDRESS) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(BITCOIN_ADDRESS);
      toast(t('support.copied'));
    } catch {
      toast(t('support.copyFailed'));
    }
  };
  return h('div', { class: 'support' },
    h('h3', { class: 'field-label' }, t('support.title')),
    h('p', { class: 'small' }, t('support.text')),
    BITCOIN_ADDRESS && [
      h('p', { class: 'small strong' }, t('support.bitcoin')),
      h('p', { class: 'address mono', translate: 'no' }, BITCOIN_ADDRESS),
      h('div', { class: 'button-row' },
        h('button', { type: 'button', class: 'btn small', onclick: copy }, t('support.copy')),
        h('a', { class: 'btn small', href: `bitcoin:${BITCOIN_ADDRESS}` }, t('support.openWallet'))),
    ],
    DONATE_URL && h('a', { class: 'btn', href: DONATE_URL, rel: 'noopener noreferrer', target: '_blank' }, t('about.donate')),
    h('p', { class: 'muted small' }, t('support.share')));
}

function section(id, heading, ...children) {
  return h('section', { class: 'card settings-section', id: `settings-${id}`, 'aria-labelledby': `h-${id}` },
    h('h2', { class: 'section-title', id: `h-${id}` }, heading), children);
}

function select(id, label, options, value, onChange) {
  const el = h('select', { id }, options.map(([v, text]) => h('option', { value: v, selected: v === value }, text)));
  el.addEventListener('change', () => onChange(el.value));
  return h('label', { class: 'field', for: id }, h('span', {}, label), el);
}

function number(id, label, value, { min, max, step }, onChange) {
  const el = h('input', { id, type: 'number', inputmode: 'decimal', min, max, step, value });
  el.addEventListener('change', () => {
    const n = parseFloat(el.value);
    if (Number.isFinite(n) && n >= min && n <= max) onChange(n);
    else el.value = value;
  });
  return h('label', { class: 'field', for: id }, h('span', {}, label), el);
}

function formatClock(hhmm) {
  const [hh, mm] = hhmm.split(':').map(Number);
  const d = new Date();
  d.setHours(hh, mm, 0, 0);
  return formatTime(d);
}

function timeField(id, label, key) {
  const input = h('input', { type: 'time', id, value: setting(key) });
  input.addEventListener('change', () => { if (input.value) saveSetting(key, input.value); });
  return h('label', { class: 'field', for: id }, h('span', {}, label), input);
}

function timeList(key, label) {
  const times = [...(setting(key) || [])];
  const save = () => saveSetting(key, times.filter(Boolean).sort());
  const list = h('ul', { class: 'time-list', 'aria-label': label });
  const redraw = () => {
    list.replaceChildren(...times.map((time, i) => {
      const input = h('input', { type: 'time', value: time, 'aria-label': label });
      input.addEventListener('change', () => { times[i] = input.value; save(); });
      return h('li', {}, input, h('button', {
        type: 'button', class: 'btn small quiet', 'aria-label': t('reminders.removeTime'),
        onclick: () => { times.splice(i, 1); save(); },
      }, '×'));
    }));
  };
  redraw();
  return h('div', { class: 'field' },
    h('span', {}, label),
    list,
    h('button', {
      type: 'button', class: 'btn small',
      onclick: () => { if (times.length < 12) { times.push('12:00'); save(); } },
    }, icon('plus'), t('reminders.addTime')));
}

async function addToCalendar() {
  const which = await choiceSheet({
    title: t('reminders.which'),
    choices: [
      { label: t('reminders.exerciseOnly'), value: 'exercise' },
      { label: t('reminders.both'), value: 'both', kind: 'primary' },
    ],
  });
  if (!which) return;
  const blob = remindersCalendar({
    exerciseTimes: setting('exerciseTimes'),
    drinkTimes: which === 'both' ? setting('drinkTimes') : [],
    appUrl: location.href.split('#')[0],
  });
  await offerFile(blob, 'pt-reminders.ics', t('ics.calendarName'));
}

const lockChanged = () => document.dispatchEvent(new CustomEvent('pt:settings', { detail: { key: 'backupKey' } }));

// The remembered key if there is one; otherwise asks for a passphrase (offering to remember it).
async function getLock(title, message) {
  const saved = await backup.savedLock();
  if (saved) return saved;
  return askLock(title, message);
}

async function askLock(title, message) {
  const answer = await passphraseSheet({ title, message, confirm: true, remember: true });
  if (!answer) return null;
  const lock = await backup.makeLock(answer.passphrase, { remember: answer.remember });
  lockChanged();
  return lock;
}

async function changePassphrase() {
  await askLock(t('backup.changeTitle'), t('backup.changeMessage'));
}

async function forgetPassphrase() {
  await backup.forgetLock();
  lockChanged();
  toast(t('backup.forgotten'));
}

async function doBackup(link) {
  const lock = await getLock(t('backup.saveTitle'), t('backup.saveMessage'));
  if (!lock) return;
  try {
    const result = await backup.saveBackup(lock, { link });
    if (result === 'saved' || result === 'shared' || result === 'downloaded') toast(t('backup.saved'));
  } catch (err) {
    toast(t('backup.failed'));
    console.error(err);
  }
}

async function doUpdateLinked() {
  const lock = await getLock(t('backup.updateTitle'), t('backup.updateMessage'));
  if (!lock) return;
  try {
    const result = await backup.updateLinkedFile(lock);
    if (result === 'saved') toast(t('backup.saved'));
  } catch (err) {
    toast(t('backup.failed'));
    console.error(err);
  }
}

function pickFile() {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept: '.json,application/json' });
    input.addEventListener('change', () => resolve(input.files[0] || null), { once: true });
    input.addEventListener('cancel', () => resolve(null), { once: true });
    input.click();
  });
}

async function doRestore() {
  const file = await pickFile();
  if (!file) return;
  let envelope;
  try {
    envelope = backup.readEnvelope(await file.text());
  } catch (err) {
    toast(t(`backup.error.${err.code || 'notBackup'}`));
    return;
  }
  let data = await backup.decryptWithSaved(envelope);
  while (!data) {
    const pass = await passphraseSheet({ title: t('backup.restoreTitle'), message: t('backup.restoreMessage', { name: file.name }) });
    if (!pass) return;
    try {
      data = await backup.decrypt(envelope, pass);
      break;
    } catch (err) {
      toast(t(`backup.error.${err.code || 'notBackup'}`));
      if (err.code !== 'wrongPassphrase') return;
    }
  }
  const existing = await countEntries();
  const mode = existing
    ? await choiceSheet({
      title: t('backup.modeTitle'),
      message: t('backup.modeMessage', { count: data.entries?.length || 0, existing }),
      choices: [
        { label: t('backup.replace'), value: 'replace', kind: 'danger' },
        { label: t('backup.merge'), value: 'merge', kind: 'primary' },
      ],
    })
    : 'replace';
  if (!mode) return;
  try {
    const count = await backup.restore(data, mode);
    await loadSettings();
    await linkPads();
    document.dispatchEvent(new CustomEvent('pt:settings', { detail: { key: '*' } }));
    toast(t('backup.restored', { count }));
  } catch (err) {
    toast(t(`backup.error.${err.code || 'notBackup'}`));
  }
}

async function doErase() {
  const first = await confirmSheet({ title: t('erase.title'), message: t('erase.message'), ok: t('erase.ok'), danger: true });
  if (!first) return;
  const typed = h('input', { type: 'text', id: 'erase-confirm', autocomplete: 'off' });
  const word = t('erase.word');
  const ok = await sheet({
    title: t('erase.confirmTitle'),
    body: [h('label', { class: 'field', for: 'erase-confirm' }, h('span', {}, t('erase.typeWord', { word })), typed)],
    actions: [
      { label: t('common.cancel'), value: false },
      { label: t('erase.ok'), kind: 'danger', handler: () => (typed.value.trim().toLowerCase() === word.toLowerCase() ? true : false) },
    ],
  });
  if (!ok) return;
  await eraseEverything();
  await loadSettings();
  location.hash = '#today';
  location.reload();
}

async function storageStatus() {
  const persisted = await navigator.storage?.persisted?.();
  const estimate = await navigator.storage?.estimate?.();
  const used = estimate ? formatNumber(estimate.usage / 1024, { maximumFractionDigits: 0 }) : null;
  const status = h('p', { class: 'small' }, persisted ? t('storage.persisted') : t('storage.notPersisted'));
  const items = [status];
  if (used) items.push(h('p', { class: 'muted small' }, t('storage.used', { kb: used })));
  if (!persisted && navigator.storage?.persist) {
    items.push(h('button', {
      type: 'button', class: 'btn small',
      onclick: async () => {
        const granted = await navigator.storage.persist();
        toast(granted ? t('storage.persisted') : t('storage.declined'));
        status.textContent = granted ? t('storage.persisted') : t('storage.notPersisted');
      },
    }, t('storage.ask')));
  }
  return items;
}

export async function render() {
  const u = units();
  const autoUnits = defaultUnits() === 'us' ? t('settings.unitsUs') : t('settings.unitsMetric');
  const linked = await backup.linkedFile();
  const remembered = !!(await backup.savedLock());
  const last = setting('lastBackupAt');

  return [
    installSection(),
    section('display', t('settings.display'),
      select('s-units', t('settings.units'), [
        ['auto', t('settings.unitsAuto', { detected: autoUnits })],
        ['metric', t('settings.unitsMetric')],
        ['us', t('settings.unitsUs')],
      ], setting('units'), (v) => saveSetting('units', v)),
      select('s-lang', t('settings.language'), [
        ['auto', t('settings.languageAuto')],
        ...Object.entries(LANGUAGES),
      ], setting('language'), async (v) => { await saveSetting('language', v); location.reload(); }),
      select('s-size', t('settings.textSize'), [
        ['normal', t('settings.sizeNormal')],
        ['large', t('settings.sizeLarge')],
        ['xlarge', t('settings.sizeXlarge')],
      ], setting('textSize'), (v) => saveSetting('textSize', v)),
      select('s-night', t('settings.night'), [
        ['night', t('settings.nightScheduled', { from: formatClock(setting('nightStart')), to: formatClock(setting('nightEnd')) })],
        ['always', t('settings.nightAlways')],
        ['off', t('settings.nightOff')],
      ], setting('nightDisplay'), (v) => saveSetting('nightDisplay', v)),
      setting('nightDisplay') === 'night' && h('div', { class: 'time-pair' },
        timeField('s-night-start', t('settings.nightStart'), 'nightStart'),
        timeField('s-night-end', t('settings.nightEnd'), 'nightEnd')),
      h('p', { class: 'muted small' }, t('settings.nightHelp')),
      (() => {
        const box = h('input', { type: 'checkbox', role: 'switch', id: 's-sound', checked: setting('sound') !== false });
        box.addEventListener('change', () => saveSetting('sound', box.checked));
        return h('label', { class: 'toggle', for: 's-sound' }, h('span', {}, t('settings.sound')), box);
      })()),

    section('goals', t('settings.goals'),
      number('s-fluid', t('settings.fluidGoal', { unit: unitSymbol(u) }), fromMl(setting('fluidGoalMl'), u),
        u === 'us' ? { min: 8, max: 170, step: 1 } : { min: 250, max: 5000, step: 50 },
        (v) => saveSetting('fluidGoalMl', toMl(v, u))),
      h('p', { class: 'muted small' }, t('settings.fluidGoalHelp')),
      number('s-sessions', t('settings.sessionsGoal'), setting('sessionsGoal'), { min: 0, max: 10, step: 1 },
        (v) => saveSetting('sessionsGoal', Math.round(v)))),

    section('pads', t('pad.sectionTitle'), ...padSettings()),

    section('reminders', t('reminders.title'),
      h('p', { class: 'small' }, t('reminders.explain')),
      timeList('exerciseTimes', t('reminders.exerciseTimes')),
      timeList('drinkTimes', t('reminders.drinkTimes')),
      h('button', { type: 'button', class: 'btn primary', onclick: addToCalendar }, t('reminders.add')),
      h('p', { class: 'muted small' }, t('reminders.changing'))),

    section('backup', t('backup.title'),
      h('p', { class: 'small' }, t('backup.explain')),
      h('p', { class: 'small strong' }, last ? t('backup.last', { when: formatDateTime(last) }) : t('backup.never')),
      h('div', { class: 'button-column' },
        linked && h('button', { type: 'button', class: 'btn primary', onclick: doUpdateLinked }, t('backup.updateLinked', { name: linked.name })),
        backup.canLinkFile()
          ? h('button', { type: 'button', class: `btn${linked ? '' : ' primary'}`, onclick: () => doBackup(true) }, t('backup.saveToFile'))
          : h('button', { type: 'button', class: 'btn primary', onclick: () => doBackup(false) }, t('backup.save')),
        h('button', { type: 'button', class: 'btn', onclick: doRestore }, t('backup.restore'))),
      remembered && h('p', { class: 'muted small' }, t('backup.usingSaved')),
      remembered && h('div', { class: 'button-row' },
        h('button', { type: 'button', class: 'btn small', onclick: changePassphrase }, t('backup.changePassphrase')),
        h('button', { type: 'button', class: 'btn small', onclick: forgetPassphrase }, t('backup.forgetPassphrase'))),
      h('p', { class: 'muted small' }, backup.canLinkFile() ? t('backup.whereDesktop') : t('backup.wherePhone'))),

    section('reports', t('report.sectionTitle'),
      h('p', { class: 'small' }, t('report.explain')),
      select('s-range', t('report.range.label'), [7, 14, 30, 90, 0].map((d) => [String(d), d ? t('report.range.days', { count: d }) : t('report.range.all')]),
        String(reportDays), (v) => { reportDays = Number(v); }),
      h('div', { class: 'button-column' },
        h('button', { type: 'button', class: 'btn', onclick: async () => printReport(await entriesForRange(reportDays), reportDays ? t('report.range.days', { count: reportDays }) : t('report.range.all')) }, t('report.print')),
        h('button', { type: 'button', class: 'btn', onclick: async () => shareXlsx(await entriesForRange(reportDays)) }, t('report.excel')),
        h('button', { type: 'button', class: 'btn', onclick: async () => shareCsv(await entriesForRange(reportDays)) }, t('report.csv')))),

    section('storage', t('storage.title'), ...(await storageStatus())),

    section('about', t('about.title'),
      h('p', { class: 'small' }, t('about.privacy')),
      h('p', { class: 'small' }, t('about.medical')),
      h('p', { class: 'small' }, h('a', { href: 'provider/' }, t('about.clinicians'))),
      h('p', { class: 'muted small' }, t('about.version', { version: VERSION }), ' · ',
        h('a', { href: SOURCE_URL, rel: 'noopener noreferrer', target: '_blank' }, t('about.source'))),
      support()),

    section('erase', t('erase.title'),
      h('p', { class: 'small' }, t('erase.explain')),
      h('button', { type: 'button', class: 'btn danger', onclick: doErase }, t('erase.ok'))),
  ];
}
