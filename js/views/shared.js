import { h, svg } from '../dom.js';
import { t, formatTime } from '../i18n.js';
import { icon } from '../icons.js';
import { describe, needsAttention, openEntry, openDayNote } from '../entries.js';

export function progressRing(fraction, label) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const bar = svg('circle', { class: 'ring-bar', cx: 60, cy: 60, r, pathLength: c });
  bar.style.strokeDasharray = `${c}`;
  bar.style.strokeDashoffset = `${c * (1 - Math.min(1, Math.max(0, fraction)))}`;
  if (!(fraction > 0)) bar.style.visibility = 'hidden';
  return svg('svg', { class: 'ring', viewBox: '0 0 120 120', role: 'img', 'aria-label': label },
    svg('circle', { class: 'ring-track', cx: 60, cy: 60, r }),
    bar);
}

const TYPE_ICON = { drink: 'drink', void: 'void', leak: 'leak', bowel: 'bowel', exercise: 'exercise' };

export function entryRow(entry, { showDate = false, formatter } = {}) {
  const editable = entry.type !== 'exercise';
  const content = [
    h('span', { class: `entry-icon type-${entry.type}` }, icon(TYPE_ICON[entry.type])),
    h('span', { class: 'entry-text' },
      h('span', { class: 'entry-title' }, t(`type.${entry.type}`)),
      h('span', { class: 'entry-detail' }, describe(entry))),
    needsAttention(entry) && h('span', { class: 'entry-flag', title: t('entry.flagged') }, icon('flag')),
    h('time', { class: 'entry-time', datetime: new Date(entry.t).toISOString() }, showDate && formatter ? formatter(entry.t) : formatTime(entry.t)),
  ];
  return h('li', { class: 'entry' }, editable
    ? h('button', { type: 'button', class: 'entry-button', onclick: () => openEntry(entry.type, entry) }, content)
    : h('div', { class: 'entry-button' }, content));
}

export function dayNoteCard(dayStart, note, emptyLabel) {
  return h('button', { type: 'button', class: `daynote${note ? '' : ' empty-note'}`, onclick: () => openDayNote(dayStart, note) },
    icon('edit'),
    h('span', { class: 'daynote-text' }, note ? note.note : emptyLabel));
}

export function emptyNote(text) {
  return h('p', { class: 'empty' }, text);
}
