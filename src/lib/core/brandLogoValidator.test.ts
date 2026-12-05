import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_BRAND_ICON_URL,
  BUILTIN_BRAND_LOGO_URL,
  inferFaviconMimeType,
  isValidBrandLogoUrl,
  resolveEffectiveFaviconUrl,
  resolveEffectiveLogoUrl,
  sanitizeBrandSvg,
} from './brandLogoValidator.ts';

const SAMPLE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

test('sanitizeBrandSvg allows clean vector SVG logos with gradients and strips XML noise', () => {
  const raw = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Brand icon -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 32">
  <defs>
    <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#8a2be2"/>
      <stop offset="100%" stop-color="#3977ff"/>
    </linearGradient>
  </defs>
  <rect width="32" height="32" rx="8" fill="url(#g1)"/>
  <path d="M8 16h16" stroke="#fff" stroke-width="3"/>
</svg>`;
  const res = sanitizeBrandSvg(raw);
  assert.equal(res.ok, true);
  assert.ok(res.sanitized?.startsWith('<svg'));
  assert.ok(res.sanitized?.endsWith('</svg>'));
});

test('sanitizeBrandSvg rejects script tags, event handlers, foreignObject, and external hrefs', () => {
  assert.equal(
    sanitizeBrandSvg('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').ok,
    false
  );
  assert.equal(
    sanitizeBrandSvg('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect/></svg>').ok,
    false
  );
  assert.equal(
    sanitizeBrandSvg(
      '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><body>xss</body></foreignObject></svg>'
    ).ok,
    false
  );
  assert.equal(
    sanitizeBrandSvg(
      '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.example/x.png"/></svg>'
    ).ok,
    false
  );
  assert.equal(
    sanitizeBrandSvg('<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg></svg>').ok,
    false
  );
});

test('isValidBrandLogoUrl accepts http/https, site-relative paths, blank, .ico, and verified data:image URLs', () => {
  assert.equal(isValidBrandLogoUrl(''), true);
  assert.equal(isValidBrandLogoUrl('/assets/linkearn-logo.png'), true);
  assert.equal(isValidBrandLogoUrl('/assets/linkearn-icon.png'), true);
  assert.equal(isValidBrandLogoUrl('/api/public/brand-asset/brand_123.svg'), true);
  assert.equal(isValidBrandLogoUrl('/api/public/brand-asset/brand_123.ico'), true);
  assert.equal(isValidBrandLogoUrl('https://cdn.example.com/logo.webp'), true);
  assert.equal(isValidBrandLogoUrl(`data:image/png;base64,${SAMPLE_PNG_BASE64}`), true);

  const sampleIcoB64 = Buffer.from([0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x10, 0x10]).toString('base64');
  assert.equal(isValidBrandLogoUrl(`data:image/x-icon;base64,${sampleIcoB64}`), true);
  assert.equal(isValidBrandLogoUrl('data:image/x-icon;base64,bm90LWljbw=='), false);

  const cleanSvgB64 = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>'
  ).toString('base64');
  assert.equal(isValidBrandLogoUrl(`data:image/svg+xml;base64,${cleanSvgB64}`), true);

  const xssSvgB64 = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
  ).toString('base64');
  assert.equal(isValidBrandLogoUrl(`data:image/svg+xml;base64,${xssSvgB64}`), false);
  assert.equal(isValidBrandLogoUrl('data:image/png;base64,not-a-valid-png'), false);
  assert.equal(isValidBrandLogoUrl('javascript:alert(1)'), false);
  assert.equal(isValidBrandLogoUrl('//evil.example/logo.png'), false);
});

test('inferFaviconMimeType and effective icon/logo resolution handle .ico, custom logos, and built-in fallbacks', () => {
  assert.equal(inferFaviconMimeType('/api/public/brand-asset/brand_1.svg'), 'image/svg+xml');
  assert.equal(inferFaviconMimeType('https://cdn.example.com/logo.webp?v=2'), 'image/webp');
  assert.equal(inferFaviconMimeType('/assets/favicon.ico'), 'image/x-icon');
  assert.equal(inferFaviconMimeType('/assets/logo.jpg'), 'image/jpeg');
  assert.equal(inferFaviconMimeType('/assets/logo.gif'), 'image/gif');
  assert.equal(inferFaviconMimeType('/assets/linkearn-logo.png'), 'image/png');
  assert.equal(inferFaviconMimeType('data:image/svg+xml;base64,AAAA'), 'image/svg+xml');
  assert.equal(inferFaviconMimeType('data:image/webp;base64,AAAA'), 'image/webp');
  assert.equal(inferFaviconMimeType('data:image/x-icon;base64,AAAA'), 'image/x-icon');

  assert.equal(resolveEffectiveLogoUrl(''), BUILTIN_BRAND_LOGO_URL);
  assert.equal(
    resolveEffectiveLogoUrl('https://i.ibb.co/1tWp9BL4/Screenshot-20261203-224940.webp'),
    BUILTIN_BRAND_LOGO_URL
  );
  assert.equal(
    resolveEffectiveFaviconUrl(
      'https://i.ibb.co/1tWp9BL4/Screenshot-20261203-224940.webp',
      'https://i.ibb.co/MDp4vkKj/Screenshot-20261203-232746.webp'
    ),
    BUILTIN_BRAND_ICON_URL
  );
  assert.equal(resolveEffectiveFaviconUrl(BUILTIN_BRAND_LOGO_URL, ''), BUILTIN_BRAND_ICON_URL);
  assert.equal(
    resolveEffectiveFaviconUrl('https://cdn.example.com/custom-logo.png', ''),
    'https://cdn.example.com/custom-logo.png'
  );
  assert.equal(
    resolveEffectiveFaviconUrl(
      'https://cdn.example.com/custom-logo.png',
      'https://cdn.example.com/custom-icon.ico'
    ),
    'https://cdn.example.com/custom-icon.ico'
  );
});

