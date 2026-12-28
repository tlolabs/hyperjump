# Hyper Jump 1.0

[Download the version 1 web ZIP](https://raw.githubusercontent.com/tlolabs/hyperjump/refs/heads/archive/v1/releases/hyper-jump-v1-web.zip) · [SHA-256](releases/SHA256SUMS.txt) · [Current Godot edition](https://github.com/tlolabs/hyperjump/tree/main)

![Hyper Jump starfighter flying past a ringed planet](packaging/web/share-card.png)

This archive contains the 3D browser game built with TypeScript, React and Three.js, plus the original Python desktop game. Fight through the alien assault, follow the planet beacon and destroy the Overmind.

## Play the browser game

Extract the ZIP to a static web directory. Keep `index.html`, the icons and `assets/` together at the top level. Serve the directory over HTTP or HTTPS in a browser with WebGL 2. For a local preview, run `python3 -m http.server 8000 --bind 127.0.0.1` from the extracted directory and open [the game](http://127.0.0.1:8000/).

- **Touch** — Drag to aim and tap to fire. Tap the weapon and shield buttons with a second finger. Use the bottom controls to pause or mute.
- **Mouse** — Move to aim and click to shoot. If capture fails, select **Play with drag controls**. Esc pauses the game and releases the mouse.
- **Keyboard** — Press Space to fire, F for a missile, G for the bubble gun, B for a nova bomb and E for the shield. Press M to mute or R to restart a finished mission.
- **On iPhone** — In Safari, choose Share and then Add to Home Screen. The game needs a network connection. After a run, **Share score** opens the system share sheet when available. It can also copy the score and game link or display them for manual copying.

## Build and host

Use Node.js 22.13 or newer and Python 3.10 or newer. Run these commands in the repository root.

```sh
npm --prefix web ci
npm --prefix web run package
npm --prefix web run preview
```

The package command runs the game and sharing tests, checks TypeScript, builds `web/dist/` and verifies `dist/hyper-jump-v1-web.zip`. Use `npm --prefix web run dev` for local development.

Upload the extracted ZIP or the contents of `web/dist/` to DreamHost or another static host. The portable ZIP uses the deployed directory for shared scores and an absolute GitHub URL for the share card. The ZIP includes the same 1200 × 630 card, a 180 × 180 Apple touch icon, a multi-size favicon and a manifest. To serve the preview image from your own domain and set the canonical game URL, supply the public directory when building.

```sh
HYPER_JUMP_PUBLIC_URL=https://example.org/games/hyper-jump/ npm --prefix web run package
```

Use HTTPS for native sharing. Social previews require a publicly accessible page and image.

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
