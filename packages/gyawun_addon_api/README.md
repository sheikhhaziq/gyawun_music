# Gyawun add-on API

A `.gmx` file is a ZIP archive containing exactly `manifest.json` and `main.js`.
The manifest declares API version `1`, the required `catalog` and `network`
capabilities, and optionally `stream.resolve`.

The script registers a global `gyawunAddon` object with asynchronous methods:

- `search({ query, continuation })`
- `browse({ category, continuation })`
- `details({ itemId })`
- `playlistItems({ playlistId, continuation })`
- `resolveStream({ item })` when `stream.resolve` is declared

Catalog methods return either `{ "items": [...], "continuation": "..." }` or,
for `details`, one catalog item. Items use `id`, `kind`, and `title`, with
optional `subtitle`, `thumbnailUrl`, `durationMs`, and `playlistId`.
`resolveStream` returns `{ "uri": "...", "mimeType": "...", "headers": {} }`
and may include an ISO-8601 `expiresAt`.

The app must ask the user to review publisher, source, and requested
capabilities before loading the script. The `network` capability allows
requests to arbitrary hosts through `fetch`; JavaScript is not given filesystem
or process APIs. Add-ons are trusted code, not a hardened sandbox: CPU and
memory limits are not enforced yet. The initial registry is in-memory, so
installed add-ons do not survive an app restart yet.
