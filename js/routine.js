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
// The routine is compacted, compressed (deflate, built into the browser) and encoded one of two ways:
//   #z=<base64url>  for links that are copied, messaged or emailed;
//   #Q:<base41>     for QR codes: only characters QR's compact alphanumeric mode can hold (0-9 A-Z $ - . / :),
//                   which with compression makes the code about 40% smaller than plain base64.
// Older #routine=<base64url JSON> links still open.

const BASE41 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ$-./:';
const MAX_JSON = 32 * 1024;

function bytesToBase64Url(bytes) {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str) {
  return Uint8Array.from(atob(str.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
}

// Two bytes become three characters (41³ > 2¹⁶); an odd last byte becomes two.
function bytesToBase41(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 2) {
    if (i + 1 < bytes.length) {
      const n = bytes[i] * 256 + bytes[i + 1];
      out += BASE41[n % 41] + BASE41[Math.floor(n / 41) % 41] + BASE41[Math.floor(n / 1681)];
    } else {
      out += BASE41[bytes[i] % 41] + BASE41[Math.floor(bytes[i] / 41)];
    }
  }
  return out;
}

function base41ToBytes(str) {
  const values = [...str].map((c) => BASE41.indexOf(c));
  if (values.includes(-1) || str.length % 3 === 1) throw new Error('bad base41');
  const out = [];
  for (let i = 0; i < values.length; i += 3) {
    if (i + 2 < values.length) {
      const n = values[i] + values[i + 1] * 41 + values[i + 2] * 1681;
      if (n > 0xffff) throw new Error('bad base41');
      out.push(n >> 8, n & 0xff);
    } else {
      const n = values[i] + values[i + 1] * 41;
      if (n > 0xff) throw new Error('bad base41');
      out.push(n);
    }
  }
  return Uint8Array.from(out);
}

const canCompress = () => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

async function deflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// Stops reading past MAX_JSON, so a hostile link can't expand into something huge.
async function inflate(bytes) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_JSON) {
      reader.cancel();
      throw new Error('too large');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function compactJson(routine) {
  const compact = {
    n: routine.name,
    s: routine.steps.map((s) => [s.label, s.reps, s.on, s.off, s.effort, s.note]),
  };
  if (routine.note) compact.m = routine.note;
  if (routine.sessions) compact.d = routine.sessions;
  return new TextEncoder().encode(JSON.stringify(compact));
}

function fromCompact(json) {
  const compact = JSON.parse(new TextDecoder().decode(json));
  if (!Array.isArray(compact.s)) return null;
  return cleanRoutine({
    name: compact.n,
    note: compact.m,
    sessions: compact.d,
    steps: compact.s.map(([label, reps, on, off, effort, note]) => ({ label, reps, on, off, effort, note })),
  });
}

const appBase = () => location.href.split('#')[0];

// For copying, messaging and email.
export async function shareLink(routine, base = appBase()) {
  const json = compactJson(routine);
  if (!canCompress()) return `${base}#routine=${bytesToBase64Url(json)}`;
  return `${base}#z=${bytesToBase64Url(await deflate(json))}`;
}

// For QR codes.
export async function qrLink(routine, base = appBase()) {
  if (!canCompress()) return shareLink(routine, base);
  return `${base}#Q:${bytesToBase41(await deflate(compactJson(routine)))}`;
}

export const isShareHash = (hash) => /^#(routine=|z=|Q:)/.test(hash);

// Resolves to a cleaned routine, or null if the link is damaged or can't be read on this browser.
export async function routineFromHash(hash) {
  try {
    let match = /^#Q:([0-9A-Z$\-./:]{2,9000})$/.exec(hash);
    if (match) return canCompress() ? fromCompact(await inflate(base41ToBytes(match[1]))) : null;
    match = /^#z=([A-Za-z0-9_-]{2,8000})$/.exec(hash);
    if (match) return canCompress() ? fromCompact(await inflate(base64UrlToBytes(match[1]))) : null;
    match = /^#routine=([A-Za-z0-9_-]{1,8000})$/.exec(hash);
    if (match) return fromCompact(base64UrlToBytes(match[1]));
  } catch {
    return null;
  }
  return null;
}
