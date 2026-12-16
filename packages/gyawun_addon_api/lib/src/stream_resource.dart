class StreamResource {
  const StreamResource({
    required this.uri,
    required this.mimeType,
    this.headers = const {},
    this.expiresAt,
  });

  final Uri uri;
  final String mimeType;
  final Map<String, String> headers;
  final DateTime? expiresAt;

  factory StreamResource.fromJson(Object? value) {
    if (value is! Map) {
      throw const FormatException('Stream resource must be a JSON object.');
    }
    final uriValue = value['uri'];
    final mimeType = value['mimeType'];
    final headersValue = value['headers'];
    final expiresAtValue = value['expiresAt'];
    if (uriValue is! String ||
        mimeType is! String ||
        mimeType.isEmpty ||
        mimeType.length > 255 ||
        _containsLineBreak(mimeType)) {
      throw const FormatException('Stream resource requires uri and mimeType.');
    }
    final uri = Uri.tryParse(uriValue);
    if (uri == null ||
        (uri.scheme != 'https' && uri.scheme != 'http') ||
        uri.host.isEmpty ||
        uri.userInfo.isNotEmpty) {
      throw const FormatException('Stream URI must be an HTTP(S) URL.');
    }

    final headers = <String, String>{};
    if (headersValue != null) {
      if (headersValue is! Map) {
        throw const FormatException('Stream headers must be a JSON object.');
      }
      if (headersValue.length > 64) {
        throw const FormatException('Stream resource has too many headers.');
      }
      for (final entry in headersValue.entries) {
        if (entry.key is! String ||
            entry.value is! String ||
            _containsLineBreak(entry.key as String) ||
            _containsLineBreak(entry.value as String)) {
          throw const FormatException('Stream headers must be safe strings.');
        }
        headers[entry.key as String] = entry.value as String;
      }
    }

    DateTime? expiresAt;
    if (expiresAtValue != null) {
      if (expiresAtValue is! String) {
        throw const FormatException('expiresAt must be an ISO-8601 string.');
      }
      expiresAt = DateTime.tryParse(expiresAtValue);
      if (expiresAt == null) {
        throw const FormatException(
          'expiresAt must be a valid ISO-8601 string.',
        );
      }
    }

    return StreamResource(
      uri: uri,
      mimeType: mimeType,
      headers: Map.unmodifiable(headers),
      expiresAt: expiresAt,
    );
  }

  Map<String, Object?> toJson() => {
    'uri': uri.toString(),
    'mimeType': mimeType,
    if (headers.isNotEmpty) 'headers': headers,
    if (expiresAt != null) 'expiresAt': expiresAt!.toUtc().toIso8601String(),
  };

  static bool _containsLineBreak(String value) =>
      value.contains('\r') || value.contains('\n');
}
