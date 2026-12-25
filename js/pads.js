// Pad changes: when a dry pad goes on, and what the one coming off weighs. The weight the old pad gained is a second
// measure of leakage alongside the leaks logged by hand (1 g is about 1 ml of urine), and the one clinics use in a
// pad weight test.
//
// Pad types are a list the user builds ("Depends Men 4, 29.5 g dry"). Each entry keeps its own copy of the name and
// dry weight, so editing or removing a type later doesn't change the history.

import { h, toast } from './dom.js';
import { icon } from './icons.js';
import { t, formatNumber } from './i18n.js';
import { sheet } from './dialogs.js';
import { saveEntry, deleteEntry, entriesBetween } from './db.js';
import { setting, saveSetting } from './settings.js';
import { padLeakG } from './summary.js';
import { chipGroup, renderField, toLocalInput, fromLocalInput } from './entries.js';

const MAX_GRAMS = 2000;
const LOOK_BACK_MS = 7 * 24 * 3600000;

export function formatGrams(g) {
  return t('pad.grams', { weight: formatNumber(g, { maximumFractionDigits: 1 }) });
}

export function padTypes() {
  return setting('padTypes') || [];
}

function parseGrams(value) {
  const n = parseFloat(String(value).replace(',', '.'));
  return Number.isFinite(n) && n > 0 && n <= MAX_GRAMS ? Math.round(n * 10) / 10 : null;
}

const snapshot = (type) => (type ? { name: type.name, dryG: type.dryG ?? null } : null);

function typeLabel(type) {
  return type.dryG ? t('pad.typeWithWeight', { name: type.name, weight: formatGrams(type.dryG) }) : type.name;
}

function newTypeId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function saveTypes(types) {
  await saveSetting('padTypes', types);
}

// The pad that went on at the most recent change before `before`: that's the one coming off now.
async function padOnBefore(before) {
  const list = await entriesBetween(before - LOOK_BACK_MS, before);
  const last = list.filter((e) => e.type === 'pad' && e.on).sort((a, b) => b.t - a.t)[0];
  return last ? last.on : null;
}

// Name and dry weight inputs, shared by the form's "add a type" and the settings editor.
function typeInputs(prefix, type = {}) {
  const name = h('input', { type: 'text', id: `${prefix}-name`, maxlength: '60', autocomplete: 'off', value: type.name || '' });
  const dry = h('input', { type: 'number', id: `${prefix}-dry`, inputmode: 'decimal', min: '0', max: String(MAX_GRAMS), step: '0.1', value: type.dryG ?? '' });
  return {
    name,
    dry,
    fields: [
      h('label', { class: 'field', for: name.id }, h('span', {}, t('pad.typeName')), name),
      h('label', { class: 'field inline', for: dry.id }, h('span', {}, t('pad.dryWeight')), dry),
    ],
    read: () => ({ name: name.value.trim(), dryG: parseGrams(dry.value) }),
  };
}

export async function openPad(existing) {
  const data = existing ? structuredClone(existing) : { type: 'pad', on: null, off: null, offG: null, note: '' };
  const when = h('input', { type: 'datetime-local', id: 'f-when', value: toLocalInput(existing ? existing.t : Date.now()) });
  let types = padTypes();

  if (!existing) {
    const last = types.find((p) => p.id === setting('lastPadId')) || types[0];
    data.on = snapshot(last);
    data.off = await padOnBefore(Date.now());
  }

  // The pad coming off: which type it was (for its dry weight) and what it weighs now.
  const offSelect = h('select', { id: 'f-pad-off' });
  const fillOffSelect = () => {
    const options = types.map((p) => [p.id, typeLabel(p), p]);
    const current = data.off && !types.some((p) => p.name === data.off.name && (p.dryG ?? null) === data.off.dryG);
    offSelect.replaceChildren(
      h('option', { value: '' }, t('pad.offUnknown')),
      current && h('option', { value: 'current', selected: true }, typeLabel(data.off)),
      ...options.map(([id, label, p]) => h('option', {
        value: id, selected: !current && data.off && p.name === data.off.name && (p.dryG ?? null) === data.off.dryG,
      }, label)),
    );
  };
  offSelect.addEventListener('change', () => {
    if (offSelect.value === 'current') return;
    data.off = snapshot(types.find((p) => p.id === offSelect.value));
    showLeak();
  });

  const offWeight = h('input', { type: 'number', id: 'f-pad-weight', inputmode: 'decimal', min: '0', max: String(MAX_GRAMS), step: '0.1', value: data.offG ?? '' });
  const leakLine = h('p', { class: 'small pad-result', 'aria-live': 'polite' });
  const showLeak = () => {
    data.offG = parseGrams(offWeight.value);
    const g = padLeakG({ type: 'pad', ...data });
    if (g != null) leakLine.textContent = t('pad.leakResult', { weight: formatGrams(g) });
    else if (data.offG && !data.off?.dryG) leakLine.textContent = t('pad.needDry');
    else leakLine.textContent = t('pad.weighHint');
  };
  offWeight.addEventListener('input', showLeak);

  // The new pad: one of the user's types, "none", or a new type added here.
  const onWrap = h('div', { class: 'pad-on' });
  const adder = typeInputs('f-pad-new');
  const addBox = h('div', { class: 'pad-add', hidden: types.length > 0 },
    types.length === 0 && h('p', { class: 'small' }, t('pad.firstType')),
    ...adder.fields,
    h('button', {
      type: 'button',
      class: 'btn small',
      onclick: async () => {
        const type = adder.read();
        if (!type.name) { adder.name.focus(); return; }
        const added = { id: newTypeId(), ...type };
        types = [...types, added];
        await saveTypes(types);
        data.on = snapshot(added);
        adder.name.value = '';
        adder.dry.value = '';
        addBox.hidden = true;
        renderOn();
        fillOffSelect();
      },
    }, icon('plus'), t('pad.addType')));

  const renderOn = () => {
    const selected = data.on ? types.find((p) => p.name === data.on.name && (p.dryG ?? null) === data.on.dryG) : null;
    const value = data.on ? (selected ? selected.id : 'current') : 'none';
    const options = [
      ...(data.on && !selected ? [{ value: 'current', label: data.on.name, sub: data.on.dryG ? formatGrams(data.on.dryG) : null }] : []),
      ...types.map((p) => ({ value: p.id, label: p.name, sub: p.dryG ? formatGrams(p.dryG) : null })),
      { value: 'none', label: t('pad.none') },
    ];
    onWrap.replaceChildren(
      chipGroup({
        labelledBy: 'f-pad-on-label',
        value,
        options,
        onChange: (v) => {
          if (v === 'current') return;
          data.on = v === 'none' || v == null ? null : snapshot(types.find((p) => p.id === v));
        },
      }),
      h('button', {
        type: 'button',
        class: 'btn small quiet',
        hidden: !addBox.hidden,
        onclick: (e) => { addBox.hidden = false; e.currentTarget.hidden = true; adder.name.focus(); },
      }, icon('plus'), t('pad.addTypeOpen')),
    );
  };

  fillOffSelect();
  renderOn();
  showLeak();

  const body = [
    h('h3', { class: 'field-label', id: 'f-pad-on-label' }, t('pad.onLabel')),
    onWrap,
    addBox,
    h('h3', { class: 'field-label' }, t('pad.offLabel')),
    h('label', { class: 'field', for: 'f-pad-off' }, h('span', {}, t('pad.offType')), offSelect),
    h('label', { class: 'field inline', for: 'f-pad-weight' }, h('span', {}, t('pad.offWeight')), offWeight),
    leakLine,
    renderField({ name: 'note', type: 'note' }, data),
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
      data.offG = parseGrams(offWeight.value);
      data.t = fromLocalInput(when.value);
      data.type = 'pad';
      data.note = (data.note || '').trim();
      await saveEntry(data);
      const used = data.on && types.find((p) => p.name === data.on.name && (p.dryG ?? null) === data.on.dryG);
      if (used) await saveSetting('lastPadId', used.id);
      return 'saved';
    },
  });

  return sheet({ title: t(`entry.pad.${existing ? 'edit' : 'new'}`), body, actions, className: 'sheet-pad' });
}

export function describePad(entry) {
  const parts = [entry.on ? t('describe.padOn', { name: entry.on.name }) : t('describe.padNone')];
  if (entry.offG) parts.push(t('describe.padOff', { weight: formatGrams(entry.offG) }));
  const g = padLeakG(entry);
  if (g != null) parts.push(t('describe.padLeak', { weight: formatGrams(g) }));
  return parts;
}

// Settings: whether the Pad button shows on Today, and the list of pad types.
async function editType(existing) {
  const inputs = typeInputs('s-pad', existing);
  setTimeout(() => inputs.name.focus(), 50);
  const actions = [];
  if (existing) {
    actions.push({
      label: t('common.delete'),
      kind: 'quiet danger',
      arm: t('pad.deleteArm'),
      handler: async () => {
        await saveTypes(padTypes().filter((p) => p.id !== existing.id));
        return 'deleted';
      },
    });
  }
  actions.push({ label: t('common.cancel'), value: null });
  actions.push({
    label: t('common.save'),
    kind: 'primary',
    handler: async () => {
      const type = inputs.read();
      if (!type.name) { inputs.name.focus(); return false; }
      const list = padTypes();
      await saveTypes(existing ? list.map((p) => (p.id === existing.id ? { ...p, ...type } : p)) : [...list, { id: newTypeId(), ...type }]);
      return 'saved';
    },
  });
  const result = await sheet({ title: t(existing ? 'pad.editType' : 'pad.newType'), body: inputs.fields, actions, className: 'sheet-pad-type' });
  if (result === 'deleted') toast(t('pad.typeDeleted'));
}

export function padSettings() {
  const box = h('input', { type: 'checkbox', role: 'switch', id: 's-pad-button', checked: setting('showPad') !== false });
  box.addEventListener('change', () => saveSetting('showPad', box.checked));
  const types = padTypes();
  return [
    h('label', { class: 'toggle', for: 's-pad-button' }, h('span', {}, t('pad.showButton')), box),
    types.length
      ? h('ul', { class: 'pad-types' }, types.map((p) => h('li', {},
        h('button', { type: 'button', class: 'pad-type', onclick: () => editType(p) },
          h('span', { class: 'pad-type-name' }, p.name),
          h('span', { class: 'muted small' }, p.dryG ? t('pad.dry', { weight: formatGrams(p.dryG) }) : t('pad.noDry')),
          icon('edit')))))
      : h('p', { class: 'small' }, t('pad.noTypes')),
    h('button', { type: 'button', class: 'btn', onclick: () => editType(null) }, icon('plus'), t('pad.newType')),
    h('p', { class: 'muted small' }, t('pad.help')),
  ];
}
