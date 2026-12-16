# Gyawun

Gyawun is being rebuilt as an add-on-driven music discovery and streaming app.
The current workspace contains an Android app built with Flutter, Riverpod, and
Material 3, plus shared Dart packages for the add-on API and runtime. iOS support
and its Liquid Glass experience are planned for a later phase.

## Workspace

- `apps/android` - Android application and add-on management UI.
- `packages/gyawun_addon_api` - typed contracts and models for catalog and
  optional stream resolution.
- `packages/gyawun_addon_runtime` - `.gmx` package loading and QuickJS execution.

Add-ons are ZIP archives with the `.gmx` extension containing `manifest.json`
and `main.js`. They can provide catalog operations and optionally resolve
playable streams. Installing an add-on requires explicit trust confirmation.
Add-ons can make network requests, so only install add-ons from sources you
trust. The JavaScript runtime is not currently a hardened CPU or memory sandbox.

## Getting started

Install Flutter with Dart SDK `3.10` or newer, then run from the repository root:

```sh
flutter pub get
cd apps/android
flutter run
```

Run package checks from the root:

```sh
cd apps/android && flutter analyze && flutter test
cd ../../packages/gyawun_addon_api && flutter analyze && flutter test
cd ../gyawun_addon_runtime && flutter analyze && flutter test
```

## Development

Development changes are submitted as pull requests targeting `development`.
`main` is reserved for a future release-ready state. See
[`CONTRIBUTING.md`](CONTRIBUTING.md) for branch and validation guidance.
