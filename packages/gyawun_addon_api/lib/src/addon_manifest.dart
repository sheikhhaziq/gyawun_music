enum AddonCapability {
  catalog('catalog'),
  network('network'),
  streamResolution('stream.resolve');

  const AddonCapability(this.wireName);

  final String wireName;

  static AddonCapability parse(String value) {
    return AddonCapability.values.firstWhere(
      (capability) => capability.wireName == value,
      orElse: () => throw FormatException('Unknown add-on capability: $value'),
    );
  }
}

class AddonManifest {
  const AddonManifest({
    required this.id,
    required this.name,
    required this.version,
    required this.apiVersion,
    required this.capabilities,
    this.publisher,
    this.source,
  });

  static const currentApiVersion = 1;
  static final _idPattern = RegExp(r'^[a-z0-9][a-z0-9._-]{0,63}$');
  static final _versionPattern = RegExp(
    r'^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)'
    r'(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$',
  );

  final String id;
  final String name;
  final String version;
  final int apiVersion;
  final Set<AddonCapability> capabilities;
  final String? publisher;
  final String? source;

  bool get supportsStreamResolution =>
      capabilities.contains(AddonCapability.streamResolution);

  factory AddonManifest.fromJson(Object? value) {
    if (value is! Map) {
      throw const FormatException('Add-on manifest must be a JSON object.');
    }

    final id = _requiredString(value, 'id');
    final name = _requiredString(value, 'name');
    final version = _requiredString(value, 'version');
    final apiVersion = value['apiVersion'];
    final capabilitiesValue = value['capabilities'];

    if (!_idPattern.hasMatch(id)) {
      throw const FormatException('Manifest id is not a valid add-on id.');
    }
    if (name.length > 80) {
      throw const FormatException(
        'Manifest name must be 80 characters or less.',
      );
    }
    if (!_versionPattern.hasMatch(version)) {
      throw const FormatException(
        'Manifest version must be semantic versioning.',
      );
    }
    if (apiVersion is! int || apiVersion != currentApiVersion) {
      throw FormatException('Unsupported add-on API version: $apiVersion');
    }
    if (capabilitiesValue is! List) {
      throw const FormatException('Manifest capabilities must be a list.');
    }

    final capabilities = <AddonCapability>{};
    for (final capability in capabilitiesValue) {
      if (capability is! String ||
          !capabilities.add(AddonCapability.parse(capability))) {
        throw const FormatException(
          'Manifest capabilities must contain unique known strings.',
        );
      }
    }
    if (!capabilities.contains(AddonCapability.catalog)) {
      throw const FormatException(
        'An add-on must provide the catalog capability.',
      );
    }
    if (!capabilities.contains(AddonCapability.network)) {
      throw const FormatException(
        'An add-on must declare its network capability.',
      );
    }

    return AddonManifest(
      id: id,
      name: name,
      version: version,
      apiVersion: apiVersion as int,
      capabilities: Set.unmodifiable(capabilities),
      publisher: _optionalString(value, 'publisher'),
      source: _optionalString(value, 'source'),
    );
  }

  Map<String, Object?> toJson() => {
    'id': id,
    'name': name,
    'version': version,
    'apiVersion': apiVersion,
    'capabilities': capabilities.map((value) => value.wireName).toList(),
    if (publisher != null) 'publisher': publisher,
    if (source != null) 'source': source,
  };

  static String _requiredString(Map value, String key) {
    final result = value[key];
    if (result is! String || result.trim().isEmpty) {
      throw FormatException(
        'Manifest field "$key" must be a non-empty string.',
      );
    }
    return result;
  }

  static String? _optionalString(Map value, String key) {
    final result = value[key];
    if (result == null) return null;
    if (result is! String) {
      throw FormatException('Manifest field "$key" must be a string.');
    }
    return result;
  }
}
