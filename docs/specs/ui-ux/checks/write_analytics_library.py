"""Guarded #488 Penpot authoring; dry-run unless --apply is explicit.

Usage: PENPOT_API_TOKEN=... python3 write_analytics_library.py snapshots plan output [--apply]
Never retries a mutation. On timeout, re-read before deciding how to resume.
Writes only new library assets and the two planned main-file pages. There is no
force-sync, repair, deployment, deletion or credential persistence operation.
"""

import argparse
import json
import os
from pathlib import Path
import urllib.request
import urllib.error
import uuid

import analytics_library as lib
from check_analytics_library import check, require, equivalent_shape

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


def rpc(command, body):
    token = os.environ.get("PENPOT_API_TOKEN")
    if not token:
        raise ValueError("PENPOT_API_TOKEN is required")
    request = urllib.request.Request(
        HOST + command,
        data=json.dumps(body).encode(),
        headers={
            "Authorization": "Token " + token,
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )
    return json.load(urllib.request.urlopen(request, timeout=280))


def meta(file):
    return rpc("get-file", dict(id=file, features=FEATURES))


def page(file, id):
    return rpc("get-page", dict(fileId=file, pageId=id))


def save(root, name, value):
    (root / (name + ".json")).write_text(json.dumps(value))
    return value


def scoped_changes(name, changes):
    allowed = {lib.PAGE} if name == "library" else {lib.MIRROR, lib.ANALYTICS_PAGE}
    for c in changes:
        require(
            c["type"]
            in {"add-page", "add-obj", "mod-obj", "add-component", "add-color"},
            "Unexpected change type",
        )
        if "pageId" in c:
            require(c["pageId"] in allowed, "Unexpected target page")
        if c["type"] == "add-page":
            require(name == "library" and c["id"] == lib.PAGE, "Unexpected new page")
        if c["type"] == "add-component":
            require(c["mainInstancePage"] in allowed, "Unexpected component page")


def consumer_inventory(refs, project_files):
    """Record inaccessible legacy references without pretending to verify revisions."""
    known = {f["id"]: f for f in project_files}
    result = {}
    for ref in refs:
        id = ref["id"]
        if id == lib.MAIN:
            continue
        if id in known:
            result[id] = dict(status="readable", revn=known[id]["revn"])
            continue
        try:
            f = meta(id)
            result[id] = dict(status="readable", revn=f["revn"])
        except urllib.error.HTTPError as error:
            if error.code != 404:
                raise
            result[id] = dict(status="inaccessible", httpStatus=404)
    return result


def run(snapshots, plans, output, apply=False):
    snapshots, plans, output = Path(snapshots), Path(plans), Path(output)
    output.mkdir(parents=True, exist_ok=True)
    check(snapshots, plans)
    read = lambda root, n: json.loads((root / (n + ".json")).read_text())
    sources = {n: read(snapshots, n) for n in ["main", "library"]}
    require(
        sources["main"]["id"] == lib.MAIN and sources["library"]["id"] == lib.LIB,
        "Unexpected file identities",
    )
    changes = {n: read(plans, n + "-changes") for n in sources}
    for n, ch in changes.items():
        scoped_changes(n, ch)
    current = {n: meta(f["id"]) for n, f in sources.items()}
    for n, f in sources.items():
        require(
            (f["revn"], f["vern"]) == (current[n]["revn"], current[n]["vern"]),
            "Source revision changed: " + n,
        )
    for name, pid in [
        ("main-lib", lib.MIRROR),
        ("main-analytics", lib.ANALYTICS_PAGE),
    ]:
        lib.require_baseline(
            sources["main"], current["main"], read(snapshots, name), page(lib.MAIN, pid)
        )
    refs = save(
        output,
        "consumers-before",
        rpc("get-library-file-references", dict(fileId=lib.LIB)),
    )
    # get-project-files is a read-only metadata inventory, including consumer revisions.
    project = sources["library"]["projectId"]
    project_before = save(
        output, "project-before", rpc("get-project-files", dict(projectId=project))
    )
    consumers_before = save(
        output, "consumer-inventory-before", consumer_inventory(refs, project_before)
    )
    save(
        output,
        "preflight",
        dict(
            status="pass",
            apply=apply,
            revisions={n: f["revn"] for n, f in current.items()},
        ),
    )
    if not apply:
        print("DRY RUN: guarded preflight passed; no writes")
        return
    receipts = {}
    for name in ["library", "main"]:
        original = sources[name]
        fresh = meta(original["id"])
        require(
            (fresh["revn"], fresh["vern"]) == (original["revn"], original["vern"]),
            "File changed immediately before write: " + name,
        )
        response = rpc(
            "update-file",
            dict(
                id=original["id"],
                sessionId=str(uuid.uuid4()),
                revn=original["revn"],
                vern=original["vern"],
                changes=changes[name],
                features=FEATURES,
                skipValidate=False,
            ),
        )
        save(output, name + "-response", response)
        require(
            not isinstance(response, dict) or not response.get("rejected"),
            "Write rejected: " + name,
        )
        actual = save(output, name + "-file", meta(original["id"]))
        require(
            actual["revn"] == original["revn"] + 1,
            "Unexpected post-write revision: " + name,
        )
        excluded = {lib.MIRROR, lib.ANALYTICS_PAGE} if name == "main" else set()
        require(
            all(
                actual["data"]["pagesIndex"].get(id) == pointer
                for id, pointer in original["data"]["pagesIndex"].items()
                if id not in excluded
            ),
            "Unrelated page changed: " + name,
        )
        for key in ["colors", "typographies"]:
            require(
                all(
                    actual["data"][key].get(id) == v
                    for id, v in original["data"][key].items()
                ),
                "Existing style changed: " + key,
            )
        components = rpc(
            "get-file-fragment",
            dict(fileId=original["id"], fragmentId=actual["data"]["components"][0]),
        )["data"]
        save(output, name + "-components", components)
        before = read(snapshots, name + "-components")
        require(
            all(components.get(id) == v for id, v in before.items()),
            "Existing component changed: " + name,
        )
        for c in read(plans, "plan")[
            "components" if name == "library" else "mirrorComponents"
        ]:
            require(
                all(components[c["id"]].get(k) == v for k, v in c.items()),
                "New component differs: " + c["id"],
            )
        for color in read(plans, "plan")[
            "colors" if name == "library" else "mirrorColors"
        ]:
            require(
                all(
                    actual["data"]["colors"][color["id"]].get(k) == v
                    for k, v in color.items()
                ),
                "New colour differs: " + color["id"],
            )
        receipts[name] = dict(
            before=original["revn"],
            after=actual["revn"],
            changes=len(changes[name]),
            unrelatedPagesUnchanged=True,
            existingStylesAndComponentsUnchanged=True,
        )
        save(output, "receipt", receipts)
        print(name, receipts[name], flush=True)
    for tag, fid, pid in [
        ("analytics", lib.MAIN, lib.ANALYTICS_PAGE),
        ("mirror", lib.MAIN, lib.MIRROR),
        ("library", lib.LIB, lib.PAGE),
    ]:
        actual = save(output, tag, page(fid, pid))
        expected = read(plans, tag)
        for id, s in expected["objects"].items():
            if tag == "library" and id == lib.Z:
                continue
            require(
                equivalent_shape(s, actual["objects"].get(id)),
                "Read-back differs: " + tag + "/" + id,
            )
    after = save(
        output,
        "consumers-after",
        rpc("get-library-file-references", dict(fileId=lib.LIB)),
    )
    require(
        sorted(refs, key=lambda x: x["id"]) == sorted(after, key=lambda x: x["id"]),
        "Library consumer membership changed",
    )
    project_after = save(
        output, "project-after", rpc("get-project-files", dict(projectId=project))
    )
    consumers_after = save(
        output, "consumer-inventory-after", consumer_inventory(after, project_after)
    )
    require(
        consumers_before == consumers_after,
        "Consumer inventory/revision changed during authoring",
    )
    receipts["consumers"] = dict(
        count=len(refs),
        verifiedOtherConsumerRevisions=sum(
            f["status"] == "readable" for f in consumers_after.values()
        ),
        inaccessibleReferences=[
            id for id, f in consumers_after.items() if f["status"] == "inaccessible"
        ],
        membershipUnchanged=True,
    )
    save(output, "receipt", receipts)
    check(snapshots, plans, output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ["snapshots", "plans", "output"]:
        parser.add_argument(name)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    run(args.snapshots, args.plans, args.output, args.apply)
