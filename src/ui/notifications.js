const VALID_TYPES = new Set(['info', 'success', 'warning', 'error']);

let activeToast = null;
let dismissTimer = null;

function clearActiveNotification() {
  if (dismissTimer !== null) {
    window.clearTimeout(dismissTimer);
    dismissTimer = null;
  }
  if (activeToast) {
    activeToast.remove();
    activeToast = null;
  }
}

export function showNotification(message, type = 'info', durationMs = 4500) {
  clearActiveNotification();

  const variant = VALID_TYPES.has(type) ? type : 'info';
  const toast = document.createElement('div');
  toast.className = `notification notification--${variant}`;
  toast.setAttribute('role', variant === 'error' ? 'alert' : 'status');
  toast.setAttribute('aria-live', variant === 'error' ? 'assertive' : 'polite');

  const text = document.createElement('span');
  text.className = 'notification__message';
  text.textContent = message;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'notification__close';
  closeBtn.setAttribute('aria-label', 'Dismiss notification');
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', clearActiveNotification);

  toast.append(text, closeBtn);
  document.body.appendChild(toast);
  activeToast = toast;

  dismissTimer = window.setTimeout(clearActiveNotification, durationMs);
}
