import type { UploadedFileRecord } from '../../types/linkearn.ts';

export const ALLOWED_FILE_CATEGORIES: Record<
  Exclude<UploadedFileRecord['category'], 'other'>,
  readonly string[]
> = {
  archives: ['zip', 'rar', '7z', 'tar', 'gz'],
  android: ['apk', 'xapk', 'apks'],
  documents: ['pdf', 'doc', 'docx', 'txt', 'xls', 'xlsx', 'ppt', 'pptx'],
  images: ['jpg', 'jpeg', 'png', 'webp', 'gif'],
  audio: ['mp3', 'wav', 'ogg', 'm4a'],
  video: ['mp4', 'webm', 'mov', 'mkv'],
};

export const DEFAULT_ALLOWED_EXTENSIONS = new Set<string>(
  Object.values(ALLOWED_FILE_CATEGORIES).flat()
);

export const BLOCKED_DANGEROUS_EXTENSIONS = new Set<string>([
  'exe',
  'msi',
  'bat',
  'cmd',
  'sh',
  'bash',
  'ps1',
  'vbs',
  'vbe',
  'js',
  'mjs',
  'cjs',
  'php',
  'phtml',
  'jsp',
  'asp',
  'aspx',
  'html',
  'htm',
  'svg',
  'dll',
  'so',
  'dylib',
  'scr',
  'com',
  'pif',
  'jar',
]);

// Standard EICAR antivirus test string (harmless industry test signature)
const EICAR_SIGNATURE = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

export interface FileValidationResult {
  valid: boolean;
  scanStatus: 'clean' | 'quarantined';
  reason?: string;
  scanDetails: string;
  sanitizedName: string;
  extension: string;
  category: UploadedFileRecord['category'];
}

export function sanitizeFilename(rawName: string): string {
  const base = rawName.split(/[/\\]/).pop() || 'file';
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[^a-zA-Z0-9._\-\s]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(0, 140);
  return cleaned || 'uploaded_file';
}

export function cleanOriginalFilename(rawName: string, fallback = 'download'): string {
  const base = String(rawName || '').split(/[/\\]/).pop() || '';
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>:"|?*]/g, '_')
    .trim()
    .slice(0, 160);
  return cleaned || fallback;
}

export function formatContentDispositionAttachment(
  originalName: string | undefined,
  fallbackSanitizedName = 'download'
): string {
  const safeOriginal = cleanOriginalFilename(
    originalName || fallbackSanitizedName,
    cleanOriginalFilename(fallbackSanitizedName, 'download')
  );
  const asciiFallback =
    safeOriginal
      .replace(/[^\x20-\x7e]/g, '_')
      .replace(/["\\;]/g, '_')
      .trim() || sanitizeFilename(fallbackSanitizedName);
  const encodedUtf8 = encodeURIComponent(safeOriginal).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`;
}

export function getExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx <= 0 || idx === filename.length - 1) return '';
  return filename.slice(idx + 1).toLowerCase().trim();
}

export function getCategoryForExtension(ext: string): UploadedFileRecord['category'] {
  for (const [cat, exts] of Object.entries(ALLOWED_FILE_CATEGORIES)) {
    if (exts.includes(ext)) {
      return cat as UploadedFileRecord['category'];
    }
  }
  return 'other';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 100 || idx === 0 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`;
}

export function hasExecutableMagicBytes(buf: Uint8Array): string | null {
  if (buf.length >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) {
    return 'Windows PE/MZ executable signature detected';
  }
  if (buf.length >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) {
    return 'Linux ELF binary executable signature detected';
  }
  if (buf.length >= 4 && buf[0] === 0xca && buf[1] === 0xfe && buf[2] === 0xba && buf[3] === 0xbe) {
    return 'Mach-O / Java class executable signature detected';
  }
  if (buf.length >= 2 && buf[0] === 0x23 && buf[1] === 0x21) {
    return 'Executable shell script shebang (#!) detected';
  }
  return null;
}

export function verifyMagicSignature(ext: string, buf: Uint8Array): boolean {
  if (buf.length === 0) return false;
  if (ext === 'pdf') {
    return buf.length >= 4 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46;
  }
  if (ext === 'png') {
    return buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (ext === 'jpg' || ext === 'jpeg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === 'gif') {
    return buf.length >= 3 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46;
  }
  if (ext === 'ico') {
    return buf.length >= 4 && buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00;
  }
  if (['zip', 'apk', 'xapk', 'apks', 'docx', 'xlsx', 'pptx'].includes(ext)) {
    return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05);
  }
  if (ext === 'rar') {
    return buf.length >= 4 && buf[0] === 0x52 && buf[1] === 0x61 && buf[2] === 0x72 && buf[3] === 0x21;
  }
  if (ext === '7z') {
    return buf.length >= 6 && buf[0] === 0x37 && buf[1] === 0x7a && buf[2] === 0xbc && buf[3] === 0xaf;
  }
  if (ext === 'gz') {
    return buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
  }
  if (ext === 'ogg') {
    return buf.length >= 4 && buf[0] === 0x4f && buf[1] === 0x67 && buf[2] === 0x67 && buf[3] === 0x53;
  }
  if (ext === 'wav' || ext === 'webp') {
    return buf.length >= 4 && buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46;
  }
  if (ext === 'txt') {
    for (let i = 0; i < Math.min(buf.length, 512); i++) {
      if (buf[i] === 0x00) return false;
    }
    return true;
  }
  return true;
}

export function validateUploadedFile(params: {
  originalName: string;
  sizeBytes: number;
  buffer: Uint8Array;
  maxFileSizeBytes?: number;
  extraAllowedExtensions?: string[];
  usedQuotaBytes?: number;
  maxUserQuotaBytes?: number;
}): FileValidationResult {
  const sanitizedName = sanitizeFilename(params.originalName);
  const ext = getExtension(sanitizedName);
  const maxBytes = params.maxFileSizeBytes ?? 50 * 1024 * 1024;
  const category = getCategoryForExtension(ext);

  if (!ext) {
    return {
      valid: false,
      scanStatus: 'quarantined',
      reason: 'File must have a valid file extension.',
      scanDetails: 'Rejected: missing extension',
      sanitizedName,
      extension: ext,
      category,
    };
  }

  if (BLOCKED_DANGEROUS_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      scanStatus: 'quarantined',
      reason: `Executable or script file type (.${ext}) is prohibited for user safety.`,
      scanDetails: `Blocked dangerous extension .${ext}`,
      sanitizedName,
      extension: ext,
      category,
    };
  }

  const allowed = new Set<string>(DEFAULT_ALLOWED_EXTENSIONS);
  for (const extra of params.extraAllowedExtensions ?? []) {
    const clean = extra.toLowerCase().replace(/^\./, '').trim();
    if (clean && !BLOCKED_DANGEROUS_EXTENSIONS.has(clean)) {
      allowed.add(clean);
    }
  }

  if (!allowed.has(ext)) {
    return {
      valid: false,
      scanStatus: 'quarantined',
      reason: `Unsupported file format (.${ext}). Allowed: ZIP, RAR, 7Z, APK, PDF, DOCX, images, audio, and video.`,
      scanDetails: `Unsupported extension .${ext}`,
      sanitizedName,
      extension: ext,
      category,
    };
  }

  if (params.sizeBytes <= 0) {
    return {
      valid: false,
      scanStatus: 'quarantined',
      reason: 'Empty files cannot be uploaded.',
      scanDetails: 'Rejected: zero byte payload',
      sanitizedName,
      extension: ext,
      category,
    };
  }

  if (params.sizeBytes > maxBytes) {
    return {
      valid: false,
      scanStatus: 'quarantined',
      reason: `File exceeds the ${formatBytes(maxBytes)} upload size limit.`,
      scanDetails: `Size limit exceeded (${formatBytes(params.sizeBytes)})`,
      sanitizedName,
      extension: ext,
      category,
    };
  }

  if (
    typeof params.usedQuotaBytes === 'number' &&
    typeof params.maxUserQuotaBytes === 'number' &&
    params.usedQuotaBytes + params.sizeBytes > params.maxUserQuotaBytes
  ) {
    return {
      valid: false,
      scanStatus: 'quarantined',
      reason: `Storage quota exceeded (${formatBytes(params.maxUserQuotaBytes)} max per publisher).`,
      scanDetails: 'User storage quota exceeded',
      sanitizedName,
      extension: ext,
      category,
    };
  }

  const headSlice = params.buffer.slice(0, Math.min(params.buffer.length, 4096));
  const headText = new TextDecoder('utf-8', { fatal: false }).decode(headSlice);

  if (headText.includes(EICAR_SIGNATURE)) {
    return {
      valid: false,
      scanStatus: 'quarantined',
      reason: 'Malware test signature (EICAR) detected. File quarantined.',
      scanDetails: 'Quarantined: EICAR-Standard-Antivirus-Test-File match',
      sanitizedName,
      extension: ext,
      category,
    };
  }

  const execMatch = hasExecutableMagicBytes(headSlice);
  if (execMatch) {
    return {
      valid: false,
      scanStatus: 'quarantined',
      reason: `${execMatch}. Disguised binaries are blocked.`,
      scanDetails: `Quarantined: ${execMatch}`,
      sanitizedName,
      extension: ext,
      category,
    };
  }

  if (!verifyMagicSignature(ext, headSlice)) {
    return {
      valid: false,
      scanStatus: 'quarantined',
      reason: `File header does not match claimed .${ext} format.`,
      scanDetails: `Quarantined: magic-byte mismatch for .${ext}`,
      sanitizedName,
      extension: ext,
      category,
    };
  }

  return {
    valid: true,
    scanStatus: 'clean',
    scanDetails: 'Passed extension, magic-byte, and malware signature checks',
    sanitizedName,
    extension: ext,
    category,
  };
}
