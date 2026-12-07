import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { VaultStore } from './vaultStore.ts';
import { resolveUploadsDir } from './storagePaths.ts';

export class LocalPrivateVaultStorage {
  readonly baseDir: string;

  constructor(baseDir = resolveUploadsDir()) {
    this.baseDir = path.resolve(baseDir);
    fs.mkdirSync(this.baseDir, { recursive: true, mode: 0o700 });
  }

  resolveSafePath(storageKey: string): string {
    if (!/^[a-zA-Z0-9._\-]+$/.test(storageKey)) {
      throw new Error('Invalid storage key.');
    }
    const target = path.resolve(this.baseDir, storageKey);
    if (!target.startsWith(this.baseDir + path.sep)) {
      throw new Error('Path traversal blocked.');
    }
    return target;
  }

  saveBuffer(buffer: Buffer, extension: string): string {
    const safeExt = extension.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'bin';
    const key = `${crypto.randomUUID()}.${safeExt}`;
    const fullPath = this.resolveSafePath(key);
    fs.writeFileSync(fullPath, buffer, { mode: 0o600 });
    return key;
  }

  readStream(storageKey: string): fs.ReadStream {
    const fullPath = this.resolveSafePath(storageKey);
    if (!fs.existsSync(fullPath)) {
      throw new Error('Uploaded file missing from private vault.');
    }
    return fs.createReadStream(fullPath);
  }

  deleteFile(storageKey: string): void {
    try {
      const fullPath = this.resolveSafePath(storageKey);
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
    } catch {
      // Ignore cleanup error
    }
  }
}

function buildS3Client(
  providerId: string,
  publicConfig: Record<string, string>,
  secrets: Record<string, string>
): { client: S3Client; bucket: string } {
  const bucket = (publicConfig.bucket || '').trim();
  const accessKeyId = (publicConfig.accessKeyId || '').trim();
  const secretAccessKey = (secrets.secretAccessKey || '').trim();
  const endpoint = (publicConfig.endpoint || '').trim() || undefined;
  const region = (publicConfig.region || (providerId === 'cloudflare_r2' ? 'auto' : 'us-east-1')).trim();

  if (!bucket || !accessKeyId || !secretAccessKey) {
    throw new Error('Cloud storage requires Bucket Name, Access Key ID, and Secret Access Key.');
  }

  const client = new S3Client({
    region,
    endpoint,
    forcePathStyle: Boolean(endpoint),
    credentials: { accessKeyId, secretAccessKey },
  });
  return { client, bucket };
}

export async function testCloudStorageConnection(
  providerId: string,
  publicConfig: Record<string, string>,
  secrets: Record<string, string>
): Promise<{ ok: boolean; detail: string }> {
  try {
    const { client, bucket } = buildS3Client(providerId, publicConfig, secrets);
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
    return { ok: true, detail: `Connected to bucket "${bucket}" successfully.` };
  } catch (err) {
    return {
      ok: false,
      detail: err instanceof Error ? err.message : 'S3-compatible HeadBucket check failed.',
    };
  }
}

export async function storeFileUsingActiveAdapter(params: {
  vault: VaultStore;
  localVault: LocalPrivateVaultStorage;
  buffer: Buffer;
  extension: string;
  mimeType: string;
}): Promise<{
  storageProvider: 'local_private' | 'r2' | 's3' | 'b2' | 'supabase';
  storageKey: string;
}> {
  const settings = params.vault.getStorageSettings();
  const providerMap: Record<string, string> = {
    r2: 'cloudflare_r2',
    s3: 'amazon_s3',
    b2: 'backblaze_b2',
    supabase: 'supabase_storage',
  };

  if (settings.activeProvider !== 'local_private') {
    const integrationProvider = providerMap[settings.activeProvider];
    const active = integrationProvider
      ? params.vault.findActiveIntegrationByProvider(integrationProvider)
      : null;

    if (!active) {
      throw new Error(
        `Storage provider "${settings.activeProvider}" is selected, but its credentials are not configured and enabled in API & Integrations.`
      );
    }

    const { client, bucket } = buildS3Client(
      integrationProvider,
      active.config.publicConfig,
      active.secrets
    );
    const key = `uploads/${crypto.randomUUID()}.${params.extension || 'bin'}`;
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: params.buffer,
        ContentType: params.mimeType || 'application/octet-stream',
      })
    );
    return { storageProvider: settings.activeProvider, storageKey: key };
  }

  const key = params.localVault.saveBuffer(params.buffer, params.extension);
  return { storageProvider: 'local_private', storageKey: key };
}

export async function streamFileFromStorage(params: {
  vault: VaultStore;
  localVault: LocalPrivateVaultStorage;
  storageProvider: 'local_private' | 'r2' | 's3' | 'b2' | 'supabase';
  storageKey: string;
}): Promise<NodeJS.ReadableStream> {
  if (params.storageProvider === 'local_private') {
    return params.localVault.readStream(params.storageKey);
  }
  const providerMap: Record<string, string> = {
    r2: 'cloudflare_r2',
    s3: 'amazon_s3',
    b2: 'backblaze_b2',
    supabase: 'supabase_storage',
  };
  const active = params.vault.findActiveIntegrationByProvider(providerMap[params.storageProvider]);
  if (!active) {
    throw new Error(`Storage provider ${params.storageProvider} is no longer configured.`);
  }
  const { client, bucket } = buildS3Client(
    providerMap[params.storageProvider],
    active.config.publicConfig,
    active.secrets
  );
  const res = await client.send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: params.storageKey,
    })
  );
  if (!res.Body) {
    throw new Error('Remote storage returned empty object body.');
  }
  return res.Body as unknown as NodeJS.ReadableStream;
}

export async function deleteFileFromStorage(params: {
  vault: VaultStore;
  localVault: LocalPrivateVaultStorage;
  storageProvider: 'local_private' | 'r2' | 's3' | 'b2' | 'supabase';
  storageKey: string;
}): Promise<void> {
  if (params.storageProvider === 'local_private') {
    params.localVault.deleteFile(params.storageKey);
    return;
  }
  const providerMap: Record<string, string> = {
    r2: 'cloudflare_r2',
    s3: 'amazon_s3',
    b2: 'backblaze_b2',
    supabase: 'supabase_storage',
  };
  const active = params.vault.findActiveIntegrationByProvider(providerMap[params.storageProvider]);
  if (!active) return;
  try {
    const { client, bucket } = buildS3Client(
      providerMap[params.storageProvider],
      active.config.publicConfig,
      active.secrets
    );
    await client.send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: params.storageKey,
      })
    );
  } catch {
    // Ignore cleanup errors on already-removed bucket objects
  }
}
