# LinkEarn Vault Schema & Idempotent Migrations

LinkEarn manages the server-side encrypted vault state (`VaultDatabaseState`) through idempotent, forward-only schema migrations defined in [`/src/server/migrations.ts`](/src/server/migrations.ts).

## Automatic Execution

`VaultStore` calls `runVaultMigrations(state)` automatically on boot before serving any requests. If any migration step upgrades `schemaVersion` or applies missing structures, the updated state is persisted immediately to `.linkearn-vault/state.json`.

## Migration Registry

| Version | Migration ID | Purpose |
| :--- | :--- | :--- |
| `1` | `001_initial_vault_schema` | Initializes core vault collections: `adminAccounts`, `adminSessions`, `loginAttempts`, `integrations`, `uploadedFiles`, `downloadEvents`, `webhookEvents`, `auditLogs`. |
| `2` | `002_integration_health_logs` | Adds `integrationHealthLogs` array for latency metrics and live connection test diagnostics. |
| `3` | `003_ad_cpm_country_and_rbac` | Initializes `adSettings` (global/country-wise INR CPM rates, ad format & placement flags, anti-fraud replay/IP limits) and support banner/links (`whatsappUrl`, `telegramUrl`, `announcementBanner`). |

## Inspecting Status in Production

- Sign in at `/admin/login` and open **Admin Panel -> System Health** to inspect the current `Schema v<N>` and the timestamped list of applied migrations.
- Or inspect `GET /api/admin/health` (requires `overview:read` permission).

## Authoring a New Migration (`v4+`)

1. Increment `CURRENT_VAULT_SCHEMA_VERSION` in `/src/server/migrations.ts`.
2. Append a new `MigrationStep` object to `MIGRATIONS` whose `apply(state)` function safely initializes fields only when absent (preserving idempotency).
3. Add an assertion in `/src/server/migrations.test.ts` verifying upgrade from `v3` -> `v4` preserves existing records and re-running migrations makes no duplicate entries.
