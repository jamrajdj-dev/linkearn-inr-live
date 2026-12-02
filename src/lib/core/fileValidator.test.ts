import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanOriginalFilename,
  formatBytes,
  formatContentDispositionAttachment,
  sanitizeFilename,
  validateUploadedFile,
} from './fileValidator';

test('validateUploadedFile accepts valid PNG magic bytes and extension', () => {
  const pngBytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const res = validateUploadedFile({
    originalName: 'my screenshot (1).png',
    sizeBytes: pngBytes.length,
    buffer: pngBytes,
  });
  assert.equal(res.valid, true);
  assert.equal(res.scanStatus, 'clean');
  assert.equal(res.extension, 'png');
  assert.equal(res.category, 'images');
  assert.equal(res.sanitizedName, 'my_screenshot_1_.png');
});

test('validateUploadedFile accepts clean UTF-8 txt file and checks quota', () => {
  const txtBytes = new TextEncoder().encode('Hello LinkEarn publisher documentation.');
  const ok = validateUploadedFile({
    originalName: 'notes.txt',
    sizeBytes: txtBytes.length,
    buffer: txtBytes,
    usedQuotaBytes: 100,
    maxUserQuotaBytes: 500,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.category, 'documents');

  const overQuota = validateUploadedFile({
    originalName: 'notes.txt',
    sizeBytes: 450,
    buffer: txtBytes,
    usedQuotaBytes: 100,
    maxUserQuotaBytes: 500,
  });
  assert.equal(overQuota.valid, false);
  assert.match(overQuota.reason || '', /quota exceeded/i);
});

test('validateUploadedFile blocks dangerous executables and scripts', () => {
  for (const dangerousName of ['payload.exe', 'dropper.bat', 'install.sh', 'xss.html', 'vector.svg', 'shell.php']) {
    const res = validateUploadedFile({
      originalName: dangerousName,
      sizeBytes: 32,
      buffer: new TextEncoder().encode('harmless text content'),
    });
    assert.equal(res.valid, false, `${dangerousName} must be rejected`);
    assert.equal(res.scanStatus, 'quarantined');
  }
});

test('validateUploadedFile quarantines disguised PE/MZ binary renamed to .png', () => {
  const fakePngWithMzHeader = Uint8Array.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]);
  const res = validateUploadedFile({
    originalName: 'avatar.png',
    sizeBytes: fakePngWithMzHeader.length,
    buffer: fakePngWithMzHeader,
  });
  assert.equal(res.valid, false);
  assert.equal(res.scanStatus, 'quarantined');
  assert.match(res.reason || '', /PE\/MZ executable/i);
});

test('validateUploadedFile quarantines mismatched PDF header', () => {
  const notAPdf = new TextEncoder().encode('<html>not really pdf</html>');
  const res = validateUploadedFile({
    originalName: 'invoice.pdf',
    sizeBytes: notAPdf.length,
    buffer: notAPdf,
  });
  assert.equal(res.valid, false);
  assert.equal(res.scanStatus, 'quarantined');
  assert.match(res.reason || '', /does not match claimed \.pdf/i);
});

test('validateUploadedFile quarantines EICAR antivirus test string', () => {
  const eicar = new TextEncoder().encode(
    'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'
  );
  const res = validateUploadedFile({
    originalName: 'readme.txt',
    sizeBytes: eicar.length,
    buffer: eicar,
  });
  assert.equal(res.valid, false);
  assert.equal(res.scanStatus, 'quarantined');
  assert.match(res.reason || '', /EICAR/i);
});

test('sanitizeFilename strips traversal and control chars and formatBytes formats accurately', () => {
  assert.equal(sanitizeFilename('../../etc/passwd'), 'passwd');
  assert.equal(sanitizeFilename('  report\u0000 2026?.pdf '), '_report_2026_.pdf_');
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(1536), '1.5 KB');
});

test('cleanOriginalFilename and formatContentDispositionAttachment preserve original name safely without header injection', () => {
  assert.equal(
    cleanOriginalFilename('../folder/Quarterly Revenue Guide 2026.pdf', 'fallback.pdf'),
    'Quarterly Revenue Guide 2026.pdf'
  );
  assert.equal(
    cleanOriginalFilename('evil\r\nSet-Cookie: a=1\u0000.pdf', 'fallback.pdf'),
    'evilSet-Cookie_ a=1.pdf'
  );

  const header = formatContentDispositionAttachment(
    'Quarterly Revenue Guide (2026).pdf',
    'Quarterly_Revenue_Guide_2026_.pdf'
  );
  assert.equal(
    header,
    "attachment; filename=\"Quarterly Revenue Guide (2026).pdf\"; filename*=UTF-8''Quarterly%20Revenue%20Guide%20%282026%29.pdf"
  );
});
