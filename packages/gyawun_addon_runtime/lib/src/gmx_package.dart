import 'dart:convert';
import 'dart:typed_data';

import 'package:archive/archive.dart';
import 'package:gyawun_addon_api/gyawun_addon_api.dart';

class GmxAddonPackage {
  const GmxAddonPackage({required this.manifest, required this.entrypoint});

  final AddonManifest manifest;
  final String entrypoint;
}

class GmxPackageReader {
  static const maxPackageBytes = 8 * 1024 * 1024;
  static const maxEntryCount = 2;
  static const maxEntrypointBytes = 2 * 1024 * 1024;
  static const maxManifestBytes = 64 * 1024;
  static const _endOfCentralDirectorySignature = 0x06054b50;
  static const _centralDirectoryFileSignature = 0x02014b50;

  GmxAddonPackage read({required String fileName, required Uint8List bytes}) {
    if (!fileName.toLowerCase().endsWith('.gmx')) {
      throw const FormatException(
        'Add-on package must use the .gmx extension.',
      );
    }
    if (bytes.isEmpty || bytes.length > maxPackageBytes) {
      throw const FormatException(
        'Add-on package size is outside the allowed limit.',
      );
    }

    _validateCentralDirectory(bytes);
    final archive = ZipDecoder().decodeBytes(bytes, verify: true);
    if (archive.files.length > maxEntryCount) {
      throw const FormatException('Add-on package contains too many files.');
    }

    final manifestFile = archive.findFile('manifest.json');
    final entrypointFile = archive.findFile('main.js');
    if (manifestFile == null || !manifestFile.isFile) {
      throw const FormatException('Add-on package is missing manifest.json.');
    }
    if (entrypointFile == null || !entrypointFile.isFile) {
      throw const FormatException('Add-on package is missing main.js.');
    }
    if (manifestFile.size > maxManifestBytes ||
        entrypointFile.size > maxEntrypointBytes) {
      throw const FormatException(
        'Add-on package file exceeds the allowed size.',
      );
    }

    final manifestBytes = manifestFile.readBytes();
    final entrypointBytes = entrypointFile.readBytes();
    if (manifestBytes == null || entrypointBytes == null) {
      throw const FormatException(
        'Add-on package contains an unreadable file.',
      );
    }

    final Object? manifestJson;
    final String entrypoint;
    try {
      manifestJson = jsonDecode(
        utf8.decode(manifestBytes, allowMalformed: false),
      );
      entrypoint = utf8.decode(entrypointBytes, allowMalformed: false);
    } on FormatException catch (error) {
      throw FormatException('Invalid add-on package text: ${error.message}');
    }

    return GmxAddonPackage(
      manifest: AddonManifest.fromJson(manifestJson),
      entrypoint: entrypoint,
    );
  }

  void _validateCentralDirectory(Uint8List bytes) {
    final data = ByteData.sublistView(bytes);
    final searchStart = bytes.length - 22 - 65535;
    final lowerBound = searchStart < 0 ? 0 : searchStart;
    var endRecord = -1;

    for (var offset = bytes.length - 22; offset >= lowerBound; offset--) {
      if (data.getUint32(offset, Endian.little) ==
          _endOfCentralDirectorySignature) {
        final commentLength = data.getUint16(offset + 20, Endian.little);
        if (offset + 22 + commentLength == bytes.length) {
          endRecord = offset;
          break;
        }
      }
    }
    if (endRecord < 0) {
      throw const FormatException('Invalid or unsupported .gmx zip archive.');
    }

    final diskNumber = data.getUint16(endRecord + 4, Endian.little);
    final directoryDisk = data.getUint16(endRecord + 6, Endian.little);
    final entriesOnDisk = data.getUint16(endRecord + 8, Endian.little);
    final entryCount = data.getUint16(endRecord + 10, Endian.little);
    final directorySize = data.getUint32(endRecord + 12, Endian.little);
    final directoryOffset = data.getUint32(endRecord + 16, Endian.little);

    if (diskNumber != 0 ||
        directoryDisk != 0 ||
        entriesOnDisk != entryCount ||
        entryCount == 0xffff ||
        directorySize == 0xffffffff ||
        directoryOffset == 0xffffffff ||
        entryCount > maxEntryCount ||
        entryCount != 2 ||
        directoryOffset + directorySize != endRecord) {
      throw const FormatException('Unsupported or invalid .gmx zip directory.');
    }

    var offset = directoryOffset;
    final names = <String>{};
    for (var index = 0; index < entryCount; index++) {
      if (offset + 46 > endRecord ||
          data.getUint32(offset, Endian.little) !=
              _centralDirectoryFileSignature) {
        throw const FormatException('Invalid .gmx zip directory entry.');
      }

      final flags = data.getUint16(offset + 8, Endian.little);
      final compressionMethod = data.getUint16(offset + 10, Endian.little);
      final compressedSize = data.getUint32(offset + 20, Endian.little);
      final uncompressedSize = data.getUint32(offset + 24, Endian.little);
      final fileNameLength = data.getUint16(offset + 28, Endian.little);
      final extraLength = data.getUint16(offset + 30, Endian.little);
      final commentLength = data.getUint16(offset + 32, Endian.little);
      final diskStart = data.getUint16(offset + 34, Endian.little);
      final localHeaderOffset = data.getUint32(offset + 42, Endian.little);
      final endOfEntry =
          offset + 46 + fileNameLength + extraLength + commentLength;

      if (endOfEntry > endRecord ||
          diskStart != 0 ||
          localHeaderOffset >= directoryOffset ||
          (flags & 0x1) != 0 ||
          (compressionMethod != 0 && compressionMethod != 8) ||
          compressedSize == 0xffffffff ||
          uncompressedSize == 0xffffffff ||
          compressedSize > maxPackageBytes ||
          uncompressedSize > maxEntrypointBytes ||
          (uncompressedSize > 0 &&
              (compressedSize == 0 ||
                  uncompressedSize / compressedSize > 100))) {
        throw const FormatException('Unsafe or unsupported .gmx zip entry.');
      }

      final nameStart = offset + 46;
      final name = utf8.decode(
        bytes.sublist(nameStart, nameStart + fileNameLength),
        allowMalformed: false,
      );
      if ((name != 'manifest.json' && name != 'main.js') || !names.add(name)) {
        throw FormatException('Unexpected file in .gmx package: $name');
      }
      if (name == 'manifest.json' && uncompressedSize > maxManifestBytes) {
        throw const FormatException('Add-on manifest exceeds the size limit.');
      }
      offset = endOfEntry;
    }

    if (offset != directoryOffset + directorySize ||
        names.length != 2 ||
        !names.contains('manifest.json') ||
        !names.contains('main.js')) {
      throw const FormatException('Invalid .gmx central directory length.');
    }
  }
}
