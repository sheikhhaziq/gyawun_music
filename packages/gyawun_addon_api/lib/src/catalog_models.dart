enum CatalogItemKind { track, album, artist, playlist }

class CatalogItem {
  const CatalogItem({
    required this.id,
    required this.kind,
    required this.title,
    this.subtitle,
    this.thumbnailUrl,
    this.duration,
    this.playlistId,
  });

  final String id;
  final CatalogItemKind kind;
  final String title;
  final String? subtitle;
  final Uri? thumbnailUrl;
  final Duration? duration;
  final String? playlistId;

  factory CatalogItem.fromJson(Object? value) {
    if (value is! Map) {
      throw const FormatException('Catalog item must be a JSON object.');
    }
    final id = value['id'];
    final title = value['title'];
    final kindValue = value['kind'];
    if (id is! String || id.isEmpty || title is! String || title.isEmpty) {
      throw const FormatException('Catalog item requires an id and title.');
    }
    if (kindValue is! String) {
      throw const FormatException('Catalog item requires a kind.');
    }

    final kind = CatalogItemKind.values.firstWhere(
      (itemKind) => itemKind.name == kindValue,
      orElse: () =>
          throw FormatException('Unknown catalog item kind: $kindValue'),
    );
    final thumbnailValue = value['thumbnailUrl'];
    final durationMs = value['durationMs'];
    if (thumbnailValue != null && thumbnailValue is! String) {
      throw const FormatException('thumbnailUrl must be a string.');
    }
    if (durationMs != null && durationMs is! int) {
      throw const FormatException('durationMs must be an integer.');
    }
    if (durationMs is int && durationMs < 0) {
      throw const FormatException('durationMs cannot be negative.');
    }

    Uri? thumbnailUrl;
    if (thumbnailValue != null) {
      thumbnailUrl = Uri.tryParse(thumbnailValue);
      if (thumbnailUrl == null ||
          (thumbnailUrl.scheme != 'https' && thumbnailUrl.scheme != 'http') ||
          thumbnailUrl.host.isEmpty ||
          thumbnailUrl.userInfo.isNotEmpty) {
        throw const FormatException('thumbnailUrl must be an HTTP(S) URL.');
      }
    }

    return CatalogItem(
      id: id,
      kind: kind,
      title: title,
      subtitle: _optionalString(value, 'subtitle'),
      thumbnailUrl: thumbnailUrl,
      duration: durationMs == null ? null : Duration(milliseconds: durationMs),
      playlistId: _optionalString(value, 'playlistId'),
    );
  }

  Map<String, Object?> toJson() => {
    'id': id,
    'kind': kind.name,
    'title': title,
    if (subtitle != null) 'subtitle': subtitle,
    if (thumbnailUrl != null) 'thumbnailUrl': thumbnailUrl.toString(),
    if (duration != null) 'durationMs': duration!.inMilliseconds,
    if (playlistId != null) 'playlistId': playlistId,
  };

  static String? _optionalString(Map value, String key) {
    final result = value[key];
    if (result == null) return null;
    if (result is! String) {
      throw FormatException('$key must be a string.');
    }
    return result;
  }
}

class CatalogPage {
  const CatalogPage({required this.items, this.continuation});

  final List<CatalogItem> items;
  final String? continuation;

  factory CatalogPage.fromJson(Object? value) {
    if (value is! Map || value['items'] is! List) {
      throw const FormatException('Catalog page must contain an items list.');
    }
    final items = (value['items'] as List)
        .map(CatalogItem.fromJson)
        .toList(growable: false);
    final continuation = value['continuation'];
    if (continuation != null && continuation is! String) {
      throw const FormatException('Catalog continuation must be a string.');
    }
    return CatalogPage(items: items, continuation: continuation as String?);
  }

  Map<String, Object?> toJson() => {
    'items': items.map((item) => item.toJson()).toList(),
    if (continuation != null) 'continuation': continuation,
  };
}
