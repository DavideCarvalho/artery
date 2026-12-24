# artery.i18n

Words in the reader's language: pages, refusals, e-mails. An app made by `artery new` has it
wired, in English and Brazilian Portuguese.

```blood
layer NotesController: Notes needs { sql.Db, artery.i18n.Words } {
    fn create_note(body: NewNote) -> Note fails { artery.Failure } {
        if Note.newest(100)?.len() >= 100 {
            fail artery.Failure.Unprocessable { message: artery.i18n.t("notes.full", [artery.i18n.count(100)]) }
        }
        Note.create(Note { title: body.title.clone() })?
    }
}
```

## The files

`messages/en.json`, `messages/pt-BR.json`: objects of texts. A key is the names joined with a
point, `notes.full`.

```json
{
  "notes": {
    "full": { "one": "Only {count} note fits.", "other": "Only {count} notes fit." },
    "saved": "{title} was saved."
  }
}
```

- `{name}` is a value the caller gives; `{{` and `}}` are braces.
- An object made only of `zero`, `one`, `two`, `few`, `many`, `other` (with `other`) is one
  message in its plural forms, chosen by `count`. `zero`, when written, is used for 0.
- A file that cannot be used stops the app at start: `messages/pt-BR.json:5:7: ...`. So do a key
  written twice and a language without plural rules.
- A key a language lacks is taken from the app's own language (`APP_LOCALE`, `en` without it),
  and, when no file has it, the key itself is shown. Under `artery dev` it is written to the
  terminal. `catalog.problems()` lists what differs: the starter's `language_tests.blood` fails on it.

Values: `text`, `number`, `count`, `decimal(name, x, places)`, `money(name, minor, currency)` (cents
for BRL, yen for JPY), `date`, `long_date`, `datetime` (milliseconds since 1970). Numbers, money
and dates are written as CLDR 49 writes them for `en` and `pt-BR`. Server dates are in UTC unless
`Catalog.zone_minutes` says otherwise, such as -180 for São Paulo.

## Languages and plural rules

The plural rules are those of CLDR 49 for `en`, `pt` (Brazil) and `pt-PT`, tested against its
samples (not the compact ones, `1c6`, which nothing here writes). `en-*` and `pt-*` files work;
any other language is refused at start. In Portuguese 0 and 1 are both `one`, and `many` is for
whole millions ("1.000.000 de notas").

## How the language reaches the code

`artery.i18n.Words` is a service, provided around a request or a job. Nobody passes a locale on;
a function that speaks says `needs { artery.i18n.Words }`, and the compiler tells who forgot.

```blood
provide { artery.i18n.Words.In(catalog, catalog.locale_of(request, saved), developing) } {
    let response = table.dispatch_with(request) { ctx => answer(ctx) }.into_response()
    artery.i18n.answered(request, move response)
}
```

`locale_of` takes, in this order: what the signed in person saved (`saved`, the app's to keep), the
`artery_locale` cookie (`artery.i18n.cookie`), `Accept-Language`, the app's language.

A job that writes later has no request: keep the language in the job or with the person, and
`provide { artery.i18n.Words.In(catalog, locale, false) }` around it.

## What artery already says

`answered` puts the messages of `artery.Input`, `artery.orm`'s "not found" and `artery.login` in the
reader's language, and sets `Content-Language`, which `artery.inertia` writes as the page's `lang`.
It knows them by their English words; a test fails when one changes. Only refusals (400 and above)
and the answers under `/auth/` are looked at, so your data is never rewritten. A `check` function
of an input can give a key of your files as its message: `into.add("title", "taken", "errors.taken")`.

`letter(message)` (or `letter_in(locale, message)`, for a reader who is not the one asking) words
the e-mails of `artery.login`. The starter does it as each is queued, so the job sends it as it is.

To say any of it in your own words, write the same key in your file, under `artery.validation`,
`artery.answer`, `artery.login` or `artery.mail.<kind>` (`subject`, `title`, `body`, `button`,
`otherwise`).

## Pages

A file of `public/` marks its words, and `page(response, ["js."])` puts them in as it is sent,
escaped, with `lang`; the messages under `js.` go in the page for its scripts.

```html
<label data-t="html.field.email">E-mail <input name="email" type="email"></label>
```

With Inertia, share `Words.messages(["pages."])` and the locale with every page; see `front.blood`
and `pages/words.ts` of the starter. The files are the same ones.

## Adding it to an app made before

1. In `package.blood`: `Dep { name: "artery.i18n", caps: [.Fs, .Stdio] }`.
2. Copy `language.blood` and `messages/` from a new app, and add `words` to `Settings`.
3. Load them in `main` with `with_words`, and provide `Words` around the router, as above.
4. For the saved choice, copy the `user_languages` migration and give it your next number.
5. Copy `messages/` in the `Dockerfile`.

An app without the package sees no change.

## Limits

- Only `en` and `pt` families.
- A time of day is written in one zone for everybody on the server; the browser uses its own.
- The signed in person's language is read from the database on each request that is answered in
  words.
- `artery.telescope`, `/docs`, and the pages `make:crud` writes are in English.
