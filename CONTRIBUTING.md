# Contributing

Gyawun is being rebuilt in a Dart workspace. Keep platform-specific UI in
`apps/` and reusable contracts or runtime behavior in `packages/`.

## Branches and pull requests

- Base feature work on `development`.
- Open pull requests against `development`, not `main`.
- `main` is reserved for a future release-ready state.
- Keep changes focused and include tests for new behavior.

## Local checks

From the repository root, install workspace dependencies:

```sh
flutter pub get
```

Run formatting, analysis, and tests for each changed workspace package. For
example:

```sh
dart format --output=none --set-exit-if-changed apps/android/lib apps/android/test
cd apps/android && flutter analyze && flutter test
cd ../../packages/gyawun_addon_api
dart format --output=none --set-exit-if-changed lib test
flutter analyze && flutter test
cd ../gyawun_addon_runtime
dart format --output=none --set-exit-if-changed lib test
flutter analyze && flutter test
```

Do not commit generated build output. Update documentation when changing
workspace structure, add-on behavior, or setup instructions.
