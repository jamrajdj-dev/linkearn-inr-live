import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectPastedAdSnippet,
  parseAdEmbed,
  sanitizeAdMarkupHtml,
} from './adEmbedParser.ts';

test('parseAdEmbed detects script-only zone tags without visible markup', () => {
  const abscloud = parseAdEmbed(
    '<script data-cfasync="false" src="https://abscloud.org/1/972e32886ca3f8545dbaf2dd2684b8c7"></script>'
  );
  assert.equal(abscloud.scripts.length, 1);
  assert.equal(abscloud.scripts[0].src, 'https://abscloud.org/1/972e32886ca3f8545dbaf2dd2684b8c7');
  assert.equal(abscloud.scripts[0].dataAttrs['data-cfasync'], 'false');
  assert.equal(abscloud.hasVisibleMarkup, false);
  assert.equal(abscloud.containerIds.length, 0);

  const bauval14 = parseAdEmbed(
    '<script data-cfasync="false" src="https://bauval.org/14/9c6b1d397c7c12c1adeeeb6d11ac453a"></script>'
  );
  assert.equal(bauval14.scripts.length, 1);
  assert.equal(bauval14.scripts[0].src, 'https://bauval.org/14/9c6b1d397c7c12c1adeeeb6d11ac453a');
  assert.equal(bauval14.hasVisibleMarkup, false);
});

test('parseAdEmbed preserves container div + async/fetchpriority attributes for native banner embeds', () => {
  const raw = `<script async fetchpriority="high" data-cfasync="false" src="https://bauval.org/21/79eeb45f0d7aa9e99d83c9a9b74c5229"></script>
<div id="container-79eeb45f0d7aa9e99d83c9a9b74c5229"></div>`;
  const parsed = parseAdEmbed(raw);

  assert.equal(parsed.scripts.length, 1);
  assert.equal(parsed.scripts[0].src, 'https://bauval.org/21/79eeb45f0d7aa9e99d83c9a9b74c5229');
  assert.equal(parsed.scripts[0].async, true);
  assert.equal(parsed.scripts[0].fetchPriority, 'high');
  assert.equal(parsed.scripts[0].dataAttrs['data-cfasync'], 'false');
  assert.equal(parsed.hasVisibleMarkup, true);
  assert.deepEqual(parsed.containerIds, ['container-79eeb45f0d7aa9e99d83c9a9b74c5229']);
  assert.equal(parsed.markupHtml, '<div id="container-79eeb45f0d7aa9e99d83c9a9b74c5229"></div>');
});

test('parseAdEmbed and sanitizeAdMarkupHtml reject javascript: script src and strip inline handlers', () => {
  const malicious = parseAdEmbed(
    '<script src="javascript:alert(1)"></script><div id="ad-box" onclick="alert(2)"><a href="javascript:alert(3)">Click</a></div>'
  );
  assert.equal(malicious.scripts.length, 0);
  assert.equal(malicious.hasVisibleMarkup, true);
  assert.equal(/onclick=/i.test(malicious.markupHtml), false);
  assert.equal(/javascript:/i.test(malicious.markupHtml), false);
  assert.equal(sanitizeAdMarkupHtml('<object data="evil.swf"></object><div>Safe</div>'), '<div>Safe</div>');
});

test('detectPastedAdSnippet distinguishes bare direct ad URLs from HTML/script snippets', () => {
  const direct = detectPastedAdSnippet('https://araplhn.org/4/102930d4d01b94725e9fbc961c00d82e');
  assert.equal(direct?.kind, 'direct_url');
  assert.equal(direct?.adType, 'sponsor_card');
  assert.equal(direct?.targetUrl, 'https://araplhn.org/4/102930d4d01b94725e9fbc961c00d82e');
  assert.equal(direct?.sourceHost, 'araplhn.org');
  assert.match(direct?.suggestedTitle || '', /araplhn\.org/);

  const scriptAd = detectPastedAdSnippet(
    '<script data-cfasync="false" src="https://www.bauval.org/14/9c6b1d397c7c12c1adeeeb6d11ac453a"></script>'
  );
  assert.equal(scriptAd?.kind, 'html_embed');
  assert.equal(scriptAd?.adType, 'html_embed');
  assert.equal(scriptAd?.sourceHost, 'bauval.org');
  assert.match(scriptAd?.suggestedTitle || '', /bauval\.org/);

  const htmlBanner = detectPastedAdSnippet(
    '<a href="https://ads.example.net/click?zone=99" target="_blank"><img src="https://cdn.example.net/banner.png" alt="Ad" /></a>'
  );
  assert.equal(htmlBanner?.kind, 'html_embed');
  assert.equal(htmlBanner?.sourceHost, 'ads.example.net');
});

