export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function buildCsv(headers: string[], rows: Array<Array<unknown>>): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return [headerLine, ...dataLines].join('\n');
}

const ALLOWED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.pdf', '.txt']);
const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'application/pdf',
  'text/plain',
]);

export function validateSupportAttachment(file: {
  name: string;
  size: number;
  type: string;
}): { valid: boolean; safeName?: string; reason?: string } {
  const cleanName = file.name.trim();
  if (!cleanName || cleanName.length > 160) {
    return { valid: false, reason: 'Invalid attachment filename length.' };
  }
  if (cleanName.includes('..') || cleanName.includes('/') || cleanName.includes('\\')) {
    return { valid: false, reason: 'Invalid characters in filename.' };
  }
  const lower = cleanName.toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx <= 0) {
    return { valid: false, reason: 'File must have a valid extension (.png, .jpg, .pdf, .txt).' };
  }
  const ext = lower.slice(dotIdx);
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return { valid: false, reason: 'Unsupported file type. Allowed: PNG, JPG, PDF, TXT.' };
  }
  if (file.type && !ALLOWED_MIME_TYPES.has(file.type)) {
    return { valid: false, reason: 'Attachment MIME type does not match allowed file formats.' };
  }
  if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
    return { valid: false, reason: 'Attachment size must be under 5 MB.' };
  }
  return { valid: true, safeName: cleanName.replace(/[^a-zA-Z0-9._\- ]/g, '_') };
}

export function getTimestampMillis(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof value === 'object') {
    const obj = value as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') return obj.toMillis();
    if (typeof obj.seconds === 'number') return obj.seconds * 1000;
  }
  return 0;
}

export function sortByCreatedAtDesc<T extends { createdAt?: unknown }>(items: T[]): T[] {
  return [...items].sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
}
