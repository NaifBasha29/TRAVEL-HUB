const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export function createDialogController(
  modal,
  { closeBtn = null, dismissBtn = null, openSelector = null, onOpen = null, onClose = null } = {}
) {
  if (!modal) {
    return { open: () => {}, close: () => {}, isOpen: () => false };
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

  function open(triggerEl = document.activeElement, payload = undefined) {
    lastTrigger = triggerEl instanceof HTMLElement ? triggerEl : null;
    if (typeof onOpen === 'function') {
      onOpen(payload);
    }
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
    // Restore focus (or blur) before setting aria-hidden="true" to avoid browser a11y warnings.
    if (lastTrigger && typeof lastTrigger.focus === 'function') {
      lastTrigger.focus();
    } else if (document.activeElement instanceof HTMLElement && modal.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    lastTrigger = null;
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-open');
    if (typeof onClose === 'function') {
      onClose();
    }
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

  if (openSelector) {
    document.addEventListener('click', (event) => {
      const opener = event.target.closest(openSelector);
      if (!opener) {
        return;
      }
      event.preventDefault();
      open(opener);
    });
  }

  return { open, close, isOpen };
}

export function initAuthModal() {
  return createDialogController(document.getElementById('authModal'), {
    closeBtn: document.getElementById('authModalClose'),
    dismissBtn: document.getElementById('authModalDismiss'),
    openSelector: '[data-action="open-auth"]',
  });
}
