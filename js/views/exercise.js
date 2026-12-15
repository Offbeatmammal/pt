import { h, toast } from '../dom.js';
import { t, formatNumber, formatDate, formatTime } from '../i18n.js';
import { icon } from '../icons.js';
import { sheet } from '../dialogs.js';
import { editRoutineSheet, stepLibrary } from '../routine-editor.js';
import { setting, saveSetting } from '../settings.js';
import { starterRoutine, blankStep, routineSeconds, shareLink } from '../routine.js';
import { playRoutine, describeStep } from '../player.js';
import { startOfDay, dayEntries, summarise, recentDays } from '../summary.js';
import { entryRow, emptyNote } from './shared.js';

export const title = () => t('nav.exercise');

export async function ensureRoutines() {
  if (!setting('routines')?.length) {
    const starter = starterRoutine();
    await saveSetting('routines', [starter]);
    await saveSetting('activeRoutineId', starter.id);
  }
}

export function activeRoutine() {
  const routines = setting('routines') || [];
  return routines.find((r) => r.id === setting('activeRoutineId')) || routines[0];
}

function duration(seconds) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return t('routine.duration', { minutes, seconds: String(rest).padStart(2, '0') });
}

async function saveRoutine(routine) {
  const routines = [...(setting('routines') || [])];
  const index = routines.findIndex((r) => r.id === routine.id);
  if (index >= 0) routines[index] = routine;
  else routines.push(routine);
  await saveSetting('routines', routines);
  await saveSetting('activeRoutineId', routine.id);
}

async function removeRoutine(routine) {
  const routines = setting('routines').filter((r) => r.id !== routine.id);
  await saveSetting('routines', routines);
  await saveSetting('activeRoutineId', routines[0].id);
  return 'deleted';
}

export async function editRoutine(original) {
  const routines = setting('routines') || [];
  const result = await editRoutineSheet(original, {
    canDelete: routines.length > 1 && routines.some((r) => r.id === original.id),
    onDelete: () => removeRoutine(original),
    library: stepLibrary(routines.filter((r) => r.id !== original.id)),
  });
  if (result && result !== 'deleted') {
    await saveRoutine(result);
    toast(t('editor.saved'));
  }
}

async function share(routine) {
  const url = await shareLink(routine);
  if (navigator.share) {
    try {
      await navigator.share({ title: routine.name, text: t('share.text', { name: routine.name }), url });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast(t('share.copied'));
  } catch {
    await sheet({ title: t('share.title'), body: [h('p', {}, t('share.manual')), h('textarea', { class: 'mono', rows: '4', readonly: true }, url)], actions: [{ label: t('common.done'), value: true, kind: 'primary' }] });
  }
}

const sameSteps = (a, b) => a.name === b.name && JSON.stringify(a.steps) === JSON.stringify(b.steps) && (a.note || '') === (b.note || '');

export async function importSharedRoutine(routine) {
  const existing = (setting('routines') || []).find((r) => sameSteps(r, routine));
  if (existing) {
    await saveSetting('activeRoutineId', existing.id);
    toast(t('share.already'));
    return true;
  }
  const ok = await sheet({
    title: t('share.importTitle'),
    body: [
      h('p', {}, t('share.importMessage', { name: routine.name, steps: routine.steps.length, time: duration(routineSeconds(routine)) })),
      h('ol', { class: 'routine-steps' }, routine.steps.map((step, i) =>
        h('li', {}, h('strong', {}, step.label || t('player.stepN', { n: i + 1 })), h('span', {}, describeStep(step))))),
      routine.note && h('div', { class: 'routine-note' }, h('strong', {}, t('share.noteIncluded')), h('p', {}, routine.note)),
      routine.sessions && h('p', { class: 'small' }, t('share.sessions', { count: routine.sessions })),
    ],
    actions: [
      { label: t('common.cancel'), value: false },
      { label: t('share.importOk'), value: true, kind: 'primary' },
    ],
  });
  if (ok) {
    await saveRoutine(routine);
    if (routine.sessions) await saveSetting('sessionsGoal', routine.sessions);
    toast(t('share.imported'));
  }
  return ok;
}

export async function render() {
  await ensureRoutines();
  const routine = activeRoutine();
  const routines = setting('routines');
  const s = summarise(await dayEntries(startOfDay()));
  const goal = setting('sessionsGoal');
  const recent = (await recentDays(7)).flatMap((d) => d.entries).filter((e) => e.type === 'exercise').reverse().slice(0, 10);

  const picker = routines.length > 1 && h('label', { class: 'field', for: 'r-pick' },
    h('span', {}, t('exercise.routine')),
    (() => {
      const select = h('select', { id: 'r-pick' }, routines.map((r) => h('option', { value: r.id, selected: r.id === routine.id }, r.name)));
      select.addEventListener('change', () => saveSetting('activeRoutineId', select.value));
      return select;
    })());

  return [
    h('section', { class: 'card exercise-today' },
      h('p', { class: 'big-number' }, goal ? t('exercise.sessionsOf', { done: s.sessions, goal }) : formatNumber(s.sessions)),
      h('p', { class: 'muted' }, s.sessions >= goal && goal ? t('exercise.allDone') : t('exercise.sessionsToday'))),
    h('section', { class: 'card routine' },
      picker,
      h('h2', { class: 'routine-name' }, routine.name),
      h('p', { class: 'muted small' }, t('routine.totals', { steps: routine.steps.length, time: duration(routineSeconds(routine)) })),
      routine.note && h('p', { class: 'routine-note' }, routine.note),
      h('ol', { class: 'routine-steps' }, routine.steps.map((step, i) =>
        h('li', {}, h('strong', {}, step.label || t('player.stepN', { n: i + 1 })), h('span', {}, describeStep(step))))),
      h('button', { type: 'button', class: 'btn primary big', onclick: () => playRoutine(routine) }, icon('play'), t('exercise.start')),
      h('div', { class: 'button-row' },
        h('button', { type: 'button', class: 'btn', onclick: () => editRoutine(routine) }, icon('edit'), t('exercise.edit')),
        h('button', { type: 'button', class: 'btn', onclick: () => share(routine) }, icon('share'), t('exercise.share')),
        h('button', {
          type: 'button', class: 'btn',
          onclick: () => editRoutine({ id: crypto.randomUUID(), name: t('routine.newName'), steps: [blankStep()] }),
        }, icon('plus'), t('exercise.new')))),
    h('p', { class: 'muted small center' }, t('exercise.remindersHint'), ' ', h('a', { href: '#settings/reminders' }, t('exercise.remindersLink'))),
    h('section', { class: 'list-section' },
      h('h2', { class: 'section-title' }, t('exercise.recent')),
      recent.length
        ? h('ul', { class: 'entries' }, recent.map((e) => entryRow(e, { showDate: true, formatter: (ms) => `${formatDate(ms, 'short')} ${formatTime(ms)}` })))
        : emptyNote(t('exercise.none'))),
  ];
}
