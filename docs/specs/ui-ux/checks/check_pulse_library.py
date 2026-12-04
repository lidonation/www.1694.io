"""Read-only #551 planned/read-back component and preservation checks.
Usage: python3 check_pulse_library.py snapshots plan-directory [readback-directory]
No network calls. Does not substitute for Penpot's native validator/rendering.
"""

import collections
import json
from pathlib import Path
import sys
import pulse_library as lib

if not __debug__:
    raise RuntimeError("Acceptance checks require assertions; do not use -O")


def graph(page):
    objects = page["objects"]
    seen = set()
    for id, shape in objects.items():
        assert id == shape["id"], ("id", id)
        assert (
            shape["frameId"] in objects and objects[shape["frameId"]]["type"] == "frame"
        ), ("frame", id)
        assert len(set(shape.get("shapes", []))) == len(shape.get("shapes", [])), (
            "duplicate children",
            id,
        )
        for child in shape.get("shapes", []):
            assert child in objects and objects[child]["parentId"] == id, (
                "parent",
                id,
                child,
            )
            assert child not in seen, ("multiple parents", child)
            seen.add(child)
    assert seen == objects.keys() - {lib.Z}, (
        "orphans",
        objects.keys() - seen - {lib.Z},
    )


def preservation(before, after):
    for id, original in before["objects"].items():
        if id not in after["objects"]:
            assert (
                original["type"] == "group"
                and not original.get("fills")
                and not original.get("strokes")
                and not original.get("interactions")
            ), ("painted shape removed", id)
            continue
        actual = after["objects"][id]
        assert lib.paint_projection(original) == lib.paint_projection(actual), (
            "paint changed",
            id,
            original["name"],
        )
    for id in after["objects"].keys() - before["objects"].keys():
        shape = after["objects"][id]
        assert (
            shape["type"] == "frame"
            and shape["fills"] == []
            and shape["strokes"] == []
            and shape["showContent"]
        ), ("new paint", id)


def require_plan_baseline(plan, files, source, before):
    """Reject a plan generated from different snapshots than the ones checked."""
    for name, recorded in plan["sources"].items():
        if any(recorded[k] != files[name][k] for k in ("revn", "vern")):
            raise ValueError(name + " revision differs from the plan; regenerate it")
    if plan["pages"][source]["fingerprint"] != lib.fingerprint(before):
        raise ValueError(source + " page differs from the plan's snapshot")


def check(snapshots, plans, readbacks=None):
    snapshots, plans = Path(snapshots), Path(plans)
    readbacks = Path(readbacks) if readbacks else plans
    plan = json.loads((plans / "plan.json").read_text())
    library = json.loads((plans / "library-page.json").read_text())
    graph(library)
    components = {c["id"]: c for c in plan["components"]}
    for c in components.values():
        head = library["objects"][c["mainInstanceId"]]
        assert (
            head["mainInstance"]
            and head["componentId"] == c["id"]
            and head["componentFile"] == lib.LIB
        )
        assert c["mainInstancePage"] == lib.PAGE and head["variantId"] == c["variantId"]
        assert (
            head["name"]
            == library["objects"][c["variantId"]]["name"]
            == c["path"] + " / " + c["name"]
        )
        assert head["variantName"] == ", ".join(
            p["value"] for p in c["variantProperties"]
        )
    for theme in ("light", "dark"):

        def states(family):
            return {
                next(p["value"] for p in c["variantProperties"] if p["name"] == "state")
                for c in components.values()
                if c["name"] == family
                and dict(name="theme", value=theme) in c["variantProperties"]
            }

        assert states("Live bar") >= {
            "live",
            "holding",
            "paused",
            "reconnecting",
            "unavailable",
        }
        assert states("Waiting control") >= {"one", "many", "latest"}
        assert states("End line") >= {"loading", "failed", "start"}
        assert states("Delegation bundle") >= {"closed", "open"}
    assert {(c["path"], c["name"], c["color"]) for c in plan["colors"]} == {
        ("Light", "surface.note", "#EEE5E4"),
        ("Dark", "surface.note", "#1B151B"),
    }
    counts = {}
    files = {
        name: json.loads((snapshots / (name + ".json")).read_text())
        for name in plan["sources"]
    }
    for source in ("pulse", "home", "timeline"):
        f = files.get(source) or json.loads(
            (snapshots / (source + ".json")).read_text()
        )
        before = lib.source_page(f)
        require_plan_baseline(plan, files, source, before)
        after = json.loads((readbacks / (source + "-after.json")).read_text())
        graph(after)
        preservation(before, after)
        instances = [i for i in plan["instances"] if i["source"] == source]
        assert len({i["head"] for i in instances}) == len(instances)
        counts[source] = dict(collections.Counter(i["family"] for i in instances))
        for i in instances:
            head = after["objects"][i["head"]]
            assert (
                head["componentId"] == i["component"]
                and head["componentFile"] == lib.LIB
            )
            assert (
                head["shapeRef"] in library["objects"] and i["component"] in components
            )
            for child in lib.walk(after["objects"], head["id"]):
                assert child.get("shapeRef") in library["objects"], (
                    "unlinked child",
                    source,
                    child["id"],
                )
                touched = set(child.get("touched", []))
                assert (
                    not (
                        touched
                        & {
                            "text-content-text",
                            "text-content-attribute",
                            "text-content-structure",
                        }
                    )
                    or "content-group" in touched
                )
    assert len(plan["pages"]["pulse"]["boards"]) == 127
    return dict(
        status="pass",
        components=len(components),
        instances=len(plan["instances"]),
        counts=counts,
    )


if __name__ == "__main__":
    print(json.dumps(check(*sys.argv[1:]), indent=2))
