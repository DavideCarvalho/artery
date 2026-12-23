#!/usr/bin/env python3
"""Copy examples/starter into packages/artery-cli/template.blood.

`artery new` writes what is in that file, so it must be run after the starter changes.
With --check nothing is written and the exit status is 1 when the copy is stale.

The starter's file names are not used: every text file under it is copied.
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STARTER = ROOT / "examples" / "starter"
OUTPUT = ROOT / "packages" / "artery-cli" / "template.blood"
# The one place the released version is written; the bundle is what a release is named after.
VERSION_FROM = ROOT / "packages" / "artery-all" / "package.blood"

# What running the starter leaves behind.
SKIPPED_NAMES = {"package.lock", "target", ".blood", ".git", ".DS_Store", ".env"}
DATABASE = re.compile(r"\.(db|sqlite)(-wal|-shm|-journal)?$")


class Stale(Exception):
    pass


def listed(text, key):
    """The inside of `key: [ ... ]`, or nothing."""
    found = re.search(r"(?<![A-Za-z0-9_])" + key + r":\s*\[", text)
    if not found:
        return ""
    depth = 1
    for at in range(found.end(), len(text)):
        depth += {"[": 1, "]": -1}.get(text[at], 0)
        if depth == 0:
            return text[found.end() : at]
    raise Stale(f"unclosed `{key}: [`")


def without_comments(text):
    return re.sub(r"(?m)^\s*//.*$", "", text)


def deps_of(manifest):
    """(name, caps) for each dependency a consumer of this package gets; test_deps are not."""
    block = listed(without_comments(manifest), "deps")
    found = re.findall(r'Dep\s*\{\s*name:\s*"([^"]+)"((?:[^{}])*)\}', block)
    if len(found) != len(re.findall(r"\bDep\s*\{", block)):
        raise Stale("a `Dep` in a form this script does not read (a `source` with braces?)")
    result = []
    for name, rest in found:
        caps = re.search(r"caps:\s*\[([^\]]*)\]", rest)
        result.append((name, caps.group(1).strip() if caps else None))
    return result


def is_artery(name):
    return name == "artery" or name.startswith("artery.")


def folder_of(name):
    return "packages/" + name.replace(".", "-")


def grants_for(starter_manifest):
    """The `grants` an app outside this repository needs.

    A package that is not listed in the app's own `deps` gets no capability unless a grant
    names the way to it. Artery's ways come from each package's manifest; the ones inside
    Blood's own packages are the ones the workspace already grants.
    """
    workspace = without_comments((ROOT / "workspace.blood").read_text(encoding="utf-8"))
    blood_grants = []
    for via, caps in re.findall(r"Grant\s*\{\s*via:\s*\[([^\]]*)\],\s*caps:\s*\[([^\]]*)\]", workspace):
        blood_grants.append((re.findall(r'"([^"]+)"', via), caps.strip()))

    found = {}

    def inside_blood(way):
        for via, caps in blood_grants:
            if via[0] == way[-1]:
                found[tuple(way + via[1:])] = caps

    def walk(way):
        name = way[-1]
        if not is_artery(name):
            inside_blood(way)
            return
        manifest = ROOT / folder_of(name) / "package.blood"
        for dep, caps in deps_of(manifest.read_text(encoding="utf-8")):
            if dep in way:
                continue
            if caps:
                found[tuple(way + [dep])] = caps
            walk(way + [dep])

    direct = {name for name, _ in deps_of(starter_manifest)}
    for name in direct:
        walk([name])
    # Blood refuses a grant for a package the app lists itself: its `Dep` says what it may do.
    # It also takes one grant for each package, however many ways lead to it: the shortest,
    # with what any of them asks for.
    single = {}
    for way, caps in sorted(found.items(), key=lambda one: (len(one[0]), one[0])):
        if way[-1] in direct:
            continue
        kept, asked = single.get(way[-1], (way, set()))
        single[way[-1]] = (kept, asked | {cap.strip() for cap in caps.split(",")})
    return sorted((way, ", ".join(sorted(caps))) for way, caps in single.values())


def with_grants(manifest):
    if re.search(r"(?m)^\s*grants:", manifest):
        raise Stale("the starter's package.blood already has `grants`; this script writes them")
    grants = grants_for(manifest)
    if not grants:
        return manifest
    lines = [
        "        Grant { via: [%s], caps: [%s] }" % (", ".join(json.dumps(part) for part in via), caps)
        for via, caps in grants
    ]
    end = manifest.rstrip().rfind("}")
    return manifest[:end].rstrip() + "\n    grants: [\n" + "\n".join(lines) + "\n    ]\n}\n"


def files():
    for path in sorted(STARTER.rglob("*")):
        relative = path.relative_to(STARTER)
        if not path.is_file() or SKIPPED_NAMES.intersection(relative.parts):
            continue
        if DATABASE.search(path.name):
            continue
        data = path.read_bytes()
        if data.startswith(b"\x7fELF") or data.startswith(b"\xcf\xfa\xed\xfe"):
            print(f"left out a built program: {relative}", file=sys.stderr)
            continue
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError:
            raise Stale(f"{relative} is not text, and `artery new` can only write text") from None
        yield relative.as_posix(), text


def raw(text):
    """A Blood raw string: verbatim, so it needs more `#` than any quote in the text has."""
    hashes = 1
    while '"' + "#" * hashes in text:
        hashes += 1
    return "r" + "#" * hashes + '"' + text + '"' + "#" * hashes


def generate():
    version = re.search(r'version:\s*"([^"]+)"', VERSION_FROM.read_text(encoding="utf-8"))
    if not version:
        raise Stale(f"no version in {VERSION_FROM}")
    out = [
        "namespace artery.cli",
        "",
        "// Written by tools/sync-starter.py from examples/starter. Do not edit: change the starter.",
        "",
        "/// The release an app made by `artery new` depends on.",
        "fn release() -> str {",
        '    "%s"' % version.group(1),
        "}",
        "",
        "struct TemplateFile {",
        "    path: str",
        "    text: str",
        "}",
        "",
        "fn template() -> Vec<TemplateFile> {",
        "    [",
    ]
    for path, text in files():
        if path == "package.blood":
            text = with_grants(text)
        out.append("        TemplateFile {")
        out.append("            path: %s" % json.dumps(path))
        out.append("            text: " + raw(text))
        out.append("        },")
    out += ["    ]", "}", ""]
    return "\n".join(out)


def main(arguments):
    if arguments not in ([], ["--check"]):
        print("usage: sync-starter.py [--check]", file=sys.stderr)
        return 2
    try:
        text = generate()
    except (Stale, OSError) as problem:
        print(f"sync-starter: {problem}", file=sys.stderr)
        return 1
    old = OUTPUT.read_bytes() if OUTPUT.exists() else None
    if old == text.encode("utf-8"):
        return 0
    if arguments:
        print("sync-starter: the template is stale, run tools/sync-starter.py", file=sys.stderr)
        return 1
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_bytes(text.encode("utf-8"))
    print(f"wrote {OUTPUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
