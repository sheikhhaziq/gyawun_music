import 'dart:convert';
import 'dart:typed_data';

import 'package:archive/archive.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gyawun_addon_runtime/gyawun_addon_runtime.dart';

const manifest = {
  'id': 'example.catalog',
  'name': 'Example Catalog',
  'version': '1.0.0',
  'apiVersion': 1,
  'capabilities': ['catalog', 'network'],
};

void main() {
  test('reads a valid .gmx package', () {
    final package = GmxPackageReader().read(
      fileName: 'example.gmx',
      bytes: _archive(),
    );

    expect(package.manifest.id, 'example.catalog');
    expect(package.manifest.supportsStreamResolution, isFalse);
    expect(package.entrypoint, contains('globalThis.gyawunAddon'));
  });

  test('rejects unexpected archive paths before decoding', () {
    expect(
      () => GmxPackageReader().read(
        fileName: 'example.gmx',
        bytes: _archive(includeUnexpectedFile: true),
      ),
      throwsFormatException,
    );
  });

  test('rejects files that do not use the .gmx extension', () {
    expect(
      () => GmxPackageReader().read(
        fileName: 'example.zip',
        bytes: _archive(),
      ),
      throwsFormatException,
    );
  });
}

Uint8List _archive({bool includeUnexpectedFile = false}) {
  final manifestBytes = utf8.encode(jsonEncode(manifest));
  final entrypointBytes = utf8.encode('globalThis.gyawunAddon = {};');
  final files = [
    ArchiveFile('manifest.json', manifestBytes.length, manifestBytes),
    ArchiveFile('main.js', entrypointBytes.length, entrypointBytes),
    if (includeUnexpectedFile)
      ArchiveFile('folder/extra.js', 1, [0x61]),
  ];
  final archive = Archive();
  for (final file in files) {
    archive.addFile(file);
  }
  final encoded = ZipEncoder().encode(archive);
  return Uint8List.fromList(encoded);
}
