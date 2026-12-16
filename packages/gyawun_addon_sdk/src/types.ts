export const ADDON_API_VERSION = 1 as const;

export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

export type CatalogItemKind = 'track' | 'album' | 'artist' | 'playlist';

export interface CatalogItem {
  id: string;
  kind: CatalogItemKind;
  title: string;
  subtitle?: string;
  thumbnailUrl?: string;
  durationMs?: number;
  playlistId?: string;
}

export interface CatalogPage {
  items: CatalogItem[];
  continuation?: string;
}

export interface StreamResource {
  uri: string;
  mimeType: string;
  headers?: Record<string, string>;
  expiresAt?: string;
}

export interface AddonManifest {
  id: string;
  name: string;
  version: string;
  apiVersion: typeof ADDON_API_VERSION;
  capabilities: string[];
  operations: string[];
  publisher?: string;
  source?: string;
}

export interface SearchRequest {
  query: string;
  continuation?: string;
}

export interface BrowseRequest {
  category: string;
  continuation?: string;
}

export interface DetailsRequest {
  itemId: string;
}

export interface PlaylistItemsRequest {
  playlistId: string;
  continuation?: string;
}

export interface ResolveStreamRequest {
  item: CatalogItem;
}

export interface AddonCatalog {
  search(input: SearchRequest): Promise<CatalogPage>;
  browse(input: BrowseRequest): Promise<CatalogPage>;
  details(input: DetailsRequest): Promise<CatalogItem>;
  playlistItems(input: PlaylistItemsRequest): Promise<CatalogPage>;
  resolveStream?(input: ResolveStreamRequest): Promise<StreamResource>;
}

export type AddonOperationHandler = (input: JsonValue) => unknown | Promise<unknown>;

export type AddonOperationHandlers = Record<string, AddonOperationHandler>;

export interface GyawunAddon extends AddonCatalog {
  readonly manifest: AddonManifest;
  invoke(operation: string, input: JsonValue): Promise<JsonValue>;
}

export type AddonManifestInput = Omit<AddonManifest, 'operations'> & {
  operations?: readonly string[];
};

export interface AddonDefinition {
  manifest: AddonManifestInput;
  catalog: AddonCatalog;
  rpc?: AddonOperationHandlers;
}
