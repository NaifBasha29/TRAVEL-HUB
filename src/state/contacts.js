import { APP_CONFIG } from '../config/app.js';

const MOBILE_10_RE = /^[6-9]\d{9}$/;

export function normalizeIndianMobile(raw) {
  const cleaned = String(raw || '').replace(/[\s().-]+/g, '');
  let digits10 = null;

  if (MOBILE_10_RE.test(cleaned)) {
    digits10 = cleaned;
  } else if (/^\+91[6-9]\d{9}$/.test(cleaned)) {
    digits10 = cleaned.slice(3);
  } else if (/^91[6-9]\d{9}$/.test(cleaned)) {
    digits10 = cleaned.slice(2);
  } else if (/^0[6-9]\d{9}$/.test(cleaned)) {
    digits10 = cleaned.slice(1);
  }

  if (!digits10) {
    return null;
  }

  return {
    digits10,
    e164: `+91${digits10}`,
    waDigits: `91${digits10}`,
    display: `+91 ${digits10.slice(0, 5)} ${digits10.slice(5)}`,
  };
}

function sanitizeContact(raw) {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 40) : '';
  const normalized = normalizeIndianMobile(raw.phone || raw.digits10 || '');
  if (!name || !normalized) {
    return null;
  }
  const id = typeof raw.id === 'string' && raw.id ? raw.id : `c-${normalized.digits10}`;
  return {
    id,
    name,
    digits10: normalized.digits10,
    e164: normalized.e164,
    waDigits: normalized.waDigits,
    display: normalized.display,
  };
}

export function loadContacts() {
  try {
    const raw = window.localStorage.getItem(APP_CONFIG.safety.contactsStorageKey);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const seen = new Set();
    const clean = [];
    for (const item of parsed) {
      const contact = sanitizeContact(item);
      if (!contact || seen.has(contact.digits10)) {
        continue;
      }
      seen.add(contact.digits10);
      clean.push(contact);
      if (clean.length >= APP_CONFIG.safety.maxTrustedContacts) {
        break;
      }
    }
    return clean;
  } catch {
    return [];
  }
}

function saveContactsList(contacts) {
  try {
    window.localStorage.setItem(
      APP_CONFIG.safety.contactsStorageKey,
      JSON.stringify(
        contacts.map(({ id, name, digits10 }) => ({
          id,
          name,
          phone: `+91${digits10}`,
        }))
      )
    );
    return true;
  } catch {
    return false;
  }
}

export function addContact({ name, phone }) {
  const existing = loadContacts();
  if (existing.length >= APP_CONFIG.safety.maxTrustedContacts) {
    return { ok: false, errorKey: 'contacts.errorLimit', contacts: existing };
  }

  const trimmedName = String(name || '').trim().slice(0, 40);
  if (!trimmedName) {
    return { ok: false, errorKey: 'contacts.errorNameRequired', contacts: existing };
  }

  const normalized = normalizeIndianMobile(phone);
  if (!normalized) {
    return { ok: false, errorKey: 'contacts.errorInvalidPhone', contacts: existing };
  }

  if (existing.some((c) => c.digits10 === normalized.digits10)) {
    return { ok: false, errorKey: 'contacts.errorDuplicate', contacts: existing };
  }

  const next = [
    ...existing,
    {
      id: `c-${normalized.digits10}`,
      name: trimmedName,
      digits10: normalized.digits10,
      e164: normalized.e164,
      waDigits: normalized.waDigits,
      display: normalized.display,
    },
  ];

  const saved = saveContactsList(next);
  if (!saved) {
    return { ok: false, errorKey: 'contacts.errorStorage', contacts: existing };
  }

  // Ask the browser to persist storage after the first trusted contact is saved.
  if (existing.length === 0 && typeof navigator !== 'undefined' && navigator.storage?.persist) {
    navigator.storage.persist().catch(() => {});
  }

  return { ok: true, errorKey: null, contacts: next };
}

export function removeContact(id) {
  const existing = loadContacts();
  const next = existing.filter((c) => c.id !== id);
  const saved = saveContactsList(next);
  return { ok: saved, contacts: saved ? next : existing };
}
