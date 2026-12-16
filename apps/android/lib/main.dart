import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'home_shell.dart';

void main() {
  runApp(const ProviderScope(child: GyawunRebuildApp()));
}

class GyawunRebuildApp extends StatelessWidget {
  const GyawunRebuildApp({super.key});

  @override
  Widget build(BuildContext context) {
    final colorScheme = ColorScheme.fromSeed(
      seedColor: const Color(0xFF6750A4),
    );
    return MaterialApp(
      title: 'Gyawun Music',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(colorScheme: colorScheme, useMaterial3: true),
      home: const HomeShell(),
    );
  }
}
