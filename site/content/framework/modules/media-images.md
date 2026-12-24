Sizes of the pictures [`artery.media`](../artery-media) keeps: a collection says which it
wants, a job makes them, `photo.url_of("thumb")` says where one is.

```blood
artery.media.MediaCollection {
    name: "photos", public: true, max_file_size: .Some(30_000_000)
    accepts_mime_types: ["image/png", "image/jpeg", "image/webp", "image/gif"]
    conversions: [artery.media.thumb(320, 320), artery.media.wide(1280, 0)]
}
```

```blood
layer PhotosController: Photos needs { artery.media.Media, sql.Db, std.sys.Clock, artery.diagnostics.Events } {
    fn add_photo(params: UserId, files: AvatarFiles) -> artery.media.Stored fails { artery.Failure } {
        artery.media.images.check(files.photo)?
        let photo = artery.media.Media.attach("users", params.id.to_u64(), "photos", files.photo)?
        resize_later(photo.id)
        photo
    }
}

/// Ask a job for the sizes: the answer does not wait for them.
fn resize_later(id: str) needs { sql.Db, std.sys.Clock, artery.diagnostics.Events } {
    let pushed: Option<Option<u64>> = try artery.queue.sql.push(artery.media.images.Resize { id: id.clone() })
    if pushed.is_none() {
        artery.diagnostics.emit("media", "resize_not_queued", .None) { => [artery.diagnostics.text("media_id", id)] }
    }
}
```

And one line in the handler of your jobs:

```blood
fn handle(mut claim: artery.queue.Claim) needs { artery.media.Media, artery.diagnostics.Events } {
    claim.on({ job => try artery.media.images.run(job) })
}
```

[`examples/media`](../../examples/media) is a whole app: a gallery, the worker beside the
server, and the commands `sweep` and `remake`.

## Setting it up

`artery.media` with its records and a disk, [`artery.queue.sql`](../artery-queue-sql) for the
job, and a `Dep { name: "artery.media.images" }`. It asks for no capability. It uses Blood's
`image` package, so run `blood pkg lock`.

The worker's thread provides the same `Media` as the server's: a disk, the records,
`MediaLive` with the **same collections**.

## Sizes

| | |
| --- | --- |
| `artery.media.fill(name, w, h)` | fills `w` by `h`, cut from the middle |
| `artery.media.fit(name, w, h)` | the whole picture inside `w` by `h`; a side of 0 is free |
| `artery.media.thumb(w, h)` | `fill("thumb", w, h)` |
| `artery.media.wide(w, h)` | `fit("wide", w, h)` |

- **Never larger than the original.** A small picture gives a smaller size than asked: a 100 by
  200 picture has a `thumb(320, 320)` of 100 by 100.
- **The way up is applied**, from EXIF. A phone photograph stored on its side comes out upright.
- **Format.** A JPEG gives JPEG (quality 82, or the size's `quality`). A see-through picture gives
  lossless WebP, which every current browser shows and which keeps transparency. Other opaque
  pictures (a PNG screenshot) give whichever of the two is smaller. Blood's `image` writes no
  lossy WebP and no AVIF, and lossless WebP of a photograph is about five times the JPEG.
  `format: "jpeg"`, `"webp"` or `"png"` on a `ConversionPreset` chooses for you.
- **Animations** (GIF, WebP, PNG) give a still of their first frame. The original still moves.
- **Colours.** An RGB colour profile of a JPEG (phones use a wide one) is copied to its JPEG
  sizes. Profiles of PNG and WebP are not, nor is any profile when the size comes out as WebP.

## Reading them

`photo.url_of("thumb")` is the size, or **the original while the size is not ready**.
`photo.size_of("thumb")` is `None` until then, for an app that rather shows a placeholder; it
has the `link`, `width` and `height`. In JSON they are `sizes`. `find`, `all` and `latest` ask
the database once per size per file, so page long lists.

## Making them

| | |
| --- | --- |
| `Resize { id }`, `run(job)` | the job; it makes what is missing, so running twice is harmless |
| `make(id)` | what is missing, now, in the request |
| `remake(id)` | every size of one picture again |
| `remake_all()` | after `conversions` changed: every picture again, then removes sizes no longer asked for |
| `check(upload)` | refuses at once (422) a damaged picture or one with too many pixels |
| `sized(id, again, limits)` | `make` or `remake` with your own `Limits` |
| `render(bytes, sizes, limits)` | the sizes of some bytes, no disk or database |

If the job could not be pushed (the database was away, or the process died between the two),
the file is kept without sizes. `remake_all` makes them.

A size that is removed from the collection stays on the disk until `Media.sweep` or
`remake_all`. So run them with the settings of the running app: an old list of `conversions`
removes the new sizes (which can be made again). A collection a process does not declare is
left alone.

## What a crash leaves

A size is a file like any other, with the same owner, kept by the same rules: record first,
object second, and replaced in one step. So `delete`, `delete_owner`, `release_owner` inside
your transaction and `sweep` cover sizes too, on a folder or S3, in any of the databases. There is
no new table and no migration. In the records a size has the collection
`<id of the picture>:<size name>`, a name no collection of yours can have.

## Memory and time

Measured on the development machine (8 cores, one job, release build), for `thumb(320, 320)`
and `wide(1280, 0)`, from reading the file to writing both sizes. The first figure is a real
45 MP camera photograph; the 12 and 48 MP ones were cut and scaled from a real 45 MP photograph.

| Picture | File | Time | Peak memory of the process |
| --- | --- | --- | --- |
| 12 MP JPEG | 4.4 MB | 0.19 s | 43 MB |
| 12 MP progressive JPEG | 4.2 MB | 0.33 s | 55 MB |
| 45 MP JPEG | 12 MB | 0.30 s | 48 MB |
| 48 MP JPEG | 13 MB | 0.45 s | 51 MB |
| 48 MP progressive JPEG | 12 MB | 0.77 s | 170 MB |
| 12 MP PNG | 21 MB | 0.24 s | 136 MB |

A JPEG is decoded at a half, a quarter or an eighth when the sizes are small enough. PNG, WebP
and GIF are decoded whole: **the worst case seen, a 50 MP picture, takes 400 MB**, whatever
the file weighs. So give the queue of these jobs one thread, or count 400 MB per thread.
`make` in a request spends that in the server's thread.

`Limits` (checked from the header, before anything is decoded):

- `max_pixels`: 50 million. A 108 or 200 MP camera is refused.
- `max_coefficient_bytes`: 200 MB, for progressive JPEG, which keeps every coefficient whatever
  the size wanted. That is 50 MP with colour halved both ways, 33 MP with all of it.

A picture that cannot be read or is over a limit gets no sizes, the job does not retry, and the
event `media:unsized` says why. Without `check` in the controller, such an upload is accepted
and `url_of` shows the original.

## The original

`artery.media` removes what a photograph says about itself (the place, the camera, comments)
before keeping it. See [its README](../artery-media/README.md#what-a-photograph-says-about-itself).

## Not done

HEIC and AVIF (not decoded, and not cleaned), video, lossy WebP, cropping anywhere but the
middle, sizes on demand from a URL, watermarks.

## Tests

```sh
blood test packages/artery-media-images
```

## Module layout

Package `artery-media-images` (implementation in `images.blood`, `render.blood`; tests in `images_tests.blood`).
