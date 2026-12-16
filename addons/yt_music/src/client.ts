export interface YTMusicConfig {
  visitorData: string;
  language: string;
  location: string;
  apiKey: string;
  clientName: string;
  clientVersion: string;
}

export type Fetcher = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface YTMusicClientOptions {
  fetcher?: Fetcher;
  config?: Partial<YTMusicConfig>;
}

const baseUrl = 'https://music.youtube.com';
const defaultHeaders = {
  Accept: '*/*',
  'Content-Type': 'application/json',
  Origin: baseUrl,
  Cookie: 'CONSENT=YES+1',
};

export class YTMusicClient {
  private readonly fetcher: Fetcher;
  private config?: YTMusicConfig;

  constructor(options: YTMusicClientOptions = {}) {
    this.fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis);
    if (options.config?.apiKey) {
      this.config = makeConfig(options.config);
    }
  }

  async getConfig(): Promise<YTMusicConfig> {
    if (this.config !== undefined) return { ...this.config };
    const response = await this.fetcher(`${baseUrl}/`, {
      method: 'GET',
      headers: defaultHeaders,
    });
    if (!response.ok) {
      throw new Error(`YouTube Music config request failed (${response.status}).`);
    }
    this.config = parseYtConfig(await response.text());
    return { ...this.config };
  }

  async updateConfig(config: Partial<YTMusicConfig>): Promise<YTMusicConfig> {
    this.config = makeConfig({ ...(await this.getConfig()), ...config });
    return { ...this.config };
  }

  refreshContext(): void {
    if (this.config === undefined) {
      throw new Error('YouTube Music config has not been loaded.');
    }
    this.config = makeConfig({ ...this.config, clientVersion: '' });
  }

  async request(
    endpoint: string,
    body: Record<string, unknown>,
    additionalParams: Record<string, string> = {},
  ): Promise<Record<string, unknown>> {
    const config = await this.getConfig();
    const url = new URL(`/youtubei/v1/${endpoint}`, baseUrl);
    url.searchParams.set('alt', 'json');
    url.searchParams.set('key', config.apiKey);
    for (const [key, value] of Object.entries(additionalParams)) {
      url.searchParams.set(key, value);
    }

    const headers = {
      ...defaultHeaders,
      'Accept-Language': config.language,
      ...(config.visitorData
        ? { 'X-Goog-Visitor-Id': config.visitorData }
        : {}),
    };
    const response = await this.fetcher(url.toString(), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ...body,
        context: {
          client: {
            hl: config.language,
            gl: config.location,
            clientName: config.clientName,
            clientVersion: config.clientVersion,
          },
          user: {},
        },
      }),
    });
    if (!response.ok) {
      throw new Error(
        `YouTube Music ${endpoint} request failed (${response.status}).`,
      );
    }
    const value: unknown = await response.json();
    if (!isRecord(value)) {
      throw new TypeError(`YouTube Music ${endpoint} returned invalid JSON.`);
    }
    return value;
  }

  async get(url: string): Promise<Response> {
    const config = await this.getConfig();
    const response = await this.fetcher(url, {
      method: 'GET',
      headers: {
        ...defaultHeaders,
        'Accept-Language': config.language,
        ...(config.visitorData
          ? { 'X-Goog-Visitor-Id': config.visitorData }
          : {}),
      },
    });
    if (!response.ok) {
      throw new Error(`YouTube Music request failed (${response.status}).`);
    }
    return response;
  }
}

export function parseYtConfig(page: string): YTMusicConfig {
  const marker = /ytcfg\.set\s*\(/g;
  for (let match = marker.exec(page); match !== null; match = marker.exec(page)) {
    let start = marker.lastIndex;
    while (/\s/.test(page[start] ?? '')) start += 1;
    if (page[start] !== '{') continue;

    const jsonEnd = findJsonObjectEnd(page, start);
    if (jsonEnd === -1) continue;
    try {
      const parsed: unknown = JSON.parse(page.slice(start, jsonEnd));
      if (isRecord(parsed)) {
        const apiKey = parsed['INNERTUBE_API_KEY'];
        if (typeof apiKey === 'string' && apiKey.length > 0) {
          return makeConfig({
            visitorData:
              stringValue(parsed['VISITOR_DATA']) ??
              stringValue(parsed['EOM_VISITOR_DATA']) ??
              '',
            language: stringValue(parsed['HL']) ?? 'en',
            location: stringValue(parsed['GL']) ?? 'IN',
            apiKey,
            clientName: stringValue(parsed['INNERTUBE_CLIENT_NAME']) ?? 'WEB_REMIX',
            clientVersion:
              stringValue(parsed['INNERTUBE_CLIENT_VERSION']) ?? '',
          });
        }
      }
    } catch {
      continue;
    }
  }
  throw new Error('Could not find YouTube Music client configuration.');
}

function findJsonObjectEnd(source: string, start: number): number {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < source.length; index += 1) {
    const character = source[index]!;
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (character === '\\') {
        escaped = true;
      } else if (character === '"') {
        inString = false;
      }
      continue;
    }
    if (character === '"') {
      inString = true;
    } else if (character === '{') {
      depth += 1;
    } else if (character === '}') {
      depth -= 1;
      if (depth === 0) return index + 1;
    }
  }
  return -1;
}

function makeConfig(input: Partial<YTMusicConfig>): YTMusicConfig {
  return {
    visitorData: input.visitorData ?? '',
    language: input.language ?? 'en',
    location: input.location ?? 'IN',
    apiKey: input.apiKey ?? '',
    clientName: input.clientName ?? 'WEB_REMIX',
    clientVersion:
      input.clientVersion || `1.${new Date().toISOString().slice(0, 10).replaceAll('-', '')}.01.00`,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}
