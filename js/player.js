// Full-screen guide through a routine: squeeze / relax cues with sound, vibration where supported,
// and the screen kept awake. Saves an exercise entry when finished or stopped part-way.

import { h, svg } from './dom.js';
import { icon } from './icons.js';
import { t, formatNumber } from './i18n.js';
import { saveEntry } from './db.js';
import { setting } from './settings.js';

const INTRO_SECONDS = 10;

// Every step starts with an intro (a "Next up" card), then on/off phases for each rep. `offset` is how far into the
// step's exercise time a phase starts and `before` how far into the whole routine, both in seconds, for the progress
// ring and bar (intros don't count towards either).
function buildPhases(routine) {
  const phases = [];
  let total = 0;
  routine.steps.forEach((step, index) => {
    phases.push({ kind: 'intro', index, seconds: INTRO_SECONDS, offset: 0, before: total });
    let offset = 0;
    for (let rep = 1; rep <= step.reps; rep++) {
      phases.push({ kind: 'on', index, rep, seconds: step.on, offset, before: total + offset });
      offset += step.on;
      if (step.off > 0) {
        phases.push({ kind: 'off', index, rep, seconds: step.off, offset, before: total + offset });
        offset += step.off;
      }
    }
    total += offset;
  });
  return { phases, total };
}

const stepSeconds = (step) => step.reps * (step.on + step.off);

class Cues {
  constructor(enabled) {
    this.enabled = enabled;
    this.ctx = null;
  }

  start() {
    if (!this.enabled) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) this.ctx = new Ctx();
  }

  tone(frequency, duration = 0.18, delay = 0) {
    if (!this.ctx) return;
    const at = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(at);
    osc.stop(at + duration + 0.02);
  }

  phase(kind) {
    if (kind === 'on') { this.tone(660); navigator.vibrate?.(80); }
    if (kind === 'off') { this.tone(440); navigator.vibrate?.([30, 60, 30]); }
    if (kind === 'intro') this.tone(520, 0.1);
  }

  countdown() {
    this.tone(880, 0.08);
  }

  finish() {
    this.tone(523, 0.3);
    this.tone(659, 0.3, 0.15);
    this.tone(784, 0.5, 0.3);
    navigator.vibrate?.([60, 60, 120]);
  }

  stop() {
    this.ctx?.close();
    this.ctx = null;
  }
}

export function playRoutine(routine) {
  return new Promise((resolve) => {
    const { phases, total } = buildPhases(routine);
    const cues = new Cues(setting('sound') !== false);
    const startedAt = Date.now();
    let current = 0;
    let phaseStart = 0;
    let pausedAt = null;
    let timer = null;
    let frame = null;
    let wakeLock = null;
    let ended = false;
    let lastBeep = null;
    const skipped = new Set();

    const stepName = h('p', { class: 'player-step' });
    const stepCount = h('p', { class: 'player-count' });
    const overallBar = h('div', { class: 'player-overall-bar' });
    const overall = h('div', { class: 'player-overall', role: 'progressbar', 'aria-label': t('player.overall'), 'aria-valuemin': '0', 'aria-valuemax': '100' }, overallBar);
    const word = h('p', { class: 'player-word', 'aria-live': 'assertive' });
    const seconds = h('p', { class: 'player-seconds' });
    const ringBar = svg('circle', { class: 'player-ring-bar', cx: 50, cy: 50, r: 48, pathLength: 100 });
    const ring = svg('svg', { class: 'player-ring', viewBox: '0 0 100 100', 'aria-hidden': 'true' },
      svg('circle', { class: 'player-ring-track', cx: 50, cy: 50, r: 48 }), ringBar);
    const circle = h('div', { class: 'player-circle', 'aria-hidden': 'true' }, h('div', { class: 'player-core' }));
    const rep = h('p', { class: 'player-rep' });

    const introLabel = h('p', { class: 'player-intro-label' });
    const introName = h('h2', { class: 'player-intro-name' });
    const introDetail = h('ul', { class: 'player-intro-detail' });
    const introCount = h('p', { class: 'player-intro-count', 'aria-live': 'polite' });
    const intro = h('div', { class: 'player-intro', hidden: true },
      introLabel, introName, introDetail, introCount,
      h('button', { type: 'button', class: 'btn primary big', onclick: () => startNow() }, icon('play'), t('player.startNow')));

    const pauseBtn = h('button', { type: 'button', class: 'btn primary big', onclick: () => togglePause() }, t('player.pause'));
    const skipBtn = h('button', { type: 'button', class: 'btn', onclick: () => skipStep() }, t('player.skip'));
    const stopBtn = h('button', { type: 'button', class: 'btn quiet', onclick: () => finish(false) }, t('player.finish'));

    const dialog = h('dialog', { class: 'player', 'aria-label': routine.name },
      h('div', { class: 'player-head' }, stepName, stepCount, overall),
      h('div', { class: 'player-stage' },
        h('div', { class: 'player-ring-wrap' }, ring, circle, h('div', { class: 'player-readout' }, word, seconds)),
        intro),
      rep,
      h('div', { class: 'player-controls' }, stopBtn, skipBtn, pauseBtn));

    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      if (ended) dialog.close();
      else if (pausedAt == null) togglePause();
    });

    const requestWakeLock = async () => {
      try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { wakeLock = null; }
    };
    const onVisible = () => { if (document.visibilityState === 'visible' && pausedAt == null) requestWakeLock(); };

    const now = () => (pausedAt ?? performance.now());
    const elapsedInPhase = () => Math.min(phases[current].seconds, Math.max(0, (now() - phaseStart) / 1000));

    function show() {
      const phase = phases[current];
      const step = routine.steps[phase.index];
      const name = step.label || t('player.stepN', { n: phase.index + 1 });
      stepName.textContent = name;
      stepCount.textContent = t('player.stepOf', { n: phase.index + 1, total: routine.steps.length });
      circle.dataset.phase = phase.kind;
      circle.style.setProperty('--phase-seconds', `${Math.min(phase.seconds, 1.2)}s`);
      circle.style.setProperty('--effort', String(step.effort / 100));
      intro.hidden = phase.kind !== 'intro';
      if (phase.kind === 'intro') {
        introLabel.textContent = phase.index === 0 ? t('player.firstUp') : t('player.nextUp', { n: phase.index + 1, total: routine.steps.length });
        introName.textContent = name;
        introDetail.replaceChildren(...[
          h('li', {}, t('player.introReps', { reps: step.reps, on: step.on, off: step.off })),
          step.effort < 100 && h('li', {}, t('routine.effort', { effort: step.effort })),
          step.note && h('li', {}, step.note),
        ].filter(Boolean));
        word.textContent = '';
        rep.textContent = '';
        lastBeep = null;
      } else {
        word.textContent = phase.kind === 'on' ? t('player.squeeze') : t('player.relax');
        rep.textContent = t('player.repOf', { n: phase.rep, total: step.reps });
      }
      cues.phase(phase.kind);
    }

    // Progress ring (this step) and bar (whole routine), redrawn every frame so they move smoothly.
    function draw() {
      const phase = phases[current];
      if (!phase) return;
      const inExercise = phase.kind === 'intro' ? 0 : elapsedInPhase();
      const stepFraction = (phase.offset + inExercise) / (stepSeconds(routine.steps[phase.index]) || 1);
      const overallFraction = (phase.before + inExercise) / (total || 1);
      ringBar.style.strokeDashoffset = String(100 * (1 - Math.min(1, stepFraction)));
      overallBar.style.width = `${Math.min(100, overallFraction * 100)}%`;
      overall.setAttribute('aria-valuenow', String(Math.round(overallFraction * 100)));
      frame = requestAnimationFrame(draw);
    }

    function tick() {
      if (pausedAt != null) return;
      const phase = phases[current];
      const elapsed = elapsedInPhase();
      const left = Math.max(0, Math.ceil(phase.seconds - elapsed));
      if (phase.kind === 'intro') {
        introCount.textContent = t('player.startsIn', { seconds: formatNumber(left) });
        if (left <= 3 && left > 0 && lastBeep !== left) {
          lastBeep = left;
          cues.countdown();
        }
      } else {
        seconds.textContent = formatNumber(left);
      }
      if ((performance.now() - phaseStart) / 1000 >= phase.seconds) next();
    }

    function next() {
      current += 1;
      if (current >= phases.length) {
        finish(true);
        return;
      }
      phaseStart = performance.now();
      show();
      tick();
    }

    function startNow() {
      if (phases[current].kind !== 'intro') return;
      if (pausedAt != null) togglePause();
      next();
    }

    function skipStep() {
      const index = phases[current].index;
      skipped.add(index);
      while (current < phases.length - 1 && phases[current + 1].index === index) current += 1;
      if (pausedAt != null) togglePause();
      next();
    }

    function togglePause() {
      if (pausedAt == null) {
        pausedAt = performance.now();
        pauseBtn.textContent = t('player.resume');
        if (phases[current].kind === 'intro') introCount.textContent = t('player.paused');
        else word.textContent = t('player.paused');
        wakeLock?.release();
      } else {
        phaseStart += performance.now() - pausedAt;
        pausedAt = null;
        pauseBtn.textContent = t('player.pause');
        show();
        tick();
        requestWakeLock();
      }
    }

    async function finish(reachedEnd) {
      if (ended) return;
      ended = true;
      clearInterval(timer);
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', onVisible);
      wakeLock?.release();
      const reached = reachedEnd ? routine.steps.length : phases[current].index;
      const stepsDone = reached - [...skipped].filter((i) => i < reached).length;
      const completed = reachedEnd && skipped.size === 0;
      const worthSaving = stepsDone > 0 || Date.now() - startedAt > 20000;
      let saved = null;
      if (worthSaving) {
        if (reachedEnd) cues.finish();
        saved = await saveEntry({
          type: 'exercise',
          t: startedAt,
          routineId: routine.id,
          routineName: routine.name,
          completed,
          stepsDone,
          stepsTotal: routine.steps.length,
          seconds: Math.round((Date.now() - startedAt) / 1000),
        });
      }
      setTimeout(() => cues.stop(), 1200);

      // Optional notes on how it went ("30s holds are hard work!"), saved with the session.
      const notes = saved && h('textarea', { id: 'player-notes', rows: '3', maxlength: '500', placeholder: t('player.notesPlaceholder') });
      const close = async () => {
        const text = notes?.value.trim();
        if (text) saved = await saveEntry({ ...saved, note: text });
        dialog.close();
      };
      dialog.replaceChildren(h('div', { class: 'player-done' },
        h('div', { class: 'player-circle', dataset: { phase: 'done' }, 'aria-hidden': 'true' }, h('div', { class: 'player-core' })),
        h('h2', {}, completed ? t('player.doneTitle') : t('player.stoppedTitle')),
        h('p', {}, saved ? (completed ? t('player.doneMessage') : t('player.stoppedSaved')) : t('player.stoppedNotSaved')),
        notes && h('label', { class: 'field player-notes', for: 'player-notes' }, h('span', {}, t('player.notesLabel')), notes),
        h('button', { type: 'button', class: 'btn primary big', onclick: close }, t('common.done'))));
      dialog.addEventListener('close', () => { dialog.remove(); resolve(saved); }, { once: true });
    }

    document.body.append(dialog);
    dialog.showModal();
    cues.start();
    requestWakeLock();
    document.addEventListener('visibilitychange', onVisible);
    phaseStart = performance.now();
    show();
    tick();
    timer = setInterval(tick, 100);
    frame = requestAnimationFrame(draw);
  });
}

export function describeStep(step) {
  const parts = [t('routine.summary', { reps: step.reps, on: step.on, off: step.off })];
  if (step.effort < 100) parts.push(t('routine.effort', { effort: step.effort }));
  if (step.note) parts.push(step.note);
  return parts.join(' · ');
}
