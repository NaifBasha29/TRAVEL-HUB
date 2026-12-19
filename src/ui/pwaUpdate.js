import { registerSW } from 'virtual:pwa-register';

export function initPwaUpdates() {
  const banner = document.getElementById('swUpdateBanner');
  const reloadBtn = document.getElementById('swReloadBtn');
  const dismissBtn = document.getElementById('swDismissBtn');

  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) {
    return;
  }

  let updateServiceWorker = null;

  const hideBanner = () => {
    if (banner) {
      banner.hidden = true;
    }
  };

  const showBanner = () => {
    if (banner) {
      banner.hidden = false;
    }
  };

  if (reloadBtn) {
    reloadBtn.addEventListener('click', () => {
      if (typeof updateServiceWorker === 'function') {
        updateServiceWorker(true);
      } else {
        window.location.reload();
      }
    });
  }

  if (dismissBtn) {
    dismissBtn.addEventListener('click', hideBanner);
  }

  try {
    updateServiceWorker = registerSW({
      immediate: true,
      onNeedRefresh() {
        showBanner();
      },
      onRegisterError() {
        // App remains usable even if SW registration is blocked.
      },
    });
  } catch {
    // Ignore registration failures gracefully.
  }
}
