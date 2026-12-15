// A routine is a list of steps. Each step repeats `reps` times: squeeze for `on` seconds, relax for `off`.
// `effort` is a percentage of a full squeeze. `note` is free text such as "while walking".
// A routine may also carry a note for the patient (`note`) and a suggested number of sessions a day (`sessions`),
// usually set by a clinician on the /provider/ page.

import { t } from './i18n.js';
import { newId } from './db.js';

export const LIMITS = {
  steps: 20,
  reps: 200,
  seconds: 300,
  text: 80,
  note: 400,
};

export function starterRoutine() {
  return {
    id: newId(),
    name: t('routine.starter.name'),
    steps: [
      { label: t('routine.starter.warmup'), reps: 10, on: 3, off: 3, effort: 100, note: '' },
      { label: t('routine.starter.holds'), reps: 10, on: 10, off: 10, effort: 100, note: '' },
      { label: t('routine.starter.quick'), reps: 30, on: 1, off: 1, effort: 100, note: '' },
      { label: t('routine.starter.gentle'), reps: 2, on: 25, off: 10, effort: 20, note: t('routine.starter.walking') },
    ],
  };
}

export function blankStep() {
  return { label: '', reps: 10, on: 5, off: 5, effort: 100, note: '' };
}

function int(value, min, max, fallback) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function text(value, max = LIMITS.text) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

// Like text(), but keeps line breaks.
function paragraph(value) {
  return String(value ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, LIMITS.note);
}

// Anything that came from outside (a share link, a backup) goes through here first.
export function cleanRoutine(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.steps)) return null;
  const steps = raw.steps.slice(0, LIMITS.steps).map((s) => ({
    label: text(s.label),
    reps: int(s.reps, 1, LIMITS.reps, 1),
    on: int(s.on, 1, LIMITS.seconds, 5),
    off: int(s.off, 0, LIMITS.seconds, 5),
    effort: int(s.effort, 5, 100, 100),
    note: text(s.note),
  }));
  if (!steps.length) return null;
  const routine = { id: typeof raw.id === 'string' ? raw.id.slice(0, 64) : newId(), name: text(raw.name) || t('routine.untitled'), steps };
  const note = paragraph(raw.note);
  if (note) routine.note = note;
  const sessions = int(raw.sessions, 0, 10, 0);
  if (sessions) routine.sessions = sessions;
  return routine;
}

export function routineSeconds(routine) {
  return routine.steps.reduce((sum, s) => sum + s.reps * (s.on + s.off), 0);
}

// Share links carry the routine in the URL fragment (after #). Browsers never send the fragment to a server.
function toBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const binary = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

export function shareLink(routine, base = location.href.split('#')[0]) {
  const compact = {
    n: routine.name,
    s: routine.steps.map((s) => [s.label, s.reps, s.on, s.off, s.effort, s.note]),
  };
  if (routine.note) compact.m = routine.note;
  if (routine.sessions) compact.d = routine.sessions;
  return `${base}#routine=${toBase64Url(JSON.stringify(compact))}`;
}

export function routineFromHash(hash) {
  const match = /^#routine=([A-Za-z0-9_-]{1,6000})$/.exec(hash);
  if (!match) return null;
  try {
    const compact = JSON.parse(fromBase64Url(match[1]));
    if (!Array.isArray(compact.s)) return null;
    return cleanRoutine({
      name: compact.n,
      note: compact.m,
      sessions: compact.d,
      steps: compact.s.map(([label, reps, on, off, effort, note]) => ({ label, reps, on, off, effort, note })),
    });
  } catch {
    return null;
  }
}
