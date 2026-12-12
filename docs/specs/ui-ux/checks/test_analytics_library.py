"""Canonical regression contracts for Analytics library authoring (#488)."""

import copy
import unittest
import analytics_library as lib


class Contracts(unittest.TestCase):
    def test_revision_and_page_guards_reject_stale_snapshots(self):
        f = dict(revn=3, vern=0)
        p = dict(objects={})
        lib.require_baseline(f, f, p, p)
        with self.assertRaises(ValueError):
            lib.require_baseline(f, dict(revn=4, vern=0), p, p)
        with self.assertRaises(ValueError):
            lib.require_baseline(f, f, p, dict(objects={"new": {}}))

    def test_exact_token_aliases_in_both_modes(self):
        for theme in ["light", "dark"]:
            colors = lib.colors(theme, lib.LIB)
            self.assertEqual(len(colors), 5)
            for i, role in enumerate(lib.ROLES, 1):
                c = colors[i - 1]
                self.assertEqual(c["name"], f"data-{i}")
                self.assertEqual(c["color"], lib.VALUES[theme][i - 1])
                self.assertEqual(c["path"], theme.title())

    def test_only_series_paint_is_rebound_preserving_hollow_background(self):
        s = dict(
            name="series mark: ring",
            fills=[dict(fillColor="#FFFFFF")],
            strokes=[dict(strokeColor="#1A6B38")],
        )
        before = copy.deepcopy(s)
        self.assertEqual(lib.recolor(s, "light", lib.LIB), 1)
        self.assertEqual(s["fills"], before["fills"])
        self.assertEqual(s["strokes"][0]["strokeColor"], "#1A6B38")
        self.assertEqual(
            s["strokes"][0]["strokeColorRefId"], lib.colors("light", lib.LIB)[4]["id"]
        )
        label = dict(name="page title", fills=[dict(fillColor="#0033AD")])
        self.assertEqual(lib.recolor(label, "light", lib.LIB), 0)
        self.assertNotIn("fillColorRefId", label["fills"][0])

    def test_translucent_series_paint_stays_unbound(self):
        band = dict(
            name="band: A",
            fills=[dict(fillColor="#0033AD", fillOpacity=0.22)],
            strokes=[dict(strokeColor="#0033AD", strokeOpacity=1)],
        )
        before = copy.deepcopy(band["fills"])
        self.assertEqual(lib.recolor(band, "light", lib.LIB), 1)
        self.assertEqual(band["fills"], before)
        self.assertIn("strokeColorRefId", band["strokes"][0])

    def test_translucent_series_paint_bound_to_data_style_fails_closed(self):
        data = lib.colors("light", lib.LIB)[0]
        area = dict(
            name="area under the line",
            fills=[
                dict(
                    fillColor="#0033AD",
                    fillOpacity=0.12,
                    fillColorRefId=data["id"],
                    fillColorRefFile=lib.LIB,
                )
            ],
        )
        with self.assertRaises(ValueError):
            lib.recolor(area, "light", lib.LIB)

    def test_unknown_series_paint_fails_closed(self):
        with self.assertRaises(ValueError):
            lib.recolor(
                dict(name="line: unknown", fills=[dict(fillColor="#FF0000")]),
                "light",
                lib.LIB,
            )

    def test_series_selector_includes_later_tabs_but_excludes_tracks_and_controls(self):
        for name in [
            "bars: Withdrawals",
            "bar part: yes",
            "action: diamond",
            "average line",
            "band: A",
            "area under the line",
        ]:
            self.assertTrue(lib.is_series(name), name)
        for name in ["bar track", "badge mark", "switch / chosen", "gridline", "axis"]:
            self.assertFalse(lib.is_series(name), name)

    def test_five_marks_are_ten_pixels_with_non_colour_shapes(self):
        marks = [lib.mark(kind, "light", lib.LIB) for kind in lib.MARKS]
        self.assertEqual(
            len(
                {
                    (m["type"], str(m.get("content")), m.get("r1"), bool(m["strokes"]))
                    for m in marks
                }
            ),
            5,
        )
        for m in marks:
            self.assertEqual((m["width"], m["height"]), (10, 10))

    def test_header_binding_preserves_localized_text_and_rejects_missing_nodes(self):
        main = [
            dict(id="main", type="frame", name="Header"),
            dict(
                id="title", type="text", name="Analytics", content={"text": "Analytics"}
            ),
        ]
        actual = [
            dict(id="copy", type="frame", name="Header"),
            dict(id="label", type="text", name="Takwimu", content={"text": "Takwimu"}),
        ]
        lib.bind_header(actual, main, "component")
        self.assertEqual(actual[1]["content"], {"text": "Takwimu"})
        self.assertIn("content-group", actual[1]["touched"])
        self.assertEqual(actual[0]["shapeRef"], "main")
        with self.assertRaises(ValueError):
            lib.bind_header(actual[:1], main, "component")

    def test_view_switch_extraction_accepts_each_selected_position(self):
        for names in [
            ["switch / view", "switch / chosen", "icon / check", "Charts", "Tables"],
            ["switch / view", "Charts", "switch / chosen", "icon / check", "Tables"],
        ]:
            objects = {
                str(i): dict(
                    id=str(i),
                    name=n,
                    type="text" if n in ["Charts", "Tables"] else "rect",
                    parentId="board",
                )
                for i, n in enumerate(names)
            }
            board = dict(shapes=list(objects))
            self.assertEqual(
                len(lib.segment(dict(objects=objects), board, "switch / view")), 5
            )

    def test_chart_card_extraction_takes_the_requested_card_up_to_the_next(self):
        names = ["card / chart", "a", "card / chart", "b", "c", "card / chart", "d"]
        objects = {
            str(i): dict(id=str(i), name=n, type="rect", parentId="board")
            for i, n in enumerate(names)
        }
        board = dict(name="Treasury", shapes=list(objects))
        page = dict(objects=objects)
        second = lib.segment(page, board, "card / chart", occurrence=1)
        self.assertEqual([s["name"] for s in second], ["card / chart", "b", "c"])
        last = lib.segment(page, board, "card / chart", occurrence=2)
        self.assertEqual([s["name"] for s in last], ["card / chart", "d"])
        with self.assertRaises(ValueError):
            lib.segment(page, board, "card / chart", occurrence=3)

    def test_text_style_references_move_to_the_asset_file(self):
        content = dict(
            children=[
                dict(typographyRefFile=lib.MAIN, fillColorRefFile=lib.MAIN),
                dict(fillColorRefFile="other"),
            ]
        )
        lib.retarget_text_refs(content, lib.LIB)
        self.assertEqual(
            content["children"],
            [
                dict(typographyRefFile=lib.LIB, fillColorRefFile=lib.LIB),
                dict(fillColorRefFile="other"),
            ],
        )

    def test_component_coverage_requires_every_family_count(self):
        from check_analytics_library import FAMILIES, require_coverage

        full = [dict(name=n) for n, count in FAMILIES.items() for _ in range(count)]
        require_coverage(full, "mirror")
        with self.assertRaises(ValueError):
            require_coverage(full[1:], "mirror")

    def test_new_path_coordinates_match_native_float32_storage(self):
        self.assertEqual(
            lib.persisted_path("M82.05199813842773,82.26399993896484"),
            "M82.052001953125,82.26399993896484",
        )
        self.assertEqual(lib.persisted_path("M5,0L10,5Z"), "M5,0L10,5Z")
        self.assertEqual(
            lib.persisted_path(lib.persisted_path("M82.05199813842773,0")),
            lib.persisted_path("M82.05199813842773,0"),
        )

    def test_native_touched_set_order_is_not_a_readback_difference(self):
        from check_analytics_library import equivalent_shape

        self.assertTrue(
            equivalent_shape(
                dict(id="a", touched=["geometry-group", "content-group"]),
                dict(id="a", touched=["content-group", "geometry-group"]),
            )
        )
        self.assertFalse(equivalent_shape(dict(id="a", x=1), dict(id="a", x=2)))
        self.assertFalse(
            equivalent_shape(
                dict(id="a", touched=["geometry-group"]),
                dict(id="a", touched=["content-group"]),
            )
        )

    def test_mirror_families_are_appended_beyond_existing_boards(self):
        assets = lib.Assets(lib.MAIN, lib.MIRROR, origin_x=24000)
        assets.add(
            "Series mark",
            dict(theme="light", shape="circle"),
            [lib.mark("circle", "light", lib.MAIN)],
        )
        family = assets.objects[assets.objects[lib.Z]["shapes"][0]]
        self.assertGreaterEqual(family["x"], 24000)
        for shape in assets.objects.values():
            if shape["id"] != lib.Z:
                self.assertGreaterEqual(shape["x"], 24000)

    def test_inaccessible_consumer_is_reported_not_called_unchanged(self):
        import urllib.error
        from unittest.mock import patch
        from write_analytics_library import consumer_inventory

        refs = [dict(id="active"), dict(id="legacy")]
        error = urllib.error.HTTPError(
            "https://penpot.2lovelaces.io", 404, "not found", {}, None
        )
        with patch("write_analytics_library.meta", side_effect=error):
            result = consumer_inventory(refs, [dict(id="active", revn=2)])
        self.assertEqual(result["active"], dict(status="readable", revn=2))
        self.assertEqual(result["legacy"], dict(status="inaccessible", httpStatus=404))
        error.code = 403
        with patch("write_analytics_library.meta", side_effect=error):
            with self.assertRaises(urllib.error.HTTPError):
                consumer_inventory(refs, [])

    def test_writer_rejects_unrelated_or_destructive_changes(self):
        from write_analytics_library import scoped_changes

        for change in [
            dict(type="del-obj"),
            dict(type="mod-obj", pageId="other"),
            dict(type="add-page", id="other"),
        ]:
            with self.assertRaises(ValueError):
                scoped_changes("main", [change])

    def test_paint_comparison_rejects_geometry_or_content_changes(self):
        before = {
            "id": "s",
            "name": "label",
            "type": "text",
            "x": 1,
            "content": {"text": "A"},
            "fills": [{"fillColor": "#0033AD"}],
        }
        after = copy.deepcopy(before)
        after["fills"][0]["fillColorRefId"] = "data"
        after["shapeRef"] = "main"
        self.assertEqual(lib.paint_projection(before), lib.paint_projection(after))
        after["x"] = 2
        self.assertNotEqual(lib.paint_projection(before), lib.paint_projection(after))


if __name__ == "__main__":
    unittest.main()
