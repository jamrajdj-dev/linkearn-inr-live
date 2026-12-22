import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { VaultStore } from './vaultStore.ts';

function makeTempVaultDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'linkearn-directpay-test-'));
}

test('getAdminUserActivityDetail returns uploaded files, short links, and zero-double-count ₹0.20 earnings math', () => {
  const dir = makeTempVaultDir();
  try {
    const store = new VaultStore(dir);
    const login = store.syncFirebaseUser({
      firebaseUid: 'fb_creator_200',
      email: 'Creator.TwoHundred@Gmail.com',
      fullName: 'Creator TwoHundred',
      emailVerified: true,
      ip: '127.0.0.1',
      userAgent: 'TestSuite/1.0',
    });
    assert.equal(login.ok, true);
    const uid = login.user!.id;

    // 1 uploaded file with matching file short link
    store.saveUploadedFileRecord({
      fileId: 'file_pack_1',
      shortCode: 'pack01',
      ownerId: uid,
      ownerEmail: login.user!.email,
      originalName: 'study-notes.pdf',
      sanitizedName: 'study-notes.pdf',
      extension: 'pdf',
      category: 'documents',
      mimeType: 'application/pdf',
      sizeBytes: 1024 * 500,
      sha256: 'abc123sha',
      storageProvider: 'local_private',
      storageKey: 'file_pack_1.pdf',
      scanStatus: 'clean',
      scanDetails: 'Verified clean',
      status: 'active',
      hasPassword: false,
      downloadCount: 0,
      eligibleDownloads: 0,
      blockedDownloads: 0,
      earningsPaise: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    store.saveApiShortLink({
      shortCode: 'pack01',
      ownerId: uid,
      destinationUrl: 'https://linkearn.qd.je/download/pack01',
      title: 'study-notes.pdf',
      targetType: 'file',
      fileId: 'file_pack_1',
      fileName: 'study-notes.pdf',
      status: 'active',
      source: 'file_upload',
      createdAt: new Date().toISOString(),
    });

    // 1 standalone URL short link
    store.saveApiShortLink({
      shortCode: 'url01',
      ownerId: uid,
      destinationUrl: 'https://example.org/guide',
      title: 'Guide Link',
      targetType: 'url',
      status: 'active',
      source: 'dashboard',
      totalClicks: 5,
      eligibleClicks: 5,
      invalidClicks: 0,
      earningsPaise: 100, // 5 * ₹0.20
      createdAt: new Date().toISOString(),
    });

    // Credit 3 valid file downloads via recordFileDownloadCredit (enforceCooldown: false for distinct visitors)
    for (let i = 0; i < 3; i += 1) {
      const credit = store.recordFileDownloadCredit({
        shortCode: 'pack01',
        fileId: 'file_pack_1',
        ownerId: uid,
        status: 'valid',
        reason: 'Verified download',
        device: 'Desktop',
        browser: 'Chrome',
        country: 'IN',
        ip: `103.21.10.${i + 1}`,
        enforceCooldown: false,
      });
      assert.equal(credit.earnedPaise, 20);
    }

    const detail = store.getAdminUserActivityDetail(uid);
    assert.equal(detail.uploadedFiles.length, 1);
    assert.equal(detail.uploadedFiles[0].originalName, 'study-notes.pdf');
    assert.equal(detail.uploadedFiles[0].downloadCount, 3);
    assert.equal(detail.uploadedFiles[0].eligibleDownloads, 3);
    assert.equal(detail.uploadedFiles[0].earningsPaise, 60);

    assert.equal(detail.shortLinks.length, 2);
    // 3 valid file downloads + 5 valid URL clicks = 8 combined valid events (NO double counting of pack01!)
    assert.equal(detail.activitySummary.totalEligibleFileDownloads, 3);
    assert.equal(detail.activitySummary.totalValidUrlClicks, 5);
    assert.equal(detail.activitySummary.combinedValidEvents, 8);
    assert.equal(detail.activitySummary.ratePerValidDownloadPaise, 20);
    assert.equal(detail.activitySummary.estimatedEarningsFromValidEventsPaise, 160);
    assert.equal(detail.activitySummary.creditedActivityEarningsPaise, 160);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('adminDirectPayUser deducts ₹200 to ₹0, records Total Paid & Paid history, and persists across Gmail login switch and restart', () => {
  const dir = makeTempVaultDir();
  try {
    const store1 = new VaultStore(dir);
    const login1 = store1.syncFirebaseUser({
      firebaseUid: 'fb_payout_user_1',
      email: 'Creator.Payout@Gmail.com',
      fullName: 'Creator Payout',
      emailVerified: true,
      ip: '127.0.0.1',
      userAgent: 'TestSuite/1.0',
    });
    assert.equal(login1.ok, true);
    const uid = login1.user!.id;

    // Simulate 1,000 valid downloads = ₹200.00 (20,000 paise)
    store1.creditUserWallet({
      userId: uid,
      amountPaise: 20_000,
      type: 'file_earning',
      reference: '1000_downloads',
      note: '1,000 valid downloads @ ₹0.20',
    });

    // Reject overpayment (> ₹200)
    const tooMuch = store1.adminDirectPayUser({
      userId: uid,
      amountPaise: 25_000,
      method: 'upi',
      actorId: 'adm_1',
      actorEmail: 'admin@linkearn.qd.je',
    });
    assert.equal(tooMuch.ok, false);

    // Reject malformed short UTR when entered
    const badUtr = store1.adminDirectPayUser({
      userId: uid,
      amountPaise: 20_000,
      method: 'upi',
      utrReference: '123',
      actorId: 'adm_1',
      actorEmail: 'admin@linkearn.qd.je',
    });
    assert.equal(badUtr.ok, false);

    // Confirm valid ₹200 payout & deduction
    const paid = store1.adminDirectPayUser({
      userId: uid,
      amountPaise: 20_000,
      method: 'upi',
      destinationLabel: 'creator@okaxis',
      utrReference: 'UTR432198765432',
      payoutDate: '2026-12-22',
      notes: 'Paid for 1,000 valid downloads',
      actorId: 'adm_1',
      actorEmail: 'admin@linkearn.qd.je',
    });
    assert.equal(paid.ok, true);
    assert.equal(paid.wallet?.availableBalancePaise, 0);
    assert.equal(paid.wallet?.totalWithdrawalsPaise, 20_000);
    assert.equal(paid.wallet?.totalEarningsPaise, 20_000);
    assert.equal(paid.withdrawal?.status, 'paid');
    assert.equal(paid.withdrawal?.utrReference, 'UTR432198765432');
    assert.equal(paid.payout?.utrReference, 'UTR432198765432');

    // Simulate server restart / Render redeploy + different OAuth UID with @googlemail.com alias
    const store2 = new VaultStore(dir);
    const login2 = store2.syncFirebaseUser({
      firebaseUid: 'google_oauth_alt_999',
      email: 'creator.payout@googlemail.com',
      fullName: 'Creator Payout',
      emailVerified: true,
      ip: '127.0.0.1',
      userAgent: 'TestSuite/2.0',
    });
    assert.equal(login2.ok, true);
    assert.equal(login2.user!.id, uid);

    const walletAfter = store2.getUserWallet(login2.user!.id);
    assert.equal(walletAfter.availableBalancePaise, 0);
    assert.equal(walletAfter.totalWithdrawalsPaise, 20_000);
    assert.equal(walletAfter.totalEarningsPaise, 20_000);

    const withdrawalsAfter = store2.listUserWithdrawals(login2.user!.id);
    assert.equal(withdrawalsAfter.length, 1);
    assert.equal(withdrawalsAfter[0].status, 'paid');
    assert.equal(withdrawalsAfter[0].amountPaise, 20_000);
    assert.equal(withdrawalsAfter[0].utrReference, 'UTR432198765432');
    assert.equal(withdrawalsAfter[0].adminNote, 'Paid for 1,000 valid downloads');

    const payoutsAfter = store2.listUserPayoutTransactions(login2.user!.id);
    assert.equal(payoutsAfter.length, 1);
    assert.equal(payoutsAfter[0].amountPaise, 20_000);
    assert.equal(payoutsAfter[0].utrReference, 'UTR432198765432');

    const txsAfter = store2.listWalletTransactions(login2.user!.id, 20);
    const settledTx = txsAfter.find((t) => t.type === 'withdrawal_settled');
    assert.ok(settledTx);
    assert.equal(settledTx.direction, 'debit');
    assert.equal(settledTx.amountPaise, 20_000);
    assert.equal(settledTx.balanceAfterPaise, 0);

    // Ensure duplicate orphan payout record matched by googlemail.com alias gets consolidated on reload
    const statePath = path.join(dir, 'state.json');
    const raw = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    raw.payoutTransactions.push({
      payoutId: 'pay_orphan_alias',
      withdrawalId: 'wd_orphan_alias',
      userId: 'old_deleted_uid_123',
      userEmail: 'Creator.Payout@GoogleMail.com',
      method: 'upi',
      destinationLabel: 'creator@okaxis',
      amountPaise: 5000,
      utrReference: 'UTR999888777666',
      payoutDate: '2026-12-20',
      processedByAdminId: 'adm_1',
      processedByEmail: 'admin@linkearn.qd.je',
      createdAt: new Date().toISOString(),
    });
    fs.writeFileSync(statePath, JSON.stringify(raw, null, 2), 'utf8');

    const store3 = new VaultStore(dir);
    const consolidatedPayouts = store3.listUserPayoutTransactions(uid);
    assert.equal(consolidatedPayouts.length, 2);
    assert.equal(
      consolidatedPayouts.every((p) => p.userId === uid && p.userEmail === 'creator.payout@gmail.com'),
      true
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
