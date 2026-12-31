#!/usr/bin/env python3
"""Copy examples/starter into packages/artery-cli/template.blood.

`artery new` writes what is in that file, so it must be run after the starter changes.
With --check nothing is written and the exit status is 1 when the copy is stale.

The starter's file names are not used: every text file under it is copied.

`artery new --redis` is the plain, server or pages app with `redis_edits()` made to it and the
files of tools/starter-redis added: see `with_redis` in the CLI.

`artery new --postgres` writes the same files, except those of `postgres_template()`: the ones
under tools/starter-postgres, and the package.blood, Dockerfile and .env.example made here from
the starter's. `--mysql` is the same with tools/starter-mysql. The rest of the difference (tests
and migrations) is made by `for_postgres` and `for_mysql` in the CLI.
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STARTER = ROOT / "examples" / "starter"
POSTGRES = ROOT / "tools" / "starter-postgres"
MYSQL = ROOT / "tools" / "starter-mysql"
OUTPUT = ROOT / "packages" / "artery-cli" / "template.blood"
INERTIA = ROOT / "tools" / "starter-inertia"
INERTIA_OUTPUT = ROOT / "packages" / "artery-cli" / "inertia_template.blood"
FRAMEWORKS = ("react", "vue", "svelte")
NOTIFY = ROOT / "tools" / "starter-notify"
NOTIFY_OUTPUT = ROOT / "packages" / "artery-cli" / "notify_template.blood"
GRAPHQL = ROOT / "tools" / "starter-graphql"
GRAPHQL_OUTPUT = ROOT / "packages" / "artery-cli" / "graphql_template.blood"
TEAMS = ROOT / "tools" / "starter-teams"
TEAMS_OUTPUT = ROOT / "packages" / "artery-cli" / "teams_template.blood"
DOCUMENTS = ROOT / "tools" / "starter-documents"
DOCUMENTS_OUTPUT = ROOT / "packages" / "artery-cli" / "documents_template.blood"
REDIS = ROOT / "tools" / "starter-redis"
REDIS_OUTPUT = ROOT / "packages" / "artery-cli" / "redis_template.blood"
# What an app with pages does not have: they are pages of the app instead.
INERTIA_REMOVED = ["public/index.html", "public/login/index.html", "account-pages/login/index.html", "account-pages/providers.js"]
# The one place the released version is written; the bundle is what a release is named after.
VERSION_FROM = ROOT / "packages" / "artery-all" / "package.blood"

# What running the starter leaves behind.
SKIPPED_NAMES = {"package.lock", "target", ".blood", ".git", ".DS_Store", ".env", "node_modules", "build"}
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
    for via, caps in re.findall(r"Grant\s*\{\s*via:\s*\[([^\]]*)\],\s*source:\s*\.Blood,\s*caps:\s*\[([^\]]*)\]", workspace):
        blood_grants.append((re.findall(r'"([^"]+)"', via), caps.strip()))

    # `http` takes `tls` and `tls.io`. workspace.blood cannot grant them: members list both
    # themselves (`artery.login.oauth`, `artery.mysql`). The same for `pg`, in two examples.
    blood_grants.append((["http", "tls"], ".Fs"))
    blood_grants.append((["http", "tls.io"], ".Fs, .Net"))
    blood_grants.append((["sql.pg", "pg"], ".Clock, .Fs, .Net, .Random"))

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


def source_of(name):
    """Where the package a grant is for comes from: the same as in a `Dep`, without the version."""
    if not is_artery(name):
        return ".Blood"
    return '.Git { url: "https://github.com/DavideCarvalho/artery.git", path: "%s" }' % folder_of(name)


def with_grants(manifest):
    if re.search(r"(?m)^\s*grants:", manifest):
        raise Stale("the starter's package.blood already has `grants`; this script writes them")
    grants = grants_for(manifest)
    if not grants:
        return manifest
    lines = [
        "        Grant { via: [%s], source: %s, caps: [%s] }" % (", ".join(json.dumps(part) for part in via), source_of(via[-1]), caps)
        for via, caps in grants
    ]
    end = manifest.rstrip().rfind("}")
    return manifest[:end].rstrip() + "\n    grants: [\n" + "\n".join(lines) + "\n    ]\n}\n"


def files(folder=STARTER):
    for path in sorted(folder.rglob("*")):
        relative = path.relative_to(folder)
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
        if relative.name == "support_tests.blood":
            # An app runs its tests from its own root; only this repository does not.
            text = changed(
                text,
                relative.name,
                'if (try std.sys.Fs.stat("messages")).is_ok() { "messages" } else { "examples/starter/messages" }',
                '"messages"',
            )
        yield relative.as_posix(), text


def raw(text):
    """A Blood raw string: verbatim, so it needs more `#` than any quote in the text has."""
    hashes = 1
    while '"' + "#" * hashes in text:
        hashes += 1
    return "r" + "#" * hashes + '"' + text + '"' + "#" * hashes


# What an app on a database server depends on in place of `sql.sqlite`, and the line of
# .env.example that names its database.
SERVERS = {
    "postgres": {
        "folder": POSTGRES,
        "deps": [
            'Dep { name: "crypto", source: .Blood }',
            'Dep { name: "pg", source: .Blood, caps: [.Clock, .Fs, .Net, .Random] }',
            'Dep { name: "sql.pg", source: .Blood, caps: [.Clock, .Fs, .Net, .Random] }',
        ],
        "url": "postgres://app:app@127.0.0.1:5432/app?sslmode=disable",
    },
    "mysql": {
        "folder": MYSQL,
        "deps": ['Dep { name: "artery.mysql", caps: [.Clock, .Fs, .Net, .Random] }'],
        "url": "mysql://app:app@127.0.0.1:3306/app?ssl-mode=disabled&allow-public-key-retrieval=true",
    },
}


def server_manifest(manifest, database):
    found = re.search(r'(?m)^([ \t]*)Dep \{ name: "sql\.sqlite".*\n', manifest)
    if not found:
        raise Stale("the starter's package.blood has no `sql.sqlite` line to replace")
    lines = "".join(found.group(1) + dep + "\n" for dep in SERVERS[database]["deps"])
    return manifest[: found.start()] + lines + manifest[found.end() :]


def server_env(env, database):
    url = SERVERS[database]["url"]
    return changed(env, ".env.example", "# DATABASE=starter.db\n", f'# DATABASE_URL="{url}"\n# TEST_DATABASE_URL="{url}"\n')


def without_sqlite(dockerfile):
    cut, found = re.subn(r"(?ms)^# sqlite-begin\n.*?^# sqlite-end\n", "", dockerfile)
    if not found:
        raise Stale("the starter's Dockerfile has no `# sqlite-begin` part")
    return cut


def server_files(database):
    starter = dict(files())
    made = {
        "package.blood": with_grants(server_manifest(starter["package.blood"], database)),
        "Dockerfile": without_sqlite(starter["Dockerfile"]),
        ".env.example": server_env(starter[".env.example"], database),
    }
    made.update(files(SERVERS[database]["folder"]))
    return sorted(made.items())


def changed(text, path, old, new):
    """`text` with `old`, which must be there once, replaced."""
    if text.count(old) != 1:
        raise Stale(f"{path}: expected one `{old.strip()}` to change for `--inertia`")
    return text.replace(old, new)


def inertia_changes(starter):
    """The starter's files as an app with pages has them, where they differ by a few lines."""
    made = {}

    def change(path, *pairs):
        text = made.get(path, starter[path])
        for old, new in pairs:
            text = changed(text, path, old, new)
        made[path] = text

    change(
        "server.blood",
        ("config.words, config.dev.is_some()) }", "config.words, config.dev.is_some(), front(config.vite)) }"),
        (
            "developing: bool): artery.server.Site",
            "developing: bool, pages: artery.inertia.Front): artery.server.Site",
        ),
        ("web.after(request, response)", "web.after(request, dress(pages, more, words, request, move response))"),
    )
    change(
        "settings.blood",
        (
            "    dev: Option<str> = .None\n",
            "    dev: Option<str> = .None\n    /// VITE_URL, set by `artery dev`: where the pages are served from then.\n"
            "    vite: Option<str> = .None\n"
            "    /// SSR_URL, such as http://127.0.0.1:13714: the process that draws the first visit of a page, which\n    /// `artery build` writes in build/ssr. Without it the browser draws. Under `artery dev` it is Vite.\n    ssr: Option<str> = .None\n",
        ),
        (
            '        dev: std.sys.Env.var("ARTERY_DEV")\n',
            '        dev: std.sys.Env.var("ARTERY_DEV")\n        vite: std.sys.Env.var("VITE_URL")\n'
            '        ssr: match std.sys.Env.var("VITE_URL") { .Some(url) => .Some(url.clone()), .None => std.sys.Env.var("SSR_URL") }\n',
        ),
        (
            'artery.server.Folder.at("/", "public") }',
            'artery.server.Folder.at("/", "public").immutable("build/assets") }',
        ),
    )
    change(
        "apis.blood",
        ("fn apis(_config: Settings) -> Vec<artery.client.Settings> needs { std.sys.Env } {\n    [\n", "fn apis(config: Settings) -> Vec<artery.client.Settings> needs { std.sys.Env } {\n    let all: Vec<artery.client.Settings> = [\n"),
        ("        // artery:apis\n    ]\n", "        // artery:apis\n    ]\n    if config.ssr is .Some(url) { all.push(artery.inertia.ssr.api(url)) }\n    all\n"),
    )
    change(
        "routes.blood",
        (
            "        // artery:endpoints\n",
            "        Pages.endpoints(),\n        NotesApi.endpoints(),\n        // artery:endpoints\n",
        ),
        ("        // artery:layers\n", "        PagesController,\n        NotesApiController,\n        // artery:layers\n"),
        (
            "            // artery:handlers\n",
            "            ?? Pages.handle(ctx)\n            ?? NotesApi.handle(ctx)\n            // artery:handlers\n",
        ),
    )
    # Tests see pages as a browser does, without the files of a build.
    change(
        "support_tests.blood",
        (
            "{ response.status(500) } else { artery.i18n.answered(request, move response) }",
            '{ response.status(500) } else { dress(artery.inertia.Front.new("Starter", artery.inertia.Vite.dev("http://vite.test")).browser_only(["*"]), false, words, request, artery.i18n.answered(request, move response)) }',
        ),
    )
    made[".gitignore"] = starter[".gitignore"] + "node_modules/\npublic/build/\nbuild/\n"
    made[".dockerignore"] = "node_modules\npublic/build\nbuild\n.blood\n.env\n*.db*\n"
    # The notes are pages here: a token reads and writes them as JSON under /api.
    change(
        "README.md",
        ("as `controllers/notes.blood`\ndoes", "as `controllers/notes_api.blood`\ndoes"),
        ("localhost:3333/notes\ncurl", "localhost:3333/api/notes\ncurl"),
        ("-d '{\"title\":\"Milk\"}' http://localhost:3333/notes\n", "-d '{\"title\":\"Milk\"}' http://localhost:3333/api/notes\n"),
        ("client.as_user(\"ana@example.com\")?   // the notes are for who is signed in\n", "client.as_user(\"ana@example.com\")?\n"),
    )
    made["README.md"] += PAGES_README
    return made


PAGES_README = """
## Pages

The pages are in `pages/`, served through [Inertia](https://inertiajs.com) with Vite. Run
`npm install` once; `artery dev` then runs Vite beside the app. A change under `pages/` shows at
once, without a build. An action shows a page with one line:

```blood
artery.inertia.render("Notes/Index", NotesPage { notes: Note.newest(50)? })
```

`artery make:crud Post title:str body:text` writes a list with search, a form and a page to read
one. `artery make:page Notes/Show` writes a page, and `artery make:types` writes `pages/types.ts`
from the props' structs (`artery dev` keeps it up to date). `artery build` builds the pages into
`public/build` and the program.

### The first visit, drawn on the server

`artery dev` draws the first visit of a page on the server, so it is there before any script runs, and
search engines read it. In production a small Node process does it, beside the app. `artery build`
writes it, with all it needs, in `build/ssr`:

```sh
node build/ssr/ssr.js                          # answers this machine alone, on port 13714
SSR_URL=http://127.0.0.1:13714 ./starter
```

It is optional. Without `SSR_URL`, or while that process is down or slow, the browser draws the page as
it would without this. Nothing in a component's body may use `window` or `document`: put that in
`useEffect`, `onMounted` or `onMount`. For pages that gain nothing from it, such as those behind a sign
in, say `.browser_only(["Notes/"])` on the `Front` in `front.blood`. With Docker:
`docker build --target drawing -t starter-pages .`, and `SSR_URL` with its name.
"""


def inertia_dockerfile(dockerfile):
    stage = (
        "FROM node:24-trixie-slim AS pages\nWORKDIR /src\nCOPY package.json package-lock.json ./\n"
        "RUN npm ci\nCOPY . .\nRUN npm run build && chmod -R a+rX public build\n\n"
        "# Draws the first visit of a page, if you want it: docker build --target drawing -t starter-pages .\n"
        "FROM node:24-trixie-slim AS drawing\nWORKDIR /app\nCOPY --from=pages /src/build/ssr /app\nENV SSR_HOST=0.0.0.0\nUSER node\nEXPOSE 13714\nCMD [\"node\", \"ssr.js\"]\n\n"
        "FROM debian:trixie-slim AS build\n"
    )
    out = changed(dockerfile, "Dockerfile", "FROM debian:trixie-slim AS build\n", stage)
    return changed(
        out,
        "Dockerfile",
        "COPY --from=build /src/public /app/public\n",
        "COPY --from=build /src/public /app/public\nCOPY --from=pages /src/public/build /app/public/build\n",
    )


def inertia_manifest(manifest):
    line = '        Dep { name: "artery.http" }\n'
    return changed(manifest, "package.blood", line, line + '        Dep { name: "artery.inertia" }\n        Dep { name: "artery.inertia.ssr", caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }\n')


def inertia_files(framework, database):
    starter = dict(files())
    made = inertia_changes(starter)
    made.update(files(INERTIA / "common"))
    made.update(files(INERTIA / framework))
    entry = "tsx" if framework == "react" else "ts"
    made["front.blood"] = changed(made["front.blood"], "front.blood", "app.ENTRY", "app." + entry)
    made["pages/types.ts"] = TYPES
    manifest = inertia_manifest(starter["package.blood"])
    dockerfile = inertia_dockerfile(starter["Dockerfile"])
    if database != "sqlite":
        manifest = server_manifest(manifest, database)
        dockerfile = without_sqlite(dockerfile)
    made["package.blood"] = with_grants(manifest)
    made["Dockerfile"] = dockerfile
    return sorted(made.items())


# What `artery make:types` writes for the structs of the templates.
TYPES = """// Written by `artery make:types` from the structs that derive std.Json. Do not edit.

export interface NotesPage {
  notes: Note[]
}

export interface NotePage {
  note: Note
}

export interface EmptyPage {}

export interface Shared {
  user: string | null
  account: boolean
  locale: string
  words: Record<string, string>
}

export interface Note {
  id: number
  title: string
  body: string
  created_at: number
}
"""


def generate_inertia():
    out = [
        "namespace artery.cli",
        "",
        "// Written by tools/sync-starter.py from examples/starter and tools/starter-inertia.",
        "// Do not edit: change those.",
        "",
        "/// What an app with pages does not have.",
        "fn inertia_removed() -> Vec<str> {",
        "    [%s]" % ", ".join(json.dumps(path) for path in INERTIA_REMOVED),
        "}",
        "",
    ]
    for framework in FRAMEWORKS:
        sqlite = inertia_files(framework, "sqlite")
        out += listing(f"inertia_{framework}_sqlite", f"What `new --inertia {framework}` changes and adds, on sqlite.", sqlite)
        for database in SERVERS:
            # Only what differs from the list above, which is nearly nothing.
            own = [entry for entry in inertia_files(framework, database) if entry not in sqlite]
            out += listing(f"inertia_{framework}_{database}", f"What differs on {database}.", own)
    out += [
        "/// `base` with the files of `own` in place of its files of the same path.",
        "fn over(base: Vec<TemplateFile>, own: Vec<TemplateFile>) -> Vec<TemplateFile> {",
        "    let out: Vec<TemplateFile> = []",
        "    for file in base {",
        "        if !own.any({ other => other.path == file.path }) { out.push(TemplateFile { path: file.path.clone(), text: file.text.clone() }) }",
        "    }",
        "    for file in own { out.push(TemplateFile { path: file.path.clone(), text: file.text.clone() }) }",
        "    out",
        "}",
        "",
        "fn inertia_template(framework: str, database: Database) -> Vec<TemplateFile> {",
    ]
    for framework in FRAMEWORKS:
        if framework != FRAMEWORKS[-1]:
            out.append(f'    if framework == "{framework}" {{')
        out += [
            f"    return match database {{",
            f"        .Sqlite => inertia_{framework}_sqlite()",
            f"        .Postgres => over(inertia_{framework}_sqlite(), inertia_{framework}_postgres())",
            f"        .Mysql => over(inertia_{framework}_sqlite(), inertia_{framework}_mysql())",
            "    }",
        ]
        if framework != FRAMEWORKS[-1]:
            out.append("    }")
    out += ["}", ""]
    return "\n".join(out)


def listing(name, about, entries):
    out = ["/// " + about, "fn %s() -> Vec<TemplateFile> {" % name, "    ["]
    for path, text in entries:
        out.append("        TemplateFile {")
        out.append("            path: %s" % json.dumps(path))
        out.append("            text: " + raw(text))
        out.append("        },")
    return out + ["    ]", "}", ""]


def generate():
    version = re.search(r'version:\s*"([^"]+)"', VERSION_FROM.read_text(encoding="utf-8"))
    if not version:
        raise Stale(f"no version in {VERSION_FROM}")
    out = [
        "namespace artery.cli",
        "",
        "// Written by tools/sync-starter.py from examples/starter and tools/starter-{postgres,mysql}.",
        "// Do not edit: change those.",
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
    ]
    plain = [(path, with_grants(text) if path == "package.blood" else text) for path, text in files()]
    out += listing("template", "The app `new` writes.", plain)
    out += listing("postgres_template", "What `new --postgres` writes in place of those, or beside them.", server_files("postgres"))
    out += listing("mysql_template", "The same for `new --mysql`.", server_files("mysql"))
    return "\n".join(out)


def generate_notify():
    out = [
        "namespace artery.cli",
        "",
        "// Written by tools/sync-starter.py from tools/starter-notify. Do not edit: change those.",
        "",
    ]
    common = dict(files(NOTIFY / "common"))
    for name, path in (("notify_listen", "listen.blood"), ("notify_listen_postgres", "listen_postgres.blood"), ("notify_listen_mysql", "listen_mysql.blood"), ("notify_setup", "setup.blood"), ("notify_script", "notifications.ts"), ("notify_style", "bell.css")):
        out += ["fn %s() -> str {" % name, "    " + raw(common[path]), "}", ""]
    for framework, path in (("react", "Bell.tsx"), ("vue", "Bell.vue"), ("svelte", "Bell.svelte")):
        out += ["fn notify_bell_%s() -> str {" % framework, "    " + raw(dict(files(NOTIFY / framework))[path]), "}", ""]
    return "\n".join(out)


def generate_graphql():
    out = [
        "namespace artery.cli",
        "",
        "// Written by tools/sync-starter.py from tools/starter-graphql. Do not edit: change those.",
        "",
    ]
    common = dict(files(GRAPHQL / "common"))
    for name, path in (("graphql_listen", "listen.blood"), ("graphql_setup", "setup.blood")):
        out += ["fn %s_text() -> str {" % name, "    " + raw(common[path]), "}", ""]
    return "\n".join(out)


def generate_teams():
    """What `make:teams` writes."""
    return generate_feature("teams", TEAMS, ("TeamSwitcher", "Index", "Show", "Invitation"))


def generate_documents():
    """What `make:documents` writes."""
    return generate_feature("documents", DOCUMENTS, ("Index", "Show", "Editor", "Versions"))


def generate_feature(word, folder, pages):
    """One function for each file of tools/starter-<word>/common, and one for the pages of each framework."""
    out = [
        "namespace artery.cli",
        "",
        "// Written by tools/sync-starter.py from tools/starter-%s. Do not edit: change those." % word,
        "",
    ]
    common = dict(files(folder / "common"))
    for path in sorted(common):
        out += ["fn %s_%s() -> str {" % (word, re.sub(r"[^a-z0-9]", "_", path.lower())), "    " + raw(common[path]), "}", ""]
    for framework, extension in (("react", "tsx"), ("vue", "vue"), ("svelte", "svelte")):
        found = dict(files(folder / framework))
        out += ["fn %s_pages_%s() -> Vec<TemplateFile> {" % (word, framework), "    ["]
        for page in pages:
            path = f"{page}.{extension}"
            out += ["        TemplateFile {", "            path: %s" % json.dumps("pages/%s/" % word.capitalize() + path), "            text: " + raw(found[path]), "        },"]
        out += ["    ]", "}", ""]
    return "\n".join(out)


def redis_manifest(manifest, database):
    """`manifest`, which has no grants yet, with the packages of Redis."""
    line = '        Dep { name: "artery.app" }\n'
    out = changed(manifest, "package.blood", line, line + '        Dep { name: "artery.broadcast" }\n') if 'name: "artery.broadcast"' not in manifest else manifest
    line = '        Dep { name: "artery.context" }\n'
    out = changed(out, "package.blood", line, '        Dep { name: "artery.broadcast.redis", caps: [.Clock, .Fs, .Net, .Random] }\n' + line)
    line = '        Dep { name: "artery.server",'
    out = changed(out, "package.blood", line, '        Dep { name: "artery.redis", caps: [.Clock, .Fs, .Net, .Random] }\n' + line)
    if database != "sqlite":
        out = server_manifest(out, database)
    return with_grants(out)


def redis_edits(database):
    """(path, old, new, times) for each change a `--redis` app has; an empty `old` appends."""
    edits = [
        (
            "settings.blood",
            "    dev: Option<str> = .None\n",
            "    dev: Option<str> = .None\n"
            '    /// REDIS_URL: what the servers and workers share. See redis.blood.\n'
            '    redis: str = "redis://127.0.0.1:6379"\n'
            '    /// REDIS_PREFIX: put before every key.\n'
            '    redis_prefix: str = "starter:"\n',
            1,
        ),
        (
            "settings.blood",
            '        dev: std.sys.Env.var("ARTERY_DEV")\n',
            '        dev: std.sys.Env.var("ARTERY_DEV")\n'
            '        redis: std.sys.Env.var("REDIS_URL") ?? "redis://127.0.0.1:6379"\n'
            '        redis_prefix: std.sys.Env.var("REDIS_PREFIX") ?? "starter:"\n',
            1,
        ),
        ("main.blood", "        if !key_fits(config) { return 1 }\n", "        if !key_fits(config) { return 1 }\n        if !redis_fits(config) { return 1 }\n", 1),
        ("database.blood", "{ serve_jobs(seat, app, config) }", "{ serve_jobs_shared(seat, app, config) }", 1),
        (".env.example", "# TELESCOPE_PASSWORD=", '# REDIS_URL=redis://127.0.0.1:6379\n# Keys start with it: one for each app and environment on a Redis.\n# REDIS_PREFIX="starter:"\n# TELESCOPE_PASSWORD=', 1),
        ("Dockerfile", "-v starter-data:/data starter\n", "-v starter-data:/data starter\n# and -e REDIS_URL=redis://your-redis:6379\n", 1),
        ("README.md", "", (REDIS / "README.md").read_text(encoding="utf-8"), 1),
    ]
    if database != "sqlite":
        redis = dict(files(REDIS))["compose.yaml"]
        service = redis[redis.index("  redis:") :]
        # Whole lines only: what comes before is not the same in the two files.
        edits.append(("compose.yaml", "volumes:\n  data:\n", service + "\nvolumes:\n  data:\n", 1))
    return edits


def redis_added(database):
    made = dict(files(REDIS))
    del made["README.md"]
    if database != "sqlite":
        # Theirs gets the service added to it instead.
        del made["compose.yaml"]
    return sorted(made.items())


def check_redis(database, manifest):
    """Every edit finds its place in each app `--redis` can be added to."""
    starter = dict(files())
    for pages in (None,) + FRAMEWORKS:
        app = dict(starter)
        app["package.blood"] = starter["package.blood"]
        if database != "sqlite":
            app.update(dict(server_files(database)))
        if pages:
            app.update(dict(inertia_files(pages, database)))
        for path, old, new, times in redis_edits(database):
            if path not in app or (old and app[path].count(old) != times):
                raise Stale(f"{path}: expected {times} of `{old.strip()}` to change for `--redis` ({database}, {pages})")
            app[path] = app[path].replace(old, new) if old else app[path] + new
        lines = app["compose.yaml"].split("\n") if "compose.yaml" in app else ["  redis:", "volumes:"]
        if lines.count("  redis:") != 1 or lines.count("volumes:") != 1:
            raise Stale(f"compose.yaml for `--redis` is not one line for each thing ({database}, {pages})")
        whole = starter["package.blood"]
        if pages:
            whole = inertia_manifest(whole)
        expected = manifest
        if pages:
            expected = inertia_manifest(manifest)
        if redis_manifest(whole, database) != expected:
            raise Stale(f"package.blood for `--redis --inertia` is not the one for `--redis` with its line ({database}, {pages})")


def generate_redis():
    starter = dict(files())
    out = [
        "namespace artery.cli",
        "",
        "// Written by tools/sync-starter.py from examples/starter and tools/starter-redis.",
        "// Do not edit: change those.",
        "",
        "/// One change `new --redis` makes to a file of the app. An empty `old` adds at its end.",
        "struct TemplateEdit {",
        "    path: str",
        "    old: str",
        "    new: str",
        "}",
        "",
    ]
    for database in ("sqlite",) + tuple(SERVERS):
        manifest = redis_manifest(starter["package.blood"], database)
        check_redis(database, manifest)
        entries = [("package.blood", manifest)] + redis_added(database)
        out += listing(f"redis_{database}", f"The files `new --redis` adds or replaces on {database}.", entries)
        out += [f"/// What it changes in the others on {database}.", f"fn redis_edits_{database}() -> Vec<TemplateEdit> {{", "    ["]
        for path, old, new, _ in redis_edits(database):
            out.append("        TemplateEdit { path: %s, old: %s, new: %s }," % (json.dumps(path), raw(old), raw(new)))
        out += ["    ]", "}", ""]
    for name, fn in (("redis_template", "redis_"), ("redis_template_edits", "redis_edits_")):
        kind = "TemplateFile" if name == "redis_template" else "TemplateEdit"
        out += [f"fn {name}(database: Database) -> Vec<{kind}> {{", "    match database {"]
        out += [f"        .Sqlite => {fn}sqlite()", f"        .Postgres => {fn}postgres()", f"        .Mysql => {fn}mysql()", "    }", "}", ""]
    return "\n".join(out)


def main(arguments):
    if arguments not in ([], ["--check"]):
        print("usage: sync-starter.py [--check]", file=sys.stderr)
        return 2
    try:
        made = [(OUTPUT, generate()), (INERTIA_OUTPUT, generate_inertia()), (NOTIFY_OUTPUT, generate_notify()), (TEAMS_OUTPUT, generate_teams()), (DOCUMENTS_OUTPUT, generate_documents()), (GRAPHQL_OUTPUT, generate_graphql()), (REDIS_OUTPUT, generate_redis())]
    except (Stale, OSError, KeyError) as problem:
        print(f"sync-starter: {problem}", file=sys.stderr)
        return 1
    stale = [(path, text) for path, text in made if not path.exists() or path.read_bytes() != text.encode("utf-8")]
    if stale and arguments:
        print("sync-starter: the template is stale, run tools/sync-starter.py", file=sys.stderr)
        return 1
    for path, text in stale:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(text.encode("utf-8"))
        print(f"wrote {path.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
