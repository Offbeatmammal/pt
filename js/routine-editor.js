// The routine editor sheet, shared by the patient's Exercises view and the clinician page (provider.html).
// Resolves to the cleaned routine on Save, 'deleted' after a delete, or null on Cancel.

import { h } from './dom.js';
import { t } from './i18n.js';
import { icon } from './icons.js';
import { sheet } from './dialogs.js';
import { blankStep, cleanRoutine, LIMITS } from './routine.js';
import { describeStep } from './player.js';

function numberInput(value, min, max, onChange, label) {
  const input = h('input', { type: 'number', inputmode: 'numeric', min, max, value, 'aria-label': label });
  input.addEventListener('input', () => onChange(input.value));
  return input;
}

const stepKey = (s) => JSON.stringify([s.label, s.reps, s.on, s.off, s.effort, s.note]);

// Steps from other routines, without duplicates, for "Add a saved step".
export function stepLibrary(routines) {
  const seen = new Map();
  for (const routine of routines) {
    for (const step of routine.steps) if (!seen.has(stepKey(step))) seen.set(stepKey(step), step);
  }
  return [...seen.values()].sort((a, b) => (a.label || '').localeCompare(b.label || ''));
}

function pickStep(library) {
  return new Promise((resolve) => {
    let picked = null;
    sheet({
      title: t('editor.pickTitle'),
      className: 'sheet-tall',
      body: h('ul', { class: 'step-picker' }, library.map((step) => h('li', {},
        h('button', {
          type: 'button',
          class: 'step-pick',
          onclick: (e) => { picked = structuredClone(step); e.target.closest('dialog').close(); },
        }, h('strong', {}, step.label || t('routine.untitled')), h('span', {}, describeStep(step)))))),
      actions: [{ label: t('common.cancel'), value: null }],
    }).then(() => resolve(picked));
  });
}

export async function editRoutineSheet(original, { canDelete = false, onDelete, clinician = false, library = [], title } = {}) {
  const draft = structuredClone(original);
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

  const add = (step) => {
    if (draft.steps.length >= LIMITS.steps) return;
    draft.steps.push(step);
    redraw();
    list.lastElementChild?.querySelector('input')?.focus();
  };
  const addButtons = h('div', { class: 'button-row' },
    h('button', { type: 'button', class: 'btn', onclick: () => add(blankStep()) }, icon('plus'), t('editor.addStep')),
    library.length > 0 && h('button', {
      type: 'button',
      class: 'btn',
      onclick: async () => { const step = await pickStep(library); if (step) add(step); },
    }, icon('plus'), t('editor.addSaved')));

  let extras = null;
  if (clinician) {
    const noteArea = h('textarea', { id: 'r-note', rows: '3', maxlength: String(LIMITS.note), placeholder: t('editor.patientNotePlaceholder') });
    noteArea.value = draft.note || '';
    noteArea.addEventListener('input', () => { draft.note = noteArea.value; });
    const sessions = h('input', { type: 'number', id: 'r-sessions', inputmode: 'numeric', min: '0', max: '10', value: draft.sessions || '' });
    sessions.addEventListener('input', () => { draft.sessions = sessions.value; });
    extras = [
      h('label', { class: 'field', for: 'r-note' }, h('span', {}, t('editor.patientNote')), noteArea),
      h('label', { class: 'field inline', for: 'r-sessions' }, h('span', {}, t('editor.sessions')), sessions),
    ];
  }

  return sheet({
    title: title || t('editor.title'),
    className: 'sheet-tall',
    body: [
      h('label', { class: 'field', for: 'r-name' }, h('span', {}, t('editor.name')), nameInput),
      h('p', { class: 'muted small' }, clinician ? t('editor.helpClinician') : t('editor.help')),
      list,
      addButtons,
      extras,
    ],
    actions: [
      canDelete && { label: t('common.delete'), kind: 'quiet danger', arm: t('editor.deleteArm', { name: original.name }), handler: onDelete },
      { label: t('common.cancel'), value: null },
      { label: t('common.save'), kind: 'primary', handler: () => cleanRoutine({ ...draft, id: original.id }) },
    ],
  });
}
