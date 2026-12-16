import type { GyawunAddon, JsonValue } from './types.js';

export function createAddonTestHarness(addon: GyawunAddon) {
  return Object.freeze({
    manifest: addon.manifest,
    search: (input: Parameters<GyawunAddon['search']>[0]) => addon.search(input),
    browse: (input: Parameters<GyawunAddon['browse']>[0]) => addon.browse(input),
    details: (input: Parameters<GyawunAddon['details']>[0]) =>
      addon.details(input),
    playlistItems: (input: Parameters<GyawunAddon['playlistItems']>[0]) =>
      addon.playlistItems(input),
    invoke: (operation: string, input: JsonValue) =>
      addon.invoke(operation, input),
  });
}
