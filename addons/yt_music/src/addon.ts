import {
  defineAddon,
  type AddonOperationHandlers,
  type BrowseRequest,
  type CatalogItem,
  type CatalogPage,
  type JsonValue,
  type SearchRequest,
} from '@gyawun/addon-sdk';

import { YTMusicClient, type YTMusicConfig } from './client.js';
import { addonManifest } from './manifest.js';
import {
  asObject,
  decodeOpaque,
  encodeOpaque,
} from './opaque.js';
import {
  catalogItemFromPlayer,
  extractCatalogItems,
  extractContinuation,
  extractSections,
  extractSuggestions,
} from './parser.js';

const homeBrowseId = 'FEmusic_home';
const continuationKind = 'continuation';

interface ContinuationToken {
  kind: typeof continuationKind;
  endpoint: string;
  body: Record<string, JsonValue>;
  token: string;
}

interface ItemToken {
  kind: string;
  title?: string;
  videoId?: string;
  browseId?: string;
  playlistId?: string;
  endpoint?: JsonValue;
}

export function createYouTubeMusicAddon(client = new YTMusicClient()) {
  const catalog = {
    search: (input: SearchRequest) => searchCatalog(client, input),
    browse: (input: BrowseRequest) => browseCatalog(client, input),
    details: (input: { itemId: string }) => getDetails(client, input.itemId),
    playlistItems: (input: {
      playlistId: string;
      continuation?: string;
    }) => getPlaylistItems(client, input.playlistId, input.continuation),
  };

  const rpc = {
    getConfig: async () => ({ ...(await client.getConfig()) }),
    refreshContext: () => {
      client.refreshContext();
      return null;
    },
    updateConfig: async (input: JsonValue) => {
      const values = inputRecord(input);
      return {
        ...(await client.updateConfig({
          visitorData: optionalString(values, 'visitorData'),
          language: optionalString(values, 'language'),
          location: optionalString(values, 'location'),
          apiKey: optionalString(values, 'apiKey'),
          clientName: optionalString(values, 'clientName'),
          clientVersion: optionalString(values, 'clientVersion'),
        })),
      };
    },
    getSearchSuggestions: (input: JsonValue) =>
      getSearchSuggestions(client, input),
    searchAdvanced: (input: JsonValue) => searchAdvanced(client, input),
    browsePage: (input: JsonValue) => browsePage(client, input),
    getMoreItems: (input: JsonValue) => getMoreItems(client, input),
    getLibrarySongs: (input: JsonValue) =>
      getLibraryPage(client, input, 'FEmusic_liked_videos'),
    getLibraryAlbums: (input: JsonValue) =>
      getLibraryPage(client, input, 'FEmusic_liked_albums'),
    getLibraryArtists: (input: JsonValue) =>
      getLibraryPage(client, input, 'FEmusic_library_corpus_track_artists'),
    getLibraryPlaylists: (input: JsonValue) =>
      getLibraryPage(client, input, 'FEmusic_liked_playlists'),
    getLibrarySubscriptions: (input: JsonValue) =>
      getLibraryPage(client, input, 'FEmusic_library_corpus_artists'),
    importPlaylist: (input: JsonValue) => importPlaylist(client, input),
    getHistory: (input: JsonValue) => getHistory(client, input),
    getNextSongList: (input: JsonValue) => getNextSongList(client, input),
    addYoutubeHistory: (input: JsonValue) => addYoutubeHistory(client, input),
    addPlayingStats: (input: JsonValue) => addPlayingStats(client, input),
  } satisfies AddonOperationHandlers;

  return defineAddon({
    manifest: addonManifest,
    catalog,
    rpc,
  });
}

async function searchCatalog(
  client: YTMusicClient,
  input: SearchRequest,
): Promise<CatalogPage> {
  const continuation = input.continuation
    ? decodeContinuation(input.continuation, 'search')
    : undefined;
  const searchParams = getSearchParams();
  const body: Record<string, JsonValue> = continuation?.body ?? {
    query: input.query,
    ...(searchParams === undefined ? {} : { params: searchParams }),
  };
  const response = await client.request(
    'search',
    body,
    continuationParams(continuation),
  );
  return makePage(response, 'search', body);
}

async function browseCatalog(
  client: YTMusicClient,
  input: BrowseRequest,
): Promise<CatalogPage> {
  const continuation = input.continuation
    ? decodeContinuation(input.continuation, 'browse')
    : undefined;
  const body =
    continuation?.body ??
    ({
      browseId: browseIdFromCategory(input.category),
    } satisfies Record<string, JsonValue>);
  const response = await client.request(
    'browse',
    body,
    continuationParams(continuation),
  );
  return makePage(response, 'browse', body);
}

async function getDetails(
  client: YTMusicClient,
  itemId: string,
): Promise<CatalogItem> {
  const token = decodeItemToken(itemId);
  if (token.videoId !== undefined) {
    const response = await client.request('player', { videoId: token.videoId });
    const videoDetails = path(response, ['videoDetails']);
    return catalogItemFromPlayer(itemId, videoDetails);
  }
  if (token.browseId !== undefined) {
    const response = await client.request('browse', {
      browseId: token.browseId,
    });
    const items = extractCatalogItems(response);
    const matching = items.find((item) => item.id === itemId);
    if (matching !== undefined) return matching;
    const original = itemFromToken(itemId, token);
    return {
      ...original,
      title:
        stringPath(response, [
          'header',
          'musicDetailHeaderRenderer',
          'title',
          'runs',
          0,
          'text',
        ]) ?? original.title,
    };
  }
  throw new TypeError('Catalog item cannot be opened by this add-on.');
}

async function getPlaylistItems(
  client: YTMusicClient,
  playlistId: string,
  continuationToken?: string,
): Promise<CatalogPage> {
  const token = decodeItemToken(playlistId);
  const continuation = continuationToken
    ? decodeContinuation(continuationToken, 'browse')
    : undefined;
  const body: Record<string, JsonValue> = continuation?.body ?? (
    token.browseId !== undefined
      ? { browseId: token.browseId }
      : token.playlistId === undefined
        ? {}
        : { playlistId: token.playlistId }
  );
  if (body.playlistId === undefined && body.browseId === undefined) {
    throw new TypeError('Playlist token contains no playlist target.');
  }
  const response = await client.request(
    'browse',
    body,
    continuationParams(continuation),
  );
  return makePage(response, 'browse', body);
}

async function getSearchSuggestions(
  client: YTMusicClient,
  input: JsonValue,
): Promise<JsonValue[]> {
  const query = requiredString(inputRecord(input), 'query');
  if (query.trim().length === 0) return [];
  const response = await client.request('music/get_search_suggestions', {
    input: query,
  });
  return extractSuggestions(response);
}

async function searchAdvanced(
  client: YTMusicClient,
  input: JsonValue,
): Promise<CatalogPage> {
  const values = inputRecord(input);
  const query = requiredString(values, 'query');
  const filter = optionalString(values, 'filter');
  const scope = optionalString(values, 'scope');
  const ignoreSpelling = optionalBoolean(values, 'ignoreSpelling') ?? true;
  const continuation = optionalString(values, 'continuation');
  const token = continuation
    ? decodeContinuation(continuation, 'search')
    : undefined;
  const body =
    token?.body ??
    ({
      query,
      ...(getSearchParams(filter, scope, ignoreSpelling) === undefined
        ? {}
        : { params: getSearchParams(filter, scope, ignoreSpelling)! }),
    } satisfies Record<string, JsonValue>);
  const response = await client.request(
    'search',
    body,
    continuationParams(token),
  );
  return makePage(response, 'search', body);
}

async function browsePage(
  client: YTMusicClient,
  input: JsonValue,
): Promise<unknown> {
  const values = inputRecord(input);
  const target = optionalString(values, 'target');
  const continuation = optionalString(values, 'continuation');
  const page = continuation
    ? decodeContinuation(continuation, 'browse')
    : undefined;
  const browseId =
    page?.body.browseId ??
    (target === undefined ? homeBrowseId : browseIdFromCategory(target));
  const body = page?.body ?? { browseId };
  const response = await client.request(
    'browse',
    body,
    continuationParams(page),
  );
  const next = extractContinuation(response);
  return {
    header: normalizeHeader(response),
    sections: extractSections(response),
    continuation:
      next === undefined
        ? null
        : makeContinuation('browse', body, next),
  };
}

async function getMoreItems(
  client: YTMusicClient,
  input: JsonValue,
): Promise<CatalogPage> {
  const continuation = requiredString(inputRecord(input), 'continuation');
  const token = decodeContinuation(continuation);
  const response = await client.request(
    token.endpoint,
    token.body,
    continuationParams(token),
  );
  return makePage(response, token.endpoint, token.body);
}

async function getLibraryPage(
  client: YTMusicClient,
  input: JsonValue,
  browseId: string,
): Promise<CatalogPage> {
  const continuation = optionalString(inputRecord(input), 'continuation');
  const token = continuation
    ? decodeContinuation(continuation, 'browse')
    : undefined;
  const body = token?.body ?? { browseId };
  const response = await client.request(
    'browse',
    body,
    continuationParams(token),
  );
  return makePage(response, 'browse', body);
}

async function importPlaylist(
  client: YTMusicClient,
  input: JsonValue,
): Promise<JsonValue> {
  const tokenValue = requiredString(inputRecord(input), 'playlist');
  const token = decodeItemToken(tokenValue);
  const browseId =
    token.browseId ??
    (token.playlistId === undefined ? undefined : `VL${token.playlistId}`);
  if (browseId === undefined) {
    throw new TypeError('Playlist token contains no browse target.');
  }
  const response = await client.request('browse', { browseId });
  const item = itemFromToken(tokenValue, token);
  const title =
    stringPath(response, [
      'header',
      'musicDetailHeaderRenderer',
      'title',
      'runs',
      0,
      'text',
    ]) ?? item.title;
  const continuation = extractContinuation(response);
  return {
    item: { ...item, title },
    ...(continuation === undefined
      ? {}
      : { continuation: makeContinuation('browse', { browseId }, continuation) }),
  };
}

async function getHistory(
  client: YTMusicClient,
  input: JsonValue,
): Promise<unknown> {
  const continuation = optionalString(inputRecord(input), 'continuation');
  const token = continuation
    ? decodeContinuation(continuation, 'browse')
    : undefined;
  const body = token?.body ?? { browseId: 'FEmusic_history' };
  const response = await client.request(
    'browse',
    body,
    continuationParams(token),
  );
  const next = extractContinuation(response);
  return {
    sections: extractSections(response),
    continuation: next === undefined ? null : makeContinuation('browse', body, next),
  };
}

async function getNextSongList(
  client: YTMusicClient,
  input: JsonValue,
): Promise<unknown> {
  const values = inputRecord(input);
  const videoId = optionalString(values, 'videoId');
  const playlistId = optionalString(values, 'playlistId');
  const continuation = optionalString(values, 'continuation');
  const radio = optionalBoolean(values, 'radio') ?? false;
  const shuffle = optionalBoolean(values, 'shuffle') ?? false;
  const token = continuation
    ? decodeContinuation(continuation, 'next')
    : undefined;
  const body: Record<string, JsonValue> = token?.body ?? {
    enablePersistentPlaylistPanel: true,
    isAudioOnly: true,
    tunerSettingValue: 'AUTOMIX_SETTING_NORMAL',
  };

  if (videoId !== undefined) {
    const item = decodeItemToken(videoId);
    if (item.videoId !== undefined) body.videoId = item.videoId;
  }
  if (playlistId !== undefined) {
    const playlist = decodeItemToken(playlistId);
    if (playlist.playlistId !== undefined) body.playlistId = playlist.playlistId;
    if (playlist.browseId !== undefined) body.playlistId = playlist.browseId;
  }
  if (shuffle) body.params = 'wAEB8gECKAE%3D';
  if (radio) body.params = 'wAEB';
  const params = optionalString(values, 'params');
  if (params !== undefined) body.params = params;
  if (videoId === undefined && playlistId === undefined && token === undefined) {
    return { contents: [], continuation: null };
  }

  const response = await client.request(
    'next',
    body,
    continuationParams(token),
  );
  const items = extractCatalogItems(response);
  const next = extractContinuation(response);
  return {
    contents: items,
    continuation:
      next === undefined ? null : makeContinuation('next', body, next),
  };
}

async function addYoutubeHistory(
  client: YTMusicClient,
  input: JsonValue,
): Promise<JsonValue> {
  const values = inputRecord(input);
  const itemId = requiredString(values, 'itemId');
  const item = decodeItemToken(itemId);
  if (item.videoId === undefined) {
    throw new TypeError('History requires a track item.');
  }
  const response = await client.request('player', {
    videoId: item.videoId,
    playbackContext: {
      contentPlaybackContext: {
        signatureTimestamp: Math.floor(Date.now() / 86_400_000) - 1,
      },
    },
  });
  const trackingUrl = stringPath(response, [
    'playbackTracking',
    'videostatsPlaybackUrl',
    'baseUrl',
  ]);
  if (trackingUrl === undefined) {
    throw new Error('YouTube Music did not return a playback tracking URL.');
  }
  const url = new URL(trackingUrl);
  url.searchParams.set('ver', '2');
  url.searchParams.set('c', 'WEB_REMIX');
  url.searchParams.set('cpn', createCpn());
  const result = await client.get(url.toString());
  return { status: result.status };
}

async function addPlayingStats(
  client: YTMusicClient,
  input: JsonValue,
): Promise<JsonValue> {
  const values = inputRecord(input);
  const itemId = requiredString(values, 'itemId');
  const item = decodeItemToken(itemId);
  if (item.videoId === undefined) {
    throw new TypeError('Playing stats require a track item.');
  }
  const timeMs = requiredNumber(values, 'timeMs');
  if (timeMs < 0) throw new RangeError('timeMs cannot be negative.');
  const url = new URL('/api/stats/watchtime', 'https://music.youtube.com');
  url.searchParams.set('ns', 'yt');
  url.searchParams.set('ver', '2');
  url.searchParams.set('c', 'WEB_REMIX');
  url.searchParams.set('cmt', String(timeMs / 1000));
  url.searchParams.set('docid', item.videoId);
  const response = await client.get(url.toString());
  return { status: response.status };
}

function makePage(
  response: Record<string, unknown>,
  endpoint: string,
  body: Record<string, JsonValue>,
): CatalogPage {
  const continuation = extractContinuation(response);
  return {
    items: extractCatalogItems(response),
    ...(continuation === undefined
      ? {}
      : { continuation: makeContinuation(endpoint, body, continuation) }),
  };
}

function makeContinuation(
  endpoint: string,
  body: Record<string, JsonValue>,
  token: string,
): string {
  return encodeOpaque({
    kind: continuationKind,
    endpoint,
    body,
    token,
  });
}

function decodeContinuation(
  value: string,
  expectedEndpoint?: string,
): ContinuationToken {
  const token = asObject(decodeOpaque(value));
  if (
    token.kind !== continuationKind ||
    typeof token.endpoint !== 'string' ||
    !['browse', 'search', 'next'].includes(token.endpoint) ||
    typeof token.token !== 'string' ||
    token.body === null ||
    Array.isArray(token.body) ||
    typeof token.body !== 'object'
  ) {
    throw new TypeError('Invalid YouTube Music continuation token.');
  }
  if (expectedEndpoint !== undefined && token.endpoint !== expectedEndpoint) {
    throw new TypeError(
      `Continuation token is for ${token.endpoint}, not ${expectedEndpoint}.`,
    );
  }
  return {
    kind: continuationKind,
    endpoint: token.endpoint,
    body: token.body,
    token: token.token,
  };
}

function continuationParams(
  token: ContinuationToken | undefined,
): Record<string, string> {
  return token === undefined
    ? {}
    : { ctoken: token.token, continuation: token.token };
}

function browseIdFromCategory(category: string): string {
  if (category === 'home') return homeBrowseId;
  const token = asObject(decodeOpaque(category));
  if (typeof token.browseId !== 'string') {
    throw new TypeError('Browse category is not a valid add-on token.');
  }
  return token.browseId;
}

function decodeItemToken(value: string): ItemToken {
  const token = asObject(decodeOpaque(value));
  if (typeof token.kind !== 'string') {
    throw new TypeError('Invalid YouTube Music item token.');
  }
  const decoded: ItemToken = { kind: token.kind };
  if (typeof token.title === 'string') decoded.title = token.title;
  if (typeof token.videoId === 'string') decoded.videoId = token.videoId;
  if (typeof token.browseId === 'string') decoded.browseId = token.browseId;
  if (typeof token.playlistId === 'string') decoded.playlistId = token.playlistId;
  if (token.endpoint !== undefined) decoded.endpoint = token.endpoint;
  return decoded;
}

function itemFromToken(itemId: string, token: ItemToken): CatalogItem {
  const title =
    token.title ?? token.videoId ?? token.browseId ?? token.playlistId ?? itemId;
  const kind =
    token.kind === 'album' || token.kind === 'artist' || token.kind === 'playlist'
      ? token.kind
      : 'track';
  return { id: itemId, kind, title };
}

function normalizeHeader(response: Record<string, unknown>): JsonValue {
  const header = path(response, ['header']);
  const record = isRecord(header) ? header : {};
  const renderer =
    record.musicDetailHeaderRenderer ??
    record.musicImmersiveHeaderRenderer ??
    record.musicResponsiveHeaderRenderer ??
    record.musicVisualHeaderRenderer ??
    record.musicHeaderRenderer;
  if (!isRecord(renderer)) return null;
  return {
    title: stringPath(renderer, ['title', 'runs', 0, 'text']) ?? '',
    subtitle:
      stringPath(renderer, ['subtitle', 'runs', 0, 'text']) ??
      stringPath(renderer, ['straplineTextOne', 'runs', 0, 'text']) ??
      '',
  };
}

function getSearchParams(
  filter?: string,
  scope?: string,
  ignoreSpelling = true,
): string | undefined {
  const filters = [
    'albums',
    'artists',
    'playlists',
    'community_playlists',
    'featured_playlists',
    'songs',
    'videos',
  ];
  const scopes = ['library', 'uploads'];
  if (filter !== undefined && !filters.includes(filter)) {
    throw new TypeError(`Invalid search filter: ${filter}`);
  }
  if (scope !== undefined && !scopes.includes(scope)) {
    throw new TypeError(`Invalid search scope: ${scope}`);
  }
  if (scope === 'uploads' && filter !== undefined) {
    throw new TypeError('Search filters are not supported for uploads.');
  }

  let param1 = '';
  let param2 = '';
  let param3 = '';
  if (scope === 'uploads') return 'agIYAw%3D%3D';
  if (scope === 'library') {
    if (filter === undefined) return 'agIYBA%3D%3D';
    param1 = 'EgWKAQ';
    param2 = searchFilterParam(filter);
    param3 = 'AWoKEAUQCRADEAoYBA%3D%3D';
  } else if (filter === 'playlists') {
    return ignoreSpelling
      ? 'Eg-KAQwIABAAGAAgACgBMABCAggBagoQBBADEAkQBRAK'
      : 'Eg-KAQwIABAAGAAgACgBMABqChAEEAMQCRAFEAo%3D';
  } else if (filter?.endsWith('playlists')) {
    param1 = 'EgeKAQQoA';
    param2 = filter === 'featured_playlists' ? 'Dg' : 'EA';
    param3 = ignoreSpelling
      ? 'BQgIIAWoMEA4QChADEAQQCRAF'
      : 'BagwQDhAKEAMQBBAJEAU%3D';
  } else if (filter !== undefined) {
    param1 = 'EgWKAQ';
    param2 = searchFilterParam(filter);
    param3 = ignoreSpelling
      ? 'AUICCAFqDBAOEAoQAxAEEAkQBQ%3D%3D'
      : 'AWoMEA4QChADEAQQCRAF';
  } else if (ignoreSpelling) {
    return 'EhGKAQ4IARABGAEgASgAOAFAAUICCAE%3D';
  } else {
    return undefined;
  }
  return `${param1}${param2}${param3}`;
}

function searchFilterParam(filter: string): string {
  const filterParams: Record<string, string> = {
    songs: 'II',
    videos: 'IQ',
    albums: 'IY',
    artists: 'Ig',
    playlists: 'Io',
  };
  const result = filterParams[filter];
  if (result === undefined) {
    throw new TypeError(`Unsupported search filter: ${filter}`);
  }
  return result;
}

function inputRecord(input: JsonValue): Record<string, JsonValue> {
  if (input === null || Array.isArray(input) || typeof input !== 'object') {
    throw new TypeError('Addon operation input must be an object.');
  }
  return input;
}

function requiredString(
  values: Record<string, JsonValue>,
  key: string,
): string {
  const value = values[key];
  if (typeof value !== 'string' || value.length === 0) {
    throw new TypeError(`${key} must be a non-empty string.`);
  }
  return value;
}

function optionalString(
  values: Record<string, JsonValue>,
  key: string,
): string | undefined {
  const value = values[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new TypeError(`${key} must be a string.`);
  return value;
}

function optionalBoolean(
  values: Record<string, JsonValue>,
  key: string,
): boolean | undefined {
  const value = values[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'boolean') throw new TypeError(`${key} must be a boolean.`);
  return value;
}

function requiredNumber(values: Record<string, JsonValue>, key: string): number {
  const value = values[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${key} must be a finite number.`);
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function path(value: unknown, keys: readonly (string | number)[]): unknown {
  let current = value;
  for (const key of keys) {
    if (Array.isArray(current) && typeof key === 'number') {
      current = current[key];
    } else if (isRecord(current)) {
      current = current[String(key)];
    } else {
      return undefined;
    }
  }
  return current;
}

function stringPath(
  value: unknown,
  keys: readonly (string | number)[],
): string | undefined {
  const result = path(value, keys);
  return typeof result === 'string' ? result : undefined;
}

function createCpn(): string {
  const alphabet =
    'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_';
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues !== undefined) {
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
  }
  return Array.from(
    { length: 16 },
    () => alphabet[Math.floor(Math.random() * alphabet.length)],
  ).join('');
}

export type { YTMusicConfig };
