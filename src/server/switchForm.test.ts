import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { VaultStore, normalizeAccountEmail } from './vaultStore.ts';

function makeTempVaultDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'linkearn-switch-test-'));
}

test('normalizeAccountEmail unifies casing and googlemail.com alias to gmail.com', () => {
  assert.equal(normalizeAccountEmail('  Creator.Test@GoogleMail.COM '), 'creator.test@gmail.com');
  assert.equal(normalizeAccountEmail('User@Gmail.Com'), 'user@gmail.com');
});

test('Short-link ads assign Slot 1..N order, support reorder up/down, and never serve homepage placement', () => {
  const dir = makeTempVaultDir();
  try {
    const store = new VaultStore(dir);
    store.seedDefaultPartnerAdsIfUnset();

    const initialAds = store.listRedirectAds();
    assert.equal(initialAds.length, 4);
    assert.deepEqual(
      initialAds.map((a) => a.slotOrder),
      [1, 2, 3, 4]
    );

    const thirdId = initialAds[2].adId;
    const reordered = store.reorderRedirectAd(thirdId, 'up', 'adm_1', 'admin@linkearn.qd.je');
    assert.equal(reordered.ok, true);
    assert.equal(reordered.ads[1].adId, thirdId);
    assert.deepEqual(
      reordered.ads.map((a) => a.slotOrder),
      [1, 2, 3, 4]
    );

    const homepageAds = store.listPublicAdsForPlacement('homepage' as never);
    assert.equal(homepageAds.length, 0);

    const stepAds = store.listPublicAdsForPlacement('redirect_steps');
    assert.equal(stepAds.length, 4);
    assert.equal(stepAds[0].slotOrder, 1);

    const inserted = store.upsertRedirectAd(
      {
        title: 'Slot 2 Override Sponsor',
        adType: 'sponsor_card',
        slotOrder: 2,
        headline: 'Verified Partner',
        targetUrl: 'https://partner.example.com/offer',
        placements: ['redirect_steps', 'final_page'],
        active: true,
      },
      'adm_1',
      'admin@linkearn.qd.je'
    );
    assert.equal(inserted.ok, true);
    assert.equal(inserted.ad?.slotOrder, 2);

    const afterInsert = store.listRedirectAds();
    assert.equal(afterInsert.length, 5);
    assert.equal(afterInsert[1].adId, inserted.ad?.adId);
    assert.deepEqual(
      afterInsert.map((a) => a.slotOrder),
      [1, 2, 3, 4, 5]
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('User wallet balance, short links, and uploads persist cleanly by Gmail across OAuth/Firebase switches and server restarts', () => {
  const dir = makeTempVaultDir();
  try {
    const store1 = new VaultStore(dir);
    // 1. User logs in initially with Firebase popup UID
    const login1 = store1.syncFirebaseUser({
      firebaseUid: 'fb_uid_101',
      email: 'Creator.One@gmail.com',
      fullName: 'Creator One',
      emailVerified: true,
      ip: '127.0.0.1',
      userAgent: 'TestAgent/1.0',
    });
    assert.equal(login1.ok, true);
    const canonicalUid = login1.user!.id;

    // 2. Credit balance & save a short link + uploaded file
    store1.creditUserWallet({
      userId: canonicalUid,
      amountPaise: 12550,
      type: 'link_earning',
      reference: 'abc123',
      note: 'Verified click reward',
    });
    store1.saveApiShortLink({
      shortCode: 'abc123',
      ownerId: canonicalUid,
      destinationUrl: 'https://example.org/resource',
      title: 'Resource Guide',
      status: 'active',
      source: 'dashboard',
      createdAt: new Date().toISOString(),
    });

    // 3. Simulate server restart / Render redeploy with new VaultStore instance on same disk
    const store2 = new VaultStore(dir);
    // Same person now logs in via Custom Google OAuth (`google_sub`) + googlemail.com alias
    const login2 = store2.syncFirebaseUser({
      firebaseUid: 'google_99887766',
      email: 'creator.one@googlemail.com',
      fullName: 'Creator One',
      emailVerified: true,
      ip: '127.0.0.1',
      userAgent: 'TestAgent/2.0',
    });
    assert.equal(login2.ok, true);
    assert.equal(login2.user!.id, canonicalUid);

    const walletAfterRestart = store2.getUserWallet(login2.user!.id);
    assert.equal(walletAfterRestart.availableBalancePaise, 12550);
    assert.equal(walletAfterRestart.totalEarningsPaise, 12550);

    const linksAfterRestart = store2.listApiShortLinks(login2.user!.id);
    assert.equal(linksAfterRestart.length, 1);
    assert.equal(linksAfterRestart[0].shortCode, 'abc123');
    assert.equal(linksAfterRestart[0].ownerEmail, 'creator.one@gmail.com');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Consolidates legacy duplicate Gmail user accounts & falls back to state.backup.json if primary state.json is corrupted', () => {
  const dir = makeTempVaultDir();
  try {
    const store1 = new VaultStore(dir);
    const u1 = store1.syncFirebaseUser({
      firebaseUid: 'fb_legacy_1',
      email: 'dup.user@gmail.com',
      fullName: 'Dup User',
      emailVerified: true,
      ip: '127.0.0.1',
      userAgent: 'UA',
    });
    assert.equal(u1.ok, true);
    store1.creditUserWallet({
      userId: u1.user!.id,
      amountPaise: 5000,
      type: 'link_earning',
      reference: 'oldlink',
      note: 'Legacy link reward',
    });

    // Corrupt primary state.json directly? First add a second orphan duplicate account + wallet in state.json
    const statePath = path.join(dir, 'state.json');
    const raw = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    raw.users.push({
      id: 'google_dup_2',
      firebaseUid: 'google_dup_2',
      fullName: 'Dup User OAuth',
      username: 'dupuser2',
      email: 'Dup.User@GoogleMail.com',
      mobileNumber: '',
      passwordHash: '',
      referralCode: 'DUP2TEST',
      status: 'active',
      emailVerified: true,
      twoFactorEnabled: false,
      createdAt: new Date(Date.now() + 10_000).toISOString(),
      updatedAt: new Date().toISOString(),
    });
    raw.userWallets.push({
      walletId: 'wal_dup_2',
      userId: 'google_dup_2',
      currency: 'INR',
      availableBalancePaise: 2500,
      pendingBalancePaise: 0,
      totalEarningsPaise: 2500,
      totalWithdrawalsPaise: 0,
      todayEarningsPaise: 2500,
      todayDate: new Date().toISOString().slice(0, 10),
      referralEarningsPaise: 0,
      updatedAt: new Date().toISOString(),
    });
    fs.writeFileSync(statePath, JSON.stringify(raw, null, 2), 'utf8');

    const storeMerged = new VaultStore(dir);
    const consolidatedUsers = storeMerged.adminListUsers({ search: 'dup.user@gmail.com' });
    assert.equal(consolidatedUsers.length, 1);
    const mergedWallet = storeMerged.getUserWallet(consolidatedUsers[0].id);
    assert.equal(mergedWallet.availableBalancePaise, 7500);
    assert.equal(mergedWallet.totalEarningsPaise, 7500);

    // Corrupt primary state.json and confirm backup recovery preserves the consolidated ₹75.00 balance
    fs.writeFileSync(statePath, '{ broken json !!!', 'utf8');
    const storeRecovered = new VaultStore(dir);
    const recoveredWallet = storeRecovered.getUserWallet(consolidatedUsers[0].id);
    assert.equal(recoveredWallet.availableBalancePaise, 7500);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Redirect ad slots save and update custom websiteSource defaulting to linkearn.qd.je', () => {
  const dir = makeTempVaultDir();
  try {
    const store = new VaultStore(dir);
    const createdDefault = store.upsertRedirectAd(
      {
        title: 'Default Domain Slot',
        adType: 'sponsor_card',
        headline: 'Sponsor Link',
        targetUrl: 'https://partner.example.org/default',
        placements: ['redirect_steps'],
        active: true,
      },
      'adm_1',
      'admin@linkearn.qd.je'
    );
    assert.equal(createdDefault.ok, true);
    assert.equal(createdDefault.ad?.websiteSource, 'linkearn.qd.je');

    const createdCustom = store.upsertRedirectAd(
      {
        title: 'Adsterra Banner Slot',
        adType: 'html_embed',
        websiteSource: 'linkearn.qd.je · Adsterra',
        customHtml: '<script src="https://ads.example.com/banner.js"></script><div id="ad-box"></div>',
        placements: ['redirect_steps', 'final_page'],
        active: true,
      },
      'adm_1',
      'admin@linkearn.qd.je'
    );
    assert.equal(createdCustom.ok, true);
    assert.equal(createdCustom.ad?.websiteSource, 'linkearn.qd.je · Adsterra');

    const updated = store.upsertRedirectAd(
      {
        adId: createdCustom.ad!.adId,
        title: 'Monetag Updated Script',
        adType: 'html_embed',
        websiteSource: 'linkearn.qd.je · Monetag',
        customHtml: '<script src="https://ads.example.com/monetag.js"></script>',
        placements: ['final_page'],
        active: true,
      },
      'adm_1',
      'admin@linkearn.qd.je'
    );
    assert.equal(updated.ok, true);
    assert.equal(updated.ad?.websiteSource, 'linkearn.qd.je · Monetag');

    const reloadedStore = new VaultStore(dir);
    const listed = reloadedStore.listRedirectAds();
    const matched = listed.find((a) => a.adId === createdCustom.ad!.adId);
    assert.equal(matched?.websiteSource, 'linkearn.qd.je · Monetag');
    assert.equal(matched?.title, 'Monetag Updated Script');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Subscriber registration persists fullName, Gmail, mobileNumber, createdAt, and balance for adminListUsers', () => {
  const dir = makeTempVaultDir();
  try {
    const store = new VaultStore(dir);
    const reg = store.registerUser({
      fullName: 'Riya Chatterjee',
      username: 'riyachatterjee',
      email: 'Riya.Chatterjee@Gmail.com',
      mobileNumber: '9876543210',
      password: 'Password123',
      confirmPassword: 'Password123',
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(reg.ok, true);
    assert.equal(reg.user?.email, 'riya.chatterjee@gmail.com');
    assert.equal(reg.user?.mobileNumber, '+919876543210');

    store.creditUserWallet({
      userId: reg.user!.id,
      amountPaise: 4200,
      type: 'link_earning',
      reference: 'short1',
      note: 'Test payout credit',
    });

    const listed = store.adminListUsers({ search: 'riya' });
    assert.equal(listed.length, 1);
    assert.equal(listed[0].fullName, 'Riya Chatterjee');
    assert.equal(listed[0].email, 'riya.chatterjee@gmail.com');
    assert.equal(listed[0].mobileNumber, '+919876543210');
    assert.ok(Date.parse(listed[0].createdAt) > 0);
    assert.equal(listed[0].wallet?.availableBalancePaise, 4200);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Full multi-line script+div ad code, pause/activate, reorder, and delete persist across VaultStore restart', () => {
  const dir = makeTempVaultDir();
  try {
    const store1 = new VaultStore(dir);
    const fullSnippet = [
      '<script async fetchpriority="high" data-cfasync="false" src="https://external-net.example/zone/abc123.js"></script>',
      '<div id="container-abc123-zone" data-network="external-net"></div>',
      '<div class="fallback-banner"><a href="https://external-net.example/offer" rel="noopener">Partner Offer</a></div>',
    ].join('\n');

    const created = store1.upsertRedirectAd(
      {
        title: 'External Multi-Line Widget',
        adType: 'html_embed',
        websiteSource: 'external-net.example',
        customHtml: fullSnippet,
        placements: ['redirect_steps', 'final_page'],
        assignedSteps: [1, 2, 3, 4],
        showOnFinalPage: true,
        active: true,
      },
      'adm_1',
      'admin@linkearn.qd.je'
    );
    assert.equal(created.ok, true);
    const adId = created.ad!.adId;

    const second = store1.upsertRedirectAd(
      {
        title: 'Second Direct Smartlink',
        adType: 'sponsor_card',
        websiteSource: 'linkearn.qd.je · Smartlink',
        headline: 'Direct Offer',
        targetUrl: 'https://smart.example.org/go?id=42',
        placements: ['redirect_steps'],
        active: true,
      },
      'adm_1',
      'admin@linkearn.qd.je'
    );
    assert.equal(second.ok, true);

    // Pause first ad and move second ad up to Slot 1
    const paused = store1.upsertRedirectAd(
      {
        ...created.ad!,
        active: false,
      },
      'adm_1',
      'admin@linkearn.qd.je'
    );
    assert.equal(paused.ok, true);
    const moved = store1.reorderRedirectAd(second.ad!.adId, 'up', 'adm_1', 'admin@linkearn.qd.je');
    assert.equal(moved.ok, true);

    // Reload fresh VaultStore from disk (simulates restart / persistent disk mount)
    const store2 = new VaultStore(dir);
    const allAds = store2.listRedirectAds();
    assert.equal(allAds.length, 2);
    assert.equal(allAds[0].adId, second.ad!.adId);
    assert.equal(allAds[0].slotOrder, 1);

    const savedWidget = allAds.find((a) => a.adId === adId);
    assert.ok(savedWidget);
    assert.equal(savedWidget.customHtml, fullSnippet);
    assert.equal(savedWidget.websiteSource, 'external-net.example');
    assert.equal(savedWidget.active, false);

    // Paused ad must not be served publicly, active ad must be served
    const publicStepAds = store2.listPublicAdsForPlacement('redirect_steps');
    assert.equal(publicStepAds.length, 1);
    assert.equal(publicStepAds[0].adId, second.ad!.adId);

    // Delete first ad and confirm deletion persists across reload
    assert.equal(store2.deleteRedirectAd(adId, 'adm_1', 'admin@linkearn.qd.je'), true);
    const store3 = new VaultStore(dir);
    assert.equal(store3.listRedirectAds().length, 1);
    assert.equal(store3.listRedirectAds()[0].adId, second.ad!.adId);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});


