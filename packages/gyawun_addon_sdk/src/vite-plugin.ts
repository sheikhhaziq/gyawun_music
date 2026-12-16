import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';

import { packGmx } from './package.js';
import type { AddonManifest } from './types.js';

export function gyawunAddonPlugin(manifest: AddonManifest): Plugin {
  let config: ResolvedConfig | undefined;

  return {
    name: 'gyawun-addon-package',
    apply: 'build',
    configResolved(resolvedConfig) {
      config = resolvedConfig;
    },
    async closeBundle() {
      if (config === undefined) {
        throw new Error('Vite configuration was not resolved.');
      }
      const outputDirectory = resolve(config.root, config.build.outDir);
      const mainJs = await readFile(join(outputDirectory, 'main.js'), 'utf8');
      const manifestJson = `${JSON.stringify(manifest, null, 2)}\n`;
      const archive = packGmx(manifest, mainJs);

      await writeFile(join(outputDirectory, 'manifest.json'), manifestJson);
      await writeFile(
        join(outputDirectory, `${manifest.id}.gmx`),
        archive,
      );
    },
  };
}
