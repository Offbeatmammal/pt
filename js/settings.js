import { getValue, setValue, allValues } from './db.js';
import { defaultUnits } from './units.js';

const DEFAULTS = {
  units: 'auto',              // 'auto' | 'metric' | 'us'
  language: 'auto',
  fluidGoalMl: 1500,
  sessionsGoal: 3,
  exerciseTimes: ['08:00', '13:00', '19:00'],
  drinkTimes: ['10:00', '12:00', '14:00', '16:00'],
  routines: null,             // filled with the starter routine on first run
  activeRoutineId: null,
  recentVoidMl: [],           // the two most recent measured wee volumes, newest first
  lastDrink: null,           // { kind, ml }; until the first drink, a cup in the user's units
  lastBackupAt: null,
  backupNudgeSnoozedAt: null,
  sound: true,
  textSize: 'normal',         // 'normal' | 'large' | 'xlarge'
  nightDisplay: 'night',      // 'night' (between nightStart and nightEnd) | 'always' | 'off'
  nightStart: '21:00',
  nightEnd: '07:00',
  showPad: true,              // the Pad button on Today
  padTypes: [],               // the user's pads, see pad-types.js
  lastPadId: null,
  padsLinked: false,          // pad changes refer to pads by id (they didn't in 0.6.0)
};

// Keys that belong to this device and are never written into a backup.
export const DEVICE_ONLY = new Set(['backupFileHandle', 'backupKey']);

let cache = {};

export async function loadSettings() {
  cache = { ...DEFAULTS, ...(await allValues()) };
  return cache;
}

export function setting(key) {
  return cache[key];
}

export async function saveSetting(key, value) {
  cache[key] = value;
  await setValue(key, value);
  document.dispatchEvent(new CustomEvent('pt:settings', { detail: { key } }));
}

export function units() {
  return cache.units === 'auto' ? defaultUnits() : cache.units;
}

export async function deviceValue(key) {
  return getValue(key);
}

export function exportableSettings() {
  return Object.fromEntries(Object.entries(cache).filter(([key]) => !DEVICE_ONLY.has(key)));
}
