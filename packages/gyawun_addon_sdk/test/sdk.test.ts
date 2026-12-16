import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';

import {
  createAddonTestHarness,
  defineAddon,
  packGmx,
  toJsonValue,
} from '../src/index.js';
import type { AddonManifest, JsonValue } from '../src/types.js';

const manifest: AddonManifest = {
  id: 'test.catalog',
  name: 'Test Catalog',
  version: '1.0.0',
  apiVersion: 1,
  capabilities: ['catalog', 'network'],
  operations: ['echo'],
};

function createTestAddon() {
  return defineAddon({
    manifest,
    catalog: {
      async search({ query }) {
        return { items: [{ id: query, kind: 'track', title: query }] };
      },
      async browse({ category }) {
        return { items: [{ id: category, kind: 'playlist', title: category }] };
      },
      async details({ itemId }) {
        return { id: itemId, kind: 'track', title: 'Details' };
      },
      async playlistItems({ playlistId }) {
        return {
          items: [{ id: playlistId, kind: 'track', title: 'Playlist item' }],
        };
      },
    },
    rpc: {
      echo: (input: JsonValue) => input,
    },
  });
}

test('test harness forwards opaque catalog and operation data', async () => {
  const harness = createAddonTestHarness(createTestAddon());
  const opaque = { provider: { browseId: 'secret-to-host' } };

  assert.deepEqual(await harness.search({ query: 'jazz' }), {
    items: [{ id: 'jazz', kind: 'track', title: 'jazz' }],
  });
  assert.deepEqual(await harness.invoke('echo', opaque), opaque);
});

test('unknown operations are rejected', async () => {
  const addon = createTestAddon();
  await assert.rejects(() => addon.invoke('notDeclared', null), RangeError);
});

test('packGmx produces the exact two-file host package', () => {
  const archive = unzipSync(packGmx(manifest, 'globalThis.gyawunAddon = {};'));
  assert.deepEqual(Object.keys(archive).sort(), ['main.js', 'manifest.json']);
  assert.equal(strFromU8(archive['main.js']!), 'globalThis.gyawunAddon = {};');
  assert.deepEqual(JSON.parse(strFromU8(archive['manifest.json']!)), manifest);
});

test('operation results must be JSON serializable', async () => {
  assert.throws(() => toJsonValue(BigInt(1)), TypeError);
});
