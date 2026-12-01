import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAdSenseScriptToHtml,
  buildAdSenseScriptTag,
  DEFAULT_ADSENSE_PUBLISHER_ID,
} from './adsenseHtml.ts';

test('buildAdSenseScriptTag builds official crossorigin Google AdSense head tag', () => {
  const tag = buildAdSenseScriptTag(DEFAULT_ADSENSE_PUBLISHER_ID);
  assert.equal(
    tag,
    '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1456212294349191" crossorigin="anonymous"></script>'
  );
  assert.equal(buildAdSenseScriptTag('invalid-pub'), '');
});

test('applyAdSenseScriptToHtml injects, updates, and removes AdSense script dynamically', () => {
  const baseHtml = '<!doctype html><html><head><title>LinkEarn</title></head><body></body></html>';

  // 1. Injects when enabled with valid Publisher ID
  const withDefault = applyAdSenseScriptToHtml(baseHtml, {
    enabled: true,
    publisherId: DEFAULT_ADSENSE_PUBLISHER_ID,
  });
  assert.match(withDefault, /client=ca-pub-1456212294349191/);
  assert.match(withDefault, /crossorigin="anonymous"/);

  // 2. Replaces existing Publisher ID cleanly without duplicates when admin updates it
  const updated = applyAdSenseScriptToHtml(withDefault, {
    enabled: true,
    publisherId: 'ca-pub-9876543210987654',
  });
  assert.doesNotMatch(updated, /ca-pub-1456212294349191/);
  assert.match(updated, /client=ca-pub-9876543210987654/);
  assert.equal(updated.match(/adsbygoogle\.js/g)?.length, 1);

  // 3. Strips script cleanly when admin disables AdSense
  const disabled = applyAdSenseScriptToHtml(updated, {
    enabled: false,
    publisherId: 'ca-pub-9876543210987654',
  });
  assert.doesNotMatch(disabled, /adsbygoogle\.js/);
});
