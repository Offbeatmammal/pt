// Strings live in locales/<lang>.json. English is the reference. A missing key falls back to the base
// language (en-US → en, fr-CA → fr) and then to English.
// A value is either a string or a plural object keyed by Intl.PluralRules categories ("one", "other", ...).
// Placeholders are written {name} and filled from the vars argument.

import { LANGUAGES } from './languages.js';

const RTL = new Set(['ar', 'fa', 'he', 'ur']);

let tables = [];
let language = 'en';
let formatLocale = 'en';
let pluralRules = new Intl.PluralRules('en');

async function load(lang) {
  const response = await fetch(new URL(`../locales/${lang}.json`, import.meta.url));
  if (!response.ok) throw new Error(`missing locale ${lang}`);
  return response.json();
}

export function pickLanguage(preferred) {
  const candidates = [preferred, ...(navigator.languages || [navigator.language])].filter(Boolean);
  for (const tag of candidates) {
    if (LANGUAGES[tag]) return tag;
    const base = tag.split('-')[0];
    if (LANGUAGES[base]) return base;
  }
  return 'en';
}

export async function initI18n(preferred) {
  language = pickLanguage(preferred);
  const chain = [...new Set([language, language.split('-')[0], 'en'])].filter((tag) => LANGUAGES[tag]);
  tables = (await Promise.all(chain.map((tag) => load(tag).catch(() => null)))).filter(Boolean);

  // Numbers and dates follow the device's own regional settings when they share the chosen language.
  const device = navigator.language || language;
  formatLocale = device.split('-')[0] === language.split('-')[0] ? device : language;
  pluralRules = new Intl.PluralRules(formatLocale);

  document.documentElement.lang = language;
  document.documentElement.dir = RTL.has(language.split('-')[0]) ? 'rtl' : 'ltr';
}

export const getLanguage = () => language;
export const getLocale = () => formatLocale;

function lookup(table, key) {
  return key.split('.').reduce((node, part) => (node == null ? undefined : node[part]), table);
}

export function t(key, vars = {}) {
  let value;
  for (const table of tables) {
    value = lookup(table, key);
    if (value != null) break;
  }
  if (value == null) return key;
  if (typeof value === 'object') {
    const count = Number(vars.count ?? 0);
    value = value[pluralRules.select(count)] ?? value.other ?? '';
  }
  return value.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match));
}

export function applyTranslations(root = document) {
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
}

export function formatNumber(value, options) {
  return new Intl.NumberFormat(formatLocale, options).format(value);
}

export function formatTime(date) {
  return new Intl.DateTimeFormat(formatLocale, { hour: 'numeric', minute: '2-digit' }).format(date);
}

export function formatDate(date, style = 'medium') {
  const options = style === 'long'
    ? { weekday: 'long', day: 'numeric', month: 'long' }
    : style === 'short'
      ? { weekday: 'short', day: 'numeric', month: 'short' }
      : { day: 'numeric', month: 'short', year: 'numeric' };
  return new Intl.DateTimeFormat(formatLocale, options).format(date);
}

export function formatDateTime(date) {
  return new Intl.DateTimeFormat(formatLocale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export function formatList(items) {
  return new Intl.ListFormat(formatLocale, { style: 'short', type: 'unit' }).format(items);
}
