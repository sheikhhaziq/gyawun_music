import 'dart:async';
import 'dart:convert';

import 'package:gyawun_addon_api/gyawun_addon_api.dart';
import 'package:quickjs_engine/extensions/fetch.dart';
import 'package:quickjs_engine/quickjs_engine.dart';

import 'gmx_package.dart';

class QuickJsAddonSession
    implements CatalogAddon, StreamResolverAddon, AddonOperationAddon {
  QuickJsAddonSession._(this.manifest, this._runtime);

  static const _requiredMethods = [
    'search',
    'browse',
    'details',
    'playlistItems',
  ];

  final JavascriptRuntime _runtime;
  bool _isDisposed = false;

  @override
  final AddonManifest manifest;

  @override
  List<String> get operations => manifest.operations;

  static Future<QuickJsAddonSession> load(GmxAddonPackage package) async {
    final runtime = getJavascriptRuntime(xhr: false);
    try {
      await runtime.enableFetch();
      final result = runtime.evaluate(
        package.entrypoint,
        sourceUrl: 'gmx://${package.manifest.id}/main.js',
      );
      if (result.isError) {
        throw FormatException(
          'Add-on script failed to load: ${result.stringResult}',
        );
      }

      final methods = _readMethods(runtime);
      if (package.manifest.operations.isNotEmpty && methods['invoke'] != true) {
        throw const FormatException(
          'Add-on declares operations but does not implement invoke.',
        );
      }
      for (final method in _requiredMethods) {
        if (methods[method] != true) {
          throw FormatException(
            'Add-on is missing the required "$method" method.',
          );
        }
      }
      if (package.manifest.supportsStreamResolution &&
          methods['resolveStream'] != true) {
        throw const FormatException(
          'Manifest declares stream resolution but resolveStream is missing.',
        );
      }

      return QuickJsAddonSession._(package.manifest, runtime);
    } catch (_) {
      runtime.dispose();
      rethrow;
    }
  }

  static Map<String, Object?> _readMethods(JavascriptRuntime runtime) {
    final result = runtime.evaluate('''
      JSON.stringify({
        search: typeof globalThis.gyawunAddon?.search === "function",
        browse: typeof globalThis.gyawunAddon?.browse === "function",
        details: typeof globalThis.gyawunAddon?.details === "function",
        playlistItems: typeof globalThis.gyawunAddon?.playlistItems === "function",
        resolveStream: typeof globalThis.gyawunAddon?.resolveStream === "function",
        invoke: typeof globalThis.gyawunAddon?.invoke === "function"
      })
    ''');
    if (result.isError) {
      throw FormatException(
        'Unable to inspect add-on methods: ${result.stringResult}',
      );
    }
    final decoded = jsonDecode(result.stringResult);
    if (decoded is! Map<String, Object?>) {
      throw const FormatException(
        'Add-on method inspection returned invalid data.',
      );
    }
    return decoded;
  }

  @override
  Future<CatalogPage> search(String query, {String? continuation}) async {
    return CatalogPage.fromJson(
      await _invoke('search', {'query': query, 'continuation': ?continuation}),
    );
  }

  @override
  Future<CatalogPage> browse(String category, {String? continuation}) async {
    return CatalogPage.fromJson(
      await _invoke('browse', {
        'category': category,
        'continuation': ?continuation,
      }),
    );
  }

  @override
  Future<CatalogItem> details(String itemId) async {
    return CatalogItem.fromJson(await _invoke('details', {'itemId': itemId}));
  }

  @override
  Future<CatalogPage> playlistItems(
    String playlistId, {
    String? continuation,
  }) async {
    return CatalogPage.fromJson(
      await _invoke('playlistItems', {
        'playlistId': playlistId,
        'continuation': ?continuation,
      }),
    );
  }

  @override
  Future<StreamResource> resolveStream(CatalogItem item) async {
    if (!manifest.supportsStreamResolution) {
      throw StateError('This add-on does not provide stream resolution.');
    }
    return StreamResource.fromJson(
      await _invoke('resolveStream', {'item': item.toJson()}),
    );
  }

  @override
  Future<Object?> invokeOperation(String operation, Object? input) {
    if (_isDisposed) throw StateError('Add-on session has been disposed.');
    if (!manifest.operations.contains(operation)) {
      throw ArgumentError.value(
        operation,
        'operation',
        'is not declared by add-on "${manifest.id}"',
      );
    }
    return _invokeWithArguments('invoke', [operation, input]);
  }

  Future<Object?> _invoke(String method, Map<String, Object?> arguments) async {
    return _invokeWithArguments(method, [arguments]);
  }

  Future<Object?> _invokeWithArguments(
    String method,
    List<Object?> arguments,
  ) async {
    if (_isDisposed) throw StateError('Add-on session has been disposed.');
    final code =
        '(async () => JSON.stringify(await globalThis.gyawunAddon'
        '[${jsonEncode(method)}](...${jsonEncode(arguments)})))()';
    var result = await _runtime.evaluateAsync(
      code,
      sourceUrl: 'gmx://${manifest.id}/$method',
    );
    if (result.isPromise) {
      result = await _runtime.handlePromise(
        result,
        timeout: const Duration(seconds: 20),
      );
    }
    if (result.isError) {
      throw StateError(
        'Add-on "${manifest.id}" $method failed: ${result.stringResult}',
      );
    }
    try {
      return jsonDecode(result.stringResult);
    } on FormatException catch (error) {
      throw FormatException(
        'Add-on "${manifest.id}" $method returned invalid JSON: ${error.message}',
      );
    }
  }

  void dispose() {
    if (_isDisposed) return;
    _isDisposed = true;
    _runtime.dispose();
  }
}
