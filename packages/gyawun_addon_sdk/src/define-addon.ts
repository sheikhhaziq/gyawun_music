import {
  ADDON_API_VERSION,
  type AddonDefinition,
  type AddonManifest,
  type AddonOperationHandlers,
  type GyawunAddon,
  type JsonValue,
} from './types.js';

const operationNamePattern = /^[a-z][A-Za-z0-9._-]{0,63}$/;
const addonIdPattern = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const semverPattern =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/;

export function defineAddon(definition: AddonDefinition): GyawunAddon {
  const rpc: AddonOperationHandlers = definition.rpc ?? {};
  const operationNames = Object.keys(rpc).sort();
  const declaredNames = [...(definition.manifest.operations ?? [])].sort();
  if (
    definition.manifest.operations !== undefined &&
    (declaredNames.length !== operationNames.length ||
      declaredNames.some((name, index) => name !== operationNames[index]))
  ) {
    throw new TypeError(
      'Manifest operations must match the add-on RPC handlers.',
    );
  }

  const manifest: AddonManifest = {
    ...definition.manifest,
    apiVersion: ADDON_API_VERSION,
    operations: operationNames,
  };
  validateManifest(manifest);

  return Object.freeze({
    manifest: Object.freeze(manifest),
    ...definition.catalog,
    invoke: async (operation: string, input: JsonValue) => {
      const handler = rpc[operation];
      if (handler === undefined) {
        throw new RangeError(`Undeclared add-on operation: ${operation}`);
      }
      const result = await handler(input);
      return toJsonValue(result);
    },
  });
}

export function validateManifest(manifest: AddonManifest): void {
  if (!addonIdPattern.test(manifest.id)) {
    throw new TypeError('Add-on id must be a lowercase identifier.');
  }
  if (!manifest.name.trim() || manifest.name.length > 80) {
    throw new TypeError('Add-on name must contain 1 to 80 characters.');
  }
  if (!semverPattern.test(manifest.version)) {
    throw new TypeError('Add-on version must use semantic versioning.');
  }
  if (manifest.apiVersion !== ADDON_API_VERSION) {
    throw new TypeError(`Unsupported add-on API version: ${manifest.apiVersion}`);
  }
  if (
    !manifest.capabilities.includes('catalog') ||
    !manifest.capabilities.includes('network')
  ) {
    throw new TypeError('Add-ons must declare catalog and network capabilities.');
  }
  if (manifest.operations.length > 128) {
    throw new TypeError('Add-ons may declare at most 128 operations.');
  }
  const uniqueOperations = new Set<string>();
  for (const operation of manifest.operations) {
    if (!operationNamePattern.test(operation) || uniqueOperations.has(operation)) {
      throw new TypeError(`Invalid or duplicate add-on operation: ${operation}`);
    }
    uniqueOperations.add(operation);
  }
}

export function toJsonValue(value: unknown): JsonValue {
  let encoded: string | undefined;
  try {
    encoded = JSON.stringify(value);
  } catch (error) {
    throw new TypeError('Add-on operation results must be JSON serializable.', {
      cause: error,
    });
  }
  if (encoded === undefined) {
    throw new TypeError('Add-on operation results must be JSON serializable.');
  }
  return JSON.parse(encoded) as JsonValue;
}

declare global {
  var gyawunAddon: GyawunAddon | undefined;
}

export function registerAddon(addon: GyawunAddon): void {
  globalThis.gyawunAddon = addon;
}
