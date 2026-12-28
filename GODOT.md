# Hyper Jump 2.0 for the web

The Godot edition is in [godot/project.godot](godot/project.godot). Open it in Godot 4.8 and run the main scene to play from the editor. This version uses a fixed cockpit with a movable gun sight. You can aim directly at targets without capturing the pointer.

## Play

- Hold the mouse button or Space to fire. Move the pointer or use the arrow keys to aim. Hold Shift for fine keyboard movement.
- On touchscreens, press and drag anywhere in the sky to aim and fire. Tap a weapon with a second finger. The layout adapts between portrait and landscape.
- Shoot supply orbs for ammo, shield energy or repairs. Fire to knock off a parasite. Keep chaining kills to earn up to five times the points.
- Pick one upgrade after each of the first two waves. After wave three, follow the moving ring to lock onto the planet. Shoot the Overmind's eye. When its shield goes up, interrupt the glowing wing before the red timer runs out or raise your own shield.
- A win unlocks Elite mode in Settings. Normal and Elite scores are saved separately on this device when browser storage is available.

| Action | Control |
| --- | --- |
| Fire a homing missile | F |
| Blast nearby targets and slow time | G |
| Detonate a nova bomb | B |
| Toggle the regenerating shield | E |
| Pause or resume | Esc or P |
| Choose an upgrade | 1, 2 or 3 |
| Mute or restore audio | M |
| Move through menus and select | Arrows or Tab, then Enter |
| Retry after a run | R |

## Build and test

Use the standard Godot 4.8 editor, its matching Web export templates and Python 3.10 or newer. Set the GODOT environment variable to the editor executable if needed. The helper checks for godot, godot4 and the standard macOS app path. From the repository root run the following commands.

```sh
python3 scripts/godot_web.py build
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist/hyper-jump
```

Play at [localhost](http://127.0.0.1:8000/). Opening index.html directly from disk will not load the engine.

The build imports the project, runs the mission and scene tests, exports single-threaded WebAssembly, adds the web images, manifest and engine notices, checks file sizes, plays through the exported pack headlessly in an empty directory and verifies the ZIP. Use the helper for distribution so all external shell assets are present. A test-only run does not need the export templates. The optional Node.js 22 checks use built-in modules to exercise the loader, sharing fallbacks and release compilation without a browser.

```sh
python3 scripts/godot_web.py test
python3 -B scripts/test_godot_web.py
node scripts/test_godot_shell.js
node scripts/test_godot_shell.js dist/hyper-jump
```

## Static hosting and iOS

The [version 2.0.0 release](https://github.com/tlolabs/hyperjump/releases/tag/v2.0.0) is portable. It shares the directory where the game is installed and uses the versioned GitHub copy of the included preview image. Reproduce the release with the following command.

```sh
python3 scripts/godot_web.py build --base-url "" --card-base-url https://raw.githubusercontent.com/tlolabs/hyperjump/v2.0.0/packaging/web/
```

The default source build targets **http://hyperjump.tlolabs.com/**. This sets the canonical game link, shared scores and social preview metadata. Use HTTPS for native web sharing when TLS is configured. To change the address, pass the final public directory including any subdirectory.

```sh
python3 scripts/godot_web.py build --base-url https://hyperjump.tlolabs.com/
```

Extract **dist/hyper-jump-web.zip** at that address, or upload the contents of **dist/hyper-jump/**. Keep index.html at the directory root. Serve .wasm as `application/wasm`, .pck as `application/octet-stream` and the worklet files as JavaScript. Enable gzip or Brotli for .wasm, .pck and JavaScript when available. Revalidate index.html and the unversioned engine and pack files on updates. No backend, shared-memory threads or cross-origin isolation headers are needed.

The page links to a 1200 × 630 Open Graph and Twitter preview, an opaque 180 × 180 Apple touch icon, a multi-resolution favicon, and a web manifest with 192 and 512 px icons. Keep both the page and share-card.png public for previews. In Safari use Share, then Add to Home Screen. The game needs a network connection to load. For a portable development build with relative preview links, pass `--base-url ""`.

The score button uses the system share sheet where supported, then falls back to copying the score and link or showing selectable text. Scores and settings stay local unless the player shares them.

## Files

- `godot/mission.gd` implements the fixed-step combat simulation. The Godot scene handles input, drawing and audio separately.
- `godot/art/` contains original pixel artwork and bitmap lettering. `godot/audio/` contains shortened, re-encoded versions of the project's effects and an original instrumental loop made with Sound.
- `godot/shell.html` and `packaging/web/` provide the web loader, preview images and icons.
- The original Python desktop game and the earlier TypeScript browser game are available on the [version 1 branch](https://github.com/tlolabs/hyperjump/tree/archive/v1).
