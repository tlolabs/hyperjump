"""Offline checks for the portable and absolute share metadata."""
import argparse
from pathlib import Path
import unittest
from unittest.mock import patch

import godot_web as build


class Hosting(unittest.TestCase):
    def test_directory_url(self):
        self.assertEqual(build.public_base(""), "")
        for url in ["https://example.org", "https://example.org/games/jump",
                    "http://hyperjump.tlolabs.com", "https://example.org:8443/place"]:
            self.assertEqual(build.public_base(url), url + "/")
            self.assertEqual(build.public_base(url + "/"), url + "/")

    def test_reject_unusable_addresses(self):
        for url in ["ftp://example.org", "https:///a", "https://example.org/#", "https://example.org/?",
                    "https://example.org:abc", "https://example.org:99999", "https://example.org:",
                    "https://[badaddress/", "http://example.org:0", "https://example.org\\bad",
                    "https://user@example.org", "https://example.org/?q=1",
                    "https://example.org/#hash", "https://example.org/star jump"]:
            with self.subTest(url=url), self.assertRaises(argparse.ArgumentTypeError):
                build.public_base(url)

    def test_card(self):
        folder = Path(__file__).resolve().parents[1] / "godot"
        template = (folder / "shell.html").read_text(encoding="utf-8")
        self.assertEqual(template, build.host_page(template, ""))
        base = "https://example.org/nested/hyper-jump/"
        page = build.host_page(template, base)
        self.assertEqual(page.count(f'content="{base}share-card.png"'), 2)
        self.assertIn(f'property="og:url" content="{base}"', page)
        self.assertIn(f'rel="canonical" href="{base}"', page)
        self.assertIn('href="apple-touch-icon.png"', page)
        self.assertIn('src="$GODOT_URL"', page)
        self.assertEqual(build.PUBLIC_URL, "http://hyperjump.tlolabs.com/")
        self.assertEqual(build.host_page(template, build.PUBLIC_URL).count(
            'content="http://hyperjump.tlolabs.com/share-card.png"'), 2)

    def test_portable_release_preserves_deployed_address(self):
        template = (build.GAME / "shell.html").read_text(encoding="utf-8")
        card_base = build.public_base("https://example.org/images/v2")
        page = build.host_page(template, "", card_base)
        self.assertEqual(page.count(f'content="{card_base}share-card.png"'), 2)
        self.assertNotIn('<link rel="canonical"', page)
        self.assertNotIn('property="og:url"', page)
        self.assertIn("new URL('./', location.href).href", page)
        self.assertIn('href="apple-touch-icon.png"', page)
        page = build.host_page(template, build.PUBLIC_URL, card_base)
        self.assertIn(f'property="og:url" content="{build.PUBLIC_URL}"', page)
        self.assertEqual(page.count(f'content="{card_base}share-card.png"'), 2)

    @patch("godot_web.subprocess.run")
    def test_pack_isolation(self, process):
        process.return_value.returncode = 0
        process.return_value.stdout = "Release mission passed"
        build.check_pack("godot", Path("index.pck"))
        self.assertEqual(process.call_count, 2)
        for call in process.call_args_list:
            args = call.args[0]
            self.assertNotIn("--path", args)
            self.assertTrue(Path(args[args.index("--main-pack") + 1]).is_absolute())
            self.assertNotEqual(Path(call.kwargs["cwd"]), build.GAME)


if __name__ == "__main__":
    unittest.main()
