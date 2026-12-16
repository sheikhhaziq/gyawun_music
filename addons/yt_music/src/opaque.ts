import type { JsonValue } from '@gyawun/addon-sdk';

const tokenPrefix = 'ytm1:';

export function encodeOpaque(value: JsonValue): string {
  return `${tokenPrefix}${encodeURIComponent(JSON.stringify(value))}`;
}

export function decodeOpaque(value: string): JsonValue {
  if (!value.startsWith(tokenPrefix)) {
    throw new TypeError('Expected an opaque YouTube Music add-on token.');
  }
  try {
    return JSON.parse(
      decodeURIComponent(value.slice(tokenPrefix.length)),
    ) as JsonValue;
  } catch (error) {
    throw new TypeError('Invalid opaque YouTube Music add-on token.', {
      cause: error,
    });
  }
}

export function asObject(value: JsonValue): Record<string, JsonValue> {
  if (value === null || Array.isArray(value) || typeof value !== 'object') {
    throw new TypeError('Opaque token payload must be an object.');
  }
  return value;
}
