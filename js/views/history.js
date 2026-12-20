import { h } from '../dom.js';
import { t, formatDate, formatNumber } from '../i18n.js';
import { icon } from '../icons.js';
import { units, setting } from '../settings.js';
import { formatVolume } from '../units.js';
import { recentDays, summarise, dayEntries, dayKey, addDays, startOfDay, splitNote } from '../summary.js';
import { entryRow, emptyNote, dayNoteCard } from './shared.js';
import { trendsSection } from '../trends.js';

let daysShown = 14;
let trendDays = 14;

export const title = () => t('nav.history');

function parseDay(key) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || '');
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime();
}

function figures(s, u) {
  return [
    [t('history.fluid'), formatVolume(s.fluidMl, u)],
    [t('history.wees'), formatNumber(s.voids)],
    [t('history.leaks'), formatNumber(s.leaks)],
    [t('history.bowel'), formatNumber(s.bowel)],
    [t('history.sessions'), formatNumber(s.sessions)],
  ];
}

async function dayView(dayStart) {
  const u = units();
  const { note, items: entries } = splitNote(await dayEntries(dayStart));
  const s = summarise(entries);
  const today = startOfDay();
  const nav = h('div', { class: 'day-nav' },
    h('a', { class: 'btn quiet', href: `#history/${dayKey(addDays(dayStart, -1))}`, 'aria-label': t('history.previous') }, icon('back')),
    h('h2', {}, formatDate(dayStart, 'long')),
    dayStart < today
      ? h('a', { class: 'btn quiet', href: `#history/${dayKey(addDays(dayStart, 1))}`, 'aria-label': t('history.next') }, icon('forward'))
      : h('span', { class: 'btn-spacer' }));
  return [
    h('a', { class: 'back-link', href: '#history' }, icon('back'), t('history.allDays')),
    nav,
    h('dl', { class: 'figures card' }, figures(s, u).map(([label, value]) => h('div', {}, h('dt', {}, label), h('dd', {}, value)))),
    dayNoteCard(dayStart, note, t('daynote.addForDay')),
    entries.length ? h('ul', { class: 'entries' }, entries.map((e) => entryRow(e))) : emptyNote(t('history.dayEmpty')),
  ];
}

async function listView() {
  const u = units();
  const goal = setting('fluidGoalMl');
  const days = await recentDays(daysShown);
  const rows = days.map(({ start, entries: all }) => {
    const { note, items: entries } = splitNote(all);
    const s = summarise(entries);
    const met = s.fluidMl >= goal;
    return h('li', {},
      h('a', { class: 'day-row', href: `#history/${dayKey(start)}` },
        h('span', { class: 'day-date' }, formatDate(start, 'short')),
        entries.length
          ? [h('span', { class: `day-fluid${met ? ' met' : ''}` }, formatVolume(s.fluidMl, u)),
            h('span', { class: 'day-counts' }, t('history.rowCounts', { wees: s.voids, leaks: s.leaks, bowel: s.bowel, sessions: s.sessions }))]
          : h('span', { class: 'day-empty' }, t('history.nothing')),
        h('span', { class: 'day-marks' },
          note ? h('span', { class: 'day-note-mark', title: t('daynote.has') }, icon('edit')) : null,
          s.flagged ? h('span', { class: 'entry-flag', title: t('entry.flagged') }, icon('flag')) : null)));
  });
  const trends = await trendsSection(trendDays, u, (n) => { trendDays = n; document.dispatchEvent(new CustomEvent('pt:data')); });
  return [
    trends,
    h('h2', { class: 'section-title', id: 'h-byday' }, t('history.byDay')),
    h('p', { class: 'muted small' }, t('history.legend')),
    h('ul', { class: 'days' }, rows),
    h('button', { type: 'button', class: 'btn', onclick: () => { daysShown += 14; document.dispatchEvent(new CustomEvent('pt:data')); } }, t('history.more')),
  ];
}

export async function render(param) {
  const day = parseDay(param);
  return day == null ? listView() : dayView(day);
}
