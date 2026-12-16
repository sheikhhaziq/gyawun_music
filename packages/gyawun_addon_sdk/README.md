# Gyawun Add-on SDK

The SDK provides the TypeScript contracts, validation, test harness, and `.gmx`
packaging helpers for Gyawun add-ons.

```ts
import { defineAddon, registerAddon } from '@gyawun/addon-sdk';

const addon = defineAddon({
  manifest: {
    id: 'example.catalog',
    name: 'Example Catalog',
    version: '1.0.0',
    apiVersion: 1,
    capabilities: ['catalog', 'network'],
  },
  catalog: {
    async search({ query }) {
      return { items: [] };
    },
    async browse() {
      return { items: [] };
    },
    async details({ itemId }) {
      return { id: itemId, kind: 'track', title: itemId };
    },
    async playlistItems() {
      return { items: [] };
    },
  },
  rpc: {
    async providerOperation(input) {
      return { input };
    },
  },
});

registerAddon(addon);
```

Declared RPC names are derived from `rpc` and validated against any
`manifest.operations` list supplied by the add-on. RPC inputs and results cross
the host boundary as JSON values. Keep provider-specific state and tokens in the
add-on; catalog item IDs and continuations can be opaque strings.

Use `createAddonTestHarness(addon)` to exercise catalog methods and operations
without a host. `packGmx(manifest, mainJs)` creates the runtime-compatible ZIP
containing only `manifest.json` and `main.js`. For Vite builds, install the
`gyawunAddonPlugin(manifest)` plugin from `@gyawun/addon-sdk/vite`; the bundle
must register itself as `globalThis.gyawunAddon`.
