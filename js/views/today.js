import { h } from '../dom.js';
import { t, formatDate, formatNumber } from '../i18n.js';
import { icon } from '../icons.js';
import { openEntry } from '../entries.js';
import { saveEntry } from '../db.js';
import { setting, units } from '../settings.js';
import { formatVolume } from '../units.js';
import { startOfDay, dayEntries, summarise, splitNote } from '../summary.js';
import { progressRing, entryRow, emptyNote, dayNoteCard } from './shared.js';
import { toast } from '../dom.js';
import { formatGrams } from '../pads.js';

export const title = () => formatDate(Date.now(), 'long');

function fluidCard(s, u) {
  const goal = setting('fluidGoalMl');
  const fraction = goal ? s.fluidMl / goal : 0;
  let message;
  if (s.fluidMl === 0) message = t('today.fluidNone');
  else if (s.fluidMl >= goal) message = t('today.fluidReached');
  else message = t('today.fluidToGo', { amount: formatVolume(goal - s.fluidMl, u) });

  const kinds = Object.entries(s.byKind)
    .sort((a, b) => b[1] - a[1])
    .map(([kind, ml]) => `${t(`choice.drink.${kind}`)} ${formatVolume(ml, u)}`)
    .join(' · ');

  return h('section', { class: 'card fluid' },
    h('div', { class: 'fluid-ring' },
      progressRing(fraction, t('today.fluidAria', { amount: formatVolume(s.fluidMl, u), goal: formatVolume(goal, u) })),
      h('div', { class: 'fluid-figure' },
        h('strong', {}, formatVolume(s.fluidMl, u)),
        h('span', {}, t('today.ofGoal', { goal: formatVolume(goal, u) })))),
    h('div', { class: 'fluid-text' },
      h('p', { class: 'fluid-message' }, message),
      kinds && h('p', { class: 'muted small' }, kinds)));
}

function stat(label, value, extra) {
  return h('div', { class: 'stat' }, h('strong', {}, value), h('span', {}, label), extra && h('span', { class: 'stat-extra' }, extra));
}

function quickDrink(u) {
  const last = setting('lastDrink');
  if (!last?.ml) return null;
  return h('button', {
    type: 'button',
    class: 'btn quick',
    onclick: async () => {
      await saveEntry({ type: 'drink', t: Date.now(), kind: last.kind, ml: last.ml });
      toast(t('today.logged', { what: `${formatVolume(last.ml, u)} ${t(`choice.drink.${last.kind}`)}` }));
    },
  }, icon('plus'), t('today.sameAgain', { amount: formatVolume(last.ml, u), kind: t(`choice.drink.${last.kind}`) }));
}

export async function render() {
  const u = units();
  const today = startOfDay();
  const { note, items: entries } = splitNote(await dayEntries(today));
  const s = summarise(entries);
  const goal = setting('sessionsGoal');

  const pads = setting('showPad') !== false;
  const actions = h('div', { class: 'dock', role: 'group', 'aria-label': t('today.logLabel') },
    ['drink', 'void', 'leak', 'bowel', ...(pads ? ['pad'] : [])].map((type) =>
      h('button', { type: 'button', class: `dock-btn type-${type}`, onclick: () => openEntry(type) },
        icon(type), h('span', {}, t(`log.${type}`)))));

  // The head stays put; only the list below it scrolls (see .today-* in app.css).
  return [
    h('div', { class: 'today-head' },
      fluidCard(s, u),
      h('section', { class: 'stats', 'aria-label': t('today.statsLabel') },
        stat(t('today.wees'), formatNumber(s.voids)),
        stat(t('today.leaks'), formatNumber(s.leaks)),
        stat(t('today.bowel'), formatNumber(s.bowel)),
        pads && stat(t('today.pads'), formatNumber(s.pads), s.padsWeighed ? formatGrams(s.padLeakG) : null),
        stat(t('today.sessions'), goal ? t('today.sessionsOf', { done: s.sessions, goal }) : formatNumber(s.sessions))),
      h('div', { class: 'today-tools' }, quickDrink(u), dayNoteCard(today, note, t('daynote.add'))),
      h('h2', { class: 'section-title' }, t('today.recent'))),
    h('section', { class: 'list-section today-list', 'aria-label': t('today.recent'), tabindex: '-1' },
      entries.length
        ? h('ul', { class: 'entries' }, [...entries].reverse().map((e) => entryRow(e)))
        : emptyNote(t('today.empty'))),
    actions,
  ];
}
