import 'package:flutter_test/flutter_test.dart';
import 'package:gyawun_addon_api/gyawun_addon_api.dart';

void main() {
  group('AddonManifest', () {
    test('accepts catalog add-ons with optional stream resolution', () {
      final manifest = AddonManifest.fromJson({
        'id': 'example.catalog',
        'name': 'Example Catalog',
        'version': '1.2.3',
        'apiVersion': 1,
        'capabilities': ['catalog', 'network', 'stream.resolve'],
      });

      expect(manifest.id, 'example.catalog');
      expect(manifest.supportsStreamResolution, isTrue);
    });

    test('rejects add-ons without the required catalog capability', () {
      expect(
        () => AddonManifest.fromJson({
          'id': 'example.catalog',
          'name': 'Example Catalog',
          'version': '1.2.3',
          'apiVersion': 1,
          'capabilities': ['stream.resolve', 'network'],
        }),
        throwsFormatException,
      );
    });

    test('rejects an unsupported API version', () {
      expect(
        () => AddonManifest.fromJson({
          'id': 'example.catalog',
          'name': 'Example Catalog',
          'version': '1.2.3',
          'apiVersion': 2,
          'capabilities': ['catalog', 'network'],
        }),
        throwsFormatException,
      );
    });

    test('preserves declared addon-owned operations', () {
      final manifest = AddonManifest.fromJson({
        'id': 'example.catalog',
        'name': 'Example Catalog',
        'version': '1.2.3',
        'apiVersion': 1,
        'capabilities': ['catalog', 'network'],
        'operations': ['getLibrarySongs', 'getNextSongList'],
      });

      expect(manifest.operations, ['getLibrarySongs', 'getNextSongList']);
      expect(manifest.toJson()['operations'], manifest.operations);
    });

    test('rejects duplicate or invalid operation names', () {
      for (final operations in [
        ['getLibrarySongs', 'getLibrarySongs'],
        ['contains spaces'],
      ]) {
        expect(
          () => AddonManifest.fromJson({
            'id': 'example.catalog',
            'name': 'Example Catalog',
            'version': '1.2.3',
            'apiVersion': 1,
            'capabilities': ['catalog', 'network'],
            'operations': operations,
          }),
          throwsFormatException,
        );
      }
    });
  });

  test('rejects stream URLs with embedded credentials', () {
    expect(
      () => StreamResource.fromJson({
        'uri': 'https://user:password@example.com/audio',
        'mimeType': 'audio/mp4',
      }),
      throwsFormatException,
    );
  });
}
