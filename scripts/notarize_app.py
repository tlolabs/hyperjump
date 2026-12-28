#!/usr/bin/env python3
"""Finalize a release .app with existing Developer ID and notary credentials.

No credentials are enrolled and no app is launched. Never use for debug bundles.
"""
from __future__ import annotations

import argparse
import json
import os
import plistlib
import subprocess
import sys
import tempfile
from pathlib import Path

MACHO_MAGICS = {bytes.fromhex(x) for x in (
    'feedface', 'cefaedfe', 'feedfacf', 'cffaedfe', 'cafebabe', 'bebafeca',
    'cafebabf', 'bfbafeca',
)}


def run(*command: str) -> str:
    return subprocess.run(command, check=True, capture_output=True, text=True).stdout


def preflight() -> tuple[str, str]:
    if sys.platform != 'darwin':
        raise SystemExit('Notarization requires a macOS host.')
    identity = os.environ.get('SIGNING_IDENTITY', '')
    profile = os.environ.get('NOTARY_PROFILE', '')
    if not identity.startswith('Developer ID Application:') or not profile:
        raise SystemExit('Set SIGNING_IDENTITY to a Developer ID Application certificate name and '
                         'NOTARY_PROFILE to an existing notarytool Keychain profile. '
                         'Use the explicit development packaging option only for unnotarized testing.')
    identities = run('/usr/bin/security', 'find-identity', '-v', '-p', 'codesigning')
    if f'"{identity}"' not in identities:
        raise SystemExit('The requested valid Developer ID Application identity is not available.')
    run('/usr/bin/xcrun', '--find', 'notarytool')
    run('/usr/bin/xcrun', '--find', 'stapler')
    run('/usr/bin/xcrun', 'notarytool', 'history', '--keychain-profile', profile, '--output-format', 'json')
    return identity, profile


def is_macho(path: Path) -> bool:
    if path.is_symlink() or not path.is_file():
        return False
    with path.open('rb') as stream:
        return stream.read(4) in MACHO_MAGICS


def is_code_bundle(path: Path) -> bool:
    if not path.is_dir():
        return False
    if path.suffix in {'.app', '.framework', '.xpc', '.appex'}:
        return True
    if path.suffix == '.bundle':
        for relative in ('Contents/Info.plist', 'Resources/Info.plist', 'Info.plist'):
            info = path / relative
            if info.is_file():
                return bool(plistlib.loads(info.read_bytes()).get('CFBundleExecutable'))
    return False


def signable_paths(app: Path) -> list[Path]:
    """Sign real nested code deepest-first; never follow framework symlink aliases."""
    paths = [p for p in app.rglob('*') if not p.is_symlink() and (
        is_macho(p) or is_code_bundle(p)
    )]
    return sorted(paths, key=lambda p: (-len(p.parts), str(p))) + [app]


def notarize(app: Path, identity: str, profile: str) -> None:
    app = app.resolve()
    if app.suffix != '.app' or not (app / 'Contents' / 'Info.plist').is_file():
        raise SystemExit(f'Expected a complete release .app bundle: {app}')
    paths = signable_paths(app)
    # Refuse debug entitlement on any signed executable; preserving it would make
    # a release unfit for notarization. Do not silently strip app capabilities.
    for path in paths:
        result = subprocess.run(['/usr/bin/codesign', '-d', '--entitlements', ':-', str(path)],
                                capture_output=True)
        if result.returncode == 0 and result.stdout.strip():
            entitlements = plistlib.loads(result.stdout)
            if entitlements.get('com.apple.security.get-task-allow'):
                raise SystemExit(f'Release bundle contains get-task-allow entitlement: {path}')
    for path in paths:
        run('/usr/bin/codesign', '--force', '--options', 'runtime', '--timestamp',
            '--preserve-metadata=entitlements', '--sign', identity, str(path))
    run('/usr/bin/codesign', '--verify', '--deep', '--strict', str(app))
    with tempfile.TemporaryDirectory(prefix='app-notarization-') as directory:
        archive = Path(directory) / 'submission.zip'
        run('/usr/bin/ditto', '-c', '-k', '--sequesterRsrc', '--keepParent', str(app), str(archive))
        result = json.loads(run('/usr/bin/xcrun', 'notarytool', 'submit', str(archive),
                                '--keychain-profile', profile, '--wait', '--output-format', 'json'))
        if result.get('status') != 'Accepted':
            raise SystemExit('Apple did not accept notarization. Submission ID: ' + str(result.get('id', 'unknown')))
        print('Apple notarization accepted. Submission ID:', result.get('id', 'unknown'))
    run('/usr/bin/xcrun', 'stapler', 'staple', str(app))
    run('/usr/bin/xcrun', 'stapler', 'validate', str(app))
    run('/usr/bin/codesign', '--verify', '--deep', '--strict', str(app))
    run('/usr/sbin/spctl', '--assess', '--type', 'execute', '--verbose=2', str(app))
    print('Notarized, stapled and verified:', app)


def validate_final_app(app: Path) -> None:
    if not app.is_dir() or not (app / 'Contents' / 'Info.plist').is_file():
        raise SystemExit(f'Final package does not contain the expected app: {app}')
    run('/usr/bin/codesign', '--verify', '--deep', '--strict', str(app))
    run('/usr/bin/xcrun', 'stapler', 'validate', str(app))
    run('/usr/sbin/spctl', '--assess', '--type', 'execute', '--verbose=2', str(app))


def verify_archive(archive: Path, kind: str, app_name: str) -> None:
    if Path(app_name).name != app_name or not app_name.endswith('.app'):
        raise SystemExit('Expected app must be a single .app filename.')
    with tempfile.TemporaryDirectory(prefix='verify-package-') as directory:
        target = Path(directory) / 'contents'
        target.mkdir()
        if kind == 'zip':
            run('/usr/bin/ditto', '-x', '-k', str(archive.resolve()), str(target))
            validate_final_app(target / app_name)
        else:
            # No Finder window, app launch or writable mount. Detach even when
            # signature/staple/Gatekeeper checks fail.
            run('/usr/bin/hdiutil', 'attach', '-readonly', '-nobrowse', '-noautoopen',
                '-mountpoint', str(target), str(archive.resolve()))
            try:
                validate_final_app(target / app_name)
            finally:
                run('/usr/bin/hdiutil', 'detach', str(target))
    print('Final package app signature, stapled ticket and Gatekeeper assessment verified:', archive)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('app', nargs='?', type=Path)
    parser.add_argument('--check', action='store_true', help='Check signing tools and existing notary profile using read-only history; no signing/submission')
    parser.add_argument('--verify-archive', type=Path)
    parser.add_argument('--format', choices=['zip', 'dmg'])
    parser.add_argument('--expected-app')
    args = parser.parse_args()
    if args.verify_archive:
        if not args.format or not args.expected_app or args.app or args.check:
            parser.error('--verify-archive requires --format and --expected-app only')
        verify_archive(args.verify_archive, args.format, args.expected_app)
        return 0
    if not args.check and args.app is None:
        parser.error('an app bundle or --check is required')
    identity, profile = preflight()
    if not args.check:
        notarize(args.app, identity, profile)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
