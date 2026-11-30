export type CaptchaProviderId = 'turnstile' | 'recaptcha';

export interface CaptchaVerificationResult {
  ok: boolean;
  error?: string;
  score?: number;
}

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit
) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}>;

export function extractCaptchaToken(
  body: Record<string, unknown> | undefined | null,
  headers: Record<string, string | string[] | undefined>
): string {
  const fromBody =
    typeof body?.captchaToken === 'string'
      ? body.captchaToken.trim()
      : typeof body?.['cf-turnstile-response'] === 'string'
        ? body['cf-turnstile-response'].trim()
        : typeof body?.['g-recaptcha-response'] === 'string'
          ? body['g-recaptcha-response'].trim()
          : '';
  if (fromBody) return fromBody;

  const rawHeader = headers['x-captcha-token'];
  if (Array.isArray(rawHeader)) return String(rawHeader[0] || '').trim();
  return typeof rawHeader === 'string' ? rawHeader.trim() : '';
}

export async function verifyCaptchaToken(params: {
  providerId: CaptchaProviderId;
  secretKey: string;
  token: string;
  remoteIp?: string;
  minRecaptchaScore?: number;
  fetchImpl?: FetchLike;
}): Promise<CaptchaVerificationResult> {
  const cleanToken = String(params.token || '').trim();
  if (!cleanToken) {
    return {
      ok: false,
      error: 'Please complete the security CAPTCHA verification first.',
    };
  }

  const secretKey = String(params.secretKey || '').trim();
  if (!secretKey) {
    return {
      ok: false,
      error: 'Security CAPTCHA integration is missing its server secret key.',
    };
  }

  const fetchFn: FetchLike = params.fetchImpl || (fetch as unknown as FetchLike);
  const form = new URLSearchParams();
  form.set('secret', secretKey);
  form.set('response', cleanToken);
  if (params.remoteIp) {
    form.set('remoteip', params.remoteIp);
  }

  const verifyUrl =
    params.providerId === 'turnstile'
      ? 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
      : 'https://www.google.com/recaptcha/api/siteverify';

  try {
    const res = await fetchFn(verifyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    if (!res.ok) {
      return {
        ok: false,
        error: `CAPTCHA verification service returned HTTP ${res.status}. Please try again.`,
      };
    }

    const payload = (await res.json()) as {
      success?: boolean;
      score?: number;
      'error-codes'?: string[];
    };

    if (!payload?.success) {
      return {
        ok: false,
        error: 'Security CAPTCHA challenge failed or expired. Please try again.',
      };
    }

    if (params.providerId === 'recaptcha' && typeof payload.score === 'number') {
      const threshold = params.minRecaptchaScore ?? 0.5;
      if (payload.score < threshold) {
        return {
          ok: false,
          score: payload.score,
          error: 'Automated traffic suspected by reCAPTCHA check. Please try again.',
        };
      }
      return { ok: true, score: payload.score };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Unable to reach security CAPTCHA verification service. Please try again.',
    };
  }
}
