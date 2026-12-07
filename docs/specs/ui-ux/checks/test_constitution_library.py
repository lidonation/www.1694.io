"""Extraction, linking and preservation contracts for the #608 Constitution library parts."""

import copy
import json
from pathlib import Path
import unittest

import check_constitution_library as checker
import constitution_library as lib
import write_constitution_library as writer

BADGE_COLOUR = {
    "warning": "c-warning",
    "info": "c-info",
    "success": "c-success",
    "danger": "c-danger",
    "neutral": "c-neutral",
}


class FakeColours(lib.Colours):
    def __init__(self):
        self.names = {
            "c-warning": "status.warning-bg",
            "c-info": "status.info-bg",
            "c-success": "status.success-bg",
            "c-danger": "status.danger-bg",
            "c-neutral": "border.subtle",
        }


def shape(id, name, kind="text", x=0, y=0, w=100, h=20, **extra):
    s = dict(
        id=id,
        name=name,
        type=kind,
        **lib.geom(x, y, w, h),
        parentId="g",
        frameId="b",
        fills=extra.pop("fills", []),
        strokes=[],
    )
    if kind == "text":
        size, weight = extra.pop("font", ("14", "400"))
        s["content"] = dict(
            type="root",
            children=[
                dict(
                    type="paragraph-set",
                    children=[
                        dict(
                            type="paragraph",
                            children=[
                                dict(text=name, fontSize=size, fontWeight=weight)
                            ],
                        )
                    ],
                )
            ],
        )
    s.update(extra)
    return s


def badge(id, kind, x, y, label="Changed"):
    return [
        shape(
            id,
            "badge",
            "rect",
            x,
            y,
            76,
            24,
            fills=[dict(fillColor="#FFF3D1", fillColorRefId=BADGE_COLOUR[kind])],
        ),
        shape(id + "-m", "badge mark", "path", x + 8, y + 8, 8, 8),
        shape(id + "-t", label, x=x + 22, y=y + 4, w=57, h=16, font=("12", "600")),
    ]


def page(board_name, groups, width=1280):
    objects = {
        lib.Z: dict(
            id=lib.Z,
            name="Root",
            type="frame",
            parentId=lib.Z,
            frameId=lib.Z,
            shapes=["b"],
            **lib.geom(0, 0, 1, 1),
        )
    }
    board = dict(
        id="b",
        name=board_name,
        type="frame",
        parentId=lib.Z,
        frameId=lib.Z,
        shapes=[],
        **lib.geom(0, 0, width, 3000),
        fills=[],
    )
    objects["b"] = board
    for gid, name, kids in groups:
        g = dict(
            id=gid,
            name=name,
            type="group",
            parentId="b",
            frameId="b",
            shapes=[k["id"] for k in kids],
            **lib.geom(*lib.bounds(kids)),
        )
        board["shapes"].append(gid)
        objects[gid] = g
        for k in kids:
            k["parentId"] = gid
            objects[k["id"]] = k
    return objects


def section(gid, kinds, article=True, was=None, body=2, y=0):
    kids = [shape(gid + "-rule", "header / rule", "rect", 0, y, 720, 1)]
    if article:
        kids.append(
            shape(gid + "-art", "Article I.", y=y + 16, h=16, font=("12", "400"))
        )
    kids.append(shape(gid + "-title", "Section 1", y=y + 38, h=26, font=("20", "600")))
    x = 0
    for n, k in enumerate(kinds):
        kids += badge("%s-b%d" % (gid, n), k, x, y + 70)
        x += 86
    if was:
        kids.append(shape(gid + "-was", was, y=y + 100, h=20))
    for n in range(body):
        kids.append(
            shape(
                "%s-body%d" % (gid, n),
                "Body line %d" % n,
                y=y + 130 + 24 * n,
                h=24,
                font=("16", "400"),
            )
        )
    return kids


class Discovery(unittest.TestCase):
    def test_section_head_stops_before_the_body_and_keeps_the_was_line(self):
        o = page(
            "Constitution: compare — 1280 — light",
            [
                (
                    "g",
                    "Section / X",
                    section("s", ["warning", "info"], was="Was Section 2, Article V."),
                )
            ],
        )
        parts = lib.discover(o, FakeColours())
        self.assertEqual(len(parts), 1)
        p = parts[0]
        self.assertEqual(p["props"], dict(theme="light", state="changed and moved"))
        self.assertEqual(p["children"][-1], "s-was")
        self.assertNotIn("s-body0", p["children"])

    def test_unchanged_and_cut_sections_are_not_parts(self):
        unchanged = section("u", [], body=1)
        cut = section("c", ["warning"], body=2)[-2:]
        o = page(
            "Constitution: compare — 375 — dark",
            [("g1", "Section / A", unchanged), ("g2", "Section / B", cut)],
            375,
        )
        self.assertEqual(lib.discover(o, FakeColours()), [])

    def test_picker_with_wrapped_epochs_and_picker_with_no_version(self):
        def picker(p, n, kind=None, epochs=1):
            kids = [
                shape(p + "-l", "From", y=0),
                shape(p + "-box", "cf-b", "rect", 0, 26, 277, 66),
                shape(p + "-n", "Cardano Constitution 1", y=35, h=24),
            ]
            if kind:
                kids += badge(p + "-b", kind, 13, 60, "Replaced")
            kids += [
                shape(
                    "%s-e%d" % (p, i),
                    "Epochs",
                    x=110,
                    y=60 + 16 * i,
                    h=16,
                    font=("12", "400"),
                )
                for i in range(epochs)
            ]
            return kids + [shape(p + "-c", "chevron", "path", 250, 56, 10, 5)]

        kids = picker("a", 1, "neutral", epochs=2) + picker("b", 1)
        o = page(
            "Constitution — 1280 — light — ja", [("g", "Compare two versions", kids)]
        )
        parts = lib.discover(o, FakeColours())
        self.assertEqual(
            [p["props"]["status"] for p in parts], ["neutral", "not chosen"]
        )
        self.assertEqual(parts[0]["children"][-3:], ["a-e0", "a-e1", "a-c"])

    def test_a_picker_box_at_the_end_of_its_group_is_refused_by_name(self):
        kids = [shape("l", "From"), shape("box", "cf-b", "rect", 0, 26, 277, 66)]
        o = page("Constitution — 1280 — light", [("g", "Compare two versions", kids)])
        with self.assertRaisesRegex(ValueError, "Picker without version name"):
            lib.discover(o, FakeColours())

    def test_a_fold_between_sections_folds_sections_in_any_language(self):
        fold = lambda p, label: [
            shape(p + "-f", "fold", "rect", 0, 0, 720, 44),
            shape(p + "-l", label, x=13, y=12),
            shape(p + "-s", "表示", x=673, y=12, font=("14", "600")),
        ]
        o = page(
            "Constitution: compare — 1280 — light — ja",
            [
                ("g1", "The constitution", fold("a", "変更のない節が4件")),
                (
                    "g2",
                    "Section / PREAMBLE",
                    section("s", ["warning"], body=0)
                    + fold("b", "変更のない段落が2件"),
                ),
            ],
        )
        states = {
            p["anchor"]: p["props"]["state"]
            for p in lib.discover(o, FakeColours())
            if p["family"] == "Fold control"
        }
        self.assertEqual(states, {"a-f": "sections", "b-f": "paragraphs"})

    def test_list_item_states(self):
        rule = lambda p: [shape(p + "-r", "li / rule", "rect", 0, 0, 718, 1)]
        name = lambda p: [shape(p + "-n", "Constitution v2.0", y=16, h=24)]
        unavailable = (
            rule("u")
            + name("u")
            + badge("u-b0", "danger", 140, 16, "Not ratified")
            + badge("u-b1", "warning", 240, 16, "Text unavailable")
        )
        first = name("f") + badge("f-b", "neutral", 220, 0, "Status not confirmed")
        o = page(
            "Constitution — 1280 — light",
            [
                ("g1", "Version / A", unavailable),
                ("g2", "Version / B", first),
                ("g3", "Version / C", rule("x")),
            ],
        )
        states = [
            (p["props"]["state"], p["props"]["status"])
            for p in lib.discover(o, FakeColours())
        ]
        self.assertEqual(
            states, [("text unavailable", "not ratified"), ("default", "neutral")]
        )

    def test_prototype_board_theme_comes_from_its_fill(self):
        board = dict(name="Constitution", fills=[dict(fillColor="#0b1020")])
        self.assertEqual(lib.theme_of(board), "dark")
        with self.assertRaises(ValueError):
            lib.theme_of(dict(name="Constitution", fills=[dict(fillColor="#123456")]))


class Slots(unittest.TestCase):
    def parts(self):
        a = page(
            "Constitution: compare — 1280 — light",
            [("g", "Section / A", section("a", ["warning"], article=True))],
        )
        b = page(
            "Constitution: compare — 1280 — light — at a change",
            [("g", "Section / B", section("b", ["warning"], article=False))],
        )
        pa, pb = lib.discover(a, FakeColours())[0], lib.discover(b, FakeColours())[0]
        pa["_o"], pb["_o"] = a, b
        return pa, pb

    def test_a_shape_only_some_boards_have_becomes_a_hidden_slot(self):
        pa, pb = self.parts()
        exemplar, slots = lib.build_slots([pb, pa], lambda p: p["_o"])
        self.assertIs(exemplar, pa)  # the plain state wins over "at a change"
        self.assertEqual(len(slots), 6)
        self.assertFalse(any(s["extra"] for s in slots))
        self.assertEqual(len(lib.assign(pb, pb["_o"], slots)), 5)

    def test_extra_shape_of_a_later_instance_is_inserted_in_order(self):
        pa, _ = self.parts()
        pb2 = copy.deepcopy(pa)
        pb2["boardName"] += " — zh"
        extra = shape("a-x", "second line", y=60, h=24, font=("9", "400"))
        pb2["_o"] = copy.deepcopy(pa["_o"])
        pb2["_o"]["a-x"] = extra
        pb2["children"].insert(3, "a-x")
        _, slots = lib.build_slots([pa, pb2], lambda p: p["_o"])
        self.assertEqual([s["extra"] for s in slots].index(True), 3)

    def test_assign_refuses_a_part_its_slots_do_not_cover(self):
        pa, _ = self.parts()
        with self.assertRaises(ValueError):
            lib.assign(pa, pa["_o"], [dict(token=("rect", "header / rule"))])


class Overrides(unittest.TestCase):
    def test_words_only_keep_the_main_style(self):
        a = shape("a", "Changed", font=("12", "600"))
        b = lib.retext(a, "Removed")
        b["id"] = "b"
        t = lib.touched(b, a)
        self.assertIn("text-content-text", t)
        self.assertNotIn("text-content-attribute", t)
        self.assertNotIn("geometry-group", t)

    def test_style_and_paint_and_geometry_are_separate_overrides(self):
        a = shape("a", "Label", font=("12", "600"))
        b = shape(
            "b", "Label", x=5, font=("14", "600"), fills=[dict(fillColor="#000000")]
        )
        self.assertEqual(
            lib.touched(b, a),
            ["content-group", "fill-group", "geometry-group", "text-content-attribute"],
        )

    def test_library_file_reference_is_not_an_override(self):
        a = shape(
            "a",
            "r",
            "rect",
            fills=[
                dict(fillColor="#FFFFFF", fillColorRefId="x", fillColorRefFile="lib")
            ],
        )
        b = shape(
            "b",
            "r",
            "rect",
            fills=[
                dict(fillColor="#FFFFFF", fillColorRefId="x", fillColorRefFile="other")
            ],
        )
        self.assertEqual(lib.touched(b, a), [])

    def test_an_unknown_difference_stops_the_plan(self):
        a = shape("a", "r", "rect")
        b = shape("b", "r", "rect", opacity=0.5)
        with self.assertRaises(ValueError):
            lib.touched(b, a)


class Relink(unittest.TestCase):
    def setUp(self):
        self.objects = page(
            "Constitution: compare — 1280 — light",
            [
                ("g1", "Section / A", section("a", ["warning"])),
                ("g2", "Section / B", section("b", ["warning"], article=False)),
            ],
        )
        self.before = copy.deepcopy(self.objects)
        self.parts = lib.discover(self.objects, FakeColours())
        self.library = lib.Library()
        for p in self.parts:
            p["_o"] = self.objects
        self.library.from_instances(
            lib.key_of(self.parts[0]), self.parts, lambda p: p["_o"]
        )
        self.page = dict(id="p", objects=self.objects)
        self.copies = lib.relink(self.page, self.parts, self.library)

    def test_every_original_shape_keeps_its_id_and_attributes(self):
        checker.preserved(self.before, self.objects, self.before.keys())

    def test_copies_follow_their_main_and_hide_what_their_board_lacks(self):
        components = self.library.components
        counts = checker.resolve(
            self.page, self.copies, self.library.objects, components
        )
        self.assertEqual(sum(counts.values()), 2)
        second = self.objects[self.copies[1]["copy"]]
        hidden = [
            self.objects[k] for k in second["shapes"] if self.objects[k].get("hidden")
        ]
        self.assertEqual(len(hidden), 1)
        self.assertIn("visibility-group", hidden[0]["touched"])
        self.assertEqual(
            hidden[0]["shapeRef"],
            self.library.registry[lib.key_of(self.parts[1])]["nodes"][1],
        )
        checker.new_shapes(self.before, self.objects, self.copies)

    def test_the_copy_takes_the_parts_place_in_its_group(self):
        g = self.objects["g1"]
        self.assertEqual(g["shapes"][0], self.copies[0]["copy"])
        self.assertIn("a-body0", g["shapes"])

    def test_body_text_stays_outside_the_copy(self):
        root = self.objects[self.copies[0]["copy"]]
        self.assertNotIn("a-body0", root["shapes"])

    def test_changes_never_delete(self):
        changes = lib.modifications(dict(id="p", objects=self.before), self.page)
        self.assertFalse([c for c in changes if c["type"].startswith("del")])
        broken = copy.deepcopy(self.page)
        del broken["objects"]["a-body0"]
        with self.assertRaises(ValueError):
            lib.modifications(dict(id="p", objects=self.before), broken)


class Order(unittest.TestCase):
    def test_a_parent_is_added_before_its_children(self):
        library = lib.Library()
        key = ("Fold control", "light", "paragraphs")
        slots = [
            dict(shape=shape("s%d" % n, "x", "rect", 0, 10 * n), extra=False)
            for n in range(3)
        ]
        library.add(key, slots, {})
        page = dict(id="p", objects=library.objects)
        empty = dict(id="p", objects={lib.Z: dict(library.objects[lib.Z], shapes=[])})
        added = [
            c["id"] for c in lib.modifications(empty, page) if c["type"] == "add-obj"
        ]
        for id in added:
            parent = library.objects[id]["parentId"]
            if parent != lib.Z:
                self.assertLess(added.index(parent), added.index(id))

    def test_the_checker_finds_a_child_its_parent_does_not_list(self):
        library = lib.Library()
        slots = [dict(shape=shape("s", "x", "rect"), extra=False)]
        library.add(("Fold control", "light", "paragraphs"), slots, {})
        checker.tree(library.objects)
        child = next(
            o
            for o in library.objects.values()
            if o.get("parentId") not in (lib.Z, None)
            and not o.get("mainInstance")
            and o["type"] == "rect"
        )
        child["parentId"] = child["frameId"] = lib.Z
        with self.assertRaises(ValueError):
            checker.tree(library.objects)


class Paths(unittest.TestCase):
    def path(self, content):
        return shape("p", "badge mark", "path", 0, 0, 8, 8, content=content)

    def test_coordinates_in_exponent_form_are_shifted(self):
        moved = lib.shifted(self.path("M1e-3,2L10,20Z"), 1, 1)
        self.assertEqual(moved["content"], "M1.001,3.0L11.0,21.0Z")

    def test_coordinates_not_in_pairs_are_refused_not_left_in_place(self):
        with self.assertRaisesRegex(ValueError, "x,y pairs"):
            lib.shifted(self.path("M 10 20 L 30 40 Z"), 1, 1)

    def test_relative_commands_are_refused(self):
        with self.assertRaisesRegex(ValueError, "Unsupported path command"):
            lib.shifted(self.path("M10,20l5,5Z"), 1, 1)

    def test_equal_paths_compare_equal_in_any_number_form(self):
        self.assertTrue(lib.paths_equal("M1e-3,2L10,20Z", "M0.001,2L10,20Z"))

    def test_a_parent_cycle_stops_the_plan(self):
        before = {lib.Z: dict(id=lib.Z, parentId=lib.Z, frameId=lib.Z, shapes=[])}
        after = dict(before)
        after["a"] = dict(id="a", parentId="b", frameId="b", shapes=["b"])
        after["b"] = dict(id="b", parentId="a", frameId="a", shapes=["a"])
        with self.assertRaisesRegex(ValueError, "Parent cycle"):
            lib.modifications(dict(id="p", objects=before), dict(id="p", objects=after))


class WriterGuards(unittest.TestCase):
    def prototype(self):
        one, two = lib.PROTOTYPE_BOARDS
        objects = {
            lib.Z: dict(id=lib.Z, shapes=[one, two, "elsewhere"]),
            one: dict(id=one, shapes=["inside"]),
            two: dict(id=two, shapes=[]),
            "inside": dict(id="inside"),
            "elsewhere": dict(id="elsewhere"),
        }
        return dict(objects=objects)

    def mod(self, id, page=lib.PROTOTYPE_PAGE):
        return dict(type="mod-obj", id=id, pageId=page, operations=[])

    def add(self, id, parent):
        return dict(
            type="add-obj", id=id, pageId=lib.PROTOTYPE_PAGE, parentId=parent, obj={}
        )

    def test_prototype_writes_stay_inside_the_two_boards(self):
        writer.scoped(
            "prototype",
            [self.add("copy", "inside"), self.add("child", "copy"), self.mod("inside")],
            self.prototype(),
        )
        for change in (self.mod("elsewhere"), self.add("copy", "elsewhere")):
            with self.subTest(change=change), self.assertRaisesRegex(
                ValueError, "outside the two boards"
            ):
                writer.scoped("prototype", [change], self.prototype())

    def test_writes_are_limited_to_their_change_types_and_pages(self):
        cases = [
            ("constitution", [dict(type="del-obj", id="x")], "change type"),
            ("constitution", [self.mod("x", lib.PROTOTYPE_PAGE)], "target page"),
            ("library", [dict(type="add-page", id="other")], "new page"),
            (
                "library",
                [dict(type="add-component", id="c", mainInstancePage="other")],
                "component page",
            ),
        ]
        for name, changes, message in cases:
            with self.subTest(message=message), self.assertRaisesRegex(
                ValueError, message
            ):
                writer.scoped(name, changes)

    def library_page(self):
        main = dict(
            id="main", parentId="fam", frameId="fam", shapes=["kid"], mainInstance=True
        )
        objects = {
            lib.Z: dict(id=lib.Z, parentId=lib.Z, frameId=lib.Z, shapes=["fam"]),
            "fam": dict(id="fam", parentId=lib.Z, frameId=lib.Z, shapes=["main"]),
            "main": main,
            "kid": dict(id="kid", parentId="main", frameId="main"),
        }
        return dict(objects=objects)

    def test_the_repair_gives_main_children_back_their_main_only(self):
        plan = self.library_page()
        written = copy.deepcopy(plan["objects"])
        written["kid"].update(parentId=lib.Z, frameId=lib.Z)
        changes = writer.reparent_changes(written, plan)
        self.assertEqual([c["id"] for c in changes], ["kid"])
        self.assertEqual(
            changes[0]["operations"][0]["value"],
            dict(parentId="main", frameId="main"),
        )
        self.assertEqual(writer.reparent_changes(plan["objects"], plan), [])
        for broken, message in (
            (dict(main=dict(written["main"], mainInstance=False)), "Only main"),
            (dict(main=dict(written["main"], shapes=[])), "does not list"),
            (
                {lib.Z: dict(written[lib.Z], shapes=["fam", "kid"])},
                "listed at the page root",
            ),
        ):
            with self.subTest(message=message), self.assertRaisesRegex(
                ValueError, message
            ):
                writer.reparent_changes(dict(written, **broken), plan)


class Readback(unittest.TestCase):
    def test_cached_text_layout_is_not_a_change(self):
        page = dict(objects={"t": dict(id="t", name="x", positionData=None)})
        opened = dict(objects={"t": dict(id="t", name="x", positionData=[dict(x=1)])})
        self.assertEqual(checker.stable(page), checker.stable(opened))
        renamed = dict(objects={"t": dict(id="t", name="y")})
        self.assertNotEqual(checker.stable(page), checker.stable(renamed))


class Derived(unittest.TestCase):
    def test_hide_keeps_the_right_edge_of_show(self):
        show = shape(
            "s", "Show", x=1017, w=lib.one_line_width("Show"), font=("14", "600")
        )
        hide = lib.regeom(
            lib.retext(show, "Hide"),
            x=show["x"] + lib.MEASURED["Show"] - lib.MEASURED["Hide"],
            width=lib.one_line_width("Hide"),
        )
        self.assertAlmostEqual(
            show["x"] + lib.MEASURED["Show"], hide["x"] + lib.MEASURED["Hide"]
        )
        self.assertEqual(lib.text(hide["content"]), "Hide")

    def test_only_one_run_labels_can_be_retexted(self):
        s = shape("s", "Two")
        s["content"]["children"][0]["children"][0]["children"].append(
            dict(text=" runs")
        )
        with self.assertRaises(ValueError):
            lib.retext(s, "One")


class Manifest(unittest.TestCase):
    def test_component_manifest_matches_the_spec_variants(self):
        path = (
            Path(__file__).resolve().parents[1]
            / "assets"
            / "constitution-library-components.json"
        )
        manifest = json.loads(path.read_text())
        seen = {
            (c["family"],) + tuple(c["variant"].values())
            for c in manifest["components"]
        }
        for family, props in lib.FAMILIES.items():
            for theme in lib.THEMES:
                first = list(props)[0]
                for value in props[first]:
                    self.assertTrue(
                        any(
                            k[0] == family and k[1] == theme and value in k
                            for k in seen
                        ),
                        (family, theme, value),
                    )
        self.assertEqual(
            sum(c["copies"] for c in manifest["components"]), manifest["copies"]
        )


if __name__ == "__main__":
    unittest.main()
