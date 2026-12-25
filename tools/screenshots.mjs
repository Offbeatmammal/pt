#!/usr/bin/env node
// Regenerates the README screenshots in screenshots/ from the current code, using a made-up week of data.
// A development tool only: nothing here is deployed or loaded by the app.
//
//   npm install --no-save playwright
//   npx playwright install chromium        (or set CHROME_PATH to an installed Chrome/Chromium)
//   node tools/screenshots.mjs
//
// The data is invented and the clock is fixed, so the pictures come out the same on every run. The browser is told
// it's on https://pt.obm.one, so links and QR codes in the pictures are the real ones; every request is answered
// from the files in this folder and nothing goes over the network.

import { readFile, mkdir } from 'node:fs/promises';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'screenshots');
const NOW = new Date('2026-12-10T15:40:00');   // a Thursday afternoon, local time
const PHONE = { width: 390, height: 844 };
const SITE = 'https://pt.obm.one';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

// Answer every request for the site from the files in this folder.
async function offline(context) {
  await context.route(`${SITE}/**`, async (route) => {
    let path = decodeURIComponent(new URL(route.request().url()).pathname);
    if (path.endsWith('/')) path += 'index.html';
    try {
      await route.fulfill({ status: 200, contentType: TYPES[extname(path)] || 'application/octet-stream', body: await readFile(join(ROOT, path)) });
    } catch {
      await route.fulfill({ status: 404, body: '' });
    }
  });
  await context.route((url) => !url.href.startsWith(SITE), (route) => route.abort());
  return context;
}

const PADS = [{ id: 'pad-night', name: 'Depends Men 4', dryG: 29.5 }, { id: 'pad-day', name: 'Tena Men Level 2', dryG: 18 }];

// A plausible week: drinks, wees (mostly measured), the odd leak, bowel movements, exercise sessions, day notes.
function week() {
  let seed = 11;
  const rnd = (n) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  const at = (daysAgo, hh, mm) => {
    const d = new Date(NOW);
    d.setDate(d.getDate() - daysAgo);
    d.setHours(hh, mm, 0, 0);
    return d.getTime();
  };
  const entries = [];
  const add = (e) => { if (e.t <= NOW.getTime()) entries.push({ id: crypto.randomUUID(), ...e }); };
  const notes = {
    1: 'Long walk this afternoon, a few drops near the end.',
    3: 'Pad was dry this morning.',
    0: 'Slept through until 4am. First time since the op.',
  };
  for (let day = 13; day >= 0; day--) {
    [[7, 0, 'tea', 250], [8, 15, 'water', 250], [10, 5, 'coffee', 200], [12, 30, 'water', 300], [15, 10, 'water', 250],
      [18, 20, 'water', 250], [20, 0, 'tea', 200]].forEach(([hh, mm, kind, ml]) => {
      if (rnd(10) === 0) return;
      add({ type: 'drink', t: at(day, hh, mm + rnd(10)), kind, ml: ml + 25 * rnd(3) });
    });
    // Recovery over the fortnight: fewer, larger wees, fewer leaks and night-time trips.
    const better = (13 - day) / 13;
    if (better < 0.6 || day % 3 === 0) add({ type: 'void', t: at(day, 2, 30 + rnd(30)), ml: 150 + 25 * rnd(3), urgency: 'some', leak: 'none', discomfort: 'none', blood: false, note: '' });
    const count = 10 - Math.round(3.5 * better);
    for (let i = 0; i < count; i++) {
      const minute = 6 * 60 + 35 + Math.round((i * (15 * 60 + 20)) / (count - 1)) + rnd(25) - 12;
      add({
        type: 'void', t: at(day, Math.floor(minute / 60), minute % 60),
        ml: rnd(7) === 0 ? null : 125 + 25 * Math.round(4 * better) + 25 * rnd(4),
        urgency: i === 0 ? 'some' : rnd(better > 0.5 ? 8 : 4) === 0 ? 'strong' : 'none',
        leak: rnd(better > 0.6 ? 14 : 5) === 0 ? 'drops' : 'none',
        discomfort: day > 10 && i === 0 ? 'mild' : 'none',
        blood: false, note: '',
      });
    }
    if (better < 0.5 ? day % 2 === 1 : day % 4 === 1) {
      add({ type: 'leak', t: at(day, 16, 5 + rnd(20)), amount: 'drops', trigger: day === 1 ? 'walking' : 'cough', note: '' });
    }
    // Pad changes: an overnight pad, lighter ones by day, each weighed as it comes off and catching less over time.
    const changes = better < 0.5 ? [[6, 50], [11, 20], [15, 40], [21, 45]] : [[6, 50], [13, 10], [21, 45]];
    changes.forEach(([hh, mm], i) => {
      const on = i === changes.length - 1 ? PADS[0] : PADS[1];
      const off = i === 0 ? PADS[0] : PADS[1];
      const caught = Math.round((4 + 26 * (1 - better) + rnd(8) + (i === 0 ? 10 : 0)) * 2) / 2;
      add({
        type: 'pad', t: at(day, hh, mm + rnd(10)), on: { name: on.name, dryG: on.dryG }, off: { name: off.name, dryG: off.dryG },
        offG: rnd(9) === 0 ? null : off.dryG + caught, note: '',
      });
    });
    if (day % 5 !== 4) add({ type: 'bowel', t: at(day, 7, 40 + rnd(15)), bristol: String([4, 3, 4, 5, 4][day % 5]), strain: day > 5 ? 'some' : 'none', discomfort: 'none', blood: false, note: '' });
    [[8, 40], [13, 15], [19, 10]].forEach(([hh, mm], i) => {
      if (day === 2 && i === 2) return;
      add({
        type: 'exercise', t: at(day, hh, mm), routineName: 'Daily pelvic floor routine', completed: !(day === 5 && i === 1),
        stepsDone: day === 5 && i === 1 ? 2 : 4, stepsTotal: 4, seconds: 400 + rnd(60),
        note: day === 0 && i === 1 ? '30s holds are hard work!' : undefined,
      });
    });
    if (notes[day]) add({ id: undefined, type: 'daynote', t: at(day, 12, 0), note: notes[day] });
  }
  for (const e of entries) {
    if (e.type === 'daynote') e.id = `daynote-${new Date(e.t).toISOString().slice(0, 10)}`;
    for (const key of Object.keys(e)) if (e[key] === undefined) delete e[key];
  }
  return entries;
}

async function phone(browser, { night = false } = {}) {
  const context = await offline(await browser.newContext({
    viewport: PHONE, deviceScaleFactor: 2, locale: 'en-AU', timezoneId: 'Australia/Melbourne', userAgent: IPHONE,
    colorScheme: night ? 'dark' : 'light', hasTouch: true, isMobile: true, serviceWorkers: 'block',
  }));
  const page = await context.newPage();
  await page.clock.install({ time: NOW });
  await page.goto(`${SITE}/`);
  await page.waitForSelector('.dock');
  return { context, page };
}

async function seed(page, entries, extra = {}) {
  await page.evaluate(async ({ entries, extra, PADS }) => {
    const db = await import('/js/db.js');
    const st = await import('/js/settings.js');
    await db.importData({ entries, settings: {} }, 'merge');
    const settings = {
      welcomed: true, lastBackupAt: Date.now() - 2 * 86400000, nightDisplay: 'off', units: 'metric',
      lastDrink: { kind: 'water', ml: 250 }, recentVoidMl: [200, 250], padTypes: PADS, lastPadId: 'pad-day', ...extra,
    };
    for (const [key, value] of Object.entries(settings)) await st.saveSetting(key, value);
  }, { entries, extra, PADS });
  await page.reload();
  await page.waitForSelector('.dock');
  await page.waitForTimeout(300);
}

const shots = [];
async function shot(page, name, caption, options = {}) {
  await page.waitForTimeout(250);
  await page.screenshot({ path: join(OUT, `${name}.png`), ...options });
  shots.push({ name, caption });
  console.log(`  ${name}.png  ${caption}`);
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const entries = week();

  // First visit: nothing logged yet, the welcome banner showing
  const first = await phone(browser);
  await shot(first.page, 'welcome', 'A first visit: what pt is, how to install it, and a link to learn more');
  await first.context.close();

  // Patient app
  const { context, page } = await phone(browser);
  await seed(page, entries);
  await shot(page, 'today', 'Today: fluid towards the daily goal, counts, and everything logged so far');

  await page.click('.dock-btn.type-void');
  await page.waitForSelector('dialog[open] .stepper');
  await page.click('dialog[open] .chips-row .chip >> nth=1');
  await shot(page, 'log-wee', 'Logging a wee: recent amounts, a − / + stepper, urge, leaking and discomfort');
  await page.click('dialog[open] .btn:has-text("Cancel")');

  await page.click('.dock-btn.type-bowel');
  await page.waitForSelector('dialog[open]');
  await shot(page, 'log-bowel', 'Bowel movements on the Bristol stool scale');
  await page.click('dialog[open] .btn:has-text("Cancel")');

  await page.click('.dock-btn.type-pad');
  await page.waitForSelector('#f-pad-weight');
  await page.fill('#f-pad-weight', '27.5');
  await shot(page, 'log-pad', 'A pad change: the new pad from your list, and the weight of the old one for leakage');
  await page.click('dialog[open] .btn:has-text("Cancel")');

  await page.click('.tab[data-view="exercise"]');
  await page.waitForSelector('.routine');
  await shot(page, 'exercises', 'The pelvic floor routine, today\'s sessions and recent history');

  await page.click('.routine .btn.primary.big');
  await page.waitForSelector('.player-intro:not([hidden])');
  await page.clock.runFor(2000);
  await shot(page, 'player-next', 'Before each exercise: what\'s next, with a countdown and Start now');
  await page.click('.player-intro .btn');
  await page.clock.runFor(1500);
  await page.click('.player .btn:has-text("Skip")');
  await page.click('.player-intro .btn');
  await page.clock.runFor(36000);
  await shot(page, 'player', 'The guided player: squeeze and relax cues, progress through the exercise and the routine');
  await page.setViewportSize({ width: PHONE.height, height: PHONE.width });
  await shot(page, 'player-landscape', 'Sideways, for a phone on a stand: the circle on one side, the buttons on the other');
  await page.setViewportSize(PHONE);
  await page.keyboard.press('Escape');
  await page.click('.player .btn:has-text("Finish")');
  await page.waitForSelector('#player-notes');
  await page.fill('#player-notes', 'Holds getting easier.');
  await shot(page, 'player-done', 'Finishing a session, with an optional note');
  await page.click('.player-done .btn');

  await page.click('.tab[data-view="history"]');
  await page.waitForSelector('.trends');
  await shot(page, 'progress', 'How things are changing: time between wees, amount per wee and leaks, with 7-day averages');
  await page.evaluate(() => document.querySelectorAll('.trend')[3].scrollIntoView({ block: 'center' }));
  await shot(page, 'progress-pads', 'Leakage by pad weight, alongside the leaks logged by hand');
  await page.evaluate(() => document.getElementById('h-byday')?.scrollIntoView() ?? document.querySelector('.days').scrollIntoView());
  await shot(page, 'history', 'History: a line per day, with notes and anything worth flagging marked');
  await page.click('.day-row >> nth=1');
  await page.waitForSelector('.figures');
  await shot(page, 'history-day', 'One day in detail, with its day note');

  await page.click('.tab[data-view="settings"]');
  await page.waitForSelector('#settings-install');
  await shot(page, 'install', 'Installing to the home screen, with the steps for this phone\'s browser');
  await page.evaluate(() => document.getElementById('settings-pads').scrollIntoView());
  await shot(page, 'settings-pads', 'Your list of pads, each with its dry weight');
  await page.evaluate(() => document.getElementById('settings-reminders').scrollIntoView());
  await shot(page, 'settings', 'Reminders for the phone\'s own calendar, and passphrase-locked backups');

  // Printed report (what "Print or save as PDF" produces)
  await page.setViewportSize({ width: 794, height: 1123 });
  await page.evaluate(async () => {
    window.print = () => {};
    const ex = await import('/js/export.js');
    ex.printReport(await ex.entriesForRange(7), 'Last 7 days');
  });
  await page.emulateMedia({ media: 'print' });
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, 'report', 'The printable diary for the care team (also exports to Excel and CSV)');
  await page.emulateMedia({ media: 'screen' });
  await context.close();

  // Night display
  const night = await phone(browser, { night: true });
  await seed(night.page, entries, { nightDisplay: 'always' });
  await shot(night.page, 'night', 'Night display: dark, high contrast and larger, for 3am without glasses');
  await night.page.click('.dock-btn.type-void');
  await night.page.waitForSelector('dialog[open] .stepper');
  await night.page.click('#f-ml-more');
  await shot(night.page, 'night-wee', 'Logging at night: everything fits without scrolling');
  await night.context.close();

  // Clinician page
  const clinic = await offline(await browser.newContext({
    viewport: { width: 430, height: 900 }, deviceScaleFactor: 2, locale: 'en-AU', timezoneId: 'Australia/Melbourne', serviceWorkers: 'block',
  }));
  const cp = await clinic.newPage();
  await cp.clock.install({ time: NOW });
  await cp.goto(`${SITE}/provider/`);
  await cp.waitForSelector('.plan');
  await cp.evaluate(async () => {
    const db = await import('/js/db.js');
    const plans = (await db.getValue('clinicianPlans')) || [];
    plans.unshift({
      id: 'week2', name: 'Week 2: longer holds', sessions: 3,
      note: 'Stop if anything hurts. Breathe out on each squeeze and keep your shoulders relaxed.',
      steps: [
        { label: 'Warm up: slow squeeze and release', reps: 10, on: 3, off: 3, effort: 100, note: '' },
        { label: 'Long holds lying down', reps: 8, on: 15, off: 10, effort: 100, note: '' },
        { label: 'Quick squeezes', reps: 30, on: 1, off: 1, effort: 100, note: '' },
        { label: 'Gentle hold', reps: 2, on: 30, off: 10, effort: 20, note: 'while walking' },
      ],
    });
    await db.setValue('clinicianPlans', plans);
  });
  await cp.reload();
  await cp.waitForSelector('.plan');
  await shot(cp, 'clinician', 'For physios: a library of plans to adjust in the consult');
  await cp.click('.plan .btn.primary >> nth=0');
  await cp.waitForSelector('.qr-box svg');
  await shot(cp, 'clinician-share', 'Sharing a plan by QR code, link or printed handout; nothing is uploaded');
  const link = await cp.evaluate(async () => {
    const r = await import('/js/routine.js');
    const db = await import('/js/db.js');
    return r.qrLink((await db.getValue('clinicianPlans'))[0], `${location.origin}/`);
  });
  await clinic.close();

  const patient = await phone(browser);
  await seed(patient.page, entries);
  await patient.page.goto(link);
  await patient.page.waitForSelector('dialog[open]');
  await shot(patient.page, 'import', 'The patient scans the code and adds the plan, with the physio\'s note');
  await patient.context.close();

  await browser.close();
  console.log(`\n${shots.length} screenshots in screenshots/`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
