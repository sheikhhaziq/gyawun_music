import { strToU8, zipSync } from 'fflate';

import { validateManifest } from './define-addon.js';
import type { AddonManifest } from './types.js';

export function packGmx(manifest: AddonManifest, mainJs: string): Uint8Array {
  validateManifest(manifest);
  const manifestBytes = strToU8(`${JSON.stringify(manifest, null, 2)}\n`);
  const mainJsBytes = strToU8(mainJs);
  if (manifestBytes.byteLength > 64 * 1024) {
    throw new RangeError('Add-on manifest exceeds the 64 KiB limit.');
  }
  if (mainJsBytes.byteLength > 2 * 1024 * 1024) {
    throw new RangeError('Add-on entrypoint exceeds the 2 MiB limit.');
  }

  const archive = zipSync(
    {
      'manifest.json': manifestBytes,
      'main.js': mainJsBytes,
    },
    { level: 0 },
  );
  if (archive.byteLength > 8 * 1024 * 1024) {
    throw new RangeError('Add-on package exceeds the 8 MiB limit.');
  }
  return archive;
}
