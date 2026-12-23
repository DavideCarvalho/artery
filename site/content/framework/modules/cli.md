## Install

It needs Git and Blood.

```sh
sh tools/install.sh            # the newest release
sh tools/install.sh 0.11.0     # that release
```

It builds from a fresh clone, puts `artery` in `~/.artery/bin` and prints the `PATH` line.
From a checkout, without installing:

```sh
blood build artery.cli.main -o artery
```

## Use

```sh
artery new shop
cd shop
artery make:crud Post title:str body:str published:bool author_id:i64 'price:Option<f64>'
blood test
blood run shop.main
```

Quote an `Option`. Unquoted, the shell reads `<` and `>` as redirections and `artery` never
sees them.

| Command | What it writes |
| --- | --- |
| `artery new <name>` | A folder with a working app, then `blood pkg lock` |
| `artery make:model <Name> field:type ...` | `models/<name>.blood` and a migration |
| `artery make:controller <Name>` | `controllers/<names>.blood` and its three entries in the routes, for a model that exists |
| `artery make:crud <Name> field:type ...` | Both, and `<names>_tests.blood` |
| `artery help`, `artery version` | |

Field types are `str`, `i64`, `bool`, `f64`, and `Option` of these. A `str` is trimmed and
takes 1 to 255 characters. A field is required unless it is an `Option`. The routes are
`GET` and `POST /posts`, and `GET`, `PUT` and `DELETE /posts/:id`. The list is the 50 newest.
`PUT` replaces the whole row: an `Option` left out becomes empty.

The plural adds `s`, turns a final consonant and `y` into `ies`, and adds `es` after `s`, `x`,
`ch` and `sh`. For anything else say it: `artery make:model Person name:str --plural people`.
`make:controller` takes the plural from the model's table name.

## Where new code goes

Run `make:*` in the app's folder. They insert above these comments, wherever the files are:

| Marker | What goes above it |
| --- | --- |
| `// artery:endpoints` | `Posts.endpoints(),` |
| `// artery:layers` | `PostsController,` |
| `// artery:handlers` | `?? Posts.handle(ctx)` |
| `// artery:migrations` | `artery.orm.create_table<Post>(2, "create_posts", .Sqlite),` |

A migration gets one more than the highest number in the file with the marker. It is
`.Postgres` when that file already says so.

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
this repository needs from the package manifests. In the new app, `starter` becomes the app's
name wherever it stands as a whole word, comments included.

The generated model and controller follow `models/note.blood` and `controllers/notes.blood`.
Their text is in `generate.blood`: change them together.

## Module layout

Package `artery-cli` (implementation in `app.blood`, `generate.blood`, `main.blood`, `make.blood`, `model.blood`, `names.blood`, `new.blood`, `refusal.blood`, `template.blood`; tests in `cli_tests.blood`).
