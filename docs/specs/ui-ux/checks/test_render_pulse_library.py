"""Input and comparison contracts for the #551 native render evidence script."""

import importlib
import os
import unittest
from unittest import mock
import render_pulse_library as render

BOARD = dict(
    id="96e0772b-2702-5efe-8e78-b406a6d8dc14",
    file="567e025f-9099-812e-8008-f346ae1e37b3",
    page="f50c718d-933a-517e-8668-9d0c7e74a4a8",
    name="Timeline — 1280 — light",
)


class Inputs(unittest.TestCase):
    def test_board_ids_must_be_uuids_before_use_in_urls_and_paths(self):
        render.require_board(BOARD)
        for key, value in [
            ("id", "../../outside"),
            ("file", BOARD["file"] + "&page-id=x"),
            ("page", ""),
        ]:
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, key):
                render.require_board(dict(BOARD, **{key: value}))

    def test_renderer_is_the_wasm_canvas_unless_svg_is_asked_for(self):
        try:
            with mock.patch.dict(os.environ, {"PENPOT_RENDERER": "svg"}):
                svg = importlib.reload(render)
                self.assertEqual(
                    (svg.WASM, svg.RENDERER), ("", "Penpot native SVG renderer")
                )
            with mock.patch.dict(os.environ, {}, clear=True):
                wasm = importlib.reload(render)
                self.assertEqual(wasm.WASM, "&wasm=true")
        finally:
            importlib.reload(render)

    def test_an_unknown_renderer_stops_before_any_render(self):
        try:
            with mock.patch.dict(os.environ, {"PENPOT_RENDERER": "SVG"}):
                with self.assertRaisesRegex(SystemExit, "PENPOT_RENDERER"):
                    importlib.reload(render)
        finally:
            importlib.reload(render)

    def test_missing_token_fails_before_any_render(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            with self.assertRaisesRegex(SystemExit, "PENPOT_API_TOKEN"):
                render.api_token()


class Comparison(unittest.TestCase):
    def test_changed_pixels_counts_any_channel_difference(self):
        from PIL import Image

        before = Image.new("RGBA", (4, 3), (10, 10, 10, 255))
        after = before.copy()
        after.putpixel((0, 0), (10, 10, 11, 255))
        after.putpixel((3, 2), (200, 10, 10, 255))
        self.assertEqual(render.changed_pixels(before, before), 0)
        self.assertEqual(render.changed_pixels(before, after), 2)

    def test_size_change_is_a_failure_not_an_assertion(self):
        from PIL import Image

        with self.assertRaisesRegex(ValueError, "dimensions changed"):
            render.changed_pixels(Image.new("RGBA", (2, 2)), Image.new("RGBA", (3, 2)))


if __name__ == "__main__":
    unittest.main()
