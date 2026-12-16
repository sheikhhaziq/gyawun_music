import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:gyawun_android/main.dart';

void main() {
  testWidgets('rebuild app starts with Material navigation destinations', (
    tester,
  ) async {
    await tester.pumpWidget(const ProviderScope(child: GyawunRebuildApp()));

    expect(
      tester.widget<MaterialApp>(find.byType(MaterialApp)).theme?.useMaterial3,
      isTrue,
    );
    expect(find.byType(NavigationBar), findsOneWidget);
    expect(find.byType(NavigationDestination), findsNWidgets(3));
  });

  testWidgets('add-ons screen offers .gmx package import', (tester) async {
    await tester.pumpWidget(const ProviderScope(child: GyawunRebuildApp()));
    await tester.tap(find.byType(NavigationDestination).at(2));
    await tester.pumpAndSettle();

    expect(
      find.text('Import a .gmx add-on to add a music catalog.'),
      findsOneWidget,
    );
    expect(find.text('Import add-on'), findsOneWidget);
  });
}
