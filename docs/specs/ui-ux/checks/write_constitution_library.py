"""Guarded #608 Penpot authoring; dry-run unless --apply is explicit.

Usage: PENPOT_API_TOKEN=... python3 write_constitution_library.py snapshots plan-dir output [--apply]
       ... write_constitution_library.py snapshots plan-dir output --repair-library written [--apply]
Writes, in order, the new library page and its components, then the Constitution page,
then the two prototype boards of page 12 of 1694.io 2.0. Before each write the file's
revision and the page are compared with the snapshot the plan was made from; the write
sends that revn and vern and is read back before the next one. Never retries a mutation:
on a timeout, read the file again before deciding anything. No deletion, no force-sync.
"""

import argparse
import json
import os
from pathlib import Path
import urllib.request
import uuid

import constitution_library as lib
from check_constitution_library import check
from constitution_library import require

FEATURES = [
    "fdata/pointer-map",
    "fdata/objects-map",
    "fdata/path-data",
    "fdata/shape-data-type",
    "components/v2",
    "layout/grid",
    "design-tokens/v1",
    "variants/v1",
]
HOST = "https://penpot.2lovelaces.io/api/rpc/command/"
ALLOWED = {
    "library": ({"add-page", "add-obj", "mod-obj", "add-component"}, {lib.PAGE}),
    "constitution": ({"add-obj", "mod-obj"}, {lib.CONSTITUTION_PAGE}),
    "prototype": ({"add-obj", "mod-obj"}, {lib.PROTOTYPE_PAGE}),
}
FILES = {"library": lib.LIB, "constitution": lib.CONSTITUTION, "prototype": lib.MAIN}


def rpc(command, body):
    token = os.environ.get("PENPOT_API_TOKEN")
    require(token, "PENPOT_API_TOKEN is required")
    request = urllib.request.Request(
        HOST + command,
        data=json.dumps(body).encode(),
        headers={
            "Authorization": "Token " + token,
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )
    return json.load(urllib.request.urlopen(request, timeout=290))


def meta(file):
    return rpc("get-file", dict(id=file, features=FEATURES))


def full(file):
    return rpc("get-file", dict(id=file))


def page(file, id):
    return rpc("get-page", dict(fileId=file, pageId=id))


def saver(output):
    def save(name, value):
        (output / (name + ".json")).write_text(json.dumps(value))
        return value

    return save


def readback(snapshots, plans, output, receipt):
    """Read the three files back after a write and check them against the plan."""
    save = saver(output)
    save("library", full(lib.LIB))
    save("constitution", full(lib.CONSTITUTION))
    save("prototype", dict(page(lib.MAIN, lib.PROTOTYPE_PAGE), id=lib.PROTOTYPE_PAGE))
    receipt["readback"] = check(snapshots, plans, output)
    save("receipt", receipt)
    return receipt


def scoped(name, changes, prototype=None):
    types, pages = ALLOWED[name]
    for c in changes:
        require(
            c["type"] in types, "Unexpected change type in %s: %s" % (name, c["type"])
        )
        if "pageId" in c:
            require(c["pageId"] in pages, "Unexpected target page in " + name)
        if c["type"] == "add-page":
            require(c["id"] == lib.PAGE, "Unexpected new page")
        if c["type"] == "add-component":
            require(c["mainInstancePage"] == lib.PAGE, "Unexpected component page")
    if name == "prototype":
        # Only shapes inside the two Constitution boards, or shapes added inside them.
        inside = {
            s["id"]
            for b in lib.PROTOTYPE_BOARDS
            for s in lib.walk(prototype["objects"], b)
        }
        added = {c["id"] for c in changes if c["type"] == "add-obj"}
        for c in changes:
            target = c["id"] if c["type"] == "mod-obj" else c["parentId"]
            require(
                target in inside or target in added,
                "Prototype write outside the two boards: " + target,
            )


def current_page(name):
    if name == "constitution":
        return page(lib.CONSTITUTION, lib.CONSTITUTION_PAGE)
    if name == "prototype":
        return page(lib.MAIN, lib.PROTOTYPE_PAGE)
    return None


def run(snapshots, plans, output, apply=False):
    snapshots, plans, output = Path(snapshots), Path(plans), Path(output)
    output.mkdir(parents=True, exist_ok=True)
    save = saver(output)
    read = lambda root, n: json.loads((root / (n + ".json")).read_text())
    check(snapshots, plans)
    plan = read(plans, "plan")
    for name, changes in plan["changes"].items():
        scoped(name, changes, read(snapshots, "prototype"))
    expected = {
        "library": (
            plan["sources"]["library"]["revn"],
            plan["sources"]["library"]["vern"],
        ),
        "constitution": (
            plan["sources"]["constitution"]["revn"],
            plan["sources"]["constitution"]["vern"],
        ),
    }
    main = meta(lib.MAIN)
    expected["prototype"] = (main["revn"], main["vern"])
    fingerprints = dict(plan["fingerprints"])

    def preflight(name):
        f = meta(FILES[name])
        require(
            (f["revn"], f["vern"]) == expected[name],
            "Revision moved since the plan: %s %r -> %r"
            % (name, expected[name], (f["revn"], f["vern"])),
        )
        p = current_page(name)
        if p is not None:
            require(
                lib.fingerprint(p["objects"]) == fingerprints[name],
                "Page changed since the plan: " + name,
            )
        if name == "library":
            require(
                lib.PAGE not in f["data"]["pagesIndex"], "Library page already exists"
            )
        return f

    for name in ("library", "constitution", "prototype"):
        preflight(name)
    save(
        "preflight",
        dict(
            status="pass",
            apply=apply,
            revisions={n: list(v) for n, v in expected.items()},
        ),
    )
    if not apply:
        print("DRY RUN: guarded preflight passed; no writes", expected, flush=True)
        return
    receipts = {}
    for name in ("library", "constitution", "prototype"):
        before = preflight(name)
        revn, vern = expected[name]
        response = rpc(
            "update-file",
            dict(
                id=FILES[name],
                sessionId=str(uuid.uuid4()),
                revn=revn,
                vern=vern,
                changes=plan["changes"][name],
                features=FEATURES,
                skipValidate=False,
            ),
        )
        save(name + "-response", response)
        require(
            not isinstance(response, dict) or not response.get("rejected"),
            "Write rejected: " + name,
        )
        after = meta(FILES[name])
        require(
            after["revn"] == revn + 1,
            "Unexpected post-write revision for %s: %s" % (name, after["revn"]),
        )
        touched_pages = {c.get("pageId") for c in plan["changes"][name]} | (
            {lib.PAGE} if name == "library" else set()
        )
        require(
            all(
                after["data"]["pagesIndex"].get(id) == pointer
                for id, pointer in before["data"]["pagesIndex"].items()
                if id not in touched_pages
            ),
            "Another page changed: " + name,
        )
        receipts[name] = dict(
            file=FILES[name],
            before=revn,
            after=after["revn"],
            changes=len(plan["changes"][name]),
        )
        save("receipt", receipts)
        print(name, receipts[name], flush=True)
    receipts = readback(snapshots, plans, output, receipts)
    print(json.dumps(receipts, indent=1), flush=True)


def reparent_changes(page_objects, plan_page):
    """Main children that Penpot put at the page root because the first write added them
    before their main (revision 40). Each is given back the parent the plan gave it, which
    already lists it; nothing else changes."""
    changes = []
    for id, planned in plan_page["objects"].items():
        if id == lib.Z:
            continue
        s = page_objects[id]
        if (s["parentId"], s["frameId"]) == (planned["parentId"], planned["frameId"]):
            continue
        parent = page_objects[planned["parentId"]]
        require(parent.get("mainInstance"), "Only main children are repaired: " + id)
        require(id in parent["shapes"], "The main does not list its child: " + id)
        require(
            id not in page_objects[lib.Z]["shapes"],
            "Child listed at the page root: " + id,
        )
        changes.append(
            dict(
                type="mod-obj",
                id=id,
                pageId=lib.PAGE,
                operations=[
                    dict(
                        type="assign",
                        value=dict(
                            parentId=planned["parentId"], frameId=planned["frameId"]
                        ),
                        ignoreTouched=True,
                        ignoreGeometry=True,
                    )
                ],
            )
        )
    return changes


def repair(snapshots, plans, written, output, apply=False):
    """Repair the library page written at revision 40, then read all three files back."""
    snapshots, plans, written, output = (
        Path(snapshots),
        Path(plans),
        Path(written),
        Path(output),
    )
    output.mkdir(parents=True, exist_ok=True)
    save = saver(output)
    read = lambda root, n: json.loads((root / (n + ".json")).read_text())
    receipt = read(written, "receipt")
    revn = receipt["library"]["after"]
    library = full(lib.LIB)
    require(
        library["revn"] == revn,
        "Library moved since the first write: %s" % library["revn"],
    )
    before = read(written, "library")["data"]["pagesIndex"][lib.PAGE]
    now = library["data"]["pagesIndex"][lib.PAGE]
    require(
        lib.fingerprint(now["objects"]) == lib.fingerprint(before["objects"]),
        "Library page edited since the first write",
    )
    changes = reparent_changes(now["objects"], read(plans, "library-page"))
    save("repair-changes", changes)
    print("repair changes", len(changes), flush=True)
    if not apply:
        print("DRY RUN: no writes", flush=True)
        return
    response = rpc(
        "update-file",
        dict(
            id=lib.LIB,
            sessionId=str(uuid.uuid4()),
            revn=revn,
            vern=library["vern"],
            changes=changes,
            features=FEATURES,
            skipValidate=False,
        ),
    )
    save("library-repair-response", response)
    require(
        not isinstance(response, dict) or not response.get("rejected"),
        "Repair rejected",
    )
    after = full(lib.LIB)
    require(
        after["revn"] == revn + 1, "Unexpected post-repair revision: %s" % after["revn"]
    )
    result = dict(
        receipt,
        repair=dict(
            file=lib.LIB, before=revn, after=after["revn"], changes=len(changes)
        ),
    )
    print(json.dumps(readback(snapshots, plans, output, result), indent=1), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("snapshots", "plans", "output"):
        parser.add_argument(name)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument(
        "--repair-library",
        metavar="WRITTEN",
        help="read-back directory of the first write",
    )
    args = parser.parse_args()
    if args.repair_library:
        repair(args.snapshots, args.plans, args.repair_library, args.output, args.apply)
    else:
        run(args.snapshots, args.plans, args.output, args.apply)
