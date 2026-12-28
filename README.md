# Hyper Jump 2.0

[Download the Godot web game](https://github.com/tlolabs/hyperjump/releases/download/v2.0.0/hyper-jump-web.zip) · [Godot project ZIP](https://github.com/tlolabs/hyperjump/releases/download/v2.0.0/hyper-jump-godot-source.zip) · [Version 1 archive](https://github.com/tlolabs/hyperjump/tree/archive/v1)

![Hyper Jump starfighter flying past a ringed planet](packaging/web/share-card.png)

Survive three waves of space invaders, refit your ship and take on the Overmind. The Godot 4.8 edition supports mouse, keyboard and touch, with portrait and landscape layouts, local high scores and an unlockable Elite mode.

## Play or host the web game

Extract the web ZIP to a static web server. For a local preview run `python3 -m http.server 8000 --bind 127.0.0.1` in the extracted folder, then open [Hyper Jump](http://127.0.0.1:8000/). The WebAssembly build requires HTTP or HTTPS.

Hold the mouse button or Space to shoot. On touchscreens, drag to aim and fire, then tap a weapon with another finger. The [game guide](GODOT.md) covers controls, mission strategy, iOS sharing and static hosting.

## Build from source

Open [the project](godot/project.godot) in Godot 4.8 or run `python3 scripts/godot_web.py build` with the matching Web export templates installed. See the [hosting guide](GODOT.md#static-hosting-and-ios) to reproduce the portable release.

The [version 1 archive](https://github.com/tlolabs/hyperjump/tree/archive/v1) contains the earlier TypeScript game and its [ready-to-host ZIP](https://raw.githubusercontent.com/tlolabs/hyperjump/refs/heads/archive/v1/releases/hyper-jump-v1-web.zip). The original desktop game remains here for native builds.

## Original desktop game

The Python prototype uses Panda3D. From the repository root, create and activate a Python virtual environment, then run the following commands.

```sh
python -m pip install -r requirements.txt
python main.py
```

Aim with the mouse. Fire with the left button or Space, use F for a missile, G for the bubble gun, B for a bomb and E for shields. Shoot floating supply bubbles to collect ammunition and shield energy. Follow the navigation indicator to the planet and defeat the Overmind. Press R after the mission ends or Esc to quit.

Run the desktop campaign tests offscreen with `python -B -m unittest discover -s tests`. The Linux and Windows startup checks for new version tags run on alternating Saturdays starting December 5, 2026. The scheduled workflow has no publishing step. The legacy macOS workflow remains archived.

### Local macOS distribution

Build an intermediate app bundle from the activated environment.

```sh
python -m pip install -r build_requirements.txt
env PYINSTALLER_CONFIG_DIR="$PWD/.pyinstaller" python -m PyInstaller -y "Hyper Jump.spec"
```

The raw app in `dist/Hyper Jump.app` is for development. For distribution, set `SIGNING_IDENTITY` to the full name of an existing Developer ID Application certificate and `NOTARY_PROFILE` to an existing notarytool Keychain profile. Run `scripts/build-macos-dmg.sh` to create `dist/Hyper Jump-macOS-<arch>.dmg`.

The script checks the certificate and profile using Apple's read-only history endpoint, signs nested code with hardened runtime and secure timestamps, requires Apple acceptance and staples the app. It verifies the signature, ticket and Gatekeeper assessment again inside the finished read-only mounted image. Only the app is notarized. The script does not enroll credentials or remove debug entitlements.

For development only, `scripts/build-macos-dmg.sh --development` produces a separate `-development-unnotarized.dmg`. Use `python3 -B scripts/test_notarize_app.py` for offline tests with simulated signing and notarization.
