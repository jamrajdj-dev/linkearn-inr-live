import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterShortLinkPlacements,
  isShortLinkAdRoute,
  isShortLinkAdSensePlacement,
  isShortLinkSiteAdPlacement,
  normalizeSiteDomain,
} from './adRouteGuard.ts';

test('isShortLinkAdRoute returns false on homepage, public browsing, dashboard, auth, and admin routes', () => {
  const blockedRoutes = [
    '',
    '/',
    '/?ref=abc',
    '/about',
    '/how-it-works',
    '/features',
    '/pricing',
    '/faq',
    '/help',
    '/contact',
    '/terms',
    '/privacy',
    '/login',
    '/register',
    '/signup',
    '/dashboard',
    '/dashboard/links',
    '/dashboard/upload',
    '/dashboard/uploads',
    '/dashboard/earnings',
    '/user/dashboard',
    '/admin',
    '/admin/dashboard',
    '/go',
    '/go/',
    '/download/',
    '/redirect/step/0',
    '/redirect/step/9',
    '/redirect/step/abc',
  ];

  for (const route of blockedRoutes) {
    assert.equal(isShortLinkAdRoute(route), false, `Expected no ads on ${route}`);
  }
});

test('isShortLinkAdRoute returns true strictly on shortened link and file download funnel routes', () => {
  const allowedRoutes = [
    '/go/demo-guide',
    '/r/abc123',
    '/s/file99',
    '/d/zip77',
    '/redirect/step/1?code=demo-guide',
    '/redirect/step/4',
    '/redirect/step/8',
    '/download/zip77',
    '/redirect/final/abc123',
  ];

  for (const route of allowedRoutes) {
    assert.equal(isShortLinkAdRoute(route), true, `Expected ads allowed on ${route}`);
  }
});

test('filterShortLinkPlacements strips homepage, public, dashboard, and footer placements', () => {
  assert.deepEqual(
    filterShortLinkPlacements(['home_mid', 'public_pages', 'user_dashboard', 'global_footer']),
    []
  );
  assert.deepEqual(
    filterShortLinkPlacements(['home_mid', 'redirect_steps', 'public_pages', 'final_page', 'redirect_steps']),
    ['redirect_steps', 'final_page']
  );
  assert.equal(isShortLinkSiteAdPlacement('redirect_steps'), true);
  assert.equal(isShortLinkSiteAdPlacement('final_page'), true);
  assert.equal(isShortLinkSiteAdPlacement('home_mid'), false);
  assert.equal(isShortLinkSiteAdPlacement('public_pages'), false);
});

test('isShortLinkAdSensePlacement restricts AdSense units to short-link funnel only', () => {
  assert.equal(isShortLinkAdSensePlacement('homepage'), false);
  assert.equal(isShortLinkAdSensePlacement('header_banner'), false);
  assert.equal(isShortLinkAdSensePlacement('footer_banner'), false);
  assert.equal(isShortLinkAdSensePlacement('dashboard_top'), false);
  assert.equal(isShortLinkAdSensePlacement('user_dashboard'), false);
  assert.equal(isShortLinkAdSensePlacement('upload_page'), false);
  assert.equal(isShortLinkAdSensePlacement('short_link_page'), true);
  assert.equal(isShortLinkAdSensePlacement('redirect_step_1'), true);
  assert.equal(isShortLinkAdSensePlacement('redirect_step_8'), true);
  assert.equal(isShortLinkAdSensePlacement('final_download_page'), true);
});

test('normalizeSiteDomain cleans URLs/ports/paths and defaults safely to linkearn.qd.je', () => {
  assert.equal(normalizeSiteDomain(''), 'linkearn.qd.je');
  assert.equal(normalizeSiteDomain('https://linkearn.qd.je/dashboard'), 'linkearn.qd.je');
  assert.equal(normalizeSiteDomain('LINKEARN.QD.JE:3000'), 'linkearn.qd.je');
  assert.equal(normalizeSiteDomain('javascript:alert(1)'), 'linkearn.qd.je');
});
