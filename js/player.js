// Full-screen guide through a routine: squeeze / relax cues with sound, vibration where supported,
// and the screen kept awake. Saves an exercise entry when finished or stopped part-way.

import { h } from './dom.js';
import { t, formatNumber } from './i18n.js';
import { saveEntry } from './db.js';
import { setting } from './settings.js';

const INTRO_SECONDS = 3;

function buildPhases(routine) {
  const phases = [];
  routine.steps.forEach((step, index) => {
    phases.push({ kind: 'intro', index, seconds: INTRO_SECONDS });
    for (let rep = 1; rep <= step.reps; rep++) {
      phases.push({ kind: 'on', index, rep, seconds: step.on });
      if (step.off > 0) phases.push({ kind: 'off', index, rep, seconds: step.off });
    }
  });
  return phases;
}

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
    const phases = buildPhases(routine);
    const cues = new Cues(setting('sound') !== false);
    const startedAt = Date.now();
    let current = 0;
    let phaseStart = 0;
    let pausedAt = null;
    let timer = null;
    let wakeLock = null;
    let ended = false;
    const skipped = new Set();

    const stepName = h('p', { class: 'player-step' });
    const stepCount = h('p', { class: 'player-count' });
    const word = h('p', { class: 'player-word', 'aria-live': 'assertive' });
    const seconds = h('p', { class: 'player-seconds' });
    const circle = h('div', { class: 'player-circle', 'aria-hidden': 'true' }, h('div', { class: 'player-core' }));
    const detail = h('p', { class: 'player-detail' });
    const pauseBtn = h('button', { type: 'button', class: 'btn primary big', onclick: () => togglePause() }, t('player.pause'));
    const skipBtn = h('button', { type: 'button', class: 'btn', onclick: () => skipStep() }, t('player.skip'));
    const stopBtn = h('button', { type: 'button', class: 'btn quiet', onclick: () => finish(false) }, t('player.finish'));

    const dialog = h('dialog', { class: 'player', 'aria-label': routine.name },
      h('div', { class: 'player-head' }, stepName, stepCount),
      h('div', { class: 'player-stage' }, circle, h('div', { class: 'player-readout' }, word, seconds)),
      detail,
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

    function show() {
      const phase = phases[current];
      const step = routine.steps[phase.index];
      stepName.textContent = step.label || t('player.stepN', { n: phase.index + 1 });
      stepCount.textContent = t('player.stepOf', { n: phase.index + 1, total: routine.steps.length });
      circle.dataset.phase = phase.kind;
      circle.style.setProperty('--phase-seconds', `${Math.min(phase.seconds, 1.2)}s`);
      circle.style.setProperty('--effort', String(step.effort / 100));
      if (phase.kind === 'intro') {
        word.textContent = t('player.getReady');
        detail.textContent = describeStep(step);
      } else {
        word.textContent = phase.kind === 'on' ? t('player.squeeze') : t('player.relax');
        detail.textContent = t('player.repOf', { n: phase.rep, total: step.reps });
      }
      cues.phase(phase.kind);
    }

    function tick() {
      if (pausedAt != null) return;
      const phase = phases[current];
      const elapsed = (performance.now() - phaseStart) / 1000;
      const left = Math.max(0, Math.ceil(phase.seconds - elapsed));
      seconds.textContent = formatNumber(left);
      if (elapsed >= phase.seconds) next();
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
        word.textContent = t('player.paused');
        wakeLock?.release();
      } else {
        phaseStart += performance.now() - pausedAt;
        pausedAt = null;
        pauseBtn.textContent = t('player.pause');
        show();
        requestWakeLock();
      }
    }

    async function finish(reachedEnd) {
      if (ended) return;
      ended = true;
      clearInterval(timer);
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

      dialog.replaceChildren(h('div', { class: 'player-done' },
        h('div', { class: 'player-circle', dataset: { phase: 'done' }, 'aria-hidden': 'true' }, h('div', { class: 'player-core' })),
        h('h2', {}, completed ? t('player.doneTitle') : t('player.stoppedTitle')),
        h('p', {}, saved ? (completed ? t('player.doneMessage') : t('player.stoppedSaved')) : t('player.stoppedNotSaved')),
        h('button', { type: 'button', class: 'btn primary big', onclick: () => { dialog.close(); } }, t('common.done'))));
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
  });
}

export function describeStep(step) {
  const parts = [t('routine.summary', { reps: step.reps, on: step.on, off: step.off })];
  if (step.effort < 100) parts.push(t('routine.effort', { effort: step.effort }));
  if (step.note) parts.push(step.note);
  return parts.join(' · ');
}
