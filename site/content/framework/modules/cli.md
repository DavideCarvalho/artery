## Install

It needs Git and Blood.

```sh
sh tools/install.sh            # the newest release
sh tools/install.sh 0.32.1     # that release
```

It builds from a fresh clone, puts `artery` in `~/.artery/bin` and prints the `PATH` line.
From a checkout, without installing:

```sh
blood build artery.cli.main -o artery
```

## Use

```sh
artery new shop                    # or: artery new shop --inertia react
cd shop
artery make:crud Post title:str body:text published:bool author_id:i64 'price:Option<f64>'
blood test
artery dev
```

Quote an `Option`. Unquoted, the shell reads `<` and `>` as redirections and `artery` never
sees them.

| Command | What it writes |
| --- | --- |
| `artery new <name>` | A folder with a working app, then `blood pkg lock` |
| `artery new <name> --postgres` | The same app on PostgreSQL |
| `artery new <name> --mysql` | The same app on MySQL or MariaDB |
| `artery new <name> --inertia react\|vue\|svelte` | An app with pages, with or without `--postgres` or `--mysql` |
| `artery new <name> --redis` | Live messages through Redis, for several servers; goes with every option above |
| `artery new <name> --inertia react\|vue\|svelte --documents` | The same with documents that several people edit at once: `new`, then `make:documents` |
| `artery make:page <Folder/Name>` | `pages/<Folder/Name>.tsx`, `.vue` or `.svelte` |
| `artery make:types` | `pages/types.ts`, from the structs of the props |
| `artery build` | The program, `--release`, and the pages in `public/build` when there are pages |
| `artery make:model <Name> field:type ...` | `models/<name>.blood` and a migration |
| `artery make:controller <Name>` | `controllers/<names>.blood` and its three entries in the routes, for a model that exists |
| `artery make:crud <Name> field:type ...` | Both, and `<names>_tests.blood`, which asks the app's routes with `artery.testing` (in an app without its `Testing` bundle, the controller alone). With `--inertia`, the pages too |
| `artery make:crud <Name> field:type ... --full-text` | The same, with a [full-text index](../artery-orm/README.md#full-text-search) on the `str` and `text` fields, which the list searches. It needs Artery 0.19 |
| `artery make:job <Name> field:type ...` | `jobs/<name>.blood`, `<name>_tests.blood` and its line in `run_job`. No fields is allowed |
| `artery make:command <name> field:type ...` | `commands/<name>.blood`, `<name>_tests.blood` and its line in `run_app_command`. `close_month` is typed `close-month`. A `bool` is a flag. No fields is allowed |
| `artery make:notification <Name> field:type ...` | `notifications/<name>.blood` and its test; the first one wires notifications into the app, see [artery.notify.sql](../artery-notify-sql/README.md) |
| `artery make:teams` | Teams with roles and invitations by e-mail: tables, `controllers/teams.blood`, `teams/`, messages, and with `--inertia` the pages and a switcher in the menu; see [artery.teams](../artery-teams/README.md) |
| `artery make:documents` | Documents that several people edit at once, in an app with pages: the editor, the socket, the tables and the versions (below) |
| `artery make:graphql <Model>` | `graphql/<names>.blood` and its test, for a model that exists; the first one wires `/graphql` into the app (below) |
| `artery make:email <Name> field:type ...` | `emails/<name>.blood`, a function that makes the e-mail, and its test. Types: `str`, `i64`, `bool`, `f64` |
| `artery dev` | Nothing you keep: it builds and runs the app (see below) |
| `artery make:client <Name> [address]` | `clients/<name>.blood`, another service's API to call with [artery.client](../artery-client/README.md), its test, its settings in `apis.blood` and its layer in the routes |
| `artery make:migration <name> field:type ...` | One more entry in the migrations (below) |
| `artery make:seeder <name>` | `seeders/<name>.blood` and its call in `seeders.blood` |
| `artery db:status`, `db:migrate`, `db:rollback [n]`, `db:fresh`, `db:seed` | Builds the app and runs the command in it |
| `artery run <name> ...` | Builds the app and runs one of its commands. Every word after `run` goes to the app as it is, and its exit status (0, 1 or 2) is `artery`'s. `run` alone lists them |
| `artery routes [text]` | Builds the app and lists its routes, or those with `text` |
| `artery help`, `artery version` | |

Field types are `str`, `text`, `i64`, `bool`, `f64`, and `Option` of these. A `str` is trimmed
and takes 1 to 255 characters. A `text` is a `str` in the model (marked `// text`, which
`make:controller` reads) that takes up to 10 000 characters, as they were typed, and gets a
textarea. A field is required unless it is an `Option`.

In an app without pages the routes are `GET` and `POST /posts`, and `GET`, `PUT` and `DELETE
/posts/:id`. The list is 20 to a page, newest first: `?page=2`, and `?q=` searches the `str` and
`text` fields (see [artery.orm](../artery-orm/README.md#a-list-with-pages-and-search) for what
that costs). `PUT` replaces the whole row: an `Option` left out becomes empty.

`search` finds text inside words too, and reads every row. With `--full-text` the list uses
`matching` instead: whole words, without accents, best first, from an index made by the
migration. See [full-text search](../artery-orm/README.md#full-text-search).

### With pages

In an `--inertia` app, `make:crud` writes `pages/<Names>/` in React, Vue or Svelte:

| Page | Route | |
| --- | --- | --- |
| `List` | `GET /posts` | Search and pages |
| `New` | `GET /posts/new` | |
| `Read` | `GET /posts/:id` | With the button that deletes, which asks first |
| `Edit` | `GET /posts/:id/edit` | |
| `Form` | | The form of `New` and `Edit` |

The forms post to `POST /posts`, `PUT` and `DELETE /posts/:id`. These pages take the place of
the JSON routes. A refused form keeps what was typed and says what is wrong under each field.
They are yours to edit. Their buttons and messages are in `messages/`, under `pages.crud` and
`crud`, in English and Portuguese; the model and its fields are called what you typed. **Anyone can open them**: ask for a signed in user in the controller
(see [artery.login](../artery-login/README.md)) if that is not what you want.

It also writes `pages/types.ts`, and adds a link above the `artery:nav` comment of
`pages/Layout`. Limits: an `i64` is a JavaScript number in the browser, exact only up to 2^53;
in Vue and Svelte a field cannot be named like something the form has (`data`, `errors`,
`delete`, `processing`, ...); `make:controller` writes JSON routes only.

### An app made with 0.30, 0.31 or 0.32.0

Artery 0.32.1 needs Blood 0.0.30:

1. Install Blood 0.0.30 (`blood update`), and put it where your app names 0.0.28: the `Dockerfile`, and
   `toolchain` if you have one.
2. Set every Artery tag in `package.blood` to `v0.32.1` and run `blood pkg lock`.

Your code needs a change only in two cases:

- It calls `Context.from_baggage`, which no longer takes the tenant and the user from the header. Where
  the sender was authenticated, call `Context.from_trusted_baggage`.
- It calls `std.os.from_raw`: Blood now asks for `std.os.Libc` there.

### An app made before 0.30

Since Artery 0.30, TLS is a service that a program gives once. In an app made by
an older release:

1. Install Blood 0.0.30 (`blood update`) and set every Artery tag in `package.blood` to `v0.32.1`.
2. In `package.blood`, add `Dep { name: "tls", source: .Blood, caps: [.Fs] }`, and on PostgreSQL
   `Dep { name: "crypto", source: .Blood }`. On SQLite, `sql.sqlite` also asks for `.Random`.
3. Delete the `grants` and run `blood pkg lock`: it prints the ones to put there, which now say their
   `source`. Run it again after.
4. Commit, then let this write the rest: `tls.Unaudited` in `main`, `tls.Tls` in the `needs` of what
   reaches the network, and random numbers for the tests on SQLite.

```sh
perl -pi -e 's/needs \{ /needs { tls.Tls, / if /std\.sys\.(Host|TlsRoots)/;
  s/provide \{ std\.sys\.Host/provide { tls.Unaudited, std.sys.Host/;
  s/provide \{ (?=[^}]*sql\.sqlite\.Memory)/provide { std.sys.Random.Fixed, / unless /Random|Testing/' \
  $(git ls-files '*.blood' ':!*package.blood')
```

   On PostgreSQL, run this after it:

```sh
perl -pi -e 's/\btls\.Tls, /crypto.Crypto, tls.Tls, /; s/\btls\.Unaudited, /crypto.Unaudited, tls.Unaudited, /' \
  $(git ls-files '*.blood' ':!*package.blood')
```

5. Run `blood check`. If it still names a function, add what it says to its `needs`. A test that
   `make:job` wrote before 0.30 may ask for `artery.client.Calls`: write `provide { sql.sqlite.Memory, Testing }`.

**Give `tls.Unaudited` in `main` alone.** Given again in a function, it compiles, but connections that
threads share then fail over TLS.

### An app made before 0.14

While its Artery is older than 0.14, `make:crud` writes what it wrote before: JSON routes that
list the newest 50, and no pages. Set every Artery tag in `package.blood` to `v0.32.1` and run
`blood pkg lock` first to get paging and search.

The pages also need the words and the look of a new app. Make one beside yours (`artery new
other --inertia react`) and take `language.blood`, `messages/`, `pages/i18n.ts`, `pages/words.ts`,
`public/style.css` and the lines about `words` in `server.blood`, `settings.blood` and
`front.blood`. Until then `make:crud` writes the JSON routes and says so. It puts its links above
the `artery:nav` comment of `pages/Layout`.

The plural adds `s`, turns a final consonant and `y` into `ies`, and adds `es` after `s`, `x`,
`ch` and `sh`. For anything else say it: `artery make:model Person name:str --plural people`.
`make:controller` takes the plural from the model's table name.

### GraphQL

```sh
artery make:graphql Post
```

For a model that exists: a GraphQL controller with queries, mutations and the subscription
`postChanged` in `graphql/posts.blood`, its test, and, the first time, `/graphql` wired into
the app. See "In an app" in the README of [artery.graphql](../artery-graphql).

### Documents that people edit together

```sh
artery new shop --inertia vue --documents
cd shop
npm install
artery dev                         # /documents, for who is signed in
```

In an app that exists, whose Artery is of this release: `artery make:documents`, then `npm install`.

| File | What is in it |
| --- | --- |
| `documents/setup.blood` | `may_open`, your rule of who may open a document, and to write or only read; the socket; the job that keeps versions |
| `controllers/documents.blood` | The pages, and the versions |
| `models/document.blood` | The title, who started it and when. What is written is kept by [artery.yjs.sql](../artery-yjs-sql/README.md) |
| `pages/Documents/tiptap.ts` | The editor, [Tiptap](https://tiptap.dev), the same in React, Vue and Svelte. Add its extensions here |
| `pages/Documents/` | The list, the page of a document, the editor with its buttons, and the versions |

People see each other's names and cursors, and what one writes shows for the others at once. Without a
connection they go on writing, and it is joined when the connection is back. Anybody who may write can
keep a version with a name, look at one and go back to it. One is kept every ten minutes of each document
that changed; after a week, one a day stays.

**Whoever is signed in edits every document** until you change `may_open`. The list shows the titles of
all: ask for those of the reader in `list_documents` too.

It writes `listen.blood`, which then keeps the connections of open pages, and does so together with
`make:notification` and `make:graphql`, in any order. A `listen.blood` you changed is left alone, and
the command says what to write. With `--redis`, several servers share the documents. An app without pages
is refused: [artery.yjs.server](../artery-yjs-server/README.md) has what another kind of page needs.

The editor is some 170 KB compressed, loaded only on the page of a document. The name at a cursor is
said by the browser of that person, so somebody who may write could show another name; the author of a
version is known by the server.

## `artery dev`

Run it in the app's folder. It builds, runs, watches, and builds and restarts after a change.

```
dev  building shop.main; Ctrl+C stops
dev  built in 9.2 s, starting
app        http://localhost:3333
dev  changed controllers/notes.blood, building
dev  built in 4.1 s, restarting
```

- **Watched:** every `*.blood` file and `.env`, new and deleted ones too. Not `vendor/`,
  `node_modules/`, hidden folders (`.blood/`) or hidden files. `public/` is served from disk, so
  a change there needs no restart, and the database never starts a build.
- On Linux it is told of a change (inotify) and starts the build at once; it also looks once a
  second, for folders that change without a word, as network ones can. Elsewhere, or when the
  system refuses, it looks three times a second.
- A change during a build ends that build and starts another, so what you see is always what you
  saved last. Saving several files at once is one build. Something that rewrites a `.blood` file
  again and again would keep any build from ending.
- **The browser reloads by itself** when the new app is up (see
  [artery.web](../artery-web/README.md#while-you-work)). The starter passes `ARTERY_DEV` for
  this; an older app adds `.dev(..)` to its `Web`.
- **A build that fails** prints the compiler's errors and leaves the app from before running.
- The old app answers until the new one is built. Then it gets `SIGTERM`, and `SIGKILL` if it
  is still there after 5 s. Between the two, for a moment, nothing answers.
- **An app that exits or crashes** is reported, and started again after the next change.
- Ctrl+C, `SIGTERM` and `SIGHUP` stop the compiler and the app. If `artery dev` is killed with
  `kill -9`, a second small process it keeps beside it stops both, within about 2 s.
  Ctrl+Z suspends `artery dev` alone: the app keeps running.
- The build is `blood build --dev`: faster to build and slower to run than a release, most of
  all when checking passwords. `dbg()` prints. What it builds is in `.blood/dev/`, and the
  compiler's cache makes `.blood/` some hundreds of MB.
- The app's output goes straight to your terminal. Its standard input is empty.
- One `artery dev` for each folder: two would write the same program.

The compiler is what takes the time. On the 8-core machine this was measured on, shared with
other work, a change of the starter took a median of 3.6 s from saving to the page
showing it with the `artery dev` of 0.12, reloading by hand as fast as a script can, and
3.2 s with this one, of which the build is about 2.9 s.

Linux is what it was tested on.

### `.env`

`artery dev` and `artery db:*` read `.env` in the app's folder and give the variables to the app. `new` writes
`.env.example` to copy from, and a `.gitignore` that leaves `.env` out of Git.

```sh
# a comment
PORT=4000
export ORIGIN='http://localhost:4000'     # `export` and quotes are optional
TELESCOPE_PASSWORD="a # inside quotes is kept"
```

One variable a line. What the environment already has wins over the file, so
`PORT=5000 artery dev` uses 5000. In double quotes `\n`, `\"` and `\\` are read as in a shell;
`$OTHER` is not expanded. A line that is not `KEY=value` is named by its number and left out.

**Only `artery dev` and `artery db:*` read `.env`.** The built program, `blood run` and `blood test` do not. On a
server, give the program its variables from what starts it: `Environment=` or `EnvironmentFile=`
in a systemd unit, `--env` or `env_file` for a container.

## Pages

`--inertia` writes `pages/`, `package.json` with exact versions, `package-lock.json`,
`vite.config`, a `controllers/pages.blood` (home, sign in, sign up), the notes as pages, and
`front.blood`, which connects them. It takes the place of `public/index.html` and
`public/login/`; the pages that links in e-mails open stay in `public/`. Run `npm install`
once (Node 22.12 or later). See [artery.inertia](../artery-inertia/README.md), and
[artery.inertia.ssr](../artery-inertia-ssr/README.md) for the first visit drawn on the server.

`artery dev` runs Vite beside the app when there is a `vite.config.*`, on `127.0.0.1`, the first
free port from 5173 (`VITE_PORT` to choose). Editing under `pages/` is Vite's hot reload: no
build, no restart. React and Vue keep what was typed; Svelte resets the state of the component
you edit, so the template names the forms worth keeping (`useForm('new note', ..)`). Without
Node or `node_modules` it says so and does not start. Because Vite listens on this machine only,
pages under `artery dev` do not load from another computer. The same Ctrl+C and `kill -9` care
covers Vite.

`artery make:types` reads the source, not the compiler: structs that derive `std.Json` and are
named `..Page`, `..Props` or `Shared`, and the structs they name. An enum, or a type it does not
know, becomes `unknown`; a renamed or skipped JSON field is not seen; `i64` is `number`, exact
only up to 2^53. `artery dev` writes it again after each build when the file exists.

## On PostgreSQL

`--postgres` writes the same app with `sql.pg`: `DATABASE_URL`, a `compose.yaml` with PostgreSQL
for development, and `POSTGRES.md`. Its tests need a PostgreSQL server: `TEST_DATABASE_URL`, or
the one of `compose.yaml`. Each test works in temporary tables.

## On MySQL and MariaDB

`--mysql` writes the same app with `artery.mysql`: `DATABASE_URL`, a `compose.yaml` with MySQL
(or MariaDB, by changing the image), and `MYSQL.md`. Its tests need a server:
`TEST_DATABASE_URL`, or the one of `compose.yaml`. Each test makes a database of its own and
drops it, so the account needs the rights of `mysql-init.sql`. `artery db:forget <number>`
forgets a migration that stopped half way. Every `make:*` command writes for it.

## With Redis

`--redis` is for an app that will run as several processes: two servers, or `work` apart. What
the app publishes goes through Redis (`artery.broadcast.redis`), so every open page hears it, in
any order of the `make:*` commands that add live messages. It writes `redis.blood`, another
`listen.blood`, `REDIS_URL` and `REDIS_PREFIX` in `settings.blood` and `.env.example`, a Redis in
`compose.yaml` and a section in the app's README. Jobs, sessions and the limits on sign in stay
in the database, which the processes already share. No cache, limiter or lock is added: a new app
uses none. Its tests need no Redis. An app made without `--redis` is not changed by any command.

## On a server

Every new app has a `Dockerfile`. [DEPLOY.md](DEPLOY.md) covers systemd, Docker, HTTPS with
Caddy, settings, backups and updating.

## Changing a table

```sh
artery make:migration add_slug_to_posts slug:str     # then add `slug: str = ""` to the model
artery db:migrate
artery db:rollback                                   # undoes it
```

| Name | What it writes |
| --- | --- |
| `create_<table>` | `new_table` with `id`, the fields and `created_at` |
| `add_<what>_to_<table>` | `change_table` adding the fields. A required one gets `""`, `0` or `false` |
| `drop_<column>_from_<table>` | `change_table` dropping the column, or the fields listed. It cannot be rolled back |

A migration does not edit the model. `make:model` also writes `models/<name>_tests.blood`,
which fails when table and model differ and says what to write.

## Database commands

The migrations are the app's code, so `artery db:*` builds the app and runs `blood run
<app>.main -- db:status`; the exit status is the app's. The same works on a built program:
`./shop db:migrate`. They use the variables the app reads (`DATABASE`, ...), from `.env` too. The app migrates
when it starts; `MIGRATE=no` turns that off. `db:fresh` refuses when `APP_ENV=production`,
`PUBLIC=yes` or `ORIGIN` is not `http://localhost...`.

## Commands and routes

`artery run` and `artery routes` build the app and run it, as the database commands do: see
"Commands" in the [README of artery](../artery/README.md). `run` opens the database and runs the
migrations that did not, as the server does.

An app made before 0.21 does not handle them, and `artery` says so. To add them, copy from
`examples/starter`: `commands.blood`; in `db_commands.blood`, `run_app`, `print_lines` and the
line for `run`; in `main.blood`, the lines for `run` and `routes`; in `routes.blood`,
`all_endpoints` and `print_routes`; in `account.blood`, `account_endpoints`.

## Where new code goes

Run `make:*` in the app's folder. They insert above these comments, wherever the files are:

| Marker | What goes above it |
| --- | --- |
| `// artery:endpoints` | `Posts.endpoints(),` |
| `// artery:layers` | `PostsController,` |
| `// artery:handlers` | `?? Posts.handle(ctx)` |
| `// artery:jobs` | `claim.on({ job => try send_welcome(job) })` |
| `// artery:migrations` | `artery.orm.new_table(5, "posts") { mut t => ... },` |
| `// artery:seeders` | `if seed_posts()? { ran.push("seeded posts") }` |

A migration gets one more than the highest number in the file with the marker. In an app
made before 0.12 the list holds `sql.Migration`s, and `make:*` says how to change it first:
see [artery.orm](../artery-orm/README.md#an-app-made-before-012).

## When it refuses

Everything is checked before anything is written. A missing marker (or one that is there
twice), a file or name that exists, an unsupported type or a word of the language stops the
command with exit status 1 and no change. `new` refuses a folder with anything in it.

If `blood pkg lock` fails after `new`, the files stay: fix the cause and run it in the folder.
Without `blood` on the `PATH`, `new` writes the files and says so.

## Working on Artery

```sh
artery new shop --from ~/code/artery
cd shop
blood test .
```

Blood only takes a local dependency from inside the app's workspace, and refuses symbolic
links. So `--from` **copies** the packages the app needs into `vendor/` and writes a
`workspace.blood`. The copy does not follow later changes to the checkout: copy them again,
or edit under `vendor/` and bring the changes back. Use `blood test .`, since `blood test`
alone would look at the copied packages too.

## The template

`new` writes a copy of `examples/starter`, kept in `template.blood`. After changing the
starter, or the version in `packages/artery-all/package.blood`:

```sh
python3 tools/sync-starter.py          # rewrite template.blood
python3 tools/sync-starter.py --check  # exit 1 when it is stale
```

The script copies every text file of the starter, and works out the `grants` an app outside
this repository needs from the package manifests. For `--postgres` it also keeps the files of
`tools/starter-postgres`, a `package.blood` with `sql.pg` for `sql.sqlite`, and a `Dockerfile`
without the SQLite lines; `for_postgres` in `postgres.blood` rewrites the tests and migrations.
For `--redis` it keeps the files of `tools/starter-redis` and the few lines that change in the
others (`with_redis` in `redis_app.blood`); the servers of `make:notification` and `make:graphql`
have `// if redis` parts.
`--mysql` is made the same way from `tools/starter-mysql`, with `for_mysql`.
Nothing builds those files here: after changing them or the starter, make an app with
`artery new pgshop --from . --postgres` and run its tests. In the new app, `starter` becomes the app's
name wherever it stands as a whole word, comments included.

The generated model and controller follow `models/note.blood` and `controllers/notes.blood`.
Their text is in `generate.blood`: change them together.

## Module layout

Package `artery-cli` (implementation in `app.blood`, `build.blood`, `client.blood`, `crud_pages.blood`, `database.blood`, `dev.blood`, `documents.blood`, `documents_template.blood`, `dotenv.blood`, `email.blood`, `generate.blood`, `graphql.blood`, `graphql_template.blood`, `inertia_template.blood`, `job.blood`, `main.blood`, `make.blood`, `make_command.blood`, `make_page.blood`, `migration.blood`, `model.blood`, `names.blood`, `new.blood`, `notification.blood`, `notify.blood`, `notify_template.blood`, `older.blood`, `pages_dev.blood`, `postgres.blood`, `redis_app.blood`, `redis_template.blood`, `refusal.blood`, `served.blood`, `teams.blood`, `teams_template.blood`, `template.blood`, `types.blood`, `watch.blood`; tests in `cli_tests.blood`, `dev_tests.blood`, `pages_tests.blood`).
