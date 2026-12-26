// Reports for sharing with a clinician: CSV, Excel (.xlsx) and a printable page (Save as PDF).
// All three are built here on the device; nothing is uploaded.

import { h, $, offerFile } from './dom.js';
import { t, formatDate, formatTime, formatNumber } from './i18n.js';
import { units } from './settings.js';
import { fromMl, unitSymbol } from './units.js';
import { describe } from './entries.js';
import { entriesBetween } from './db.js';
import { startOfDay, addDays, dayKey, summarise, splitNote } from './summary.js';
import { padById, padLeakG } from './pad-types.js';
import { zip } from './zip.js';
import { dayStats } from './trends.js';

export async function entriesForRange(days) {
  const today = startOfDay();
  const from = days ? addDays(today, -(days - 1)) : 0;
  const list = await entriesBetween(from, addDays(today, 1));
  return list.sort((a, b) => a.t - b.t);
}

function choice(set, value) {
  return value == null || value === '' ? '' : t(`choice.${set}.${value}`);
}

function yesNo(value) {
  return value == null ? '' : value ? t('common.yes') : t('common.no');
}

const COLUMNS = [
  ['date', (e) => dayKey(e.t)],
  ['time', (e) => (e.type === 'daynote' ? '' : formatTime(e.t))],
  ['type', (e) => t(`type.${e.type}`)],
  ['drink', (e) => (e.type === 'drink' ? choice('drink', e.kind) : '')],
  ['volume', (e, u) => (e.ml ? fromMl(e.ml, u) : ''), 'number'],
  ['urgency', (e) => choice('urgency', e.urgency)],
  ['leak', (e) => (e.type === 'leak' ? choice('leakAmount', e.amount) : choice('leak', e.leak))],
  ['pad', (e) => (e.type === 'leak' ? yesNo(e.pad) : '')],
  ['padOn', (e) => (e.type === 'pad' ? padById(e.on)?.name ?? '' : '')],
  ['padOff', (e) => (e.type === 'pad' && e.offG ? e.offG : ''), 'number'],
  ['padLeak', (e) => padLeakG(e) ?? '', 'number'],
  ['trigger', (e) => choice('trigger', e.trigger)],
  ['bristol', (e) => (e.bristol ? Number(e.bristol) : ''), 'number'],
  ['strain', (e) => choice('strain', e.strain)],
  ['discomfort', (e) => choice('discomfort', e.discomfort)],
  ['blood', (e) => (e.type === 'void' || e.type === 'bowel' ? yesNo(e.blood) : '')],
  ['routine', (e) => (e.type === 'exercise' ? e.routineName : '')],
  ['completed', (e) => (e.type === 'exercise' ? yesNo(e.completed) : '')],
  ['minutes', (e) => (e.type === 'exercise' ? Math.round((e.seconds || 0) / 6) / 10 : ''), 'number'],
  ['note', (e) => e.note || ''],
];

function headers(u) {
  return COLUMNS.map(([key]) => (key === 'volume' ? t('report.col.volume', { unit: unitSymbol(u) }) : t(`report.col.${key}`)));
}

function rows(entries, u) {
  return entries.map((e) => COLUMNS.map(([, get]) => get(e, u)));
}

// Spreadsheet apps treat a leading = + - @ as a formula; neutralise that in free text.
function safeCell(value) {
  const s = String(value ?? '');
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

export function toCsv(entries) {
  const u = units();
  const lines = [headers(u), ...rows(entries, u)].map((row) =>
    row.map((cell) => {
      const s = typeof cell === 'number' ? String(cell) : safeCell(cell);
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }).join(','));
  return new Blob(['﻿', lines.join('\r\n'), '\r\n'], { type: 'text/csv' });
}

function xmlEscape(s) {
  return String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]))
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
}

function columnName(index) {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

function sheetXml(table) {
  const body = table.map((row, r) => `<row r="${r + 1}">${row.map((cell, c) => {
    const ref = `${columnName(c)}${r + 1}`;
    const style = r === 0 ? ' s="1"' : '';
    if (typeof cell === 'number' && Number.isFinite(cell)) return `<c r="${ref}"${style}><v>${cell}</v></c>`;
    if (cell === '' || cell == null) return '';
    return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xmlEscape(cell)}</t></is></c>`;
  }).join('')}</row>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetData>${body}</sheetData></worksheet>`;
}

function dailyTable(entries, u) {
  const days = new Map();
  for (const e of entries) {
    const key = dayKey(e.t);
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(e);
  }
  const head = [
    t('report.col.date'),
    t('report.daily.fluid', { unit: unitSymbol(u) }),
    t('report.daily.wees'),
    t('report.daily.measured', { unit: unitSymbol(u) }),
    t('report.daily.night'),
    t('report.daily.leaks'),
    t('report.daily.pads'),
    t('report.daily.padLeak'),
    t('report.daily.bowel'),
    t('report.daily.sessions'),
    t('report.daily.flagged'),
    t('report.daily.gap'),
    t('report.daily.meanVolume', { unit: unitSymbol(u) }),
    t('report.daily.maxVolume', { unit: unitSymbol(u) }),
    t('report.daily.note'),
  ];
  const body = [...days.entries()].map(([key, list]) => {
    const { note, items } = splitNote(list);
    const s = summarise(items);
    const v = dayStats(items);
    return [key, fromMl(s.fluidMl, u), s.voids, fromMl(s.voidMl, u), s.night, s.leaks, s.pads, s.padsWeighed ? Math.round(s.padLeakG * 10) / 10 : '', s.bowel, s.sessions, s.flagged,
      v.meanGap == null ? '' : Math.round(v.meanGap),
      v.meanVolume == null ? '' : fromMl(Math.round(v.meanVolume), u),
      v.maxVolume == null ? '' : fromMl(v.maxVolume, u),
      note ? safeCell(note.note) : ''];
  });
  return [head, ...body];
}

function sheetName(key) {
  return xmlEscape(t(key).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31));
}

export function toXlsx(entries) {
  const u = units();
  const files = [
    { name: '[Content_Types].xml', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
    { name: '_rels/.rels', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${sheetName('report.sheetDaily')}" sheetId="1" r:id="rId1"/><sheet name="${sheetName('report.sheetEntries')}" sheetId="2" r:id="rId2"/></sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name: 'xl/styles.xml', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>' },
    { name: 'xl/worksheets/sheet1.xml', text: sheetXml(dailyTable(entries, u)) },
    { name: 'xl/worksheets/sheet2.xml', text: sheetXml([headers(u), ...rows(entries, u).map((row) => row.map((c) => (typeof c === 'number' ? c : safeCell(c))))]) },
  ];
  return zip(files, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

export function exportName(ext) {
  return `pt-diary-${dayKey(Date.now())}.${ext}`;
}

export async function shareCsv(entries) {
  return offerFile(toCsv(entries), exportName('csv'), t('report.title'));
}

export async function shareXlsx(entries) {
  return offerFile(toXlsx(entries), exportName('xlsx'), t('report.title'));
}

// Printable report: fills #report, which only shows in print. The browser's print dialog offers Save as PDF.
export function printReport(entries, rangeLabel) {
  const u = units();
  const report = $('#report');
  const daily = dailyTable(entries, u);
  const byDay = new Map();
  for (const e of entries) {
    const key = startOfDay(e.t);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(e);
  }

  report.replaceChildren(
    h('header', { class: 'report-head' },
      h('h1', {}, t('report.title')),
      h('p', {}, t('report.rangeLine', { range: rangeLabel, created: formatDate(Date.now()) })),
      h('p', { class: 'report-note' }, t('report.note'))),
    h('h2', {}, t('report.summary')),
    h('table', {},
      h('thead', {}, h('tr', {}, daily[0].map((c) => h('th', {}, c)))),
      h('tbody', {}, daily.slice(1).map((row) => h('tr', {}, row.map((c, i) =>
        h('td', {}, i === 0 ? formatDate(new Date(`${c}T12:00`), 'short') : typeof c === 'number' ? formatNumber(c) : c)))))),
    ...[...byDay.entries()].map(([day, all]) => ({ day, ...splitNote(all) })).map(({ day, note, items: list }) => h('section', { class: 'report-day' },
      h('h2', {}, formatDate(day, 'long')),
      note && h('p', { class: 'report-daynote' }, h('strong', {}, `${t('report.daily.note')}: `), note.note),
      list.length > 0 && h('table', {},
        h('thead', {}, h('tr', {}, [t('report.col.time'), t('report.col.type'), t('report.col.details'), t('report.col.note')].map((c) => h('th', {}, c)))),
        h('tbody', {}, list.map((e) => h('tr', { class: e.blood || e.discomfort === 'severe' ? 'flagged' : '' },
          h('td', {}, formatTime(e.t)),
          h('td', {}, t(`type.${e.type}`)),
          h('td', {}, describe(e, u)),
          h('td', {}, e.note || ''))))))),
    h('footer', {}, t('report.footer')),
  );
  // Browsers name a saved PDF after the page title, so give it the same name as the Excel and CSV files.
  const title = document.title;
  document.title = exportName('pdf').replace(/\.pdf$/, '');
  document.body.classList.add('printing');
  const done = () => {
    document.body.classList.remove('printing');
    document.title = title;
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  window.print();
}
