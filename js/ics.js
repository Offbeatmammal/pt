// Reminders as a calendar file. The phone's own calendar does the reminding, so no server or push
// service is involved. Times are "floating" (no time zone), so 8am stays 8am wherever you are.

import { t } from './i18n.js';

function escape(text) {
  return String(text).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

// Lines longer than 75 octets must be folded (RFC 5545 §3.1).
function fold(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out = [];
  let current = '';
  for (const ch of line) {
    if (new TextEncoder().encode(current + ch).length > (out.length ? 74 : 75)) {
      out.push(current);
      current = ch;
    } else {
      current += ch;
    }
  }
  out.push(current);
  return out.join('\r\n ');
}

function stamp(date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function startDate() {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

function event({ time, summary, description, minutes }) {
  const [hh, mm] = time.split(':');
  return [
    'BEGIN:VEVENT',
    `UID:${crypto.randomUUID()}@pt`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${startDate()}T${hh}${mm}00`,
    `DURATION:PT${minutes}M`,
    'RRULE:FREQ=DAILY',
    `SUMMARY:${escape(summary)}`,
    `DESCRIPTION:${escape(description)}`,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escape(summary)}`,
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
  ];
}

export function remindersCalendar({ exerciseTimes = [], drinkTimes = [], appUrl }) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//pt//reminders//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${escape(t('ics.calendarName'))}`];
  for (const time of exerciseTimes) {
    lines.push(...event({ time, summary: t('ics.exerciseSummary'), description: t('ics.exerciseDescription', { url: appUrl }), minutes: 10 }));
  }
  for (const time of drinkTimes) {
    lines.push(...event({ time, summary: t('ics.drinkSummary'), description: t('ics.drinkDescription', { url: appUrl }), minutes: 5 }));
  }
  lines.push('END:VCALENDAR');
  return new Blob([lines.map(fold).join('\r\n'), '\r\n'], { type: 'text/calendar' });
}
