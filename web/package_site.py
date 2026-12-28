"""Verify and package the production Vite site for static hosting."""
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import struct
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
SITE = ROOT / "dist"
ARCHIVE = ROOT.parent / "dist" / "hyper-jump-v1-web.zip"
IMAGES = {
    "share-card.png": (1200, 630),
    "apple-touch-icon.png": (180, 180),
    "icon-192.png": (192, 192),
    "icon-512.png": (512, 512),
    "favicon-32.png": (32, 32),
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


class Page(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.meta = {}
        self.links = {}
        self.scripts = []
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == "meta":
            self.meta[values.get("property") or values.get("name")] = values.get("content")
        elif tag == "link":
            self.links[values["href"]] = values["rel"]
        elif tag == "script":
            self.scripts.append(values["src"])


def validate(files):
    page = Page(files["index.html"].decode())
    card = page.meta["og:image"]
    url = urlsplit(card)
    require(url.scheme in ("http", "https") and url.hostname and url.path.endswith("/share-card.png")
            and card == page.meta["twitter:image"], "Missing absolute preview URL")
    require(page.meta["og:image:width"] == "1200" and page.meta["og:image:height"] == "630"
            and page.meta["twitter:card"] == "summary_large_image", "Incorrect preview metadata")
    for name, rel in [("favicon.ico", "icon"), ("favicon-32.png", "icon"),
                      ("apple-touch-icon.png", "apple-touch-icon"), ("site.webmanifest", "manifest")]:
        require(page.links.get("./" + name) == rel, f"Missing relative link to {name}")
    require(page.scripts and "stylesheet" in page.links.values(), "Missing game entrypoint")
    for path in page.scripts + [p for p, rel in page.links.items() if rel != "canonical"]:
        require(path.startswith("./") and path[2:] in files, f"Broken asset reference: {path}")
    for name, size in IMAGES.items():
        png = files[name]
        require(png.startswith(b"\x89PNG\r\n\x1a\n") and struct.unpack(">II", png[16:24]) == size
                and png[25] == 2, f"Expected opaque {size} PNG: {name}")
    ico = files["favicon.ico"]
    require(struct.unpack("<HHH", ico[:6]) == (0, 1, 3) and
            {tuple(ico[i:i+2]) for i in range(6, 54, 16)} == {(16, 16), (32, 32), (48, 48)},
            "Invalid multi-resolution favicon")
    manifest = json.loads(files["site.webmanifest"])
    require(manifest["start_url"] == manifest["scope"] == "./" and
            {item["src"] for item in manifest["icons"]} == {"icon-192.png", "icon-512.png"},
            "Invalid manifest")
    require(sum(name.endswith(".mp3") for name in files) == 5, "Expected all five sound effects")
    require(all(files.values()), "Empty release file")


def package():
    names = [*IMAGES, "index.html", "favicon.ico", "site.webmanifest",
             "THIRD-PARTY-LICENSES.txt", "REACT-THREE-FIBER-LICENSE.txt"]
    names.extend("assets/" + path.name for path in (SITE / "assets").iterdir()
                 if path.suffix in (".js", ".css", ".mp3") and not path.name.startswith("."))
    files = {name: (SITE / name).read_bytes() for name in sorted(names)}
    validate(files)
    ARCHIVE.parent.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=ARCHIVE.parent) as folder:
        archive = Path(folder) / ARCHIVE.name
        with ZipFile(archive, "w") as output:
            for name, content in files.items():
                entry = ZipInfo(name)
                entry.create_system = 3
                entry.external_attr = 0o100644 << 16
                output.writestr(entry, content, ZIP_DEFLATED, compresslevel=9)
        with ZipFile(archive) as check:
            require(check.namelist() == list(files) and all(check.read(k) == v for k, v in files.items()),
                    "ZIP contents differ from build")
        archive.replace(ARCHIVE)
    print(f"{len(files)} files verified. SHA-256 {sha256(ARCHIVE.read_bytes()).hexdigest()}  {ARCHIVE}")


if __name__ == "__main__":
    package()
