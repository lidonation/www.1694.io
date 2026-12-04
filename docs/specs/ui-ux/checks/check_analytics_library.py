"""Offline #488 acceptance checks on planned or persisted Penpot JSON.
Usage: python3 check_analytics_library.py snapshots plan-directory [readback-directory]
This is not Penpot's native validator or a visual check.
"""

import collections
import json
from pathlib import Path
import sys
import analytics_library as lib
from check_pulse_library import graph

if not __debug__:
    raise RuntimeError("Acceptance checks require assertions; do not use -O")


def require(condition, message):
    if not condition:
        raise ValueError(message)


FAMILIES = {
    "Header": 4,
    "Series mark": 10,
    "View switch": 4,
    "Chart card": 4,
    "Outlined badge": 4,
}


def require_coverage(components, label):
    require(
        collections.Counter(c["name"] for c in components) == FAMILIES,
        "Component coverage incomplete: " + label,
    )


def equivalent_shape(expected, actual):
    """Penpot serializes `touched` from a set; only its order is immaterial."""
    if actual is None:
        return False
    normalize = lambda shape: (
        dict(shape, touched=sorted(shape["touched"])) if "touched" in shape else shape
    )
    return normalize(expected) == normalize(actual)


def check(snapshots, plans, readbacks=None):
    snapshots, plans = Path(snapshots), Path(plans)
    readbacks = Path(readbacks) if readbacks else plans
    read = lambda root, name: json.loads((root / (name + ".json")).read_text())
    plan = read(plans, "plan")
    for name in ["main", "library"]:
        f = read(snapshots, name)
        require(
            all(f[k] == plan["sources"][name][k] for k in ["id", "revn", "vern"]),
            "Plan source differs: " + name,
        )
    for name, src in [("analytics", "main-analytics"), ("mirror", "main-lib")]:
        require(
            lib.fingerprint(read(snapshots, src)) == plan["pages"][name],
            "Plan page differs: " + name,
        )
    before = read(snapshots, "main-analytics")
    after = read(readbacks, "analytics")
    require(
        before["objects"].keys() == after["objects"].keys(),
        "Analytics objects added or removed",
    )
    for id, s in before["objects"].items():
        require(
            lib.paint_projection(s) == lib.paint_projection(after["objects"][id]),
            "Paint changed: " + id,
        )
    shared = read(readbacks, "library")
    mirror = read(readbacks, "mirror")
    graph(shared)
    for id, s in read(snapshots, "main-lib")["objects"].items():
        actual = mirror["objects"][id]
        if id == lib.Z:
            require(
                actual["shapes"][: len(s["shapes"])] == s["shapes"],
                "Existing mirror board order changed",
            )
            require(
                {k: v for k, v in actual.items() if k != "shapes"}
                == {k: v for k, v in s.items() if k != "shapes"},
                "Mirror root changed",
            )
        else:
            require(actual == s, "Existing library object changed: " + id)
    for components, page, file in [
        (plan["components"], shared, lib.LIB),
        (plan["mirrorComponents"], mirror, lib.MAIN),
    ]:
        for c in components:
            main = page["objects"][c["mainInstanceId"]]
            require(
                main.get("mainInstance")
                and main["componentId"] == c["id"]
                and main["componentFile"] == file,
                "Invalid main: " + c["id"],
            )
            require(main["name"] == c["path"] + " / " + c["name"], "Main name differs")
            require(main["variantId"] == c["variantId"], "Variant differs")
    old_boards = lib.boards(read(snapshots, "main-lib"))
    old_ids = {b["id"] for b in old_boards}
    for added in lib.boards(mirror):
        if added["id"] in old_ids:
            continue
        for existing in old_boards:
            require(
                added["x"] >= existing["x"] + existing["width"]
                or existing["x"] >= added["x"] + added["width"]
                or added["y"] >= existing["y"] + existing["height"]
                or existing["y"] >= added["y"] + added["height"],
                "New mirror board overlaps existing library",
            )
    for key in ["components", "mirrorComponents"]:
        require_coverage(plan[key], key)
    mains = {c["id"]: c for c in plan["components"]}
    for b in lib.boards(after):
        for s in lib.walk(after["objects"], b["id"]):
            if s["name"] == "Header" and b["width"] >= 1024:
                require(
                    s.get("componentId") in mains and s.get("componentFile") == lib.LIB,
                    "Unlinked header: " + s["id"],
                )
                require(
                    s.get("shapeRef") == mains[s["componentId"]]["mainInstanceId"],
                    "Unresolved header main",
                )
                refs = {n["id"] for n in lib.walk(shared["objects"], s["shapeRef"])}
                require(
                    all(
                        n.get("shapeRef") in refs
                        for n in lib.walk(after["objects"], s["id"])
                    ),
                    "Unresolved header child",
                )
            expected = json.loads(json.dumps(s))
            lib.recolor(expected, lib.theme_of(b), lib.LIB)
            require(expected == s, "Series has an unbound data style: " + s["id"])
    # Token aliases agree with the code roles without requiring #480 to have landed.
    tokens = read(Path(__file__).parent.parent / "assets", "tokens")["color"]
    for theme in lib.VALUES:
        for i, role in enumerate(lib.ROLES):
            require(
                tokens[role]["$extensions"]["io.1694.mode"][theme].upper()
                == lib.VALUES[theme][i],
                "Code token mismatch: " + role,
            )
    print(
        json.dumps(
            dict(
                status="pass",
                **plan["counts"],
                components=len(plan["components"]),
                mirrorComponents=len(plan["mirrorComponents"]),
            )
        )
    )


if __name__ == "__main__":
    if not 3 <= len(sys.argv) <= 4:
        raise SystemExit(__doc__)
    check(*sys.argv[1:])
