import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCpmTerminalDataset,
  buildGeoRateLadder,
  buildPayoutTiers,
  computeCandleMeasure,
  priceToSvgY,
  sliceZoomCandles,
} from './cpmTerminalModel.ts';

test('buildCpmTerminalDataset generates smooth baseline OHLC candles anchored to ₹200 default CPM with zero clicks', () => {
  const dataset = buildCpmTerminalDataset({
    nowMs: Date.UTC(2026, 11, 2, 12, 0, 0),
    timeframe: '24h',
    metric: 'cpm',
    selectedGeo: 'IN',
    activeCpmPaise: 20000,
    perCompletionPaise: 20,
    minWithdrawalPaise: 10000,
    countryRatesPaise: {
      IN: 20000,
      GLOBAL: 20000,
      US: 75000,
      GB: 60000,
      BD: 20000,
    },
    clicks: [],
    transactions: [],
    links: [],
    uploads: [],
  });

  assert.equal(dataset.activeCpmPaise, 20000);
  assert.equal(dataset.benchmarkCpmPaise, 20000);
  assert.equal(dataset.perCompletionPaise, 20);
  assert.equal(dataset.candles.length, 24);
  assert.equal(dataset.hasLiveActivity, false);
  assert.equal(dataset.totalValidCount, 0);
  assert.equal(dataset.candles[23].closePaise, 20000);
  assert.ok(dataset.highPaise > 20000 && dataset.lowPaise < 20000);
  assert.ok(dataset.candles.some((c) => c.closePaise > c.openPaise));
  assert.ok(dataset.candles.some((c) => c.closePaise < c.openPaise));
  assert.ok(dataset.yMinPaise < dataset.lowPaise && dataset.yMaxPaise > dataset.highPaise);
});

test('buildCpmTerminalDataset supports 1h timeframe with 12 five-minute candles', () => {
  const dataset = buildCpmTerminalDataset({
    nowMs: Date.UTC(2026, 11, 2, 12, 0, 0),
    timeframe: '1h',
    metric: 'cpm',
    selectedGeo: 'IN',
    activeCpmPaise: 25000,
    perCompletionPaise: 25,
  });

  assert.equal(dataset.candles.length, 12);
  assert.equal(dataset.candles[11].closePaise, 25000);
  assert.match(dataset.candles[0].label, /^\d{2}:\d{2}$/);
});

test('buildCpmTerminalDataset tracks real valid clicks, blocked attempts, payout progress, and cumulative earnings', () => {
  const nowMs = Date.UTC(2026, 11, 2, 12, 0, 0);
  const clicks = [
    {
      eventId: 'c1',
      shortCode: 'abc123',
      ownerId: 'u1',
      status: 'valid' as const,
      createdAt: new Date(nowMs - 3 * 60 * 60 * 1000).toISOString(),
    },
    {
      eventId: 'c2',
      shortCode: 'abc123',
      ownerId: 'u1',
      status: 'duplicate' as const,
      createdAt: new Date(nowMs - 3 * 60 * 60 * 1000 + 5000).toISOString(),
    },
    {
      eventId: 'c3',
      shortCode: 'file99',
      ownerId: 'u1',
      status: 'valid' as const,
      createdAt: new Date(nowMs - 60 * 60 * 1000).toISOString(),
    },
  ];
  const transactions = [
    {
      transactionId: 'tx1',
      userId: 'u1',
      amountPaise: 20,
      direction: 'credit' as const,
      type: 'link_earning' as const,
      status: 'completed' as const,
      reference: 'abc123',
      note: 'Valid completion',
      balanceAfterPaise: 20,
      createdAt: new Date(nowMs - 3 * 60 * 60 * 1000).toISOString(),
    },
    {
      transactionId: 'tx2',
      userId: 'u1',
      amountPaise: 20,
      direction: 'credit' as const,
      type: 'file_earning' as const,
      status: 'completed' as const,
      reference: 'file99',
      note: 'Valid download',
      balanceAfterPaise: 40,
      createdAt: new Date(nowMs - 60 * 60 * 1000).toISOString(),
    },
  ];

  const earningsView = buildCpmTerminalDataset({
    nowMs,
    timeframe: '7d',
    metric: 'earnings',
    selectedGeo: 'IN',
    activeCpmPaise: 20000,
    perCompletionPaise: 20,
    minWithdrawalPaise: 10000,
    wallet: {
      walletId: 'w1',
      userId: 'u1',
      currency: 'INR',
      availableBalancePaise: 5000,
      pendingBalancePaise: 0,
      totalEarningsPaise: 5000,
      totalWithdrawalsPaise: 0,
      todayEarningsPaise: 40,
      referralEarningsPaise: 0,
      updatedAt: new Date(nowMs).toISOString(),
    },
    clicks,
    transactions,
    links: [
      {
        shortCode: 'file99',
        ownerId: 'u1',
        destinationUrl: 'https://linkearn.in/go/file99',
        targetType: 'file',
        fileName: 'setup-pack.zip',
        status: 'active',
        hasPassword: false,
        totalClicks: 1,
        eligibleClicks: 1,
        invalidClicks: 0,
        earningsPaise: 20,
      },
    ],
    uploads: [
      {
        fileId: 'f1',
        shortCode: 'file99',
        ownerId: 'u1',
        originalName: 'setup-pack.zip',
        sanitizedName: 'setup-pack.zip',
        extension: 'zip',
        category: 'archives',
        mimeType: 'application/zip',
        sizeBytes: 2048,
        sha256: 'abc',
        storageProvider: 'local_private',
        storageKey: 'k1',
        scanStatus: 'clean',
        scanDetails: 'ok',
        status: 'active',
        hasPassword: false,
        downloadCount: 3,
        eligibleDownloads: 1,
        blockedDownloads: 0,
        earningsPaise: 20,
        createdAt: new Date(nowMs).toISOString(),
        updatedAt: new Date(nowMs).toISOString(),
      },
    ],
  });

  assert.equal(earningsView.candles.length, 14);
  assert.equal(earningsView.hasLiveActivity, true);
  assert.equal(earningsView.totalValidCount, 2);
  assert.equal(earningsView.blockedCount, 1);
  assert.equal(earningsView.totalDownloadsCount, 3);
  assert.equal(earningsView.windowEarningsPaise, 40);
  assert.equal(earningsView.payoutProgressPct, 50);
  assert.equal(earningsView.candles[13].closePaise, 40);
  assert.equal(earningsView.topAssets[0].originalFileName, 'setup-pack.zip');
});

test('sliceZoomCandles and computeCandleMeasure accurately zoom and measure bar ranges', () => {
  const dataset = buildCpmTerminalDataset({
    nowMs: Date.UTC(2026, 11, 2, 12, 0, 0),
    timeframe: '30d',
    metric: 'cpm',
    selectedGeo: 'IN',
    activeCpmPaise: 20000,
    perCompletionPaise: 20,
  });

  const fullZoom = sliceZoomCandles(dataset.candles, 0, 'cpm', dataset.benchmarkCpmPaise);
  const zoomedIn = sliceZoomCandles(dataset.candles, 2, 'cpm', dataset.benchmarkCpmPaise);

  assert.equal(fullZoom.visibleCandles.length, 30);
  assert.ok(zoomedIn.visibleCandles.length < 30 && zoomedIn.visibleCandles.length >= 6);
  assert.equal(zoomedIn.visibleCandles[zoomedIn.visibleCandles.length - 1].closePaise, 20000);

  const measure = computeCandleMeasure(zoomedIn.visibleCandles, 0, zoomedIn.visibleCandles.length - 1);
  assert.ok(measure !== null);
  assert.equal(measure.barsCount, zoomedIn.visibleCandles.length);
  assert.equal(measure.toPricePaise, 20000);
});

test('Admin CPM override updates geo ladder, payout tiers, and 30d timeframe bounds', () => {
  const ladder = buildGeoRateLadder(30000, { IN: 30000, US: 90000 });
  const inTier = ladder.find((item) => item.code === 'IN');
  const usTier = ladder.find((item) => item.code === 'US');
  assert.equal(inTier?.cpmPaise, 30000);
  assert.equal(usTier?.cpmPaise, 90000);
  assert.equal(usTier?.deltaVsBasePct, 200);

  const tiers = buildPayoutTiers(30000);
  assert.equal(tiers.find((t) => t.completions === 1000)?.grossCreditPaise, 30000);
  assert.equal(tiers.find((t) => t.completions === 100)?.grossCreditPaise, 3000);

  const dataset30d = buildCpmTerminalDataset({
    nowMs: Date.UTC(2026, 11, 2, 12, 0, 0),
    timeframe: '30d',
    metric: 'cpm',
    selectedGeo: 'US',
    activeCpmPaise: 30000,
    perCompletionPaise: 30,
    countryRatesPaise: { IN: 30000, US: 90000 },
  });
  assert.equal(dataset30d.candles.length, 30);
  assert.equal(dataset30d.benchmarkCpmPaise, 90000);
});

test('priceToSvgY maps min/max bounds safely without NaN', () => {
  const topY = priceToSvgY(25000, 15000, 25000, 20, 320);
  const bottomY = priceToSvgY(15000, 15000, 25000, 20, 320);
  const midY = priceToSvgY(20000, 15000, 25000, 20, 320);
  assert.equal(topY, 20);
  assert.equal(bottomY, 320);
  assert.equal(midY, 170);
});
