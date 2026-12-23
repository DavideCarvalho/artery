# artery.validate

Check what comes from outside against your own types. Write a struct, put the rules on its
fields, and read JSON into it: you get the value, or every problem with where it is. The same
struct gives its JSON Schema.

## Usage

```blood
@derive(Copy, Eq, Show, artery.validate.Input)
enum Stage { Draft, InReview }

@derive(artery.validate.Input)
struct Link { @artery.validate.Input(url: true) href: str }

@derive(artery.validate.Input)
struct NewPost {
    /// What readers see first.
    @artery.validate.Input(trim: true, min: 3, max: 120) title: str
    @artery.validate.Input(email: true) contact: Option<str> = .None
    @artery.validate.Input(max_items: 5) links: Vec<Link> = []
    stage: Stage = .Draft
}

fn problems_of(body: str) -> Vec<artery.validate.Problem> {
    try { let _ = artery.validate.read_json<NewPost>(body)?; [] } catch {
        artery.validate.Invalid { problems } => problems.clone()
    }
}
```

`{"title":"a","links":[{"href":"nope"}]}` gives two problems: `title` fails `min` and
`links[0].href` fails `url`.

`read_json<T>(body)` reads text. `read_value<T>(value, loose)` reads a `std.json.Value`. With
`loose`, for a query string or headers, numbers and booleans may be text, one text is a list of
one, and a list where one value goes is refused.

## Kinds

| Blood | JSON |
| --- | --- |
| `str` | a string |
| `bool` | `true` or `false` |
| `i32`, `i64`, `u16`, `u32`, `u64` | a whole number in the range of the type |
| `f64` | a finite number |
| `Option<T>` | `T`, `null` or nothing |
| `Vec<T>` | a list |
| `Map<str, T>` | an object |
| a struct with `@derive(artery.validate.Input)` | an object |
| an enum without fields, derived the same way | its variant's name, `"InReview"`, as `std.Json` writes it |

A field with a default, or an `Option` field, may be left out. `null` for a field that is not
an `Option` is `required`.

For `"in_review"`, put `@artery.validate.Input(rename_all: "snake_case")` on the enum. If you
also answer with it, put `@std.Json(rename_all: "snake_case")` there too: neither sees the
other's.

## Rules

| Key | On | Rule name |
| --- | --- | --- |
| `trim: true` | text | (changes the text before the other rules) |
| `min: n`, `max: n` | text (characters) and numbers (value) | `min`, `max` |
| `min_items: n`, `max_items: n` | lists and maps | `min_items`, `max_items` |
| `email: true` | text | `email` |
| `url: true` | text | `url` |
| `one_of: "a,b"` | text | `one_of` |

On a `Vec`, `Map` or `Option`, the text and number rules apply to each value inside, and
`min_items` and `max_items` to every list and map in the field's type. A rule that
means nothing on the type of its field is a compile error, such as `email` on a number, and so
are `min` above `max` and a negative length.

`email` is a practical test, not RFC 5322. `url` asks for `http` or `https` and a host. It does
not say that the address is safe to fetch: it may name this machine or the local network.

There is no `pattern` rule, because the standard library has no regular expression engine. Use
`check`.

## Rules between fields

Name a function on the struct with `check`. It runs once every field was read without a
problem, and adds what it finds with `into.add(field, rule, message)`. `field` is inside the
struct; `""` means the struct itself.

```blood
fn passwords_match(value: Passwords, mut into: artery.validate.Reading) {
    if value.password != value.again { into.add("again", "match", "must be the same as the password") }
}

@derive(artery.validate.Input)
@artery.validate.Input(check: passwords_match)
struct Passwords {
    @artery.validate.Input(min: 8) password: str
    again: str
}
```

A check function cannot use services. A rule that needs one, such as a name that must be free,
belongs in the code that uses the value.

## Problems

`Invalid { problems }`, each a `Problem { field, rule, message }`. `field` is a path such as
`tags[2].name`, empty for the value itself. A message never repeats the value. A path does
repeat the keys of a `Map`, cut at 64 bytes.

Other rule names are `required`, `type`, `depth` (too deeply nested) and `json` (the text is not
JSON).

## Keys

An unknown key is ignored. A key written twice keeps its last value, as `std.json.Value` does.

## Limits

| Limit | Value |
| --- | --- |
| Problems kept (`MAX_PROBLEMS`) | 100, and lists and maps stop being read then |
| Nesting of objects, lists and maps (`MAX_DEPTH`) | 32 |
| Entries of a map without `max_items` (`MAX_MAP_ENTRIES`) | 1,000 |
| Nesting the JSON reader takes | 128, more is not JSON |

A list over its `max_items` is not read at all. A list without `max_items` is read whole, so
give one to lists from outside, and limit the size of the body. `std.Map` does not seed its
hash, and the map limit is what bounds colliding keys.

## The type from outside

```blood
fn names() -> Vec<str> { artery.validate.fields<NewPost>() }

fn schema() -> std.json.Value { artery.validate.json_schema<NewPost>() }
```

`fields<T>()` gives the field names in order. `json_schema<T>()` gives JSON Schema 2020-12 with
`type`, `required`, `default`, `minLength`, `maxLength`, `minimum`, `maximum`, `minItems`,
`maxItems`, `maxProperties`, `format` (`email`, `uri`), `enum` and the doc comments of fields as
`description`. A struct used twice, or one that holds itself, goes to `$defs`.

The schema says less than the reader in places:

- A `default` is written only for a plain literal (a number, a text, a boolean). `= []`,
  `= .None` and `= .Draft` are not.
- `trim` and `check` are not there, and `minLength` counts the text before trimming.
- `format` is a hint in JSON Schema, and another validator may accept what this one refuses.

## What it does not do

No custom messages or translations, no conditional rules, no unions, no tuples, no `Set`, no
`u8`, and no refined types.

## Tests

```sh
blood test packages/artery-validate
blood test --engine vm packages/artery-validate
blood lint packages/artery-validate
```
