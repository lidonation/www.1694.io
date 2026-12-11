"""Preservation and extraction contracts for the #551 design migration."""

import copy
import json
from pathlib import Path
import unittest
import check_pulse_library as checker
import pulse_library as lib


def shape(id, name, kind="text", y=100, **extra):
    return {
        "id": id,
        "name": name,
        "type": kind,
        "x": 40,
        "y": y,
        "width": 300,
        "height": 20,
        "parentId": "board",
        "frameId": "board",
        "content": (
            {"type": "root", "children": [{"text": name}]} if kind == "text" else None
        ),
        **extra,
    }


class Extraction(unittest.TestCase):
    def test_flat_entries_stop_before_rails_and_sidebar(self):
        nodes = [
            shape("date", "8 July", y=82),
            shape("card", "card", "rect", y=80),
            shape("origin", "Vote"),
            shape("title", "A proposal", y=140),
            shape("link", "View on GovTool", y=170),
            shape("rail", "rail", "rect", y=80),
            shape("side", "h3 / Activity in numbers", y=100, x=940),
        ]
        objects = {o["id"]: o for o in nodes}
        board = shape("board", "Timeline — 1280 — light", "frame", shapes=list(objects))
        objects["board"] = board
        parts = lib.flat_entry_parts(objects, board)
        self.assertEqual(len(parts), 1)
        self.assertEqual(parts[0]["family"], "Vote entry")
        self.assertEqual(
            parts[0]["children"], ["date", "card", "origin", "title", "link"]
        )

    def test_epoch_count_is_not_part_of_the_first_entry(self):
        nodes = [
            shape("epoch", "17 events", y=48),
            shape("date", "8 July", y=82),
            shape("card", "card", "rect", y=80),
            shape("origin", "Vote"),
            shape("title", "Proposal", y=140),
            shape("rail", "rail", "rect", y=80),
        ]
        objects = {o["id"]: o for o in nodes}
        board = shape("board", "Timeline — 1280 — light", "frame", shapes=list(objects))
        objects["board"] = board
        self.assertNotIn("epoch", lib.flat_entry_parts(objects, board)[0]["children"])

    def test_clock_in_a_note_title_does_not_enable_origin_time(self):
        objects = {
            "origin": shape("origin", "Note"),
            "title": shape("title", "Call at 09:00 UTC"),
        }
        p = dict(family="Note entry", children=list(objects))
        board = dict(width=1280, name="Timeline — 1280 — light")
        self.assertEqual(
            lib.classify_props(p, objects, board, "timeline")["time"], "off"
        )

    def test_numbers_bar_never_absorbs_profile_navigation(self):
        nodes = [
            shape("label", "41 of 46 actions", y=379),
            shape("track", "bar track", "rect", y=407),
            shape("fill", "bar: participation", "rect", y=407),
            shape("tab", "Profile", y=451),
            shape("numbers", "h3 / Activity in numbers", y=635),
            shape("yes", "Yes", y=757),
            shape("yes-track", "bar track", "rect", y=764),
            shape("yes-fill", "bar: Yes", "rect", y=764),
            shape("value", "28", y=757),
        ]
        objects = {o["id"]: o for o in nodes}
        objects["board"] = shape(
            "board",
            "Timeline — 1280 — light",
            "frame",
            width=1280,
            shapes=list(objects),
        )
        objects[lib.Z] = shape(lib.Z, "Root Frame", "frame", shapes=["board"])
        parts = lib.discover({"id": "p", "objects": objects}, "timeline")
        bars = [p for p in parts if p["family"] == "Labelled vote bar"]
        self.assertEqual(len(bars), 1)
        self.assertEqual(bars[0]["children"], ["yes", "yes-track", "yes-fill", "value"])

    def test_same_named_pulse_group_can_contain_two_entries(self):
        ids = ["rail1", "origin1", "title1", "rail2", "origin2", "title2"]
        objects = {
            i: shape(
                i,
                (
                    "rail"
                    if i.startswith("rail")
                    else "Vote" if i.startswith("origin") else "Title"
                ),
                "rect" if i.startswith("rail") else "text",
            )
            for i in ids
        }
        objects["g"] = shape("g", "Entry / Vote / Title", "group", shapes=ids)
        parts = lib.pulse_entry_parts(objects, objects["g"])
        self.assertEqual([p["children"] for p in parts], [ids[:3], ids[3:]])

    def test_fingerprint_detects_text_and_revision_drifts(self):
        p = {"id": "p", "objects": {"a": shape("a", "Vote")}}
        q = copy.deepcopy(p)
        q["objects"]["a"]["content"]["children"][0]["text"] = "Note"
        self.assertNotEqual(lib.fingerprint(p), lib.fingerprint(q))
        with self.assertRaisesRegex(ValueError, "revision"):
            lib.require_baseline({"revn": 4, "vern": 0}, {"revn": 5, "vern": 0}, p, p)
        with self.assertRaisesRegex(ValueError, "page"):
            lib.require_baseline({"revn": 4, "vern": 0}, {"revn": 4, "vern": 0}, p, q)

    def test_paint_projection_ignores_only_structural_linking(self):
        s = shape("a", "Title")
        t = copy.deepcopy(s)
        t.update(
            parentId="new-head",
            frameId="new-head",
            shapeRef="main-title",
            touched=["content-group"],
        )
        self.assertEqual(lib.paint_projection(s), lib.paint_projection(t))
        t["content"]["children"][0]["text"] = "Changed"
        self.assertNotEqual(lib.paint_projection(s), lib.paint_projection(t))

    def test_shift_rejects_path_commands_without_coordinate_pairs(self):
        path = shape("p", "icon", "path", content="M0,0L10,0Z")
        moved = lib.shifted(path, 5, 7)
        self.assertEqual(moved["content"], "M5.0,7.0L15.0,7.0Z")
        for content in ("M0,0H10Z", "M0,0V10Z", "M0,0A5,5,0,0,1,10,10", "m0,0l10,0"):
            with self.subTest(content=content), self.assertRaisesRegex(
                ValueError, "path command"
            ):
                lib.shifted(dict(path, content=content), 5, 7)

    def test_source_page_accepts_file_and_page_snapshots(self):
        page = {"id": "p", "objects": {}}
        self.assertIs(lib.source_page(page), page)
        self.assertIs(lib.source_page({"data": {"pagesIndex": {"p": page}}}), page)


class Changes(unittest.TestCase):
    def test_new_objects_are_not_assigned_twice(self):
        root = shape(lib.Z, "Root Frame", "frame", shapes=[])
        before = {"id": "page", "objects": {lib.Z: root}}
        after = copy.deepcopy(before)
        after["objects"][lib.Z]["shapes"] = ["head"]
        after["objects"]["head"] = shape(
            "head", "head", "frame", parentId=lib.Z, frameId=lib.Z, shapes=["leaf"]
        )
        after["objects"]["leaf"] = shape(
            "leaf", "leaf", parentId="head", frameId="head", touched=["name-group"]
        )
        changes = lib.modifications(before, after)
        adds = {c["id"]: c for c in changes if c["type"] == "add-obj"}
        self.assertEqual(set(adds), {"head", "leaf"})
        self.assertEqual(adds["head"]["obj"]["shapes"], [])
        assigns = {
            c["id"]: op["value"]
            for c in changes
            if c["type"] == "mod-obj"
            for op in c["operations"]
            if op["type"] == "assign"
        }
        self.assertEqual(
            assigns, {lib.Z: {"shapes": ["head"]}, "head": {"shapes": ["leaf"]}}
        )
        touched = [
            c["id"]
            for c in changes
            if c["type"] == "mod-obj"
            and any(op["type"] == "set-touched" for op in c["operations"])
        ]
        self.assertEqual(touched, ["leaf"])


class Variants(unittest.TestCase):
    def test_missing_waiting_source_names_the_theme(self):
        library = lib.Library()
        library.components["c"] = dict(
            name="Waiting control",
            variantProperties=[
                dict(name="theme", value="light"),
                dict(name="state", value="one"),
            ],
        )
        with self.assertRaisesRegex(ValueError, "light"):
            library.complete_waiting_variants()


class Acceptance(unittest.TestCase):
    def test_plan_must_come_from_the_checked_snapshots(self):
        page = {"id": "p", "objects": {lib.Z: shape(lib.Z, "Root", "frame")}}
        changed = copy.deepcopy(page)
        changed["objects"][lib.Z]["name"] = "Changed"
        files = {"revn": 4, "vern": 0}
        plan = dict(
            sources={"pulse": files, "library": files},
            pages={"pulse": {"fingerprint": lib.fingerprint(page)}},
        )
        snapshots = {"pulse": dict(files), "library": dict(files)}
        checker.require_plan_baseline(plan, snapshots, "pulse", page)
        with self.assertRaisesRegex(ValueError, "page"):
            checker.require_plan_baseline(plan, snapshots, "pulse", changed)
        stale = dict(snapshots, library={"revn": 5, "vern": 0})
        with self.assertRaisesRegex(ValueError, "revision"):
            checker.require_plan_baseline(plan, stale, "pulse", page)


class ComponentManifest(unittest.TestCase):
    def test_published_counts_and_required_variant_axes(self):
        path = (
            Path(__file__).resolve().parent.parent
            / "assets"
            / "pulse-library-components.json"
        )
        manifest = json.loads(path.read_text())
        components = manifest["components"]
        self.assertEqual(len({c["id"] for c in components}), len(components))
        self.assertEqual(
            sum(sum(c["instances"].values()) for c in components), manifest["instances"]
        )
        for source, counts in manifest["counts"].items():
            for family, count in counts.items():
                self.assertEqual(
                    sum(
                        c["instances"].get(source, 0)
                        for c in components
                        if c["name"] == family
                    ),
                    count,
                )
        for component in components:
            self.assertEqual(component["mainInstancePage"], manifest["library"]["page"])
        for theme in ("light", "dark"):
            families = {}
            for component in components:
                props = {p["name"]: p["value"] for p in component["variantProperties"]}
                if props["theme"] == theme:
                    families.setdefault(component["name"], []).append(props)
            for family, states in [
                (
                    "Live bar",
                    {"live", "holding", "paused", "reconnecting", "unavailable"},
                ),
                ("Waiting control", {"one", "many", "latest"}),
                ("End line", {"loading", "failed", "start"}),
                ("Delegation bundle", {"open", "closed"}),
            ]:
                self.assertTrue(
                    states <= {p["state"] for p in families[family]}, (theme, family)
                )
            for family in ("Vote entry", "Note entry", "Delegation entry"):
                self.assertIn(
                    ("off", "off"), {(p["drep"], p["time"]) for p in families[family]}
                )
                self.assertIn(
                    ("on", "on"), {(p["drep"], p["time"]) for p in families[family]}
                )
            self.assertEqual(
                {(p["current"], p["count"]) for p in families["Epoch heading"]},
                {(c, n) for c in ("on", "off") for n in ("on", "off")},
            )


if __name__ == "__main__":
    unittest.main()
