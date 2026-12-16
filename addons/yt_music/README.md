# YouTube Music Catalog

This Vite/TypeScript add-on implements Gyawun's catalog contract and ports the
existing `yt_music` package's browsing, search, library, playlist, history, and
queue behaviors. It does not resolve playback streams.

```sh
npm install
npm run build --workspace @gyawun/addon-yt-music
npm test --workspace @gyawun/addon-yt-music
```

The build emits `dist/yt-music.gmx`. Provider IDs, browse targets,
continuations, and playlist references are encoded as `ytm1:` opaque tokens;
they should be passed back to this add-on unchanged. Provider-specific history,
queue, and playback-stat data is exposed only through declared operations in
the add-on manifest.

Operations include configuration access, suggestions and filtered search,
browsing and pagination, library collections, playlist import, listening
history, queue retrieval, and YouTube playback-stat updates. They are invoked
through the SDK's generic JSON operation interface, so the host does not need
to understand YouTube Music payloads.
