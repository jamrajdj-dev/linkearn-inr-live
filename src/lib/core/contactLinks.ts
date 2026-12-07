export function normalizePhoneDigits(raw?: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const noPrefix = trimmed.replace(/^\+/, '').replace(/[\s().-]/g, '');
  if (!/^\d+$/.test(noPrefix)) return '';

  if (/^0[6-9]\d{9}$/.test(noPrefix)) {
    return `91${noPrefix.slice(1)}`;
  }
  if (/^[6-9]\d{9}$/.test(noPrefix)) {
    return `91${noPrefix}`;
  }
  if (/^[1-9]\d{7,14}$/.test(noPrefix)) {
    return noPrefix;
  }
  return '';
}

export function formatPhoneE164(raw?: string): string {
  const digits = normalizePhoneDigits(raw);
  return digits ? `+${digits}` : '';
}

export function buildMailtoHref(email?: string, subject?: string): string {
  const cleanEmail = String(email || '').trim();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
    return '';
  }
  const cleanSubject = String(subject || '').trim();
  if (!cleanSubject) {
    return `mailto:${cleanEmail}`;
  }
  return `mailto:${cleanEmail}?subject=${encodeURIComponent(cleanSubject)}`;
}

export function buildTelHref(mobileNumber?: string): string {
  const e164 = formatPhoneE164(mobileNumber);
  return e164 ? `tel:${e164}` : '';
}

export function buildWhatsAppHref(mobileNumber?: string, message?: string): string {
  const digits = normalizePhoneDigits(mobileNumber);
  if (!digits) return '';
  const cleanMsg = String(message || '').trim();
  if (!cleanMsg) {
    return `https://wa.me/${digits}`;
  }
  return `https://wa.me/${digits}?text=${encodeURIComponent(cleanMsg)}`;
}

export function formatSignupDate(iso?: string): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  return new Date(ms).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
