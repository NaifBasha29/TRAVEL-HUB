const VALID_PAGES = new Set(['home', 'transport', 'safety', 'planner', 'profile', 'privacy']);
const DEFAULT_PAGE = 'home';

let pageChangeListener = null;

function getPageFromHash() {
  const hash = window.location.hash.replace(/^#/, '').trim().toLowerCase();
  return VALID_PAGES.has(hash) ? hash : null;
}

export function showPage(pageName, { updateHash = true, scrollToTop = true } = {}) {
  const targetName = VALID_PAGES.has(pageName) ? pageName : DEFAULT_PAGE;

  document.querySelectorAll('.page').forEach((pageEl) => {
    const isTarget = pageEl.id === `${targetName}Page`;
    pageEl.classList.toggle('active', isTarget);
    pageEl.hidden = !isTarget;
  });

  document.querySelectorAll('[data-nav-link]').forEach((link) => {
    const isTarget = link.getAttribute('data-page') === targetName;
    link.classList.toggle('active', isTarget);
    if (isTarget) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });

  if (updateHash && window.location.hash !== `#${targetName}`) {
    window.history.pushState(null, '', `#${targetName}`);
  }

  if (scrollToTop) {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  // Called strictly after `hidden` is removed so lazy maps measure a real box.
  if (typeof pageChangeListener === 'function') {
    pageChangeListener(targetName);
  }
}

export function initNavigation({ onPageChange = null } = {}) {
  pageChangeListener = onPageChange;

  document.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-page]');
    if (!trigger) {
      return;
    }

    const pageName = trigger.getAttribute('data-page');
    if (!VALID_PAGES.has(pageName)) {
      return;
    }

    if (trigger.tagName === 'A') {
      event.preventDefault();
    }
    showPage(pageName);
  });

  window.addEventListener('hashchange', () => {
    const nextPage = getPageFromHash() || DEFAULT_PAGE;
    showPage(nextPage, { updateHash: false });
  });

  const initialPage = getPageFromHash() || DEFAULT_PAGE;
  showPage(initialPage, { updateHash: false, scrollToTop: false });
}
