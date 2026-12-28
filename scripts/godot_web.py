#!/usr/bin/env python3
"""Test and export Hyper Jump for static hosting. Python 3.10+, Godot 4.8."""
import argparse
import html
import json
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import tempfile
from urllib.parse import urlsplit
import zipfile

ROOT = Path(__file__).resolve().parents[1]
GAME = ROOT / "godot"
WEB = ROOT / "packaging" / "web"
OUTPUT = ROOT / "dist" / "hyper-jump"
ARCHIVE = ROOT / "dist" / "hyper-jump-web.zip"
PUBLIC_URL = "http://hyperjump.tlolabs.com/"
IMAGES = {
    "share-card.png": (1200, 630),
    "apple-touch-icon.png": (180, 180),
    "icon-192.png": (192, 192),
    "icon-512.png": (512, 512),
    "favicon-32.png": (32, 32),
}
BRANDING = [*IMAGES, "favicon.ico", "site.webmanifest"]
EXPORTED = ["index.html", "index.js", "index.wasm", "index.pck",
            "index.audio.worklet.js", "index.audio.position.worklet.js"]
FILES = [*EXPORTED, *BRANDING, "title.png", "launch.webp", "Godot-LICENSES.txt"]


def require(ok, message):
    if not ok:
        raise ValueError(message)


def run_godot(executable, *args, success="", cwd=None):
    cmd = [executable, "--headless"]
    if "--main-pack" not in args:
        cmd.extend(["--path", str(GAME)])
    result = subprocess.run([*cmd, *args], cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                            text=True, timeout=180)
    log = result.stdout
    # Godot can exit zero even after a parse error or an aborted test script.
    if result.returncode or "SCRIPT ERROR:" in log or "ERROR:" in log or success not in log:
        raise RuntimeError(f"Godot failed during {args[0]}\n{log}")
    if success:
        print(next(line for line in log.splitlines() if success in line))
    for line in log.splitlines():
        if "WARNING:" in line:
            print(line)


def check_branding(folder, page, base=""):
    for name, size in IMAGES.items():
        data = (folder / name).read_bytes()
        require(data.startswith(b"\x89PNG\r\n\x1a\n"), f"Invalid PNG {name}")
        require(struct.unpack(">II", data[16:24]) == size, f"Wrong dimensions for {name}")
        require(data[25] == 2, f"Expected opaque RGB for {name}")
    ico = (folder / "favicon.ico").read_bytes()
    require(struct.unpack("<HHH", ico[:6]) == (0, 1, 3), "Invalid favicon directory")
    require({ico[6 + n * 16] for n in range(3)} == {16, 32, 48}, "Missing favicon size")
    manifest = json.loads((folder / "site.webmanifest").read_text(encoding="utf-8"))
    require(manifest["start_url"] == "./" and manifest["scope"] == "./", "Not subdirectory safe")
    require({image["src"] for image in manifest["icons"]} == {"icon-192.png", "icon-512.png"},
            "Missing manifest icons")
    for marker in ['property="og:image"', 'name="twitter:image"']:
        require(f'{marker} content="{html.escape(base)}share-card.png"' in page, "Missing card URL")
    for marker in ['rel="apple-touch-icon" sizes="180x180" href="apple-touch-icon.png"',
                   'href="favicon.ico"', 'href="favicon-32.png"', 'href="site.webmanifest"']:
        require(marker in page, f"Missing {marker}")


def public_base(value):
    if not value:
        return ""
    try:
        url = urlsplit(value)
        valid = (url.scheme in ("http", "https") and url.hostname
                 and url.port != 0 and not url.netloc.endswith(":")
                 and url.username is None and not re.search(r"[?#\\\s\x00-\x1f]", value))
    except ValueError:
        valid = False
    if not valid:
        raise argparse.ArgumentTypeError("Use an HTTP or HTTPS directory URL without credentials, query or fragment")
    return value.rstrip("/") + "/"


def host_page(content, base, card_base=""):
    # A portable release can use a stable image URL while scores link back
    # to the actual directory where the game is being played.
    image = html.escape(card_base or base)
    content = content.replace('content="share-card.png"', f'content="{image}share-card.png"')
    if not base:
        return content
    url = html.escape(base)
    return content.replace("</head>", f'  <link rel="canonical" href="{url}">\n'
                           f'  <meta property="og:url" content="{url}">\n</head>')


def test(executable):
    check_branding(WEB, (GAME / "shell.html").read_text(encoding="utf-8"))
    run_godot(executable, "--import")
    for name, marker in [("mission", "Mission checks:"), ("input", "Scene checks:")]:
        run_godot(executable, "--script", f"res://tests/{name}_test.gd", "--", "--test", success=marker)


def assemble(executable, folder, base, card_base):
    page = folder / "index.html"
    run_godot(executable, "--export-release", "Web", str(page))
    run_godot(executable, "--script", "res://tests/licenses.gd", "--", str(folder / "Godot-LICENSES.txt"))
    for name in BRANDING:
        shutil.copyfile(WEB / name, folder / name)
    for name in ("title.png", "launch.webp"):
        shutil.copyfile(GAME / "art" / name, folder / name)
    content = host_page(page.read_text(encoding="utf-8"), base, card_base)
    page.write_text(content, encoding="utf-8")
    check_branding(folder, content, card_base or base)
    require("$GODOT" not in content and "threads:false" in content, "Incomplete shell or threaded build")
    config = json.loads(re.search(r"const config = (\{.*\});", content)[1])
    for name in FILES:
        size = (folder / name).stat().st_size
        require(size > 0, f"Empty {name}")
        if name in ("index.pck", "index.wasm"):
            require(size == config["fileSizes"][name], f"Wrong size for {name}")
    with (folder / "index.wasm").open("rb") as wasm:
        require(wasm.read(8) == b"\0asm\x01\0\0\0", "Invalid WASM header")
    check_pack(executable, folder / "index.pck")


def check_pack(executable, pack):
    # Only the exported pack can supply res:// content in this directory.
    with tempfile.TemporaryDirectory(prefix="hyper-pack-") as empty:
        run_godot(executable, "--main-pack", str(pack.resolve()), "--quit-after", "4",
                  "--", "--test", cwd=empty)
        run_godot(executable, "--main-pack", str(pack.resolve()), "--script",
                  str(GAME / "tests" / "pack_test.gd"), "--", "--test",
                  cwd=empty, success="Release mission passed")


def package(executable, base, card_base):
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=OUTPUT.parent, prefix="hyper-export-") as tmp:
        folder = Path(tmp)
        assemble(executable, folder, base, card_base)
        archive = folder / ARCHIVE.name
        with zipfile.ZipFile(archive, "w") as dest:
            for name in FILES:
                # Stable metadata keeps repeat exports comparable.
                entry = zipfile.ZipInfo(name)
                entry.create_system = 3
                entry.external_attr = 0o100644 << 16
                dest.writestr(entry, (folder / name).read_bytes(), zipfile.ZIP_DEFLATED, compresslevel=9)
        with zipfile.ZipFile(archive) as check:
            require(check.testzip() is None, "ZIP verification failed")
        OUTPUT.mkdir(exist_ok=True)
        for name in FILES:
            (folder / name).replace(OUTPUT / name)
        archive.replace(ARCHIVE)
    print(f"Static site: {OUTPUT}\nUpload ZIP: {ARCHIVE}")
    if not base and not card_base:
        print("Relative preview images. For public sharing rebuild with --base-url https://host/path/")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("test", "build"))
    parser.add_argument("--godot", default=os.environ.get("GODOT") or shutil.which("godot")
                        or shutil.which("godot4") or "/Applications/Godot.app/Contents/MacOS/Godot")
    parser.add_argument("--base-url", type=public_base, default=PUBLIC_URL,
                        help="Public directory for share links. Pass an empty string for relative paths.")
    parser.add_argument("--card-base-url", type=public_base, default="",
                        help="Optional separate public directory containing share-card.png.")
    args = parser.parse_args()
    executable = str(Path(shutil.which(args.godot) or args.godot).resolve())
    test(executable)
    if args.action == "build":
        package(executable, args.base_url, args.card_base_url)


if __name__ == "__main__":
    main()
