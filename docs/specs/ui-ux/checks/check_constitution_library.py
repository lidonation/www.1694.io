"""Read-back and preservation checks for #608. Never writes to Penpot.

Usage: python3 check_constitution_library.py snapshots plan-dir [readback-dir]
Without a read-back the planned pages are checked; with one, the pages read from Penpot
after the write (library.json, constitution.json and prototype.json in readback-dir).
"""

import collections
import json
import pathlib
import sys

import constitution_library as lib
from constitution_library import require

# Attributes a relinked shape may change: its parent and its link to the main.
LINK = {"parentId", "frameId", "shapeRef", "touched", "componentRoot"}
# Penpot may add or drop these on save; they carry no paint, text or geometry.
VOLATILE = {"positionData", "remoteSynced"}


def stable(page):
    """A page without the text layout Penpot's editor caches when a file is opened."""
    objects = {
        id: {k: v for k, v in s.items() if k not in VOLATILE}
        for id, s in page.get("objects", {}).items()
    }
    return dict(page, objects=objects)


def preserved(before, after, ids):
    """Every shape that existed keeps its ID, paint, text and geometry."""
    changed = []
    for id in ids:
        a, b = before[id], after.get(id)
        require(b is not None, "Shape deleted: " + id)
        keys = (a.keys() | b.keys()) - LINK - VOLATILE - {"shapes"}
        diff = sorted(
            k for k in keys if lib.clean_paint(a.get(k)) != lib.clean_paint(b.get(k))
        )
        if diff:
            changed.append((id, diff))
    require(not changed, "Shapes changed: %r" % changed[:5])


def resolve(page, copies, library_objects, components):
    """Each copy resolves to its main: the component, the root and every child."""
    o = page["objects"]
    counts = collections.Counter()
    for c in copies:
        root = o.get(c["copy"])
        require(root is not None, "Copy missing: " + c["copy"])
        comp = components.get(root.get("componentId"))
        require(comp is not None, "Copy of an unknown component: " + c["copy"])
        require(
            root.get("componentFile") == lib.LIB and root.get("componentRoot"),
            "Copy root not linked: " + c["copy"],
        )
        main = library_objects.get(comp["mainInstanceId"])
        require(
            main is not None and root.get("shapeRef") == main["id"],
            "Copy root not on its main: " + c["copy"],
        )
        require(
            main.get("componentId") == comp["id"] and main.get("mainInstance"),
            "Main not marked: " + main["id"],
        )
        refs = [o[k].get("shapeRef") for k in root["shapes"]]
        require(
            refs == main["shapes"], "Copy children do not follow the main: " + c["copy"]
        )
        for k in root["shapes"]:
            s = o[k]
            require(
                s["parentId"] == root["id"] and s["frameId"] == root["id"],
                "Child outside its copy: " + k,
            )
            require(
                not s.get("componentRoot") and not s.get("componentId"),
                "Nested root in a copy: " + k,
            )
        require(
            not (root.get("fills") or root.get("strokes")),
            "Copy root paints: " + c["copy"],
        )
        board = root
        while board["parentId"] != lib.Z:
            board = o[board["parentId"]]
        require(board["id"] == c["board"], "Copy on another board: " + c["copy"])
        counts[comp["id"]] += 1
    return counts


def new_shapes(before, after, copies):
    """Only transparent copy roots and hidden placeholders are added to a page."""
    roots = {c["copy"] for c in copies}
    for id in after.keys() - before.keys():
        s = after[id]
        if id in roots:
            continue
        require(
            s.get("hidden") is True and s.get("shapeRef"), "Unexpected new shape: " + id
        )
        require(s["parentId"] in roots, "Placeholder outside a copy: " + id)


def tree(objects, scope=None):
    """Parent and child links agree both ways: each shape's parent lists it, and each
    listed child names that parent and its frame. Penpot's validator reports a break as
    invalid-parent and child-not-in-parent."""
    ids = objects.keys() if scope is None else scope
    for id in ids:
        s = objects[id]
        if id == lib.Z:
            continue
        parent = objects.get(s["parentId"])
        require(
            parent is not None and id in parent.get("shapes", []),
            "Not in its parent's children: " + id,
        )
        frame = parent["id"] if parent["type"] == "frame" else parent["frameId"]
        require(s["frameId"] == frame, "Wrong frame: " + id)
        for k in s.get("shapes") or []:
            require(objects[k]["parentId"] == id, "Child names another parent: " + k)


def library_page(page, components):
    o = page["objects"]
    tree(o)
    for c in components:
        main = o.get(c["mainInstanceId"])
        require(main is not None, "Main missing: " + c["id"])
        container = o[main["parentId"]]
        require(
            container.get("isVariantContainer"),
            "Main outside its variant container: " + c["id"],
        )
        require(
            main.get("variantId") == container["id"] == c["variantId"],
            "Variant id mismatch: " + c["id"],
        )
        names = [p["name"] for p in c["variantProperties"]]
        require(
            names == lib.prop_names(c["name"]), "Variant properties differ: " + c["id"]
        )
        require(
            main["variantName"]
            == ", ".join(p["value"] for p in c["variantProperties"]),
            "Variant name: " + c["id"],
        )
        visible = [o[k] for k in main["shapes"] if not o[k].get("hidden")]
        require(visible, "Main shows nothing: " + c["id"])
    keys = [
        tuple(p["value"] for p in c["variantProperties"]) + (c["name"],)
        for c in components
    ]
    require(len(keys) == len(set(keys)), "Two mains for one variant")


def check(snapshots, plans, readback=None):
    snapshots, plans = pathlib.Path(snapshots), pathlib.Path(plans)
    read = lambda root, n: json.loads((root / (n + ".json")).read_text())
    plan = read(plans, "plan")
    constitution, library_file, prototype = (
        read(snapshots, "constitution"),
        read(snapshots, "library"),
        read(snapshots, "prototype"),
    )
    require(
        plan["sources"]["constitution"]["revn"] == constitution["revn"]
        and plan["sources"]["library"]["revn"] == library_file["revn"]
        and plan["fingerprints"]["constitution"]
        == lib.fingerprint(
            lib.source_page(constitution, lib.CONSTITUTION_PAGE)["objects"]
        )
        and plan["fingerprints"]["prototype"] == lib.fingerprint(prototype["objects"]),
        "The plan was made from other snapshots",
    )
    if readback:
        rb = pathlib.Path(readback)
        library_now = read(rb, "library")["data"]
        lib_after = library_now["pagesIndex"][lib.PAGE]
        components = library_now["components"]
        old = library_file["data"]
        for key in ("components", "colors", "typographies"):
            require(
                all(library_now[key].get(id) == v for id, v in old[key].items()),
                "Existing library %s changed" % key,
            )
        require(
            all(
                stable(library_now["pagesIndex"].get(id, {})) == stable(v)
                for id, v in old["pagesIndex"].items()
            ),
            "An existing library page changed",
        )
        pages = dict(
            constitution=lib.source_page(
                read(rb, "constitution"), lib.CONSTITUTION_PAGE
            ),
            prototype=read(rb, "prototype"),
        )
        for c in plan["components"]:
            got = components.get(c["id"])
            require(got is not None, "Component not saved: " + c["id"])
            require(
                all(
                    got.get(k) == v
                    for k, v in c.items()
                    if k not in ("source", "modifiedAt")
                ),
                "Component differs: " + c["id"],
            )
    else:
        lib_after = read(plans, "library-page")
        components = {c["id"]: c for c in plan["components"]}
        pages = dict(
            constitution=read(plans, "constitution-after"),
            prototype=read(plans, "prototype-after"),
        )
    planned = list(plan["components"])
    library_page(lib_after, planned)
    before = dict(
        constitution=lib.source_page(constitution, lib.CONSTITUTION_PAGE)["objects"],
        prototype=prototype["objects"],
    )
    counts = collections.Counter()
    for name, page in pages.items():
        copies = [
            c
            for c in plan["copies"]
            if (c["page"] == lib.PROTOTYPE_PAGE) == (name == "prototype")
        ]
        preserved(before[name], page["objects"], before[name].keys())
        inside = {s["id"] for c in copies for s in lib.walk(page["objects"], c["copy"])}
        tree(page["objects"], inside)
        new_shapes(before[name], page["objects"], copies)
        counts += resolve(page, copies, lib_after["objects"], components)
    expected = collections.Counter(c["component"] for c in plan["copies"])
    require(counts == expected, "Copy counts differ from the plan")
    return dict(
        components=len(planned),
        copies=sum(counts.values()),
        byFamily=dict(collections.Counter(c["family"] for c in plan["copies"])),
        boards=len({c["board"] for c in plan["copies"]}),
    )


if __name__ == "__main__":
    if len(sys.argv) not in (3, 4):
        raise SystemExit(__doc__)
    print(json.dumps(check(*sys.argv[1:]), indent=1))
