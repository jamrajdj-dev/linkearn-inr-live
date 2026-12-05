import test from 'node:test';
import assert from 'node:assert/strict';
import { applyBrandHeadToHtml } from './brandSeoHtml.ts';

test('applyBrandHeadToHtml injects canonical, favicon links, sizes=48x48, apple-touch-icon, OG image, and safe JSON-LD', () => {
  const baseHtml = `<!doctype html>
<html>
  <head>
    <title>Old</title>
    <meta name="description" content="Old desc" />
    <link rel="icon" type="image/png" href="/assets/linkearn-icon.png" />
  </head>
  <body></body>
</html>`;

  const updated = applyBrandHeadToHtml(
    baseHtml,
    {
      siteName: 'VoltLinks',
      seoTitle: 'VoltLinks — Creator Payouts',
      seoDescription: 'Monetize short links cleanly.',
      logoUrl: '/api/public/brand-asset/brand_1.webp',
      faviconUrl: '/api/public/brand-asset/brand_2.svg',
    },
    'https://voltlinks.example'
  );

  assert.match(updated, /<title>VoltLinks — Creator Payouts<\/title>/);
  assert.match(updated, /<link rel="canonical" href="https:\/\/voltlinks\.example\/" \/>/);
  assert.match(updated, /property="og:url" content="https:\/\/voltlinks\.example\/"/);
  assert.match(updated, /<link rel="icon" type="image\/svg\+xml" href="\/api\/public\/brand-asset\/brand_2\.svg" \/>/);
  assert.match(updated, /<link rel="icon" type="image\/svg\+xml" sizes="48x48" href="\/api\/public\/brand-asset\/brand_2\.svg" \/>/);
  assert.match(updated, /<link rel="shortcut icon" type="image\/svg\+xml" href="\/api\/public\/brand-asset\/brand_2\.svg" \/>/);
  assert.match(updated, /<link rel="apple-touch-icon" href="\/api\/public\/brand-asset\/brand_2\.svg" \/>/);
  assert.match(updated, /property="og:image" content="https:\/\/voltlinks\.example\/api\/public\/brand-asset\/brand_1\.webp"/);
  assert.match(updated, /"@type":"Organization"/);
  assert.match(updated, /"url":"https:\/\/voltlinks\.example\/api\/public\/brand-asset\/brand_2\.svg"/);
});

test('applyBrandHeadToHtml uses linkearn.qd.je canonical domain when origin is localhost or omitted', () => {
  const baseHtml = '<html><head><title>x</title></head><body></body></html>';
  const updated = applyBrandHeadToHtml(
    baseHtml,
    {
      siteName: 'LinkEarn',
      siteDomain: 'linkearn.qd.je',
    },
    'http://localhost:3000'
  );
  assert.match(updated, /<link rel="canonical" href="https:\/\/linkearn\.qd\.je\/" \/>/);
  assert.match(updated, /property="og:url" content="https:\/\/linkearn\.qd\.je\/"/);
  assert.match(updated, /"url":"https:\/\/linkearn\.qd\.je"/);
});

test('applyBrandHeadToHtml escapes HTML script-breakouts inside siteName/seoTitle', () => {
  const baseHtml = '<html><head><title>x</title></head><body></body></html>';
  const updated = applyBrandHeadToHtml(baseHtml, {
    siteName: 'Brand</script><script>alert(1)</script>',
  });
  assert.equal(updated.includes('</script><script>alert(1)'), false);
  assert.match(updated, /\\u003c\/script>/);
});
