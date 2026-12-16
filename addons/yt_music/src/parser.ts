import { toJsonValue } from '@gyawun/addon-sdk';
import type {
  CatalogItem,
  CatalogItemKind,
  JsonValue,
} from '@gyawun/addon-sdk';

import { encodeOpaque } from './opaque.js';

type RecordValue = Record<string, unknown>;

const rendererKeys = [
  'musicResponsiveListItemRenderer',
  'musicTwoRowItemRenderer',
  'musicMultiRowListItemRenderer',
  'playlistPanelVideoRenderer',
] as const;

const pageKinds: Record<string, CatalogItemKind> = {
  MUSIC_PAGE_TYPE_ARTIST: 'artist',
  MUSIC_PAGE_TYPE_ALBUM: 'album',
  MUSIC_PAGE_TYPE_PLAYLIST: 'playlist',
};

export function extractCatalogItems(value: unknown): CatalogItem[] {
  const items = new Map<string, CatalogItem>();
  visit(value, (record) => {
    for (const key of rendererKeys) {
      const renderer = asRecord(record[key]);
      if (renderer === undefined) continue;
      const item = catalogItemFromRenderer(renderer, key);
      if (item !== undefined) items.set(item.id, item);
    }
  });
  return [...items.values()];
}

export function extractContinuation(value: unknown): string | undefined {
  let continuation: string | undefined;
  visit(value, (record) => {
    continuation ??= stringAt(record, [
      'continuations',
      0,
      'nextContinuationData',
      'continuation',
    ]);
    continuation ??= stringAt(record, [
      'continuations',
      0,
      'nextRadioContinuationData',
      'continuation',
    ]);
    continuation ??= stringAt(record, [
      'continuationItemRenderer',
      'continuationEndpoint',
      'continuationCommand',
      'token',
    ]);
  });
  return continuation;
}

export function extractSections(
  value: unknown,
): Array<{ title?: string; items: CatalogItem[] }> {
  const sections: Array<{ title?: string; items: CatalogItem[] }> = [];
  visit(value, (record) => {
    const sectionList = asRecord(record.sectionListRenderer);
    if (sectionList === undefined || !Array.isArray(sectionList.contents)) {
      return;
    }
    for (const rawSection of sectionList.contents) {
      const section = asRecord(rawSection);
      if (section === undefined) continue;
      const title =
        firstStringAt(section, ['musicShelfRenderer', 'title', 'runs', 0, 'text']) ??
        firstStringAt(section, [
          'musicCarouselShelfRenderer',
          'header',
          'musicCarouselShelfBasicHeaderRenderer',
          'title',
          'runs',
          0,
          'text',
        ]) ??
        firstStringAt(section, ['gridRenderer', 'title', 'runs', 0, 'text']);
      const items = extractCatalogItems(section);
      if (items.length > 0) {
        sections.push({ ...(title === undefined ? {} : { title }), items });
      }
    }
  });
  return sections;
}

export function extractSuggestions(value: unknown): JsonValue[] {
  const suggestions: JsonValue[] = [];
  visit(value, (record) => {
    const suggestion = asRecord(record.searchSuggestionRenderer);
    if (suggestion !== undefined) {
      const query = firstStringAt(suggestion, [
        'navigationEndpoint',
        'searchEndpoint',
        'query',
      ]);
      if (query !== undefined) {
        suggestions.push(toJsonValue({ type: 'TEXT', query }));
      }
    }

    const itemRenderer = asRecord(record.musicResponsiveListItemRenderer);
    if (itemRenderer !== undefined) {
      const item = catalogItemFromRenderer(
        itemRenderer,
        'musicResponsiveListItemRenderer',
      );
      if (item !== undefined) suggestions.push(toJsonValue(item));
    }
  });
  return suggestions;
}

export function catalogItemFromPlayer(
  itemId: string,
  videoDetails: unknown,
): CatalogItem {
  const details = asRecord(videoDetails);
  if (details === undefined) {
    throw new TypeError('YouTube Music player response has no video details.');
  }
  const videoId = stringValue(details.videoId) ?? itemId;
  const title = stringValue(details.title);
  if (title === undefined || title.length === 0) {
    throw new TypeError('YouTube Music player response has no track title.');
  }
  const thumbnails = arrayAt(details, ['thumbnail', 'thumbnails']);
  const author = stringValue(details.author);
  const lengthSeconds = stringValue(details.lengthSeconds);
  return {
    id: encodeOpaque({ kind: 'track', videoId }),
    kind: 'track',
    title,
    ...(author === undefined ? {} : { subtitle: author }),
    ...(largestThumbnail(thumbnails) === undefined
      ? {}
      : { thumbnailUrl: largestThumbnail(thumbnails) }),
    ...(lengthSeconds === undefined
      ? {}
      : { durationMs: Number(lengthSeconds) * 1000 }),
  };
}

function catalogItemFromRenderer(
  renderer: RecordValue,
  rendererKey: string,
): CatalogItem | undefined {
  const flexColumns = arrayAt(renderer, ['flexColumns']) ?? [];
  const flexRuns = flexColumns
    .map((column) =>
      arrayAt(asRecord(column), [
        'musicResponsiveListItemFlexColumnRenderer',
        'text',
        'runs',
      ]),
    )
    .filter((runs): runs is unknown[] => runs !== undefined);
  const titleRun = asRecord(flexRuns[0]?.[0]);
  const firstTitle = stringValue(titleRun?.text);
  const title =
    firstTitle ??
    firstStringAt(renderer, ['title', 'runs', 0, 'text']) ??
    firstStringAt(renderer, ['longBylineText', 'runs', 0, 'text']);
  if (title === undefined || title.length === 0) return undefined;

  const firstRunEndpoint = asRecord(titleRun?.navigationEndpoint);
  const navigationEndpoint = asRecord(renderer.navigationEndpoint);
  const titleEndpoint = asRecord(
    asRecordAt(renderer, ['title', 'runs', 0])?.navigationEndpoint,
  );
  const endpoint =
    firstRunEndpoint ??
    titleEndpoint ??
    navigationEndpoint ??
    asRecordAt(renderer, ['onTap']) ??
    {};
  const watchEndpoint = asRecord(endpoint.watchEndpoint);
  const browseEndpoint = asRecord(endpoint.browseEndpoint);
  const videoId =
    stringValue(watchEndpoint?.videoId) ??
    stringAt(renderer, ['playlistItemData', 'videoId']) ??
    stringValue(renderer.videoId);
  const browseId = stringValue(browseEndpoint?.browseId);
  const rawPlaylistId =
    stringValue(watchEndpoint?.playlistId) ??
    stringValue(renderer.playlistId);
  const pageType =
    firstStringAt(browseEndpoint, [
      'browseEndpointContextSupportedConfigs',
      'browseEndpointContextMusicConfig',
      'pageType',
    ]) ??
    firstStringAt(watchEndpoint, [
      'watchEndpointMusicSupportedConfigs',
      'watchEndpointMusicConfig',
      'musicVideoType',
    ]);
  const kind = pageKinds[pageType ?? ''] ?? 'track';
  const itemData: Record<string, string> = {};
  if (videoId !== undefined) itemData.videoId = videoId;
  if (browseId !== undefined) itemData.browseId = browseId;
  if (rawPlaylistId !== undefined) itemData.playlistId = rawPlaylistId;
  if (pageType !== undefined) itemData.pageType = pageType;
  if (Object.keys(itemData).length === 0) {
    itemData.videoId = title;
  }

  const thumbnailCandidates =
    arrayAt(renderer, [
      'thumbnail',
      'musicThumbnailRenderer',
      'thumbnail',
      'thumbnails',
    ]) ??
    arrayAt(renderer, [
      'thumbnailRenderer',
      'musicThumbnailRenderer',
      'thumbnail',
      'thumbnails',
    ]) ??
    arrayAt(renderer, ['thumbnail', 'thumbnails']);
  const thumbnailUrl = largestThumbnail(thumbnailCandidates);
  const subtitle =
    flexRuns.length > 1
      ? flexRuns
          .slice(1)
          .flatMap((runs) => runs)
          .map((run) => stringValue(asRecord(run)?.text) ?? '')
          .join('')
          .trim()
      : firstStringAt(renderer, ['subtitle', 'runs', 0, 'text']);
  const durationText =
    firstStringAt(renderer, ['lengthText', 'runs', 0, 'text']) ??
    firstStringAt(renderer, ['fixedColumns', 0, 'musicResponsiveListItemFixedColumnRenderer', 'text', 'runs', 0, 'text']);
  const durationMs = parseDuration(durationText);
  const itemId = encodeOpaque({
    kind,
    title,
    renderer: rendererKey,
    ...itemData,
    endpoint: toJsonValue(endpoint),
  });
  const opaquePlaylistId =
    rawPlaylistId === undefined
      ? undefined
      : encodeOpaque({
          kind: 'playlist',
          playlistId: rawPlaylistId,
          browseId: browseId ?? '',
        });

  return {
    id: itemId,
    kind,
    title,
    ...(subtitle === undefined || subtitle.length === 0 ? {} : { subtitle }),
    ...(thumbnailUrl === undefined ? {} : { thumbnailUrl }),
    ...(durationMs === undefined ? {} : { durationMs }),
    ...(opaquePlaylistId === undefined ? {} : { playlistId: opaquePlaylistId }),
  };
}

function largestThumbnail(value: unknown[] | undefined): string | undefined {
  if (value === undefined) return undefined;
  for (let index = value.length - 1; index >= 0; index -= 1) {
    const thumbnail = asRecord(value[index]);
    const url = stringValue(thumbnail?.url);
    if (url !== undefined && /^https?:\/\//.test(url)) return url;
  }
  return undefined;
}

function parseDuration(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const pieces = value.split(':').map(Number);
  if (
    pieces.length < 2 ||
    pieces.length > 3 ||
    pieces.some((part) => !Number.isInteger(part) || part < 0)
  ) {
    return undefined;
  }
  const seconds = pieces.reduce((total, part) => total * 60 + part, 0);
  return seconds * 1000;
}

function visit(value: unknown, callback: (record: RecordValue) => void): void {
  if (Array.isArray(value)) {
    for (const item of value) visit(item, callback);
    return;
  }
  const record = asRecord(value);
  if (record === undefined) return;
  callback(record);
  for (const child of Object.values(record)) visit(child, callback);
}

function asRecord(value: unknown): RecordValue | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as RecordValue)
    : undefined;
}

function asRecordAt(value: unknown, path: readonly (string | number)[]) {
  return asRecord(valueAt(value, path));
}

function arrayAt(
  value: unknown,
  path: readonly (string | number)[],
): unknown[] | undefined {
  const result = valueAt(value, path);
  return Array.isArray(result) ? result : undefined;
}

function firstStringAt(
  value: unknown,
  path: readonly (string | number)[],
): string | undefined {
  const target = valueAt(value, path);
  if (typeof target === 'string') return target;
  const runs = asRecord(target)?.runs;
  if (!Array.isArray(runs)) return undefined;
  return runs
    .map((run) => stringValue(asRecord(run)?.text) ?? '')
    .join('');
}

function stringAt(
  value: unknown,
  path: readonly (string | number)[],
): string | undefined {
  return stringValue(valueAt(value, path));
}

function valueAt(
  value: unknown,
  path: readonly (string | number)[],
): unknown {
  let current = value;
  for (const key of path) {
    if (Array.isArray(current) && typeof key === 'number') {
      current = current[key];
    } else {
      current = asRecord(current)?.[String(key)];
    }
  }
  return current;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}
