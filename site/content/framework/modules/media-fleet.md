Files of several apps.

- **Standalone**: an app keeps its files on its own disk and their records in its own database. It
  needs none of this.
- **Control plane**: a central app keeps the files of the others, which need neither a disk nor a
  table for them.
- **Federated**: each app keeps its own files, and one dashboard looks into all of them.

The controllers are the same in each: `Media.attach("users", user.id, "avatar", photo)?`.

| Mode | Where the files live | When another app is down |
| --- | --- | --- |
| Standalone | The app's disk and database | Not affected |
| Control plane | The central app's disk and database | The central app down: calls fail with 503. A link to S3 still works; one to the central app's folder does not |
| Federated | Each app's disk and database | Its page says that it is not answering |

```blood
Dep { name: "artery.media.fleet", caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler] }
```

The settings are those of [artery.fleet](../artery-fleet/README.md), named `MEDIA_..`. An app whose
files are kept is named with `a-z 0-9 _ -` alone. Print `artery.media.fleet.problems(fleet)` when
the app starts. A whole program, in every mode, is in [examples/fleet](../../examples/fleet).

## An app whose files are kept by the central one

```blood
let fleet = artery.media.fleet.from_env()            // MEDIA_CENTRAL_URL and MEDIA_TOKEN
let apis = artery.client.Apis.new(fleet.apis())      // and the app's own

provide { artery.media.fleet.CentralMedia(fleet.clone()) } { .. }   // in place of MediaLive
```

- The central app has the collections: their types, sizes and whether they are public. An app
  cannot change them.
- `attach` sends the file through both apps, which hold it in memory. Raise
  `artery.server.Options.max_body` on both (1 MB unless you say), or have the browser send it
  straight to S3 with `Media.sign_upload` and `Media.confirm`, which works from here too.
- `attach` is not repeated when its answer is lost: on a 503 the file may have been kept.
- Links are the central app's. With a folder, set `artery.media.folder.Config.url` there to its
  whole address, such as `https://files.example.com/files`: a path alone would be looked for in
  this app.
- Sizes of pictures are made by the central app's workers. `sweep` is refused here.

## The central app

Where `Media` and `MediaIndex` are its own, before its routes:

```blood
provide { artery.media.sql.SqlIndex } {
    if artery.media.fleet.answer(fleet, request) is .Some(response) { return response }
}
```

An app reaches its own files and nothing else: a file of another app answers as one that is not
there. The owner type `users` of `billing` is kept as `billing.users`, in the table and in the keys
of the disk, so there is no migration.

## One dashboard

```blood
artery.media.ui.answer(request, dashboard, fleet.others(), { app, question =>
    try artery.media.fleet.board(fleet, app, question)
})
```

A peer is only read, unless it gave its `MEDIA_ACT_TOKEN` and is named in `MEDIA_ACTS`: then a file
of it can be deleted. Whoever the dashboard lets in sees every file in it, private ones too.

## Limits

- No uploads that resume through the central app.
- The apps' own users are not known to the central app: check who may see a file where you always
  did, in the app.
- Moving an app's files to the central one is yours to do: read each and attach it.

## Tests

```bash
blood test packages/artery-media-fleet
```

## Module layout

Package `artery-media-fleet` (implementation in `fleet.blood`; tests in `fleet_tests.blood`).
