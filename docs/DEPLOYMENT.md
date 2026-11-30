# LinkEarn Deployment & Operations Guide

LinkEarn (`Shorten • Share • Earn`) runs as a unified Express + Vite/React full-stack Node.js server backed by Firebase Authentication/Firestore and an AES-256-GCM encrypted server-side vault for admin accounts, integration secrets, uploaded private files, and operational telemetry.

---

## 1. Environment Variables

Configure these variables in your runtime secrets manager (never commit `.env` or plaintext secrets to Git):

| Variable | Required | Description |
| :--- | :---: | :--- |
| `PORT` | No (default `3000`) | HTTP port Express binds to (`0.0.0.0:$PORT`). |
| `APP_URL` | Recommended | Public HTTPS origin of your deployed service (used for OAuth callbacks, `/ads.txt`, S2S callback URLs, and signed outbound links). |
| `GEMINI_API_KEY` | Optional | Server-side Gemini API key (configured via AI Studio Secrets). |
| `ENCRYPTION_MASTER_KEY` | **Yes (Prod)** | 32+ character cryptographic secret used to derive the 256-bit AES-GCM key encrypting API keys, webhook secrets, SMTP passwords, and S3 credentials inside `.linkearn-vault/`. If unset in development, an auto-generated key is persisted in `.linkearn-vault/.vault-key` (`0600`). |
| `ADMIN_SETUP_TOKEN` | Recommended (Prod) | One-time secret token required on `/admin/setup` before the initial Super Admin can be provisioned. |
| `LINKEARN_SESSION_SECRET` | Recommended (Prod) | HMAC-SHA256 signing key for short-link redirect verification tokens and file download tokens. |
| `AD_PARTNER_WEBHOOK_SECRET` | Optional | Fallback HMAC-SHA256 secret for `/api/webhooks/ad-partner/:partnerId` if not configured via the Admin Integration Control Center. |
| `PAYOUT_PROVIDER_API_KEY` | Optional | Legacy fallback key when payment integrations are not configured in the Admin Control Center. |

---

## 2. Build & Run Commands

```bash
# Install dependencies
npm install

# Run type-checking
npm run lint

# Build Vite production bundle (outputs to dist/)
npm run build

# Run unit tests
npx --yes tsx --test \
  src/lib/core/core.test.ts \
  src/lib/core/fileValidator.test.ts \
  src/server/redirectEngine.test.ts \
  src/server/vaultStore.test.ts \
  src/server/migrations.test.ts

# Start production server (serves Express API + dist/ SPA on port 3000)
npm start
```

---

## 3. First-Time Admin Setup (`/admin/setup` -> `/admin/login`)

1. Ensure `ENCRYPTION_MASTER_KEY` and (optionally) `ADMIN_SETUP_TOKEN` are configured in your environment.
2. Open `https://<your-domain>/admin/setup`.
3. Create the initial **`super_admin`** account (strong password >= 10 characters with upper, lower, and numeric characters).
4. Once created, `/admin/setup` is **permanently locked** (`adminSetupLocked: true` in the encrypted vault).
5. All future administrator logins use `https://<your-domain>/admin/login`. Enable **TOTP Two-Factor Authentication (2FA)** inside **Admin Panel -> Admin Account & Roles** immediately after signing in.
6. Additional staff accounts can be created by a `super_admin` under **Admin Account & Roles** using the 6-role RBAC matrix (`super_admin`, `admin`, `finance_manager`, `ad_manager`, `support_manager`, `viewer`).

---

## 4. Firebase & Firestore Security Rules

LinkEarn uses `firebase-applet-config.json` for client Firebase SDK initialization and enforces strict ownership and field whitelists in `/firestore.rules`.

Deploy updated rules whenever modifying `/firestore.rules`:

```bash
firebase deploy --only firestore:rules
```

Or use the AI Studio `deploy_firebase` workflow if running inside AI Studio.

---

## 5. External Integrations & Callback Endpoints

All third-party credentials are configured exclusively inside **Admin Panel -> API & Integrations** (`/admin`). After saving:
- Secrets are encrypted server-side with **AES-256-GCM**.
- API responses and UI cards return **masked previews only** (e.g., `••••••••9876`).
- Every integration supports **Enable/Disable**, **Rotate Secret**, and live **Test Connection** diagnostics recorded in **Integration Health & Connection Logs**.

### Supported Categories
- **Ad Providers**: Google AdSense (`GET /ads.txt` is automatically served from configured AdSense Publisher ID / custom `ads.txt` entry), Adsterra, Monetag / PropellerAds, and Approved Incentivized S2S Partners.
  - **S2S Callback Endpoint**: `POST /api/webhooks/ad-partner/:partnerId`
  - **Required Headers**: `X-LinkEarn-Timestamp` (epoch ms within configured `replayWindowMinutes`) and `X-LinkEarn-Signature` (`hex(HMAC-SHA256(webhookSecret, "${timestamp}.${rawBody}"))`).
- **Cloud Object Storage (`Upload & Create Short Link`)**: Cloudflare R2, Amazon S3, Backblaze B2, and Supabase Storage (S3 protocol). Keep buckets private; LinkEarn issues expiring signed download tokens via `/d/:code`.
- **Email & SMTP**: Custom SMTP (TLS/STARTTLS via Nodemailer), Resend, SendGrid, and Mailgun.
- **Payment Gateways (INR UPI)**: Razorpay / RazorpayX, Cashfree Payouts, or verified manual UPI settlement. Payouts remain `pending`/`processing` until confirmed via gateway webhook or admin UTR audit.
- **Security & Anti-Bot**: Cloudflare Turnstile, Google reCAPTCHA v3, VirusTotal v3 malware SHA-256 scan (complementing built-in magic-byte and EICAR verification).
- **Analytics & Webhooks**: GA4, Plausible Analytics, Signed Outbound Webhooks (`X-LinkEarn-Timestamp`, `X-LinkEarn-Signature`), and Custom REST API adapters.

---

## 6. Persistent Volumes & Backups

Back up these directories in production (mounted on persistent block storage):
- `.linkearn-vault/` — Encrypted vault database (`state.json`), schema migration history, and `.vault-key` (if file-backed).
- `.linkearn-uploads/` — Private local uploaded file payloads (if cloud object storage is not active).
