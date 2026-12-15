// Bottom sheets built on <dialog>. Each helper resolves when the sheet closes.

import { h } from './dom.js';
import { t } from './i18n.js';

export function sheet({ title, body, actions, className = '' }) {
  return new Promise((resolve) => {
    const dialog = h('dialog', { class: `sheet ${className}`, 'aria-labelledby': 'sheet-title' });
    const close = (value) => {
      dialog.close();
      resolve(value);
    };
    const footer = h('div', { class: 'sheet-actions' },
      actions.map((a) => h('button', {
        type: 'button',
        class: `btn ${a.kind || ''}`,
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
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) close(undefined);
    });
    dialog.addEventListener('close', () => dialog.remove());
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
export function passphraseSheet({ title, message, confirm = false }) {
  const first = h('input', { type: 'password', autocomplete: confirm ? 'new-password' : 'current-password', id: 'pass1', required: true });
  const second = confirm ? h('input', { type: 'password', autocomplete: 'new-password', id: 'pass2' }) : null;
  const error = h('p', { class: 'field-error', role: 'alert' });
  const body = [
    h('p', {}, message),
    h('label', { class: 'field', for: 'pass1' }, h('span', {}, t('backup.passphrase')), first),
    second && h('label', { class: 'field', for: 'pass2' }, h('span', {}, t('backup.passphraseAgain')), second),
    error,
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
          return first.value;
        },
      },
    ],
  });
}
