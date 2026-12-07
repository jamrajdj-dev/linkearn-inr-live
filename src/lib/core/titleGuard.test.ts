import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateTitleWrite,
  isSuspiciousAdTitleMutation,
  sanitizeAuthorizedTitle,
} from './titleGuard.ts';

test('detects Social Bar notification/message bait titles and missing LinkEarn branding', () => {
  assert.equal(isSuspiciousAdTitleMutation('(1) New Message!', 'LinkEarn'), true);
  assert.equal(isSuspiciousAdTitleMutation('(2) New Message from Support', 'LinkEarn'), true);
  assert.equal(isSuspiciousAdTitleMutation('(1) Notification Alert', 'LinkEarn'), true);
  assert.equal(isSuspiciousAdTitleMutation('Link', 'LinkEarn'), true);
  assert.equal(
    isSuspiciousAdTitleMutation('LinkEarn — URL Shortener & Publisher Rewards Platform', 'LinkEarn'),
    false
  );
});

test('sanitizeAuthorizedTitle strips notification counters and enforces full LinkEarn branding', () => {
  assert.equal(
    sanitizeAuthorizedTitle('(1) New Message!', 'LinkEarn'),
    'LinkEarn — URL Shortener & Publisher Rewards Platform'
  );
  assert.equal(
    sanitizeAuthorizedTitle('Dashboard Overview', 'LinkEarn'),
    'LinkEarn — Dashboard Overview'
  );
  assert.equal(
    sanitizeAuthorizedTitle('LinkEarn — URL Shortener & Publisher Rewards Platform', 'LinkEarn'),
    'LinkEarn — URL Shortener & Publisher Rewards Platform'
  );
});

test('evaluateTitleWrite blocks unauthorized external script overrides while allowing authorized updates', () => {
  const authorizedTitle = 'LinkEarn — URL Shortener & Publisher Rewards Platform';

  const blockedMessage = evaluateTitleWrite({
    authorizedTitle,
    nextCandidate: '(1) New Message...',
    isAuthorizedWrite: false,
    siteName: 'LinkEarn',
  });
  assert.equal(blockedMessage.block, true);
  assert.equal(blockedMessage.reason, 'blocked_ad_bait_title_mutation');
  assert.equal(blockedMessage.restoredTitle, authorizedTitle);

  const blockedTruncate = evaluateTitleWrite({
    authorizedTitle,
    nextCandidate: 'LinkE',
    isAuthorizedWrite: false,
    siteName: 'LinkEarn',
  });
  assert.equal(blockedTruncate.block, true);
  assert.equal(blockedTruncate.restoredTitle, authorizedTitle);

  const allowedUpdate = evaluateTitleWrite({
    authorizedTitle,
    nextCandidate: 'LinkEarn — linkearn.qd.je Rewards Platform',
    isAuthorizedWrite: true,
    siteName: 'LinkEarn',
  });
  assert.equal(allowedUpdate.block, false);
  assert.equal(allowedUpdate.restoredTitle, 'LinkEarn — linkearn.qd.je Rewards Platform');
});
