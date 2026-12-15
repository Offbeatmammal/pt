#!/usr/bin/env node
// Checks the translation files. Run with: node tools/check-locales.mjs
//
//  - every language in js/languages.js has a file, and every file is listed
//  - every locale file is cached by sw.js (so it works offline)
//  - full translations (no region) have every key that en.json has; regional files may be partial
//  - no file has keys that en.json lacks, and {placeholders} match English
//  - every key the code uses exists in en.json

import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const problems = [];

const PLURAL = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);
const isPlural = (value) => value && typeof value === 'object' && 'other' in value && Object.keys(value).every((k) => PLURAL.has(k));

function flatten(obj, prefix = '', out = {}) {
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    const plural = isPlural(value);
    if (value && typeof value === 'object' && !plural) flatten(value, path, out);
    else out[path] = value;
  }
  return out;
}

const placeholders = (value) => {
  const text = typeof value === 'object' ? Object.values(value).join(' ') : String(value);
  return [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
};

const listed = Object.keys(Function(`${read('js/languages.js').replace(/export const LANGUAGES =/, 'return')}`)());
const files = readdirSync(join(root, 'locales')).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, ''));
const sw = read('sw.js');
const english = flatten(JSON.parse(read('locales/en.json')));

for (const tag of listed) if (!files.includes(tag)) problems.push(`${tag}: listed in js/languages.js but locales/${tag}.json is missing`);
for (const tag of files) {
  if (!listed.includes(tag)) problems.push(`${tag}: locales/${tag}.json exists but isn't listed in js/languages.js`);
  if (!sw.includes(`'locales/${tag}.json'`)) problems.push(`${tag}: add 'locales/${tag}.json' to FILES in sw.js`);
  if (tag === 'en') continue;

  const strings = flatten(JSON.parse(read(`locales/${tag}.json`)));
  const regional = tag.includes('-');
  for (const key of Object.keys(english)) {
    if (!(key in strings)) {
      if (!regional) problems.push(`${tag}: missing ${key}`);
    } else if (placeholders(strings[key]) !== placeholders(english[key])) {
      problems.push(`${tag}: ${key} placeholders differ from English (${placeholders(english[key]) || 'none'})`);
    }
  }
  for (const key of Object.keys(strings)) if (!(key in english)) problems.push(`${tag}: ${key} isn't in en.json`);
}

// Literal keys used in code: t('a.b'), data-i18n="a.b". Keys built at runtime (`choice.${set}`) are skipped.
const sources = ['index.html', ...readdirSync(join(root, 'js'), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => join('js', f))];
for (const file of sources) {
  const text = read(file);
  for (const [, key] of text.matchAll(/\bt\('([a-zA-Z][\w.]*)'/g)) {
    const known = key in english || Object.keys(english).some((k) => k.startsWith(`${key}.`));
    if (!known) problems.push(`${file}: uses ${key}, which isn't in en.json`);
  }
  for (const [, key] of text.matchAll(/data-i18n(?:-aria)?="([\w.]+)"/g)) {
    if (!(key in english)) problems.push(`${file}: uses ${key}, which isn't in en.json`);
  }
}

if (problems.length) {
  console.log(problems.join('\n'));
  process.exit(1);
}
console.log(`OK: ${files.length} locale files, ${Object.keys(english).length} strings.`);
