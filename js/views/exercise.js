import { h, toast } from '../dom.js';
import { t, formatNumber, formatDate, formatTime } from '../i18n.js';
import { icon } from '../icons.js';
import { sheet, confirmSheet } from '../dialogs.js';
import { setting, saveSetting } from '../settings.js';
import { starterRoutine, blankStep, cleanRoutine, routineSeconds, shareLink, LIMITS } from '../routine.js';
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

function numberInput(value, min, max, onChange, label) {
  const input = h('input', { type: 'number', inputmode: 'numeric', min, max, value, 'aria-label': label });
  input.addEventListener('input', () => onChange(input.value));
  return input;
}

async function removeRoutine(routine) {
  const sure = await confirmSheet({ title: t('editor.deleteTitle'), message: t('editor.deleteMessage', { name: routine.name }), ok: t('common.delete'), danger: true });
  if (!sure) return false;
  const routines = setting('routines').filter((r) => r.id !== routine.id);
  await saveSetting('routines', routines);
  await saveSetting('activeRoutineId', routines[0].id);
  return 'deleted';
}

export async function editRoutine(original) {
  const draft = structuredClone(original);
  const canDelete = (setting('routines') || []).length > 1 && setting('routines').some((r) => r.id === original.id);
  const list = h('ol', { class: 'step-editor' });
  const nameInput = h('input', { type: 'text', id: 'r-name', maxlength: String(LIMITS.text), value: draft.name });
  nameInput.addEventListener('input', () => { draft.name = nameInput.value; });

  const redraw = () => {
    list.replaceChildren(...draft.steps.map((step, i) => {
      const label = h('input', { type: 'text', maxlength: String(LIMITS.text), value: step.label, placeholder: t('player.stepN', { n: i + 1 }), 'aria-label': t('editor.label') });
      label.addEventListener('input', () => { step.label = label.value; });
      const note = h('input', { type: 'text', maxlength: String(LIMITS.text), value: step.note, placeholder: t('editor.notePlaceholder'), 'aria-label': t('editor.note') });
      note.addEventListener('input', () => { step.note = note.value; });
      const move = (delta) => {
        const j = i + delta;
        if (j < 0 || j >= draft.steps.length) return;
        [draft.steps[i], draft.steps[j]] = [draft.steps[j], draft.steps[i]];
        redraw();
      };
      return h('li', { class: 'step-card' },
        h('div', { class: 'step-row' }, label),
        h('div', { class: 'step-grid' },
          h('label', {}, h('span', {}, t('editor.reps')), numberInput(step.reps, 1, LIMITS.reps, (v) => { step.reps = v; }, t('editor.reps'))),
          h('label', {}, h('span', {}, t('editor.on')), numberInput(step.on, 1, LIMITS.seconds, (v) => { step.on = v; }, t('editor.on'))),
          h('label', {}, h('span', {}, t('editor.off')), numberInput(step.off, 0, LIMITS.seconds, (v) => { step.off = v; }, t('editor.off'))),
          h('label', {}, h('span', {}, t('editor.effort')), numberInput(step.effort, 5, 100, (v) => { step.effort = v; }, t('editor.effort')))),
        h('div', { class: 'step-row' }, note),
        h('div', { class: 'step-tools' },
          h('button', { type: 'button', class: 'btn small quiet', disabled: i === 0, onclick: () => move(-1) }, t('editor.up')),
          h('button', { type: 'button', class: 'btn small quiet', disabled: i === draft.steps.length - 1, onclick: () => move(1) }, t('editor.down')),
          h('button', {
            type: 'button', class: 'btn small quiet danger', disabled: draft.steps.length === 1,
            onclick: () => { draft.steps.splice(i, 1); redraw(); },
          }, t('editor.remove'))));
    }));
  };
  redraw();

  const addStep = h('button', {
    type: 'button', class: 'btn',
    onclick: () => {
      if (draft.steps.length >= LIMITS.steps) return;
      draft.steps.push(blankStep());
      redraw();
      list.lastElementChild?.querySelector('input')?.focus();
    },
  }, icon('plus'), t('editor.addStep'));

  const result = await sheet({
    title: t('editor.title'),
    className: 'sheet-tall',
    body: [
      h('label', { class: 'field', for: 'r-name' }, h('span', {}, t('editor.name')), nameInput),
      h('p', { class: 'muted small' }, t('editor.help')),
      list,
      addStep,
    ],
    actions: [
      canDelete
        ? { label: t('common.delete'), kind: 'quiet danger', handler: () => removeRoutine(original) }
        : { label: t('common.cancel'), value: null },
      {
        label: t('common.save'),
        kind: 'primary',
        handler: () => cleanRoutine({ ...draft, id: original.id }),
      },
    ],
  });
  if (result && result !== 'deleted') {
    await saveRoutine(result);
    toast(t('editor.saved'));
  }
}

async function share(routine) {
  const url = shareLink(routine);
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

const sameSteps = (a, b) => a.name === b.name && JSON.stringify(a.steps) === JSON.stringify(b.steps);

export async function importSharedRoutine(routine) {
  const existing = (setting('routines') || []).find((r) => sameSteps(r, routine));
  if (existing) {
    await saveSetting('activeRoutineId', existing.id);
    toast(t('share.already'));
    return true;
  }
  const ok = await confirmSheet({
    title: t('share.importTitle'),
    message: t('share.importMessage', { name: routine.name, steps: routine.steps.length, time: duration(routineSeconds(routine)) }),
    ok: t('share.importOk'),
  });
  if (ok) {
    await saveRoutine(routine);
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
