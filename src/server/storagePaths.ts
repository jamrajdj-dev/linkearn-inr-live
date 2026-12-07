import fs from 'node:fs';
import path from 'node:path';

function canEnsureWritableDir(dirPath: string): boolean {
  try {
    fs.mkdirSync(dirPath, { recursive: true, mode: 0o700 });
    fs.accessSync(dirPath, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export function resolveVaultDir(): string {
  const explicitVault = process.env.LINKEARN_VAULT_DIR?.trim();
  if (explicitVault) {
    return path.resolve(explicitVault);
  }

  const explicitDataDir = process.env.LINKEARN_DATA_DIR?.trim();
  if (explicitDataDir) {
    return path.resolve(explicitDataDir, 'vault');
  }

  const renderDiskPath = process.env.RENDER_DISK_PATH?.trim();
  if (renderDiskPath) {
    return path.resolve(renderDiskPath, 'linkearn-vault');
  }

  // On Render / Docker deployments where a persistent disk is mounted at /var/data
  if (fs.existsSync('/var/data') && canEnsureWritableDir('/var/data/linkearn-vault')) {
    return '/var/data/linkearn-vault';
  }

  return path.resolve(process.cwd(), '.linkearn-vault');
}

export function resolveUploadsDir(): string {
  const explicitUploads = process.env.LINKEARN_UPLOADS_DIR?.trim();
  if (explicitUploads) {
    return path.resolve(explicitUploads);
  }

  const explicitDataDir = process.env.LINKEARN_DATA_DIR?.trim();
  if (explicitDataDir) {
    return path.resolve(explicitDataDir, 'uploads');
  }

  const renderDiskPath = process.env.RENDER_DISK_PATH?.trim();
  if (renderDiskPath) {
    return path.resolve(renderDiskPath, 'linkearn-uploads');
  }

  if (fs.existsSync('/var/data') && canEnsureWritableDir('/var/data/linkearn-uploads')) {
    return '/var/data/linkearn-uploads';
  }

  return path.resolve(process.cwd(), '.linkearn-uploads');
}
