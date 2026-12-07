import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { VaultStore } from './vaultStore.ts';
import { RedirectEngine } from './redirectEngine.ts';
import { isShortLinkAdRoute } from '../lib/core/adRouteGuard.ts';
import { evaluateTitleWrite } from '../lib/core/titleGuard.ts';

function withTempVault(fn: (ctx: { dir: string; store: VaultStore }) => Promise<void> | void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'linkearn-guarantee-'));
  const store = new VaultStore(dir);
  return Promise.resolve(fn({ dir, store })).finally(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });
}

test('File upload & short link completion credit ₹0.20 (20 paise) reliably and prevent duplicate replay', async () => {
  await withTempVault(({ dir, store }) => {
    const gmailUser = store.syncFirebaseUser({
      firebaseUid: 'fb_uid_creator_1',
      email: 'Creator.Account@googlemail.com',
      fullName: 'Creator Account',
      emailVerified: true,
      ip: '10.0.0.10',
      userAgent: 'TestBrowser/1.0',
    });
    assert.equal(gmailUser.ok, true);
    assert.ok(gmailUser.user);
    const owner = gmailUser.user!;
    assert.equal(owner.email, 'creator.account@gmail.com');

    // Upload file record + linked short code
    store.saveUploadedFileRecord({
      fileId: 'fil_test_001',
      shortCode: 'file20p',
      ownerId: 'fb_uid_creator_1', // Test resolving via Firebase UID alias
      ownerEmail: 'creator.account@gmail.com',
      originalName: 'demo-pack.zip',
      sanitizedName: 'demo-pack.zip',
      extension: 'zip',
      category: 'archives',
      mimeType: 'application/zip',
      sizeBytes: 2048,
      sha256: 'a'.repeat(64),
      storageProvider: 'local_private',
      storageKey: 'demo-pack.zip',
      scanStatus: 'clean',
      scanDetails: 'Verified clean',
      status: 'active',
      hasPassword: false,
      downloadCount: 0,
      eligibleDownloads: 0,
      blockedDownloads: 0,
      shareCount: 0,
      earningsPaise: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    store.saveApiShortLink({
      shortCode: 'file20p',
      ownerId: owner.id,
      ownerEmail: owner.email,
      destinationUrl: '/download/file20p',
      title: 'demo-pack.zip',
      targetType: 'file',
      fileId: 'fil_test_001',
      fileName: 'demo-pack.zip',
      fileSizeBytes: 2048,
      status: 'active',
      source: 'file_upload',
      totalClicks: 0,
      eligibleClicks: 0,
      invalidClicks: 0,
      shareCount: 0,
      downloadCount: 0,
      earningsPaise: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    // Simulate full 8-step funnel completion
    const engine = new RedirectEngine();
    const stepConfigs = store.getRedirectStepConfigs();
    const { session } = engine.startFlow({
      shortCode: 'file20p',
      targetType: 'file',
      ownerId: owner.id,
      destinationUrl: '/download/file20p',
      fileId: 'fil_test_001',
      title: 'demo-pack.zip',
      stepConfigs,
      ip: '203.0.113.55',
      userAgent: 'Mozilla/5.0 Visitor/1.0',
      blockProxyTraffic: true,
      proxyDetected: { isProxy: false },
      dailyCapExceeded: false,
      cooldownExceeded: false,
      cooldownMinutes: 15,
    });
    for (let step = 1; step <= 8; step += 1) {
      session.stepStartedAt = Date.now() - 20_000;
      const adv = engine.advanceFlowStep({ session, currentStep: step, stepConfigs });
      assert.equal(adv.ok, true);
    }
    const finalGate = engine.verifyFinalAccess({ session, shortCode: 'file20p' });
    assert.equal(finalGate.ok, true);

    // First visitor clicks final Download -> ₹0.20 (20 paise) credited
    const firstDownload = store.recordFileDownloadCredit({
      shortCode: 'file20p',
      fileId: 'fil_test_001',
      ownerId: owner.id,
      status: 'valid',
      reason: 'Verified download unlocked after steps',
      device: 'Desktop',
      browser: 'Chrome',
      country: 'IN',
      ip: '203.0.113.55',
      enforceCooldown: true,
    });
    assert.equal(firstDownload.recordedStatus, 'valid');
    assert.equal(firstDownload.earnedPaise, 20);

    // Same visitor clicks / refreshes again in cooldown window -> duplicate blocked (0 paise)
    const duplicateDownload = store.recordFileDownloadCredit({
      shortCode: 'file20p',
      fileId: 'fil_test_001',
      ownerId: owner.id,
      status: 'valid',
      reason: 'Repeat click',
      device: 'Desktop',
      browser: 'Chrome',
      country: 'IN',
      ip: '203.0.113.55',
      enforceCooldown: true,
    });
    assert.equal(duplicateDownload.recordedStatus, 'duplicate');
    assert.equal(duplicateDownload.earnedPaise, 0);

    // Second unique visitor downloads -> adds another ₹0.20 => ₹0.40 (40 paise)
    const secondVisitor = store.recordFileDownloadCredit({
      shortCode: 'file20p',
      fileId: 'fil_test_001',
      ownerId: owner.id,
      status: 'valid',
      reason: 'Second unique download',
      device: 'Mobile',
      browser: 'Chrome',
      country: 'IN',
      ip: '198.51.100.88',
      enforceCooldown: true,
    });
    assert.equal(secondVisitor.recordedStatus, 'valid');
    assert.equal(secondVisitor.earnedPaise, 20);

    // Verify immediate dashboard stats & wallet queries (even when queried by Firebase UID alias)
    const walletByCanonical = store.getUserWallet(owner.id);
    const walletByFirebaseUid = store.getUserWallet('fb_uid_creator_1');
    assert.equal(walletByCanonical.availableBalancePaise, 40);
    assert.equal(walletByFirebaseUid.availableBalancePaise, 40);

    const stats = store.getUserDashboardStats('fb_uid_creator_1');
    assert.equal(stats.totalDownloads, 3);
    assert.equal(stats.totalClicks, 3);

    const txs = store.listWalletTransactions('fb_uid_creator_1');
    assert.equal(txs.length, 2);
    assert.equal(txs[0].amountPaise, 20);
    assert.equal(txs[0].userEmail, 'creator.account@gmail.com');

    // Simulate logout + full Render redeploy / process restart (fresh VaultStore reading disk)
    const reloadedStore = new VaultStore(dir);
    const reSynced = reloadedStore.syncFirebaseUser({
      firebaseUid: 'fb_uid_creator_1_new_device',
      email: 'creator.account@gmail.com',
      fullName: 'Creator Account',
      emailVerified: true,
      ip: '10.0.0.11',
      userAgent: 'NewDevice/2.0',
    });
    assert.equal(reSynced.ok, true);
    assert.equal(reSynced.user?.id, owner.id);
    assert.equal(reSynced.user?.wallet?.availableBalancePaise, 40);
    assert.equal(reloadedStore.listUploadedFiles(owner.id).length, 1);
    assert.equal(reloadedStore.listUploadedFiles(owner.id)[0].earningsPaise, 40);
  });
});

test('Multi-slot ad manager supports 5+ slots with On/Off toggles, ad-free homepage, and TitleGuard protection', async () => {
  await withTempVault(({ dir, store }) => {
    // Server boot seeds 4 default partner slots; admin can add Slot 5, Slot 6, etc.
    store.seedDefaultPartnerAdsIfUnset();
    assert.equal(store.listRedirectAds(false).length, 4);

    const s5 = store.upsertRedirectAd(
      {
        title: 'Slot 5 Banner Promo',
        adType: 'banner',
        websiteSource: 'linkearn.qd.je',
        slotOrder: 5,
        placements: ['redirect_steps', 'final_page'],
        headline: 'Slot 5 Featured Partner',
        bodyText: 'Custom 5th slot active on short links only',
        ctaText: 'Open Link',
        targetUrl: 'https://example.com/slot5',
        active: true,
        assignedSteps: [1, 2, 3, 4, 5, 6, 7, 8],
        showOnFinalPage: true,
      },
      'adm_1',
      'admin@linkearn.qd.je'
    );
    assert.equal(s5.ok, true);

    const s6 = store.upsertRedirectAd(
      {
        title: 'Slot 6 Custom Script',
        adType: 'html_embed',
        websiteSource: 'linkearn.qd.je',
        slotOrder: 6,
        placements: ['redirect_steps', 'final_page'],
        customHtml: '<script data-cfasync="false" src="https://ads.example.com/tag6.js"></script>',
        active: false,
        assignedSteps: [1, 2, 3, 4, 5, 6, 7, 8],
        showOnFinalPage: true,
      },
      'adm_1',
      'admin@linkearn.qd.je'
    );
    assert.equal(s6.ok, true);

    // 5 active slots visible, Slot 6 paused
    assert.equal(store.listPublicAdsForPlacement('redirect_steps').length, 5);
    assert.equal(store.getAdsForFinalPage(store.getFinalDownloadConfig()).length, 5);

    // Toggle Slot 6 ON -> all 6 slots active
    const toggledOn = store.upsertRedirectAd(
      {
        adId: s6.ad!.adId,
        title: s6.ad!.title,
        adType: 'html_embed',
        websiteSource: 'linkearn.qd.je',
        slotOrder: 6,
        placements: ['redirect_steps', 'final_page'],
        customHtml: s6.ad!.customHtml,
        active: true,
        assignedSteps: [1, 2, 3, 4, 5, 6, 7, 8],
        showOnFinalPage: true,
      },
      'adm_1',
      'admin@linkearn.qd.je'
    );
    assert.equal(toggledOn.ok, true);
    assert.equal(store.listPublicAdsForPlacement('redirect_steps').length, 6);

    // Persists across VaultStore restart
    const restarted = new VaultStore(dir);
    const activeAfterRestart = restarted.listPublicAdsForPlacement('redirect_steps');
    assert.equal(activeAfterRestart.length, 6);
    assert.equal(activeAfterRestart[4].websiteSource, 'linkearn.qd.je');

    // Homepage / Dashboard routes remain strictly ad-free; only short links / downloads allow ads
    assert.equal(isShortLinkAdRoute('/'), false);
    assert.equal(isShortLinkAdRoute('/dashboard'), false);
    assert.equal(isShortLinkAdRoute('/dashboard/upload'), false);
    assert.equal(isShortLinkAdRoute('/go/file20p'), true);
    assert.equal(isShortLinkAdRoute('/redirect/step/1'), true);
    assert.equal(isShortLinkAdRoute('/download/file20p'), true);

    // TitleGuard blocks Social Bar title hijacking like "(1) New Message..."
    const hijackCheck = evaluateTitleWrite({
      authorizedTitle: 'LinkEarn — Step 1 Verification',
      nextCandidate: '(1) New Message! Click to claim reward',
      isAuthorizedWrite: false,
      siteName: 'LinkEarn',
    });
    assert.equal(hijackCheck.block, true);
    assert.equal(hijackCheck.restoredTitle, 'LinkEarn — Step 1 Verification');
  });
});
