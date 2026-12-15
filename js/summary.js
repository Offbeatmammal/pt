// Day boundaries and daily totals. A "day" runs from local midnight to midnight.

import { entriesBetween } from './db.js';

export function startOfDay(ms = Date.now()) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function addDays(dayStart, days) {
  const d = new Date(dayStart);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

export function dayKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function summarise(entries) {
  const s = { fluidMl: 0, byKind: {}, voids: 0, voidMl: 0, measuredVoids: 0, leaks: 0, pads: 0, bowel: 0, sessions: 0, flagged: 0, night: 0 };
  for (const e of entries) {
    if (e.blood || e.discomfort === 'severe') s.flagged += 1;
    switch (e.type) {
      case 'drink':
        s.fluidMl += e.ml || 0;
        s.byKind[e.kind] = (s.byKind[e.kind] || 0) + (e.ml || 0);
        break;
      case 'void': {
        s.voids += 1;
        if (e.ml) { s.voidMl += e.ml; s.measuredVoids += 1; }
        if (e.leak && e.leak !== 'none') s.leaks += 1;
        const hour = new Date(e.t).getHours();
        if (hour < 6) s.night += 1;
        break;
      }
      case 'leak':
        s.leaks += 1;
        if (e.pad) s.pads += 1;
        break;
      case 'bowel':
        s.bowel += 1;
        break;
      case 'exercise':
        if (e.completed) s.sessions += 1;
        break;
    }
  }
  return s;
}

export async function dayEntries(dayStart) {
  const list = await entriesBetween(dayStart, addDays(dayStart, 1));
  return list.sort((a, b) => a.t - b.t);
}

// Entries for the last `days` days including today, grouped by day, newest first.
export async function recentDays(days) {
  const today = startOfDay();
  const from = addDays(today, -(days - 1));
  const list = await entriesBetween(from, addDays(today, 1));
  const groups = new Map();
  for (let i = 0; i < days; i++) groups.set(addDays(today, -i), []);
  for (const e of list) groups.get(startOfDay(e.t))?.push(e);
  return [...groups.entries()].map(([start, items]) => ({ start, entries: items.sort((a, b) => a.t - b.t) }));
}
