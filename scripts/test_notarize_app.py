"""Offline tests: never contact Apple, sign real code, or launch an app."""
import importlib.util
import json
import os
import plistlib
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('notarize_app', Path(__file__).with_name('notarize_app.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class NotarizationTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.app = Path(self.directory.name) / 'Test.app'
        (self.app / 'Contents' / 'MacOS').mkdir(parents=True)
        (self.app / 'Contents' / 'Info.plist').write_bytes(plistlib.dumps({'CFBundleExecutable': 'Test'}))
        self.binary = self.app / 'Contents' / 'MacOS' / 'Test'
        self.binary.write_bytes(bytes.fromhex('cffaedfe') + b'fake')
        self.commands = []

    def fake_run(self, *command):
        self.commands.append(command)
        if 'submit' in command:
            return json.dumps({'status': 'Accepted', 'id': 'test-id'})
        return ''

    def test_missing_credentials_fail_before_commands(self):
        with patch.object(module.sys, 'platform', 'darwin'), patch.dict(os.environ, {}, clear=True), patch.object(module, 'run') as run:
            with self.assertRaisesRegex(SystemExit, 'SIGNING_IDENTITY'):
                module.preflight()
            run.assert_not_called()

    def test_identity_must_be_available(self):
        with patch.object(module.sys, 'platform', 'darwin'), patch.dict(os.environ, {'SIGNING_IDENTITY': 'Developer ID Application: Test', 'NOTARY_PROFILE': 'test'}), patch.object(module, 'run', return_value='0 valid identities'):
            with self.assertRaisesRegex(SystemExit, 'not available'):
                module.preflight()

    def test_preflight_validates_existing_profile_with_read_only_history(self):
        identity = 'Developer ID Application: Test'
        with patch.object(module.sys, 'platform', 'darwin'), patch.dict(os.environ, {'SIGNING_IDENTITY': identity, 'NOTARY_PROFILE': 'test'}), patch.object(module, 'run', return_value='"' + identity + '"') as run:
            self.assertEqual(module.preflight(), (identity, 'test'))
        self.assertIn(unittest.mock.call('/usr/bin/xcrun', 'notarytool', 'history', '--keychain-profile', 'test', '--output-format', 'json'), run.call_args_list)

    def test_verify_zip_extracts_and_validates_final_app(self):
        with patch.object(module, 'run', side_effect=self.fake_run), patch.object(module, 'validate_final_app') as validate:
            module.verify_archive(Path('final.zip'), 'zip', 'Test.app')
        self.assertEqual(self.commands[0][:3], ('/usr/bin/ditto', '-x', '-k'))
        self.assertEqual(validate.call_args.args[0].name, 'Test.app')

    def test_verify_dmg_mount_is_readonly_and_detaches_on_failure(self):
        with patch.object(module, 'run', side_effect=self.fake_run), patch.object(module, 'validate_final_app', side_effect=SystemExit('bad staple')):
            with self.assertRaisesRegex(SystemExit, 'bad staple'):
                module.verify_archive(Path('final.dmg'), 'dmg', 'Test.app')
        self.assertIn('-readonly', self.commands[0])
        self.assertIn('-nobrowse', self.commands[0])
        self.assertIn('-noautoopen', self.commands[0])
        self.assertEqual(self.commands[-1][:2], ('/usr/bin/hdiutil', 'detach'))

    def test_final_app_runs_signature_staple_and_gatekeeper_checks(self):
        with patch.object(module, 'run', side_effect=self.fake_run):
            module.validate_final_app(self.app)
        self.assertEqual(self.commands[0][0], '/usr/bin/codesign')
        self.assertIn('validate', self.commands[1])
        self.assertIn('--assess', self.commands[2])

    def test_nested_code_before_bundle_and_symlinks_skipped(self):
        alias = self.app / 'Contents' / 'MacOS' / 'alias'
        alias.symlink_to(self.binary)
        self.assertEqual(module.signable_paths(self.app), [self.binary, self.app])

    def test_code_bundles_are_sealed_but_resource_bundles_are_not_signed(self):
        code = self.app / 'Contents' / 'PlugIns' / 'Plugin.bundle'
        resource = self.app / 'Contents' / 'Resources' / 'Data.bundle'
        for bundle, metadata in [(code, {'CFBundleExecutable': 'Plugin'}), (resource, {})]:
            (bundle / 'Contents').mkdir(parents=True)
            (bundle / 'Contents' / 'Info.plist').write_bytes(plistlib.dumps(metadata))
        self.assertIn(code, module.signable_paths(self.app))
        self.assertNotIn(resource, module.signable_paths(self.app))

    def test_acceptance_then_staple_validation_and_assessment(self):
        with patch.object(module, 'run', side_effect=self.fake_run), patch.object(module.subprocess, 'run', return_value=subprocess.CompletedProcess([], 1, b'', b'')):
            module.notarize(self.app, 'Developer ID Application: Test', 'test')
        signing = [c for c in self.commands if '--sign' in c]
        self.assertEqual([c[-1] for c in signing], [str(self.binary.resolve()), str(self.app.resolve())])
        self.assertTrue(all('--timestamp' in c and 'runtime' in c for c in signing))
        submit = next(i for i, c in enumerate(self.commands) if 'submit' in c)
        staple = next(i for i, c in enumerate(self.commands) if 'staple' in c)
        validate = next(i for i, c in enumerate(self.commands) if 'validate' in c)
        assess = next(i for i, c in enumerate(self.commands) if '--assess' in c)
        self.assertLess(submit, staple)
        self.assertLess(staple, validate)
        self.assertLess(validate, assess)

    def test_rejection_never_staples(self):
        def rejected(*command):
            self.commands.append(command)
            return json.dumps({'status': 'Invalid', 'id': 'rejected'}) if 'submit' in command else ''
        with patch.object(module, 'run', side_effect=rejected), patch.object(module.subprocess, 'run', return_value=subprocess.CompletedProcess([], 1, b'', b'')):
            with self.assertRaisesRegex(SystemExit, 'did not accept'):
                module.notarize(self.app, 'Developer ID Application: Test', 'test')
        self.assertFalse(any('staple' in c for c in self.commands))

    def test_debug_entitlement_fails_before_signing(self):
        entitlements = plistlib.dumps({'com.apple.security.get-task-allow': True})
        with patch.object(module, 'run') as run, patch.object(module.subprocess, 'run', return_value=subprocess.CompletedProcess([], 0, entitlements, b'')):
            with self.assertRaisesRegex(SystemExit, 'get-task-allow'):
                module.notarize(self.app, 'Developer ID Application: Test', 'test')
            run.assert_not_called()


if __name__ == '__main__':
    unittest.main()
