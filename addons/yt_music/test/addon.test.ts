import assert from 'node:assert/strict';
import { test } from 'node:test';

import { YTMusicClient, parseYtConfig, type Fetcher } from '../src/client.js';
import { createYouTubeMusicAddon } from '../src/addon.js';

const config = {
  apiKey: 'test-key',
  visitorData: 'visitor',
  language: 'en',
  location: 'US',
  clientName: 'WEB_REMIX',
  clientVersion: '1.20250101.01.00',
};

interface FetchCall {
  url: URL;
  init: RequestInit;
}

function createTestAddon(
  respond: (url: URL, init: RequestInit) => unknown,
) {
  const calls: FetchCall[] = [];
  const fetcher: Fetcher = async (input, init = {}) => {
    const url = new URL(input);
    calls.push({ url, init });
    const body = respond(url, init);
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  const client = new YTMusicClient({ config, fetcher });
  return { addon: createYouTubeMusicAddon(client), calls };
}

function trackResponse(continuation?: string) {
  return {
    contents: [
      {
        musicResponsiveListItemRenderer: {
          flexColumns: [
            {
              musicResponsiveListItemFlexColumnRenderer: {
                text: {
                  runs: [
                    {
                      text: 'Example track',
                      navigationEndpoint: {
                        watchEndpoint: { videoId: 'video-123' },
                      },
                    },
                  ],
                },
              },
            },
          ],
          thumbnail: {
            thumbnails: [{ url: 'https://example.test/cover.jpg' }],
          },
          fixedColumns: [
            {
              musicResponsiveListItemFixedColumnRenderer: {
                text: { runs: [{ text: '3:12' }] },
              },
            },
          ],
        },
      },
    ],
    ...(continuation === undefined
      ? {}
      : {
          continuationContents: {
            musicShelfContinuation: {
              continuations: [
                { nextContinuationData: { continuation } },
              ],
            },
          },
        }),
  };
}

function requestBody(init: RequestInit): Record<string, unknown> {
  return JSON.parse(String(init.body)) as Record<string, unknown>;
}

test('parses YouTube Music configuration embedded in the home page', () => {
  const parsed = parseYtConfig(`
    <script>ytcfg.set({"INNERTUBE_API_KEY":"api-key","VISITOR_DATA":"visitor","HL":"fr","GL":"CA","INNERTUBE_CLIENT_NAME":"WEB_REMIX","INNERTUBE_CLIENT_VERSION":"1.2"});</script>
  `);
  assert.equal(parsed.apiKey, 'api-key');
  assert.equal(parsed.visitorData, 'visitor');
  assert.equal(parsed.language, 'fr');
  assert.equal(parsed.location, 'CA');
});

test('search returns normalized items with opaque item and continuation IDs', async () => {
  const { addon, calls } = createTestAddon(() =>
    trackResponse('search-next-token'),
  );
  const page = await addon.search({ query: 'example' });

  assert.equal(page.items.length, 1);
  assert.equal(page.items[0]?.title, 'Example track');
  assert.equal(page.items[0]?.durationMs, 192_000);
  assert.match(page.items[0]?.id ?? '', /^ytm1:/);
  assert.match(page.continuation ?? '', /^ytm1:/);
  assert.equal(new URL(calls[0]!.url).pathname, '/youtubei/v1/search');
  assert.equal(requestBody(calls[0]!.init).query, 'example');
});

test('generic continuation operation reuses its original endpoint and body', async () => {
  const { addon, calls } = createTestAddon((url) => {
    if (url.searchParams.has('continuation')) {
      assert.equal(url.searchParams.get('continuation'), 'search-next-token');
      return trackResponse();
    }
    return trackResponse('search-next-token');
  });
  const first = await addon.search({ query: 'example' });
  const page = await addon.invoke('getMoreItems', {
    continuation: first.continuation!,
  });

  assert.equal(calls.length, 2);
  assert.equal(calls[1]!.url.pathname, '/youtubei/v1/search');
  assert.equal(requestBody(calls[1]!.init).query, 'example');
  assert.equal((page as { items: unknown[] }).items.length, 1);
});

test('browse home and song details use provider requests behind opaque IDs', async () => {
  const { addon, calls } = createTestAddon((url, init) => {
    if (url.pathname.endsWith('/player')) {
      return {
        videoDetails: {
          videoId: 'video-123',
          title: 'Detailed track',
          author: 'Example artist',
          lengthSeconds: '200',
        },
      };
    }
    return trackResponse();
  });
  const page = await addon.browse({ category: 'home' });
  const item = page.items[0]!;
  const details = await addon.details({ itemId: item.id });

  assert.equal(requestBody(calls[0]!.init).browseId, 'FEmusic_home');
  assert.equal(requestBody(calls[1]!.init).videoId, 'video-123');
  assert.equal(details.title, 'Detailed track');
  assert.equal(details.subtitle, 'Example artist');
});

test('library and history operations preserve addon-owned paging data', async () => {
  const { addon, calls } = createTestAddon((url, init) => {
    const body = requestBody(init);
    if (url.pathname !== '/youtubei/v1/browse') return {};
    if (body.browseId === 'FEmusic_history') {
      return trackResponse('history-next-token');
    }
    return trackResponse();
  });

  const library = await addon.invoke('getLibrarySongs', {});
  const history = await addon.invoke('getHistory', {});

  assert.equal(requestBody(calls[0]!.init).browseId, 'FEmusic_liked_videos');
  assert.equal((library as { items: unknown[] }).items.length, 1);
  assert.equal((history as { sections: unknown[] }).sections.length, 0);
  assert.match((history as { continuation: string }).continuation, /^ytm1:/);
});

test('playlist import resolves the add-on-owned playlist target', async () => {
  const { addon, calls } = createTestAddon(() => ({
    header: {
      musicDetailHeaderRenderer: {
        title: { runs: [{ text: 'Imported playlist' }] },
      },
    },
  }));
  const playlist = `ytm1:${encodeURIComponent(
    JSON.stringify({
      kind: 'playlist',
      title: 'Playlist',
      playlistId: 'PL123',
      browseId: 'VLPL123',
    }),
  )}`;

  const result = await addon.invoke('importPlaylist', { playlist });

  assert.equal(requestBody(calls[0]!.init).browseId, 'VLPL123');
  assert.equal(
    (result as { item: { title: string } }).item.title,
    'Imported playlist',
  );
});

test('queue and playback statistics use the opaque track token', async () => {
  const { addon, calls } = createTestAddon(() => trackResponse());
  const first = await addon.search({ query: 'example' });
  const queue = await addon.invoke('getNextSongList', {
    videoId: first.items[0]!.id,
  });
  await addon.invoke('addPlayingStats', {
    itemId: first.items[0]!.id,
    timeMs: 1_500,
  });

  assert.equal(requestBody(calls[1]!.init).videoId, 'video-123');
  assert.equal((queue as { contents: unknown[] }).contents.length, 1);
  assert.equal(calls.at(-1)!.url.pathname, '/api/stats/watchtime');
  assert.equal(calls.at(-1)!.url.searchParams.get('docid'), 'video-123');
  assert.equal(calls.at(-1)!.url.searchParams.get('cmt'), '1.5');
});

test('playback history registers YouTube playback tracking', async () => {
  const { addon, calls } = createTestAddon((url) => {
    if (url.pathname.endsWith('/player')) {
      return {
        playbackTracking: {
          videostatsPlaybackUrl: {
            baseUrl: 'https://music.youtube.com/api/stats/playback',
          },
        },
      };
    }
    return trackResponse();
  });
  const track = (await addon.search({ query: 'example' })).items[0]!;

  const result = await addon.invoke('addYoutubeHistory', { itemId: track.id });

  assert.equal((result as { status: number }).status, 200);
  assert.equal(calls[1]!.url.pathname, '/youtubei/v1/player');
  assert.equal(calls[2]!.url.pathname, '/api/stats/playback');
  assert.equal(calls[2]!.url.searchParams.get('c'), 'WEB_REMIX');
  assert.equal(calls[2]!.url.searchParams.get('cpn')?.length, 16);
});

test('continuation tokens cannot choose arbitrary request endpoints', async () => {
  const { addon } = createTestAddon(() => ({}));
  const maliciousContinuation = `ytm1:${encodeURIComponent(
    JSON.stringify({
      kind: 'continuation',
      endpoint: 'https://example.test',
      body: {},
      token: 'token',
    }),
  )}`;

  await assert.rejects(
    addon.invoke('getMoreItems', { continuation: maliciousContinuation }),
    /Invalid YouTube Music continuation token/,
  );
});
