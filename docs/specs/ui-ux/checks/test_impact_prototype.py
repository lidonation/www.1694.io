"""Browser discovery must follow the installed Playwright, with an opt-in override."""

import os
import unittest
from unittest.mock import patch

from impact_prototype import browser_options


class BrowserDiscovery(unittest.TestCase):
    def test_uses_playwright_browser_by_default(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertNotIn("executable_path", browser_options())

    def test_keeps_explicit_browser_override(self):
        with patch.dict(os.environ, {"CHROMIUM_PATH": "/custom/chrome"}, clear=True):
            self.assertEqual(browser_options()["executable_path"], "/custom/chrome")

    def test_empty_override_uses_playwright_browser(self):
        with patch.dict(os.environ, {"CHROMIUM_PATH": ""}, clear=True):
            self.assertNotIn("executable_path", browser_options())


if __name__ == "__main__":
    unittest.main()
