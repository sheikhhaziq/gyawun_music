import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:gyawun_addon_api/gyawun_addon_api.dart';
import 'package:gyawun_addon_runtime/gyawun_addon_runtime.dart';

typedef AddonTrustPrompt = Future<bool> Function(AddonManifest manifest);

final gmxPackageReaderProvider = Provider<GmxPackageReader>(
  (ref) => GmxPackageReader(),
);

final addonRegistryProvider =
    NotifierProvider<AddonRegistry, List<AddonManifest>>(AddonRegistry.new);

class AddonRegistry extends Notifier<List<AddonManifest>> {
  final Map<String, QuickJsAddonSession> _sessions = {};
  final Set<String> _pendingInstallIds = {};

  @override
  List<AddonManifest> build() {
    ref.onDispose(() {
      for (final session in _sessions.values) {
        session.dispose();
      }
      _sessions.clear();
    });
    return const [];
  }

  CatalogAddon? catalogFor(String addonId) => _sessions[addonId];

  AddonOperationAddon? operationAddonFor(String addonId) =>
      _sessions[addonId];

  StreamResolverAddon? streamResolverFor(String addonId) {
    final session = _sessions[addonId];
    if (session == null || !session.manifest.supportsStreamResolution) {
      return null;
    }
    return session;
  }

  Future<bool> install({
    required String fileName,
    required Uint8List bytes,
    required AddonTrustPrompt confirmTrust,
  }) async {
    final package = ref
        .read(gmxPackageReaderProvider)
        .read(fileName: fileName, bytes: bytes);
    final id = package.manifest.id;
    if (_sessions.containsKey(id) || !_pendingInstallIds.add(id)) {
      throw StateError('Add-on "$id" is already installed.');
    }
    try {
      if (!await confirmTrust(package.manifest)) return false;

      final session = await QuickJsAddonSession.load(package);
      _sessions[id] = session;
      state = List.unmodifiable([...state, session.manifest]);
      return true;
    } finally {
      _pendingInstallIds.remove(id);
    }
  }

  void uninstall(String addonId) {
    final session = _sessions.remove(addonId);
    if (session == null) {
      throw StateError('Add-on "$addonId" is not installed.');
    }
    session.dispose();
    state = List.unmodifiable(
      state.where((manifest) => manifest.id != addonId),
    );
  }
}
