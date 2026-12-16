import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:gyawun_addon_api/gyawun_addon_api.dart';

import '../../addons/addon_registry.dart';

class AddonsPage extends ConsumerStatefulWidget {
  const AddonsPage({super.key});

  @override
  ConsumerState<AddonsPage> createState() => _AddonsPageState();
}

class _AddonsPageState extends ConsumerState<AddonsPage> {
  bool _isImporting = false;

  Future<void> _importAddon() async {
    setState(() => _isImporting = true);
    try {
      final selection = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: const ['gmx'],
        allowMultiple: false,
        withData: true,
      );
      if (selection == null || !mounted) return;

      final file = selection.files.single;
      final bytes = file.bytes;
      if (bytes == null) {
        _showMessage('Could not read the selected .gmx file.');
        return;
      }

      final installed = await ref
          .read(addonRegistryProvider.notifier)
          .install(
            fileName: file.name,
            bytes: bytes,
            confirmTrust: _confirmTrust,
          );
      if (!mounted) return;
      _showMessage(
        installed ? 'Add-on installed.' : 'Add-on installation cancelled.',
      );
    } on FormatException catch (error) {
      if (mounted) _showMessage(error.message);
    } on StateError catch (error) {
      if (mounted) _showMessage(error.message);
    } on PlatformException catch (error) {
      if (mounted) _showMessage(error.message ?? 'File selection failed.');
    } on Exception catch (error) {
      if (mounted) _showMessage('Add-on import failed: $error');
    } finally {
      if (mounted) setState(() => _isImporting = false);
    }
  }

  Future<bool> _confirmTrust(AddonManifest manifest) async {
    return await showDialog<bool>(
          context: context,
          builder: (context) => AlertDialog(
            title: Text('Trust ${manifest.name}?'),
            content: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text('Publisher: ${manifest.publisher ?? "Not provided"}'),
                  const SizedBox(height: 8),
                  Text('Source: ${manifest.source ?? "Not provided"}'),
                  const SizedBox(height: 8),
                  const Text('Requested capabilities:'),
                  ...manifest.capabilities.map(
                    (capability) => Text('• ${capability.wireName}'),
                  ),
                  const SizedBox(height: 12),
                  const Text(
                    'This add-on can make network requests to any host. '
                    'Only install add-ons from sources you trust.',
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context, false),
                child: const Text('Cancel'),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(context, true),
                child: const Text('Trust and install'),
              ),
            ],
          ),
        ) ??
        false;
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    final addons = ref.watch(addonRegistryProvider);

    return Scaffold(
      body: addons.isEmpty
          ? const Center(
              child: Padding(
                padding: EdgeInsets.all(32),
                child: Text(
                  'Import a .gmx add-on to add a music catalog.',
                  textAlign: TextAlign.center,
                ),
              ),
            )
          : ListView(
              children: [
                for (final addon in addons)
                  ListTile(
                    leading: const Icon(Icons.extension_outlined),
                    title: Text(addon.name),
                    subtitle: Text('${addon.id} · ${addon.version}'),
                    trailing: IconButton(
                      tooltip: 'Remove add-on',
                      icon: const Icon(Icons.delete_outline),
                      onPressed: () {
                        ref
                            .read(addonRegistryProvider.notifier)
                            .uninstall(addon.id);
                      },
                    ),
                  ),
              ],
            ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _isImporting ? null : _importAddon,
        icon: _isImporting
            ? const SizedBox.square(
                dimension: 18,
                child: CircularProgressIndicator(strokeWidth: 2),
              )
            : const Icon(Icons.add),
        label: const Text('Import add-on'),
      ),
    );
  }
}
