// Bladder-control trends: how long between wees, how much each time, how many leaks, over days and weeks.
//
// Gaps are measured in the daytime only (between consecutive wees from 6am to 11pm on the same day), because the
// overnight gap is mostly sleep and would swamp the figure. Night-time wees are counted separately. Amounts use only
// the wees that were measured. Longer gaps and larger amounts usually go together as control returns.
//
// A bowel movement nearly always empties the bladder too, so one with no wee logged within a few minutes of it
// counts as an (unmeasured) wee when working out the gaps. Otherwise a gap would look longer than it was.

import { h, svg } from './dom.js';
import { t, formatNumber, formatDate } from './i18n.js';
import { formatVolume } from './units.js';
import { entriesBetween } from './db.js';
import { startOfDay, addDays } from './summary.js';
import { padLeakG } from './pad-types.js';
import { formatGrams } from './pads.js';

const DAY_START = 6;
const DAY_END = 23;
const MAX_GAP_MIN = 8 * 60;
const BOWEL_WEE_MIN = 5;

// Stats for one day's entries (any order).
export function dayStats(entries) {
  const voids = entries.filter((e) => e.type === 'void').sort((a, b) => a.t - b.t);
  const near = BOWEL_WEE_MIN * 60000;
  const impliedWees = entries.filter((e) => e.type === 'bowel' && !voids.some((v) => Math.abs(v.t - e.t) <= near));
  const wees = [...voids, ...impliedWees].sort((a, b) => a.t - b.t);
  const daytime = wees.filter((e) => {
    const hour = new Date(e.t).getHours();
    return hour >= DAY_START && hour < DAY_END;
  });
  const gaps = [];
  for (let i = 1; i < daytime.length; i++) {
    const minutes = (daytime[i].t - daytime[i - 1].t) / 60000;
    if (minutes > 0 && minutes <= MAX_GAP_MIN) gaps.push(minutes);
  }
  const volumes = voids.map((e) => e.ml).filter((ml) => ml > 0);
  const leaks = entries.filter((e) => e.type === 'leak').length + voids.filter((e) => e.leak && e.leak !== 'none').length;
  return {
    gaps,
    meanGap: gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null,
    volumes,
    meanVolume: volumes.length ? volumes.reduce((a, b) => a + b, 0) / volumes.length : null,
    maxVolume: volumes.length ? Math.max(...volumes) : null,
    leaks,
    night: voids.filter((e) => new Date(e.t).getHours() < DAY_START).length,
    logged: entries.some((e) => e.type === 'void'),
    pads: entries.filter((e) => e.type === 'pad').length,
    padLeakG: entries.map(padLeakG).filter((g) => g != null).reduce((a, g) => (a ?? 0) + g, null),
  };
}

// One entry per day, oldest first, for the last `days` days including today.
export async function dailyTrend(days) {
  const today = startOfDay();
  const from = addDays(today, -(days - 1));
  const list = await entriesBetween(from, addDays(today, 1));
  const byDay = new Map();
  for (let i = 0; i < days; i++) byDay.set(addDays(from, i), []);
  for (const e of list) byDay.get(startOfDay(e.t))?.push(e);
  return [...byDay.entries()].map(([start, entries]) => ({ start, ...dayStats(entries) }));
}

function mean(values, atLeast = 1) {
  return values.length >= atLeast ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

// Pooled figures for a run of days (every gap and every measured wee counts once).
function pooled(days) {
  const gaps = days.flatMap((d) => d.gaps);
  const volumes = days.flatMap((d) => d.volumes);
  const logged = days.filter((d) => d.logged);
  return {
    meanGap: gaps.length >= 3 ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null,
    meanVolume: volumes.length >= 3 ? volumes.reduce((a, b) => a + b, 0) / volumes.length : null,
    leaksPerDay: logged.length ? logged.reduce((a, d) => a + d.leaks, 0) / logged.length : null,
    nightPerDay: logged.length ? logged.reduce((a, d) => a + d.night, 0) / logged.length : null,
    padLeakPerDay: mean(days.map((d) => d.padLeakG).filter((g) => g != null), 2),
  };
}

export function weekComparison(daily) {
  return { now: pooled(daily.slice(-7)), before: pooled(daily.slice(-14, -7)) };
}

// Rolling average over the previous `span` days that have a value.
function rolling(values, span = 7) {
  return values.map((_, i) => {
    const window = values.slice(Math.max(0, i - span + 1), i + 1).filter((v) => v != null);
    return window.length ? window.reduce((a, b) => a + b, 0) / window.length : null;
  });
}

export function formatGap(minutes) {
  if (minutes == null) return '–';
  const rounded = Math.round(minutes / 5) * 5;
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  return hours ? t('trends.hoursMinutes', { h: hours, m: String(mins).padStart(2, '0') }) : t('trends.minutes', { m: mins });
}

// How a figure moved between last week and this week, worded without judgement. `higherIsBetter` only picks the
// colour of the word: green for a change in the helpful direction, otherwise plain.
function change(now, before, higherIsBetter, tolerance) {
  if (now == null || before == null) return null;
  const diff = now - before;
  if (Math.abs(diff) <= tolerance) return { word: t('trends.same'), tone: 'same' };
  const up = diff > 0;
  return { word: up ? t('trends.up') : t('trends.down'), tone: up === higherIsBetter ? 'good' : 'same' };
}

function chart(values, { label, format, empty }) {
  const width = 300;
  const height = 72;
  const pad = 4;
  const present = values.filter((v) => v != null);
  if (present.length < 2) return h('p', { class: 'muted small trend-empty' }, empty);
  const max = Math.max(...present) * 1.15 || 1;
  const step = (width - pad * 2) / values.length;
  const y = (v) => height - pad - (v / max) * (height - pad * 2);
  const bars = values.map((v, i) => v == null ? null : svg('rect', {
    class: 'trend-bar', x: pad + i * step + step * 0.15, width: Math.max(1, step * 0.7), y: y(v), height: height - pad - y(v), rx: 1.5,
  }));
  const avg = rolling(values);
  const points = avg.map((v, i) => (v == null ? null : `${(pad + i * step + step / 2).toFixed(1)},${y(v).toFixed(1)}`)).filter(Boolean);
  const latest = avg.filter((v) => v != null).at(-1);
  return svg('svg', {
    class: 'trend-chart', viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: 'none', role: 'img',
    'aria-label': t('trends.chartAria', { what: label, value: format(latest) }),
  }, ...bars.filter(Boolean), svg('polyline', { class: 'trend-line', points: points.join(' ') }));
}

function metric({ title, value, detail, delta, values, format, empty }) {
  return h('div', { class: 'trend' },
    h('div', { class: 'trend-head' },
      h('h3', {}, title),
      h('p', { class: 'trend-value' }, value, delta && h('span', { class: `trend-delta ${delta.tone}` }, delta.word))),
    detail && h('p', { class: 'muted small' }, detail),
    chart(values, { label: title, format, empty }));
}

export async function trendsSection(days, units, onRange) {
  const daily = await dailyTrend(days);
  const { now, before } = weekComparison(daily);
  const enough = daily.filter((d) => d.gaps.length).length >= 2;

  const gapDetail = before.meanGap != null && now.meanGap != null
    ? t('trends.gapDetail', { now: formatGap(now.meanGap), before: formatGap(before.meanGap) })
    : null;
  const volDetail = now.meanVolume != null
    ? [t('trends.volumeDetail', { max: formatVolume(Math.max(...daily.slice(-7).map((d) => d.maxVolume ?? 0)), units) }),
      before.meanVolume != null ? ` ${t('trends.volumeBefore', { before: formatVolume(Math.round(before.meanVolume), units) })}` : ''].join('')
    : null;
  const leakDetail = now.leaksPerDay != null
    ? [t('trends.leakDetail', { now: formatNumber(now.leaksPerDay, { maximumFractionDigits: 1 }) }),
      before.leaksPerDay != null ? ` ${t('trends.leakBefore', { before: formatNumber(before.leaksPerDay, { maximumFractionDigits: 1 }) })}` : '',
      now.nightPerDay != null ? ` ${t('trends.night', { n: formatNumber(now.nightPerDay, { maximumFractionDigits: 1 }) })}` : ''].join('')
    : null;

  const range = h('div', { class: 'chips chips-row trend-range', role: 'radiogroup', 'aria-label': t('trends.range') },
    [14, 30, 90].map((n) => h('button', {
      type: 'button', role: 'radio', class: 'chip', 'aria-checked': String(n === days), onclick: () => onRange(n),
    }, t('trends.days', { count: n }))));

  return h('section', { class: 'card trends', 'aria-labelledby': 'trends-title' },
    h('h2', { class: 'section-title', id: 'trends-title' }, t('trends.title')),
    range,
    !enough && h('p', { class: 'small' }, t('trends.notYet')),
    metric({
      title: t('trends.gap'),
      value: formatGap(now.meanGap),
      delta: change(now.meanGap, before.meanGap, true, 10),
      detail: gapDetail,
      values: daily.map((d) => d.meanGap),
      format: formatGap,
      empty: t('trends.gapEmpty'),
    }),
    metric({
      title: t('trends.volume'),
      value: now.meanVolume == null ? '–' : formatVolume(Math.round(now.meanVolume), units),
      delta: change(now.meanVolume, before.meanVolume, true, 15),
      detail: volDetail,
      values: daily.map((d) => d.meanVolume),
      format: (v) => (v == null ? '–' : formatVolume(Math.round(v), units)),
      empty: t('trends.volumeEmpty'),
    }),
    metric({
      title: t('trends.leaks'),
      value: now.leaksPerDay == null ? '–' : formatNumber(now.leaksPerDay, { maximumFractionDigits: 1 }),
      delta: change(now.leaksPerDay, before.leaksPerDay, false, 0.3),
      detail: leakDetail,
      values: daily.map((d) => (d.logged ? d.leaks : null)),
      format: (v) => (v == null ? '–' : formatNumber(v, { maximumFractionDigits: 1 })),
      empty: t('trends.leaksEmpty'),
    }),
    daily.some((d) => d.pads) && metric({
      title: t('trends.padLeak'),
      value: now.padLeakPerDay == null ? '–' : formatGrams(Math.round(now.padLeakPerDay)),
      delta: change(now.padLeakPerDay, before.padLeakPerDay, false, 5),
      detail: now.padLeakPerDay != null
        ? [t('trends.padLeakDetail', { now: formatGrams(Math.round(now.padLeakPerDay)) }),
          before.padLeakPerDay != null ? ` ${t('trends.padLeakBefore', { before: formatGrams(Math.round(before.padLeakPerDay)) })}` : ''].join('')
        : null,
      values: daily.map((d) => d.padLeakG),
      format: (v) => (v == null ? '–' : formatGrams(Math.round(v))),
      empty: t('trends.padLeakEmpty'),
    }),
    h('p', { class: 'muted small' }, t('trends.explain')),
    h('p', { class: 'muted small trend-dates' }, t('trends.dates', { from: formatDate(daily[0].start, 'short'), to: formatDate(daily.at(-1).start, 'short') })));
}
