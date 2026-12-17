// Installing pt to the home screen. Chrome, Edge and Samsung Internet on Android offer an install prompt the app can
// show from a button; everywhere else (iPhone and iPad in particular) it's done from the browser's own menu, so pt
// shows the steps for that browser instead.

let deferred = null;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferred = e;
  document.dispatchEvent(new CustomEvent('pt:installable'));
});

window.addEventListener('appinstalled', () => {
  deferred = null;
});

export function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

export const canPrompt = () => deferred != null;

export async function prompt() {
  if (!deferred) return false;
  const event = deferred;
  deferred = null;
  await event.prompt();
  const { outcome } = await event.userChoice;
  return outcome === 'accepted';
}

// Which set of steps to open first: 'ios', 'samsung', 'android' or 'other'.
export function platform() {
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/SamsungBrowser/.test(ua)) return 'samsung';
  if (/Android/.test(ua)) return 'android';
  return 'other';
}
