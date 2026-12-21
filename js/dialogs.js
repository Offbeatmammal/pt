// Bottom sheets built on <dialog>. Each helper resolves when the sheet closes.

import { h } from './dom.js';
import { t } from './i18n.js';

export function sheet({ title, body, actions, className = '' }) {
  return new Promise((resolve) => {
    const dialog = h('dialog', { class: `sheet ${className}`, 'aria-labelledby': 'sheet-title' });
    // Resolves once, when the dialog closes, however it was closed.
    let result;
    const close = (value) => {
      result = value;
      dialog.close();
    };
    const footer = h('div', { class: 'sheet-actions' },
      actions.filter(Boolean).map((a) => h('button', {
        type: 'button',
        class: `btn ${a.kind || ''}`,
        dataset: a.arm ? { arm: a.arm } : undefined,
        onclick: async () => {
          if (a.handler) {
            const result = await a.handler();
            if (result === false) return;
            close(result === undefined ? a.value : result);
          } else {
            close(a.value);
          }
        },
      }, a.label)));

    dialog.append(
      h('div', { class: 'sheet-grip', 'aria-hidden': 'true' }),
      h('h2', { class: 'sheet-title', id: 'sheet-title' }, title),
      h('div', { class: 'sheet-body' }, body),
      footer,
    );
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      close(undefined);
    });
    // Close on a tap on the backdrop: pressed and released outside the sheet, so a tap that starts inside
    // (or a click whose target vanished mid-tap) never closes it.
    const outside = (e) => {
      const r = dialog.getBoundingClientRect();
      return e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e); });
    dialog.addEventListener('click', (e) => {
      if (pressedOutside && outside(e)) close(undefined);
      pressedOutside = false;
    });
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(result);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

export function confirmSheet({ title, message, ok, danger = false }) {
  return sheet({
    title,
    body: h('p', {}, message),
    actions: [
      { label: t('common.cancel'), value: false },
      { label: ok, value: true, kind: danger ? 'danger' : 'primary' },
    ],
  });
}

export function choiceSheet({ title, message, choices }) {
  return sheet({
    title,
    body: message ? h('p', {}, message) : null,
    actions: [{ label: t('common.cancel'), value: null }, ...choices],
  });
}

// Asks for a passphrase; with confirm, asks twice and requires a minimum length.
// With remember, adds a "remember on this device" switch (on by default) and resolves to { passphrase, remember }.
export function passphraseSheet({ title, message, confirm = false, remember = false }) {
  const first = h('input', { type: 'password', autocomplete: confirm ? 'new-password' : 'current-password', id: 'pass1', required: true });
  const second = confirm ? h('input', { type: 'password', autocomplete: 'new-password', id: 'pass2' }) : null;
  const error = h('p', { class: 'field-error', role: 'alert' });
  const keep = remember ? h('input', { type: 'checkbox', role: 'switch', id: 'pass-remember', checked: true }) : null;
  const body = [
    h('p', {}, message),
    h('label', { class: 'field', for: 'pass1' }, h('span', {}, t('backup.passphrase')), first),
    second && h('label', { class: 'field', for: 'pass2' }, h('span', {}, t('backup.passphraseAgain')), second),
    error,
    keep && h('label', { class: 'toggle', for: 'pass-remember' }, h('span', {}, t('backup.remember')), keep),
    keep && h('p', { class: 'muted small' }, t('backup.rememberHint')),
  ];
  setTimeout(() => first.focus(), 50);
  return sheet({
    title,
    body,
    actions: [
      { label: t('common.cancel'), value: null },
      {
        label: t('common.continue'),
        kind: 'primary',
        handler: () => {
          if (confirm && first.value.length < 8) {
            error.textContent = t('backup.tooShort');
            return false;
          }
          if (confirm && first.value !== second.value) {
            error.textContent = t('backup.mismatch');
            return false;
          }
          if (!first.value) return false;
          return keep ? { passphrase: first.value, remember: keep.checked } : first.value;
        },
      },
    ],
  });
}
