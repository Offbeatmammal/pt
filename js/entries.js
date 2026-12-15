// What can be logged, how each form looks, and how an entry reads back as text.

import { h } from './dom.js';
import { t, formatList } from './i18n.js';
import { sheet } from './dialogs.js';
import { saveEntry, deleteEntry } from './db.js';
import { dayKey } from './summary.js';
import { setting, saveSetting, units } from './settings.js';
import { drinkSizes, voidSizes, formatVolume, toMl, fromMl, unitSymbol } from './units.js';

export const CHOICES = {
  drink: ['water', 'coffee', 'tea', 'soda', 'juice', 'milk', 'alcohol', 'other'],
  urgency: ['none', 'some', 'strong', 'urgent'],
  leak: ['none', 'drops', 'some', 'lots'],
  leakAmount: ['drops', 'some', 'lots'],
  discomfort: ['none', 'mild', 'moderate', 'severe'],
  trigger: ['cough', 'lifting', 'standing', 'walking', 'urge', 'other'],
  bristol: ['1', '2', '3', '4', '5', '6', '7'],
  strain: ['none', 'some', 'lots'],
};

const FORMS = {
  drink: [
    { name: 'kind', type: 'chips', set: 'drink' },
    { name: 'ml', type: 'volume', sizes: 'drink' },
  ],
  void: [
    { name: 'ml', type: 'volume', sizes: 'void', optional: true },
    { name: 'urgency', type: 'chips', set: 'urgency' },
    { name: 'leak', type: 'chips', set: 'leak' },
    { name: 'discomfort', type: 'chips', set: 'discomfort' },
    { name: 'blood', type: 'toggle' },
    { name: 'note', type: 'note' },
  ],
  leak: [
    { name: 'amount', type: 'chips', set: 'leakAmount' },
    { name: 'pad', type: 'toggle' },
    { name: 'trigger', type: 'chips', set: 'trigger', optional: true },
    { name: 'note', type: 'note' },
  ],
  exercise: [
    { name: 'note', type: 'note' },
  ],
  bowel: [
    { name: 'bristol', type: 'chips', set: 'bristol', described: true },
    { name: 'strain', type: 'chips', set: 'strain' },
    { name: 'discomfort', type: 'chips', set: 'discomfort' },
    { name: 'blood', type: 'toggle' },
    { name: 'note', type: 'note' },
  ],
};

function defaults(type) {
  switch (type) {
    case 'drink': return setting('lastDrink') ? { ...setting('lastDrink') } : { kind: 'water', ml: drinkSizes(units()).find((s) => s.key === 'cup').ml };
    case 'void': return { ml: null, urgency: 'none', leak: 'none', discomfort: 'none', blood: false, note: '' };
    case 'leak': return { amount: 'drops', pad: false, trigger: null, note: '' };
    case 'bowel': return { bristol: '4', strain: 'none', discomfort: 'none', blood: false, note: '' };
    default: return {};
  }
}

export function toLocalInput(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInput(value) {
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : Date.now();
}

function chipGroup({ labelledBy, options, value, onChange, optional, described }) {
  const group = h('div', { class: `chips${described ? ' chips-described' : ''}`, role: 'radiogroup', 'aria-labelledby': labelledBy });
  const render = () => {
    for (const chip of group.children) {
      const on = chip.dataset.value === String(value);
      chip.setAttribute('aria-checked', on);
      chip.tabIndex = on || (value == null && chip === group.firstElementChild) ? 0 : -1;
    }
  };
  for (const option of options) {
    const chip = h('button', {
      type: 'button',
      role: 'radio',
      class: 'chip',
      dataset: { value: option.value },
      onclick: () => {
        value = optional && String(value) === option.value ? null : option.value;
        onChange(value);
        render();
      },
    }, h('span', { class: 'chip-label' }, option.label), option.sub && h('span', { class: 'chip-sub' }, option.sub));
    group.append(chip);
  }
  group.addEventListener('keydown', (e) => {
    const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    if (!(e.key in keys)) return;
    e.preventDefault();
    const chips = [...group.children];
    let step = keys[e.key];
    if (document.dir === 'rtl' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) step = -step;
    const next = chips[(chips.indexOf(document.activeElement) + step + chips.length) % chips.length];
    next.focus();
    next.click();
  });
  render();
  return group;
}

function volumeField(field, data, u) {
  const labelId = `f-${field.name}`;
  const sizes = field.sizes === 'drink'
    ? drinkSizes(u).map((s) => ({ value: String(s.ml), label: t(`size.${s.key}`), sub: formatVolume(s.ml, u) }))
    : voidSizes(u).map((ml) => ({ value: String(ml), label: formatVolume(ml, u) }));
  const options = [
    ...(field.optional ? [{ value: 'none', label: t('field.ml.notMeasured') }] : []),
    ...sizes,
    { value: 'other', label: t('field.ml.other') },
  ];
  const known = new Set(sizes.map((s) => s.value));
  let selected = data.ml == null ? (field.optional ? 'none' : null) : known.has(String(data.ml)) ? String(data.ml) : 'other';

  const input = h('input', {
    type: 'number', inputmode: 'decimal', min: '0', max: u === 'us' ? '70' : '2000', step: u === 'us' ? '0.5' : '10',
    id: `${labelId}-other`, value: data.ml == null ? '' : fromMl(data.ml, u),
  });
  const custom = h('label', { class: 'field inline', for: `${labelId}-other`, hidden: selected !== 'other' },
    h('span', {}, t('field.ml.amount', { unit: unitSymbol(u) })), input);
  input.addEventListener('input', () => {
    const value = parseFloat(input.value);
    data.ml = Number.isFinite(value) && value > 0 ? toMl(value, u) : null;
  });

  const group = chipGroup({
    labelledBy: labelId,
    options,
    value: selected,
    onChange: (value) => {
      selected = value;
      custom.hidden = value !== 'other';
      if (value === 'other') {
        input.focus();
        input.dispatchEvent(new Event('input'));
      } else {
        data.ml = value === 'none' || value == null ? null : Number(value);
      }
    },
  });
  return [h('h3', { class: 'field-label', id: labelId }, t(`field.${field.sizes === 'drink' ? 'drinkMl' : 'ml'}.label`)), group, custom];
}

function renderField(field, data, u) {
  const labelId = `f-${field.name}`;
  switch (field.type) {
    case 'chips':
      return [
        h('h3', { class: 'field-label', id: labelId }, t(`field.${field.name}.label`)),
        chipGroup({
          labelledBy: labelId,
          optional: field.optional,
          described: field.described,
          value: data[field.name],
          options: CHOICES[field.set].map((value) => ({
            value,
            label: t(`choice.${field.set}.${value}`),
            sub: field.described ? t(`choice.${field.set}Detail.${value}`) : null,
          })),
          onChange: (value) => { data[field.name] = value; },
        }),
      ];
    case 'volume':
      return volumeField(field, data, u);
    case 'toggle': {
      const box = h('input', { type: 'checkbox', role: 'switch', id: labelId, checked: !!data[field.name] });
      box.addEventListener('change', () => { data[field.name] = box.checked; });
      return h('label', { class: 'toggle', for: labelId }, h('span', {}, t(`field.${field.name}.label`)), box);
    }
    case 'note': {
      const area = h('textarea', { id: labelId, rows: '2', maxlength: '500' });
      area.value = data.note || '';
      area.addEventListener('input', () => { data.note = area.value; });
      return h('label', { class: 'field', for: labelId }, h('span', {}, t('field.note.label')), area);
    }
    default:
      return null;
  }
}

// Opens the form for a new entry of `type`, or for editing `existing`. Resolves true if something was saved or deleted.
export async function openEntry(type, existing) {
  const u = units();
  const data = existing ? structuredClone(existing) : { type, ...defaults(type) };
  const when = h('input', { type: 'datetime-local', id: 'f-when', value: toLocalInput(existing ? existing.t : Date.now()) });

  const body = [
    ...FORMS[type].map((field) => renderField(field, data, u)),
    h('label', { class: 'field inline when', for: 'f-when' }, h('span', {}, t('field.when.label')), when),
  ];

  const actions = [];
  if (existing) {
    actions.push({
      label: t('common.delete'),
      kind: 'quiet danger',
      arm: t('entry.deleteArm'),
      handler: async () => {
        await deleteEntry(existing.id);
        return 'deleted';
      },
    });
  }
  actions.push({ label: t('common.cancel'), value: null });
  actions.push({
    label: t('common.save'),
    kind: 'primary',
    handler: async () => {
      if (type === 'drink' && !data.ml) return false;
      data.t = fromLocalInput(when.value);
      data.type = type;
      if (typeof data.note === 'string') data.note = data.note.trim();
      await saveEntry(data);
      if (type === 'drink') await saveSetting('lastDrink', { kind: data.kind, ml: data.ml });
      return 'saved';
    },
  });

  const result = await sheet({ title: t(`entry.${type}.${existing ? 'edit' : 'new'}`), body, actions, className: `sheet-${type}` });
  return result;
}

// A free-text note for a whole day ("pad was dry this morning"). One per day; clearing it removes it.
export async function openDayNote(dayStart, existing) {
  const area = h('textarea', { id: 'f-daynote', rows: '6', maxlength: '2000', placeholder: t('daynote.placeholder') });
  area.value = existing?.note || '';
  setTimeout(() => area.focus(), 50);
  return sheet({
    title: t('daynote.title'),
    className: 'sheet-daynote',
    body: [h('label', { class: 'field', for: 'f-daynote' }, h('span', {}, t('daynote.label')), area)],
    actions: [
      { label: t('common.cancel'), value: null },
      {
        label: t('common.save'),
        kind: 'primary',
        handler: async () => {
          const note = area.value.trim();
          if (!note) {
            if (existing) await deleteEntry(existing.id);
            return 'saved';
          }
          await saveEntry({ id: `daynote-${dayKey(dayStart)}`, type: 'daynote', t: existing?.t ?? dayStart + 12 * 3600000, note });
          return 'saved';
        },
      },
    ],
  });
}

// One line of text for lists and reports.
export function describe(entry, u = units()) {
  const parts = [];
  switch (entry.type) {
    case 'drink':
      parts.push(formatVolume(entry.ml, u), t(`choice.drink.${entry.kind}`));
      break;
    case 'void':
      if (entry.ml) parts.push(formatVolume(entry.ml, u));
      if (entry.urgency && entry.urgency !== 'none') parts.push(t('describe.urgency', { level: t(`choice.urgency.${entry.urgency}`) }));
      if (entry.leak && entry.leak !== 'none') parts.push(t('describe.leakFirst', { amount: t(`choice.leak.${entry.leak}`) }));
      if (entry.discomfort && entry.discomfort !== 'none') parts.push(t('describe.discomfort', { level: t(`choice.discomfort.${entry.discomfort}`) }));
      if (entry.blood) parts.push(t('describe.blood'));
      break;
    case 'leak':
      parts.push(t(`choice.leakAmount.${entry.amount}`));
      if (entry.trigger) parts.push(t(`choice.trigger.${entry.trigger}`));
      if (entry.pad) parts.push(t('describe.pad'));
      break;
    case 'bowel':
      parts.push(t('describe.bristol', { type: entry.bristol }));
      if (entry.strain && entry.strain !== 'none') parts.push(t('describe.strain', { level: t(`choice.strain.${entry.strain}`) }));
      if (entry.discomfort && entry.discomfort !== 'none') parts.push(t('describe.discomfort', { level: t(`choice.discomfort.${entry.discomfort}`) }));
      if (entry.blood) parts.push(t('describe.blood'));
      break;
    case 'daynote':
      parts.push(entry.note);
      break;
    case 'exercise':
      parts.push(entry.routineName || '');
      parts.push(entry.completed ? t('describe.complete') : t('describe.partial', { done: entry.stepsDone, total: entry.stepsTotal }));
      break;
  }
  return formatList(parts.filter(Boolean));
}

export function needsAttention(entry) {
  return !!entry.blood || entry.discomfort === 'severe';
}
