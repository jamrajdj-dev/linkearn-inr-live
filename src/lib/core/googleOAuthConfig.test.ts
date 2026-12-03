import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultGoogleRedirectUri,
  resolveEffectiveGoogleRedirectUri,
  validateGoogleOAuthRedirectUri,
} from './googleOAuthConfig.ts';

test('validateGoogleOAuthRedirectUri accepts blank (auto fallback) and valid http/https callback URLs', () => {
  assert.deepEqual(validateGoogleOAuthRedirectUri(''), { valid: true, normalized: '' });
  assert.deepEqual(validateGoogleOAuthRedirectUri('   '), { valid: true, normalized: '' });

  const prod = validateGoogleOAuthRedirectUri(
    '  https://linkearn-inr-live.onrender.com/api/auth/google/callback  '
  );
  assert.equal(prod.valid, true);
  assert.equal(prod.normalized, 'https://linkearn-inr-live.onrender.com/api/auth/google/callback');

  const local = validateGoogleOAuthRedirectUri('http://localhost:3000/api/auth/google/callback');
  assert.equal(local.valid, true);
  assert.equal(local.normalized, 'http://localhost:3000/api/auth/google/callback');

  const trailingSlash = validateGoogleOAuthRedirectUri(
    'https://linkearn-inr-live.onrender.com/api/auth/google/callback/'
  );
  assert.equal(trailingSlash.valid, true);
  assert.equal(
    trailingSlash.normalized,
    'https://linkearn-inr-live.onrender.com/api/auth/google/callback/'
  );
});

test('validateGoogleOAuthRedirectUri rejects unsafe schemes, relative paths, fragments, and credentials', () => {
  const cases = [
    '/api/auth/google/callback',
    '//evil.example.com/callback',
    'javascript:alert(1)',
    'data:text/html,hi',
    'ftp://example.com/callback',
    'https://example.com/api/auth/google/callback#frag',
    'https://user:pass@example.com/api/auth/google/callback',
    'https://example.com/api/auth/google/callback with spaces',
    'https://intranet/callback',
  ];

  for (const input of cases) {
    const res = validateGoogleOAuthRedirectUri(input);
    assert.equal(res.valid, false, `Expected "${input}" to be rejected`);
    assert.ok(res.error);
  }
});

test('resolveEffectiveGoogleRedirectUri prioritizes admin custom > valid env > request origin fallback', () => {
  assert.deepEqual(
    resolveEffectiveGoogleRedirectUri({
      customRedirectUri: 'https://custom.linkearn.in/api/auth/google/callback',
      envRedirectUri: 'https://env.linkearn.in/api/auth/google/callback',
      requestOrigin: 'http://localhost:3000',
    }),
    {
      redirectUri: 'https://custom.linkearn.in/api/auth/google/callback',
      source: 'admin_custom',
    }
  );

  assert.deepEqual(
    resolveEffectiveGoogleRedirectUri({
      customRedirectUri: '',
      envRedirectUri: 'https://env.linkearn.in/api/auth/google/callback',
      requestOrigin: 'http://localhost:3000',
    }),
    {
      redirectUri: 'https://env.linkearn.in/api/auth/google/callback',
      source: 'env_default',
    }
  );

  assert.deepEqual(
    resolveEffectiveGoogleRedirectUri({
      customRedirectUri: '',
      envRedirectUri: '',
      requestOrigin: 'https://linkearn-inr-live.onrender.com/',
    }),
    {
      redirectUri: 'https://linkearn-inr-live.onrender.com/api/auth/google/callback',
      source: 'auto_origin',
    }
  );

  assert.equal(
    buildDefaultGoogleRedirectUri('https://linkearn-inr-live.onrender.com/'),
    'https://linkearn-inr-live.onrender.com/api/auth/google/callback'
  );
});
