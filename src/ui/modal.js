const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export function initAuthModal() {
  const modal = document.getElementById('authModal');
  const closeBtn = document.getElementById('authModalClose');
  const dismissBtn = document.getElementById('authModalDismiss');
  if (!modal) {
    return { open: () => {}, close: () => {} };
  }

  let lastTrigger = null;

  function isOpen() {
    return modal.classList.contains('is-open');
  }

  function getFocusableElements() {
    return Array.from(modal.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
      (el) => el.offsetParent !== null
    );
  }

  function trapFocus(event) {
    const focusables = getFocusableElements();
    if (focusables.length === 0) {
      event.preventDefault();
      return;
    }

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;

    if (event.shiftKey) {
      if (active === first || !modal.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !modal.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  }

  function open(triggerEl = document.activeElement) {
    lastTrigger = triggerEl instanceof HTMLElement ? triggerEl : null;
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    if (closeBtn) {
      closeBtn.focus();
    }
  }

  function close() {
    if (!isOpen()) {
      return;
    }
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-open');
    if (lastTrigger && typeof lastTrigger.focus === 'function') {
      lastTrigger.focus();
    }
    lastTrigger = null;
  }

  if (closeBtn) {
    closeBtn.addEventListener('click', close);
  }
  if (dismissBtn) {
    dismissBtn.addEventListener('click', close);
  }

  modal.addEventListener('click', (event) => {
    if (event.target === modal) {
      close();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (!isOpen()) {
      return;
    }
    if (event.key === 'Escape') {
      close();
    } else if (event.key === 'Tab') {
      trapFocus(event);
    }
  });

  document.addEventListener('click', (event) => {
    const opener = event.target.closest('[data-action="open-auth"]');
    if (!opener) {
      return;
    }
    event.preventDefault();
    open(opener);
  });

  return { open, close };
}
