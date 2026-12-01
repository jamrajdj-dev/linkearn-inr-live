import type { IntegrationCategoryId, IntegrationProviderSpec } from '../../types/linkearn.ts';
import { validateDestinationUrl } from './urlValidator.ts';

export const INTEGRATION_CATEGORIES: { id: IntegrationCategoryId; label: string; summary: string }[] = [
  { id: 'ad_providers', label: 'A. Ad Providers', summary: 'AdSense, Adsterra, Monetag & approved S2S partners' },
  { id: 'cloud_storage', label: 'B. Cloud Storage', summary: 'S3, Cloudflare R2, Backblaze B2, Supabase Storage' },
  { id: 'email', label: 'C. Email & SMTP', summary: 'SMTP, Resend, SendGrid, Mailgun transactional email' },
  { id: 'payment', label: 'D. Payment Gateways', summary: 'Razorpay, Cashfree, or verified manual UPI settlement' },
  { id: 'analytics', label: 'E. Analytics', summary: 'GA4 or Plausible traffic telemetry' },
  { id: 'security', label: 'F. Security & Anti-Bot', summary: 'Turnstile, reCAPTCHA, or VirusTotal malware API' },
  { id: 'webhooks', label: 'G. Webhooks', summary: 'Signed outbound webhook callbacks' },
  { id: 'other', label: 'H. Other APIs', summary: 'Custom REST integrations' },
];

export const INTEGRATION_PROVIDER_CATALOG: IntegrationProviderSpec[] = [
  {
    providerId: 'google_adsense',
    category: 'ad_providers',
    name: 'Google AdSense',
    description: 'Non-incentivized display/banner/native ads on public interstitial & informational pages.',
    docsNote: 'AdSense clicks are NEVER incentivized. Do not pair with reward callbacks.',
    fields: [
      { key: 'publisherId', label: 'Publisher ID (ca-pub-...)', type: 'text', required: true, isSecret: false, placeholder: 'ca-pub-0000000000000000' },
      { key: 'websiteId', label: 'Website / Property ID', type: 'text', required: false, isSecret: false, placeholder: 'linkearn.in' },
      { key: 'zoneId', label: 'Zone / Placement Label', type: 'text', required: false, isSecret: false, placeholder: 'download-top-banner' },
      { key: 'slotId', label: 'Ad Unit Slot ID', type: 'text', required: true, isSecret: false, placeholder: '1234567890' },
      { key: 'adFormat', label: 'Ad Format', type: 'select', required: false, isSecret: false, options: ['banner', 'native', 'interstitial'] },
      { key: 'adsTxtEntry', label: 'ads.txt Line (optional)', type: 'text', required: false, isSecret: false, placeholder: 'google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0' },
      { key: 'apiSecret', label: 'Verification Token (Optional)', type: 'password', required: false, isSecret: true },
    ],
  },
  {
    providerId: 'adsterra',
    category: 'ad_providers',
    name: 'Adsterra (Approved Partner)',
    description: 'Supports banner, native, interstitial, and approved S2S postback callbacks.',
    docsNote: 'Configure your Publisher ID, Zone/Placement ID, and HMAC webhook secret for verified events.',
    fields: [
      { key: 'publisherId', label: 'Publisher ID', type: 'text', required: true, isSecret: false, placeholder: 'pub_12345' },
      { key: 'websiteId', label: 'Website ID', type: 'text', required: false, isSecret: false, placeholder: 'site_67890' },
      { key: 'zoneId', label: 'Zone ID', type: 'text', required: true, isSecret: false, placeholder: 'zone_112233' },
      { key: 'placementId', label: 'Placement ID', type: 'text', required: false, isSecret: false, placeholder: 'pl_998877' },
      { key: 'adFormat', label: 'Ad Format', type: 'select', required: false, isSecret: false, options: ['banner', 'native', 'interstitial', 'approved_rewarded'] },
      { key: 'placementScriptUrl', label: 'Placement Script / Reporting URL (optional)', type: 'url', required: false, isSecret: false, placeholder: 'https://api3.adsterratools.com/publisher/stats' },
      { key: 'apiKey', label: 'API Token (Optional)', type: 'password', required: false, isSecret: true },
      { key: 'webhookSecret', label: 'Webhook / Callback Signing Secret', type: 'password', required: true, isSecret: true },
    ],
  },
  {
    providerId: 'monetag',
    category: 'ad_providers',
    name: 'Monetag / PropellerAds',
    description: 'Banner, interstitial & S2S postback verified advertisement partner.',
    docsNote: 'Requires valid Zone ID and HMAC callback secret.',
    fields: [
      { key: 'publisherId', label: 'Publisher ID', type: 'text', required: true, isSecret: false },
      { key: 'websiteId', label: 'Website ID', type: 'text', required: false, isSecret: false },
      { key: 'zoneId', label: 'Zone ID', type: 'text', required: true, isSecret: false },
      { key: 'placementId', label: 'Placement ID', type: 'text', required: false, isSecret: false },
      { key: 'adFormat', label: 'Ad Format', type: 'select', required: false, isSecret: false, options: ['banner', 'native', 'interstitial', 'approved_rewarded'] },
      { key: 'postbackToken', label: 'Access / Postback Token', type: 'password', required: false, isSecret: true },
      { key: 'webhookSecret', label: 'Webhook Secret', type: 'password', required: true, isSecret: true },
    ],
  },
  {
    providerId: 'custom_ad_partner',
    category: 'ad_providers',
    name: 'Approved Incentivized Ad Partner',
    description: 'Server-to-server HMAC callback partner eligible for verified publisher rewards.',
    docsNote: 'Requires HMAC-SHA256 webhook secret and explicit partner approval.',
    fields: [
      { key: 'partnerCode', label: 'Partner Identifier', type: 'text', required: true, isSecret: false, placeholder: 'partner-s2s' },
      { key: 'publisherId', label: 'Publisher ID', type: 'text', required: false, isSecret: false },
      { key: 'zoneId', label: 'Zone / Placement ID', type: 'text', required: false, isSecret: false },
      { key: 'adFormat', label: 'Ad Format', type: 'select', required: false, isSecret: false, options: ['approved_rewarded', 'interstitial', 'native', 'banner'] },
      { key: 'endpointUrl', label: 'Partner Reporting Endpoint', type: 'url', required: false, isSecret: false, placeholder: 'https://api.partner.example/v1/stats' },
      { key: 'webhookSecret', label: 'HMAC Webhook Secret', type: 'password', required: true, isSecret: true },
    ],
  },
  {
    providerId: 'cloudflare_r2',
    category: 'cloud_storage',
    name: 'Cloudflare R2',
    description: 'Zero-egress S3-compatible object storage for Upload & Create Short Link files.',
    docsNote: 'Uses AWS S3 v4 signatures with your R2 Account Endpoint URL.',
    fields: [
      { key: 'endpoint', label: 'R2 Endpoint URL', type: 'url', required: true, isSecret: false, placeholder: 'https://<accountid>.r2.cloudflarestorage.com' },
      { key: 'bucket', label: 'Bucket Name', type: 'text', required: true, isSecret: false, placeholder: 'linkearn-private-files' },
      { key: 'accessKeyId', label: 'Access Key ID', type: 'text', required: true, isSecret: false },
      { key: 'secretAccessKey', label: 'Secret Access Key', type: 'password', required: true, isSecret: true },
    ],
  },
  {
    providerId: 'amazon_s3',
    category: 'cloud_storage',
    name: 'Amazon S3',
    description: 'AWS S3 private bucket storage with signed expiring downloads.',
    docsNote: 'Keep bucket public access blocked; LinkEarn generates signed download tokens.',
    fields: [
      { key: 'region', label: 'AWS Region', type: 'text', required: true, isSecret: false, placeholder: 'ap-south-1' },
      { key: 'bucket', label: 'Bucket Name', type: 'text', required: true, isSecret: false },
      { key: 'accessKeyId', label: 'IAM Access Key ID', type: 'text', required: true, isSecret: false },
      { key: 'secretAccessKey', label: 'IAM Secret Access Key', type: 'password', required: true, isSecret: true },
    ],
  },
  {
    providerId: 'backblaze_b2',
    category: 'cloud_storage',
    name: 'Backblaze B2',
    description: 'S3-compatible Backblaze B2 cloud bucket.',
    docsNote: 'Enter your S3 Endpoint (e.g., https://s3.us-west-004.backblazeb2.com).',
    fields: [
      { key: 'endpoint', label: 'B2 S3 Endpoint', type: 'url', required: true, isSecret: false, placeholder: 'https://s3.us-west-004.backblazeb2.com' },
      { key: 'region', label: 'B2 Region', type: 'text', required: true, isSecret: false, placeholder: 'us-west-004' },
      { key: 'bucket', label: 'Bucket Name', type: 'text', required: true, isSecret: false },
      { key: 'accessKeyId', label: 'Key ID', type: 'text', required: true, isSecret: false },
      { key: 'secretAccessKey', label: 'Application Key', type: 'password', required: true, isSecret: true },
    ],
  },
  {
    providerId: 'supabase_storage',
    category: 'cloud_storage',
    name: 'Supabase Storage (S3)',
    description: 'Supabase Storage S3 protocol endpoint.',
    docsNote: 'Use your Supabase Storage S3 Endpoint & Service keys.',
    fields: [
      { key: 'endpoint', label: 'Supabase S3 Endpoint', type: 'url', required: true, isSecret: false },
      { key: 'region', label: 'Project Region', type: 'text', required: true, isSecret: false, placeholder: 'ap-south-1' },
      { key: 'bucket', label: 'Bucket Name', type: 'text', required: true, isSecret: false },
      { key: 'accessKeyId', label: 'S3 Access Key ID', type: 'text', required: true, isSecret: false },
      { key: 'secretAccessKey', label: 'S3 Secret Access Key', type: 'password', required: true, isSecret: true },
    ],
  },
  {
    providerId: 'smtp',
    category: 'email',
    name: 'Custom SMTP',
    description: 'Transactional email via SMTP/TLS (Nodemailer).',
    docsNote: 'Use port 465 (TLS) or 587 (STARTTLS).',
    fields: [
      { key: 'host', label: 'SMTP Host', type: 'text', required: true, isSecret: false, placeholder: 'smtp.example.com' },
      { key: 'port', label: 'SMTP Port', type: 'text', required: true, isSecret: false, placeholder: '587' },
      { key: 'username', label: 'SMTP Username', type: 'text', required: true, isSecret: false },
      { key: 'fromEmail', label: 'Sender Email', type: 'text', required: true, isSecret: false, placeholder: 'no-reply@linkearn.in' },
      { key: 'password', label: 'SMTP Password', type: 'password', required: true, isSecret: true },
    ],
  },
  {
    providerId: 'resend',
    category: 'email',
    name: 'Resend',
    description: 'Modern email delivery API for verification & withdrawal receipts.',
    docsNote: 'Requires verified sender domain in Resend.',
    fields: [
      { key: 'fromEmail', label: 'Verified From Email', type: 'text', required: true, isSecret: false, placeholder: 'notifications@yourdomain.com' },
      { key: 'apiKey', label: 'Resend API Key', type: 'password', required: true, isSecret: true },
    ],
  },
  {
    providerId: 'sendgrid',
    category: 'email',
    name: 'SendGrid',
    description: 'Twilio SendGrid v3 transactional mail API.',
    docsNote: 'Requires Mail Send permission on API key.',
    fields: [
      { key: 'fromEmail', label: 'Verified Sender Email', type: 'text', required: true, isSecret: false },
      { key: 'apiKey', label: 'SendGrid API Key', type: 'password', required: true, isSecret: true },
    ],
  },
  {
    providerId: 'mailgun',
    category: 'email',
    name: 'Mailgun',
    description: 'Mailgun REST API for bulk & transactional alerts.',
    docsNote: 'Specify your verified Mailgun sending domain.',
    fields: [
      { key: 'domain', label: 'Mailgun Domain', type: 'text', required: true, isSecret: false, placeholder: 'mg.yourdomain.com' },
      { key: 'fromEmail', label: 'From Email', type: 'text', required: true, isSecret: false },
      { key: 'apiKey', label: 'Mailgun Private API Key', type: 'password', required: true, isSecret: true },
    ],
  },
  {
    providerId: 'razorpay',
    category: 'payment',
    name: 'Razorpay / RazorpayX',
    description: 'Automated INR UPI payout gateway & webhook reconciliation.',
    docsNote: 'Payments stay Pending/Processing until Razorpay webhook confirmation.',
    fields: [
      { key: 'keyId', label: 'Razorpay Key ID', type: 'text', required: true, isSecret: false, placeholder: 'rzp_test_...' },
      { key: 'accountNumber', label: 'RazorpayX Source Account', type: 'text', required: false, isSecret: false },
      { key: 'keySecret', label: 'Razorpay Key Secret', type: 'password', required: true, isSecret: true },
      { key: 'webhookSecret', label: 'Webhook Secret', type: 'password', required: true, isSecret: true },
    ],
  },
  {
    providerId: 'cashfree',
    category: 'payment',
    name: 'Cashfree Payouts',
    description: 'Cashfree INR UPI & IMPS payout gateway.',
    docsNote: 'Use Sandbox Client ID/Secret in Test mode.',
    fields: [
      { key: 'clientId', label: 'Cashfree Client ID', type: 'text', required: true, isSecret: false },
      { key: 'clientSecret', label: 'Cashfree Client Secret', type: 'password', required: true, isSecret: true },
      { key: 'webhookSecret', label: 'Webhook Secret', type: 'password', required: false, isSecret: true },
    ],
  },
  {
    providerId: 'google_analytics',
    category: 'analytics',
    name: 'Google Analytics 4',
    description: 'Privacy-conscious GA4 traffic measurement.',
    docsNote: 'Never sends user PII or secret tokens.',
    fields: [
      { key: 'measurementId', label: 'GA4 Measurement ID', type: 'text', required: true, isSecret: false, placeholder: 'G-XXXXXXXXXX' },
      { key: 'apiSecret', label: 'Measurement Protocol Secret (Optional)', type: 'password', required: false, isSecret: true },
    ],
  },
  {
    providerId: 'plausible',
    category: 'analytics',
    name: 'Plausible Analytics',
    description: 'Cookie-free lightweight analytics.',
    docsNote: 'Enter your registered site domain and optional Stats API key.',
    fields: [
      { key: 'domain', label: 'Site Domain', type: 'text', required: true, isSecret: false, placeholder: 'linkearn.in' },
      { key: 'apiHost', label: 'Plausible Host URL', type: 'url', required: false, isSecret: false, placeholder: 'https://plausible.io' },
      { key: 'apiKey', label: 'Stats API Key (Optional)', type: 'password', required: false, isSecret: true },
    ],
  },
  {
    providerId: 'turnstile',
    category: 'security',
    name: 'Cloudflare Turnstile',
    description: 'Privacy-preserving bot verification on redirect & download gates.',
    docsNote: 'Site Key is public; Secret Key stays AES-256-GCM encrypted on server.',
    fields: [
      { key: 'siteKey', label: 'Turnstile Site Key', type: 'text', required: true, isSecret: false },
      { key: 'secretKey', label: 'Turnstile Secret Key', type: 'password', required: true, isSecret: true },
    ],
  },
  {
    providerId: 'recaptcha',
    category: 'security',
    name: 'Google reCAPTCHA v3',
    description: 'Bot score protection on registration, shortener & download verification.',
    docsNote: 'Secret key never leaves the server.',
    fields: [
      { key: 'siteKey', label: 'reCAPTCHA Site Key', type: 'text', required: true, isSecret: false },
      { key: 'secretKey', label: 'reCAPTCHA Secret Key', type: 'password', required: true, isSecret: true },
    ],
  },
  {
    providerId: 'virustotal',
    category: 'security',
    name: 'VirusTotal Malware Scan API',
    description: 'Optional cloud SHA-256 threat lookup complementing local magic-byte & EICAR scanning.',
    docsNote: 'Requires a valid VirusTotal v3 API Key.',
    fields: [
      { key: 'apiKey', label: 'VirusTotal x-apikey', type: 'password', required: true, isSecret: true },
    ],
  },
  {
    providerId: 'outbound_webhook',
    category: 'webhooks',
    name: 'Outbound Event Webhook',
    description: 'Signed HMAC-SHA256 webhooks for withdrawals, uploads, and abuse alerts.',
    docsNote: 'Includes X-LinkEarn-Timestamp and X-LinkEarn-Signature headers.',
    fields: [
      { key: 'targetUrl', label: 'HTTPS Destination URL', type: 'url', required: true, isSecret: false, placeholder: 'https://hooks.yourdomain.com/linkearn' },
      { key: 'signingSecret', label: 'HMAC Signing Secret', type: 'password', required: true, isSecret: true },
    ],
  },
  {
    providerId: 'custom_rest_api',
    category: 'other',
    name: 'Custom REST API Provider',
    description: 'Connect any external verification, moderation, or CRM endpoint.',
    docsNote: 'Supports Bearer API key authentication and HTTP health check.',
    fields: [
      { key: 'baseUrl', label: 'API Base URL', type: 'url', required: true, isSecret: false, placeholder: 'https://api.service.com' },
      { key: 'healthPath', label: 'Health Endpoint Path', type: 'text', required: false, isSecret: false, placeholder: '/health' },
      { key: 'apiKey', label: 'API Key / Bearer Token', type: 'password', required: true, isSecret: true },
    ],
  },
];

export function findProviderSpec(providerId: string): IntegrationProviderSpec | undefined {
  return INTEGRATION_PROVIDER_CATALOG.find((p) => p.providerId === providerId);
}

export function validateIntegrationPayload(params: {
  providerId: string;
  category: IntegrationCategoryId;
  name: string;
  publicConfig: Record<string, string>;
  secretUpdates: Record<string, string>;
  hasExistingSecretKeys?: string[];
}): { valid: boolean; error?: string } {
  const spec = findProviderSpec(params.providerId);
  if (!spec) {
    return { valid: false, error: `Unsupported integration provider: ${params.providerId}` };
  }
  if (spec.category !== params.category) {
    return { valid: false, error: `Provider ${params.providerId} belongs to category ${spec.category}.` };
  }
  if (!params.name || params.name.trim().length < 2 || params.name.trim().length > 80) {
    return { valid: false, error: 'Integration display label must be 2 to 80 characters.' };
  }

  const existingSet = new Set(params.hasExistingSecretKeys || []);

  for (const field of spec.fields) {
    if (field.isSecret) {
      const provided = (params.secretUpdates[field.key] || '').trim();
      if (provided && provided.length < 8) {
        return { valid: false, error: `${field.label} must be at least 8 characters.` };
      }
      if (field.required && !provided && !existingSet.has(field.key)) {
        return { valid: false, error: `${field.label} is required.` };
      }
    } else {
      const val = (params.publicConfig[field.key] || '').trim();
      if (field.required && !val) {
        return { valid: false, error: `${field.label} is required.` };
      }
      if (val && field.type === 'url') {
        const urlCheck = validateDestinationUrl(val);
        if (!urlCheck.valid) {
          return { valid: false, error: `${field.label}: ${urlCheck.reason || 'Invalid URL'}` };
        }
      }
    }
  }

  return { valid: true };
}
