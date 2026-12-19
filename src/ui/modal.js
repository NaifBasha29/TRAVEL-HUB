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
    if (event.key === 'Escape' && isOpen()) {
      close();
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
