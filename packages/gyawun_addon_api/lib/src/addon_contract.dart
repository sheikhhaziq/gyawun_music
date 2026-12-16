import 'addon_manifest.dart';
import 'catalog_models.dart';
import 'stream_resource.dart';

abstract interface class CatalogAddon {
  AddonManifest get manifest;

  Future<CatalogPage> search(String query, {String? continuation});

  Future<CatalogPage> browse(String category, {String? continuation});

  Future<CatalogItem> details(String itemId);

  Future<CatalogPage> playlistItems(String playlistId, {String? continuation});
}

abstract interface class StreamResolverAddon {
  Future<StreamResource> resolveStream(CatalogItem item);
}

abstract interface class AddonOperationAddon {
  List<String> get operations;

  Future<Object?> invokeOperation(String operation, Object? input);
}
