# Hyper Jump

A small cross-platform Python prototype for a fixed-position first-person alien shooter in 3D space.

## Setup

1. Create and activate a virtual environment.
2. Install dependencies:

```bash
python -m pip install -r requirements.txt
```

3. Run the game:

```bash
python main.py
```

## Build A macOS App Bundle

1. Install the build dependency:

```bash
python -m pip install -r build_requirements.txt
```

2. Build the app bundle/executable:

```bash
env PYINSTALLER_CONFIG_DIR="$PWD/.pyinstaller" python -m PyInstaller -y "Hyper Jump.spec"
```

3. Find the built `.app` bundle in `dist/Hyper Jump.app`.

## Build A macOS DMG

After building the app bundle, create a DMG with:

```bash
scripts/build-macos-dmg.sh
```

The DMG is written to `dist/Hyper Jump-macOS-<arch>.dmg`.

## GitHub Releases

Native CI checks new `vMAJOR.MINOR.PATCH` tags on alternating Saturday mornings Pacific, starting December 5, 2026. The off-week check does not claim tags or start builds. It builds Linux and Windows executables and performs a short startup smoke test. Existing tags are baselined, macOS builds stay local, and CI does not publish releases or installers. The older macOS release workflow is retained but disabled.

## Controls

- Move mouse: look around
- Left click or `Space`: fire pulse cannon
- `F`: fire missile
- `G`: fire bubble gun
- `B`: launch bomb
- `E`: toggle shield
- `R`: restart after game over
- `Esc`: quit

## Notes

The player stays fixed in place while aliens rush in from space. Shoot floating power bubbles to collect missiles, bubble gun ammo, and shield energy. During planetfall, use the nav indicator to line up with the planet before the boss encounter.
