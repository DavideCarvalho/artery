# artery.media

Files that stay. An app keeps them in a folder of its server or in S3, R2 or anything that
speaks S3, and the records in SQLite, PostgreSQL, MySQL or MariaDB. The controller is the same either way:

```blood
@derive(Copy, artery.Input)
struct UserId { @artery.Input(min: 1) id: i64 }

struct AvatarFiles { photo: artery.http.Upload }

@derive(artery.Controller)
service Photos {
    @artery.post(path: "/users/:id/avatar", status: 201, max_file: 5000000)
    fn set_avatar(params: UserId, files: AvatarFiles) -> artery.media.Stored fails { artery.Failure }
}

layer PhotosController: Photos needs { artery.media.Media } {
    fn set_avatar(params: UserId, files: AvatarFiles) -> artery.media.Stored fails { artery.Failure } {
        artery.media.Media.attach("users", params.id.to_u64(), "avatar", files.photo)?
    }
}
```

The answer is the file, with its address in `link` (`photo.url()` in Blood). The whole app is in
[`examples/media`](../../examples/media).

**`Media` does not know who is asking.** Before you call it, check that the caller may touch
that owner, and for calls that take only an id (`find`, `read`, `delete`, `temporary_url`),
check `owner_type` and `owner_id` of what `find` answers.

## Setting it up

Collections are declared. A file for one that is not declared answers 500.

```blood
artery.media.MediaSettings {
    collections: [
        artery.media.MediaCollection {
            name: "avatar", single: true, public: true, max_file_size: .Some(5_000_000)
            accepts_mime_types: ["image/png", "image/jpeg", "image/webp"]
        },
        // Private, any type, any number, at most 25 MiB each.
        artery.media.MediaCollection { name: "papers" },
    ]
    link_seconds: 300
    upload_seconds: 600
}
```

Then, in each thread of the server:

```blood
provide { artery.diagnostics.Events.Silent, artery.media.sql.SqlRecords, artery.media.folder.FolderDisk(folder) } {
    provide { artery.media.MediaLive(settings) } {
        provide { PhotosController } { provide { Site(..) } { seat.attend() } }
    }
}
```

- The disk: [`artery.media.folder`](../artery-media-folder) or
  [`artery.media.s3`](../artery-media-s3).
- The records: [`artery.media.sql`](../artery-media-sql), which has the migration.
- The server's `max_body` and the action's `max_file` must be at least the collection's limit.

## What `Media` does

| Call | |
| --- | --- |
| `attach(owner_type, owner_id, collection, upload)` | checks and keeps a file; in a `single` collection it replaces |
| `find(id)`, `all(..)`, `latest(..)` | only files that are complete |
| `read(id)` | the bytes, checked against the recorded size |
| `temporary_url(id, seconds)` | an address that stops working |
| `delete(id)`, `delete_owner(owner_type, owner_id)` | the files and their records |
| `sign_upload(..)`, `confirm(owner_type, owner_id, id)` | the browser sends the file to the bucket |
| `sweep(options)` | finishes what crashes and failures left |

What a file is comes from its first bytes, not from its name. A file that has the signature of
one type and claims another is refused; so is a claimed PNG, JPEG, GIF, WebP, PDF or video
without the signature. Only pictures, video and audio are served `inline`; HTML and SVG are
never served as pages.

A public file's address is open to anyone who has it, and hard to guess (128 random bits). A
private file's `link` works for `link_seconds`.

Deleting an owner does not happen by itself: call `delete_owner` where you delete it, or
[`release_owner` inside your transaction](../artery-media-sql).

## Uploads straight from the browser

S3 only; a folder answers 409.

1. `sign_upload("users", id, "avatar", name, type, size)` answers `{ id, upload }`.
2. The browser sends the file: `fetch(upload.url, {method: upload.method, headers, body: file})`,
   with `headers` built from `upload.headers`. Another size or type is refused by S3.
3. `confirm("users", id, ticket.id)` looks at what arrived and keeps or deletes it.

The browser writes to a place nothing is served from. `confirm` copies the object, then checks
the copy, which the signed address cannot write to. The bucket needs a CORS rule that allows
`PUT` with `content-type` from your site.

## Uploads that resume

Large files, sent a piece at a time, going on where they stopped. The server side is
[tus 1.0.0](https://tus.io/protocols/resumable-upload); the browser's is
[`tus-js-client`](https://github.com/tus/tus-js-client). One call in your `Site`, before the
router, is the whole protocol:

```blood
if artery.media.tus.answer("/uploads", request, signed_in, { asked =>
    .Some(artery.media.Place { owner_type: "users", owner_id: asked.person, collection: "videos" })
}) is .Some(found) { return found }
```

```js
new tus.Upload(file, {
    endpoint: '/uploads',
    chunkSize: 8 * 1024 * 1024,
    metadata: { filename: file.name, filetype: file.type },
    onAfterResponse: (req, res) => { media = res.getHeader('Media-Id') || media },
}).start()
```

`signed_in` is an `Option<u64>`, the user of the request. With `artery.login`:

```blood
let signed_in: Option<u64> = artery.login.current(artery.http.HttpContext.new(request)).map { move user => user.id }
```

`None` answers 401. The upload
belongs to that person: anybody else who has its address gets 404. The function you pass decides
where the file goes, from `asked.person`, `asked.name`, `asked.content_type`, `asked.size` and
`asked.get("key")` (the client's `metadata`). **What `asked` says of the file is what the browser
says: never take an owner or a collection from it without checking.** `.None` answers 403.

**Set `chunkSize`.** Without it the client sends the whole file in one request, which the server
refuses over `max_body`. Keep `chunkSize` under `artery.server.Options { max_body }` (1 MiB
unless you say), and at least 5 MiB on S3:

```blood
artery.server.Options { max_body: 9_000_000 }   // for chunkSize: 8 * 1024 * 1024
```

A piece is held in memory, never the file. A piece that is cut off keeps nothing and is sent
again.

It needs the disk that takes pieces and the table of uploads, beside what `Media` needs, and the
same `MediaSettings` for both:

```blood
provide { artery.diagnostics.Events.Silent, artery.media.folder.FolderDisk(folder), artery.media.sql.SqlRecords, artery.media.sql.SqlUploads } {
    provide { artery.media.folder.FolderParts(folder), artery.media.MediaLive(settings) } {
        provide { artery.media.ResumableLive(settings, artery.media.UploadSettings {}) } { .. }
    }
}
```

The table is `artery.media.sql.upload_migrations` ([media-sql](../artery-media-sql)). On S3,
`artery.media.s3.S3Parts(config)` instead of `FolderParts`.

**At the end** the checks are those of `attach`: the first bytes against the type (refused as
soon as 189 bytes are in), a picture's metadata removed, a `single` collection replaced, the
`media:attached` event. Nothing is served before that. The file's id is the upload's, the last
part of its address; the last answer says it in `Media-Id`, and `GET /uploads/<id>/media`
answers the `Stored` as JSON (send `Tus-Resumable` or not). For sizes of pictures, queue the job
when a file is finished:

```blood
if artery.media.tus.answer("/uploads", request, signed_in, { asked => place_for(asked) }) is .Some(found) {
    if artery.media.tus.finished(found) is .Some(id) { resize_later(id) }
    return found
}
```

`finished` may say the same file twice, when an answer was lost.

**Limits**, `UploadSettings`: an upload is kept `expires_seconds` (a day) after its last piece;
`max_open` (100) unfinished ones per person, then 429; a picture whose metadata is removed is
read into memory, so over `max_cleaned_bytes` (64 MiB) it is refused. A file over the
collection's limit is refused when the upload is created.

**Ending and cleaning.** `upload.abort(true)` ends an unfinished upload. Ending a finished one
keeps the file: delete it with `Media.delete`. Where you delete an owner, call
`artery.media.Resumable.cancel_owner(owner_type, owner_id)` beside `Media.delete_owner`. Run this
with `Media.sweep`:

```blood
let report = artery.media.Resumable.sweep_uploads(artery.media.UploadSweep {})?
```

It removes expired uploads and their pieces (the files of finished ones stay). Data that has no
record is listed, and removed only with `delete_unrecorded: true`.

**Protocol**: core, `creation`, `creation-with-upload`, `termination`, `expiration`, `checksum`
(`sha1`, `sha256`), `X-HTTP-Method-Override`. Not: `creation-defer-length`, `concatenation`.
Errors: 409 wrong offset, 423 another request is writing, 410 expired, 413 too large, 422
refused, 460 checksum, 412 another version.

**Same site.** Nothing to do with `artery.web`, unless you use `Web.forms()`: then give the
client `headers: { 'x-csrf-token': token }`. **From another site**:

```blood
let cors = artery.web.Cors.new(["https://app.example"])?
    .headers(artery.media.tus.request_headers())
    .expose(artery.media.tus.response_headers())
```

## Sizes of pictures

A collection can ask for them, `conversions: [artery.media.thumb(320, 320)]`, and
[`artery.media.images`](../artery-media-images) makes them in a job. A `Stored` then has
`sizes`, `url_of("thumb")` and `size_of("thumb")`. Deleting or replacing a file deletes its
sizes, and `sweep` removes sizes whose picture is gone or whose name the collection no longer
asks for.

## What a photograph says about itself

**JPEG, PNG, GIF and WebP files are cleaned before they are kept**, also those a browser sends
straight to the bucket: EXIF (with the place it was taken and the camera), XMP, IPTC, comments,
and anything after the end of the picture, where phones put a second image or a clip. What is
needed to show the picture stays, including which way up it is and its colour profile.

The bytes are overwritten with zeros, not cut out, so the file keeps its size. A file too
damaged to walk through that holds metadata is refused (422).

`keep_metadata: true` on a collection keeps files exactly as sent. **HEIC, AVIF, TIFF, video
and other types are never cleaned**: do not accept them in a public collection if where they
were made is private. Files kept by an earlier version are not cleaned.

This changes what 0.13 did: it kept the bytes as sent.

## A crash, a failure, and `sweep`

A record is written before its object and removed after it. So a crash leaves at worst a record
that says what there is to clean, and a file is visible only once it is complete.

**Run `sweep` regularly** (an `every(..)` job, or a command such as `media sweep`), also because
direct uploads leave a record until their signed address has expired.

```blood
let report = artery.media.Media.sweep(artery.media.Sweep {})?
```

- Unfinished writes and deletions older than `older_than_seconds` (an hour) are removed.
- `unrecorded` lists objects no record names, such as after restoring an older database. They
  are deleted only with `delete_unrecorded: true`. **Never with a database that is not the one
  of that disk**: it would delete every file.
- `missing` lists records whose object is gone. Nothing is done to them.
- `failed` counts what the disk refused this time. Run it again.

The age is measured with the clock of the process that wrote the record, so machines that
share a database need clocks within minutes of each other. An upload still running after
`older_than_seconds` is cancelled and fails.

`sweep` walks every record and up to `look_at` objects, asking the disk once for each record
it does not see in the list.

Events: `media:attached`, `media:rejected`, `media:deleted`, and `media:failed` when the disk or
the database let a call down (the caller only sees 500).

## Not done

Streaming
(a file sent with `attach` is held in memory, at most `max_file_size`; large ones go with
[uploads that resume](#uploads-that-resume)), Range requests to S3.

---

# The in-memory library

What was here before, unchanged, ported from `@adonis-agora/media` (`artery-media`): explicit
`MemoryDisk` / `MemoryStore` values, collections, conversions and attachments. Its collections
are the ones `Media` uses, which gained one field: `public`.

## Files

| File | Purpose |
| --- | --- |
| `package.blood` | Package manifest (`artery.media`, `0.22.0`). |
| `disk.blood`, `service.blood`, `records.blood`, `live.blood` | `Disk`, `Media`, `MediaRecords` and `MediaLive`. |
| `clean.blood` | `strip_metadata` and `orientation_of`. |
| `fakes.blood` | `MemoryFiles` and `MemoryRecords`, for the tests of an app. |
| `live_tests.blood` | 7 tests of `MediaLive`, with a disk that fails. |
| `media.blood` | The in-memory library: errors, MIME/content tables, magic-byte verification, sanitizer, layouts, collections, disks, store, library, manager, attachments. |
| `media_tests.blood` | 38 tests covering policies, storage, conversions and attachments. |
| `events_tests.blood` | 4 tests covering the published events (native engine only). |
| `README.md` | This document. |

## Public API

### Errors

```blood
@derive(Copy, Eq, Show)
pub enum MediaError {
    MimeNotAllowed
    FileTooLarge
    ContentTypeMismatch
    ContentSignatureUnrecognized
    MediaNotFound
    MediaObjectMissing
    ConversionNotDefined
    ImageProcessorMissing
    UnsafeFileName
    VariantNotFound
    TransformerConflict
    DuplicateCollection
}
```

### MIME, content types and magic bytes

```blood
pub fn mime_type_from_extension(ext: str) -> Option<str>
pub fn mime_type_from_name(file_name: str) -> Option<str>
pub fn extension_of(file_name: str) -> Option<str>
pub fn content_type_for(file_name: str) -> str
pub fn mime_matches(pattern: str, mime: str) -> bool
pub fn mime_allowed(accepted: [str], mime: str) -> bool
pub fn resolve_declared_mime(declared: str, file_name: str, accepted: [str]) -> Option<str>
pub fn detect_mime_type(head: [u8]) -> Option<str>
pub const SIGNATURE_HEAD_BYTES: u64 = 189
pub fn is_detectable_mime_type(mime: str) -> bool
pub fn is_closed_signature_whitelist(accepted: [str]) -> bool
pub fn verify_content(head: [u8], accepted: [str], declared: Option<str>) -> ContentVerdict

@derive(Eq, Show)
pub enum ContentVerdict {
    Accepted
    Mismatch(detected: str)
    NotAccepted(detected: str)
    Unrecognized
}
```

- MIME whitelist matching is case-insensitive and supports `type/*` and `*/*`
  wildcards on top of the exact-match whitelist from the TS source.
- `verify_content` ports `content_type.ts`: closed whitelists
  (`is_closed_signature_whitelist`) require every accepted type to be
  sig-detectable and reject unrecognized bytes; open whitelists accept
  signature-less types such as `image/svg+xml`.
- Magic-byte detection covers PNG, JPEG, GIF, WebP, PDF, MP4, MOV, WebM,
  Matroska, AVI and MPEG-TS using the first 189 bytes.

### File-name sanitizing and path layout

```blood
pub fn sanitize_file_name(file_name: str) -> str fails { MediaError }
pub fn sanitize_conversion_name(raw: str) -> str

@derive(Eq, Show)
pub struct MediaOwner { pub owner_type: str, pub owner_id: str }

pub fn layout_path(owner: MediaOwner, collection: str, id: str, file_name: str) -> str fails { MediaError }
pub fn attachment_path(prefix: str, id: str, file_name: str) -> str fails { MediaError }
```

- `sanitize_file_name` rejects empty names, `.`/`..`, path separators, control
  characters and NUL.
- `layout_path` produces `ownerType/ownerId/collection/id/fileName`;
  `attachment_path` produces `prefix/id/fileName`.
- Conversion names normalize to lowercase ASCII, spaces/underscores to `-`,
  other characters removed; an empty result becomes `conversion`.

### Collections and conversions

```blood
pub struct ConversionPreset {
    pub name: str
    pub width: Option<u64> = .None
    pub height: Option<u64> = .None
    pub fit: str = "cover"
    pub format: str = "webp"
    pub quality: Option<u64> = .None
    pub eager: bool = false
    pub without_enlargement: bool = false
    pub only_downscale: bool = false
}

pub struct MediaCollection {
    pub name: str
    pub single: bool = false
    pub disk: Option<str> = .None
    pub accepts_mime_types: Vec<str> = []
    pub max_file_size: Option<u64> = .None
    pub conversions: Vec<ConversionPreset> = []
}

pub struct MediaCollectionRegistry { ... }

pub fn MediaCollectionRegistry.new(collections: Vec<MediaCollection>) -> MediaCollectionRegistry fails { MediaError }
pub fn MediaCollectionRegistry.get(reg: MediaCollectionRegistry, name: str) -> MediaCollection
pub fn preset_crops(preset: ConversionPreset) -> bool

pub struct ConvertRequest {
    pub name: str
    pub width: Option<u64> = .None
    pub height: Option<u64> = .None
    pub fit: str = "cover"
    pub format: str = "webp"
    pub quality: Option<u64> = .None
}

pub fn ConvertRequest.from_preset(preset: ConversionPreset) -> ConvertRequest

pub struct ConvertOutput {
    pub data: Vec<u8>
    pub format: str
    pub content_type: str
    pub width: Option<u64> = .None
    pub height: Option<u64> = .None
}
```

- Duplicate collection names fail `MediaError.DuplicateCollection`; two
  conversion presets that normalize to the same name fail
  `MediaError.TransformerConflict`.
- An undeclared collection resolves through `get` to a permissive default
  (`accepts_mime_types: []`, `single: false`, no disk/size/conversions).

### MemoryDisk (Disk contract)

A concrete in-memory disk implementing the Disk operation set. No Blood trait
is declared because closures/traits are not used for dispatch; callers use
`MemoryDisk` directly.

```blood
pub struct MemoryDisk { ... }

pub fn MemoryDisk.new(base_url: str) -> MemoryDisk
pub fn MemoryDisk.default_new() -> MemoryDisk
pub fn MemoryDisk.put(mut d: MemoryDisk, key: str, bytes: [u8], content_type: str)
pub fn MemoryDisk.get(d: MemoryDisk, key: str) -> Vec<u8> fails { MediaError }
pub fn MemoryDisk.find_bytes(d: MemoryDisk, key: str) -> Option<Vec<u8>>
pub fn MemoryDisk.content_type(d: MemoryDisk, key: str) -> Option<str>
pub fn MemoryDisk.exists(d: MemoryDisk, key: str) -> bool
pub fn MemoryDisk.delete(mut d: MemoryDisk, key: str) -> bool
pub fn MemoryDisk.delete_many(mut d: MemoryDisk, keys: [str]) -> u64
pub fn MemoryDisk.delete_prefix(mut d: MemoryDisk, prefix: str) -> u64
pub fn MemoryDisk.url(d: MemoryDisk, key: str) -> str
pub fn MemoryDisk.keys(d: MemoryDisk) -> Vec<str>
pub fn MemoryDisk.count(d: MemoryDisk) -> u64
```

`url` joins `base_url` and the key with `/` (`memory://default/<key>` for the
auto-created default disk).

### MemoryStore (MediaStore contract)

```blood
@derive(Eq, Show)
pub struct Conversion {
    pub name: str
    pub path: str
    pub disk: str
    pub content_type: str
    pub width: Option<u64> = .None
    pub height: Option<u64> = .None
}

@derive(Eq, Show)
pub struct MediaRecord {
    pub id: str
    pub owner_type: str
    pub owner_id: str
    pub collection: str
    pub name: str
    pub file_name: str
    pub mime_type: str
    pub size: u64
    pub disk: str
    pub path: str
    pub order: u64
    pub width: Option<u64> = .None
    pub height: Option<u64> = .None
    pub custom_properties: str = ""
    pub conversions: Vec<Conversion> = []
    pub created_at: u64 = 0
    pub updated_at: u64 = 0
}

pub struct MemoryStore { ... }

pub fn MemoryStore.new() -> MemoryStore
pub fn MemoryStore.save(mut s: MemoryStore, record: MediaRecord) -> MediaRecord
pub fn MemoryStore.update(mut s: MemoryStore, record: MediaRecord) -> MediaRecord
pub fn MemoryStore.find(s: MemoryStore, id: str) -> Option<MediaRecord>
pub fn MemoryStore.list_by_owner(s: MemoryStore, owner_type: str, owner_id: str, collection: Option<str>) -> Vec<MediaRecord>
pub fn MemoryStore.next_order(s: MemoryStore, owner_type: str, owner_id: str, collection: str) -> u64
pub fn MemoryStore.delete(mut s: MemoryStore, id: str) -> bool
pub fn MemoryStore.count(s: MemoryStore) -> u64
pub fn MemoryStore.clear(mut s: MemoryStore)
```

Listing is sorted by `order` ascending, then `id`.

### MediaLibrary and MediaManager

```blood
pub struct Upload {
    pub file_name: str
    pub mime_type: str
    pub bytes: Vec<u8>
    pub name: Option<str> = .None
    pub disk: Option<str> = .None
    pub id: Option<str> = .None
    pub custom_properties: str = ""
}

pub struct MediaLibrary { ... }

pub fn MediaLibrary.new(default_disk: str, collections: Vec<MediaCollection>) -> MediaLibrary fails { MediaError }
pub fn MediaLibrary.register_disk(mut lib: MediaLibrary, name: str, disk: MemoryDisk)
pub fn MediaLibrary.file_exists(lib: MediaLibrary, disk: str, key: str) -> bool
pub fn MediaLibrary.file_bytes(lib: MediaLibrary, disk: str, key: str) -> Option<Vec<u8>>
pub fn MediaLibrary.disk_url(lib: MediaLibrary, disk: str, key: str) -> str
pub fn MediaLibrary.disk_count(lib: MediaLibrary, disk: str) -> u64

pub fn MediaLibrary.attach(mut lib: MediaLibrary, owner_type: str, owner_id: str, collection: str, upload: Upload, now_ms: u64) -> MediaRecord fails { MediaError }
pub fn MediaLibrary.attach_with_converter(
    mut lib: MediaLibrary,
    owner_type: str,
    owner_id: str,
    collection: str,
    upload: Upload,
    now_ms: u64,
    converter: ConvertRequest -> ConvertOutput
) -> MediaRecord fails { MediaError }

pub fn MediaLibrary.get_conversion(
    mut lib: MediaLibrary,
    id: str,
    name: str,
    now_ms: u64,
    converter: ConvertRequest -> ConvertOutput
) -> (MediaRecord, bool) fails { MediaError }

pub fn MediaLibrary.url_of_record(mut lib: MediaLibrary, record: MediaRecord, conversion: Option<str>) -> str fails { MediaError }
pub fn MediaLibrary.url(mut lib: MediaLibrary, id: str, conversion: Option<str>) -> str fails { MediaError }
pub fn MediaLibrary.find(lib: MediaLibrary, id: str) -> Option<MediaRecord>
pub fn MediaLibrary.list(lib: MediaLibrary, owner_type: str, owner_id: str, collection: Option<str>) -> Vec<MediaRecord>
pub fn MediaLibrary.delete(mut lib: MediaLibrary, id: str) -> bool
pub fn MediaLibrary.delete_collection(mut lib: MediaLibrary, owner_type: str, owner_id: str, collection: str) -> u64
pub fn MediaLibrary.clear(mut lib: MediaLibrary, owner_type: str, owner_id: str) -> u64

pub fn find_conversion(record: MediaRecord, name: str) -> Option<Conversion>
pub fn has_conversion(record: MediaRecord, name: str) -> bool

pub struct StoredSingleFile {
    pub id: str
    pub url: str
    pub thumb_url: Option<str>
}

pub fn MediaLibrary.store_single_file(mut lib: MediaLibrary, owner_type: str, owner_id: str, collection: str, upload: Upload, now_ms: u64) -> StoredSingleFile fails { MediaError }
pub fn MediaLibrary.remove_single_file(mut lib: MediaLibrary, owner_type: str, owner_id: str, collection: str) -> u64

pub struct MediaManager { pub library: MediaLibrary }

pub fn MediaManager.new(default_disk: str, collections: Vec<MediaCollection>) -> MediaManager fails { MediaError }
pub fn MediaManager.attach(mut m: MediaManager, owner_type: str, owner_id: str, collection: str, upload: Upload, now_ms: u64) -> MediaRecord fails { MediaError }
pub fn MediaManager.attach_with_converter(mut m: MediaManager, owner_type: str, owner_id: str, collection: str, upload: Upload, now_ms: u64, converter: ConvertRequest -> ConvertOutput) -> MediaRecord fails { MediaError }
pub fn MediaManager.get_conversion(mut m: MediaManager, id: str, name: str, now_ms: u64, converter: ConvertRequest -> ConvertOutput) -> (MediaRecord, bool) fails { MediaError }
pub fn MediaManager.find(m: MediaManager, id: str) -> Option<MediaRecord>
pub fn MediaManager.list(m: MediaManager, owner_type: str, owner_id: str, collection: Option<str>) -> Vec<MediaRecord>
pub fn MediaManager.delete(mut m: MediaManager, id: str) -> bool
pub fn MediaManager.delete_collection(mut m: MediaManager, owner_type: str, owner_id: str, collection: str) -> u64
pub fn MediaManager.clear(mut m: MediaManager, owner_type: str, owner_id: str) -> u64
pub fn MediaManager.url(mut m: MediaManager, id: str, conversion: Option<str>) -> str fails { MediaError }
pub fn MediaManager.register_disk(mut m: MediaManager, name: str, disk: MemoryDisk)
```

Attach pipeline (validate-before-write):

1. Resolve config for the collection.
2. Resolve declared MIME, falling back to extension when the declared type is
   not accepted and the extension type is accepted.
3. Enforce `max_file_size` (`FileTooLarge`).
4. Verify content signatures (`ContentTypeMismatch` / `ContentSignatureUnrecognized`).
5. Sanitize `file_name` (`UnsafeFileName`).
6. Compute layout path and store bytes.
7. Save the record (`id-N` by default; caller-supplied `upload.id` allowed).
8. Generate eager conversions. If eager presets exist and `attach` (no
   converter) is used, fails `ImageProcessorMissing` before any write.
9. For `single: true` collections, remove the previous record's originals and
   conversion files after the new file is saved (safe when the old and new id
   or path coincide).

Conversions are stored in `MediaRecord.conversions` keyed by sanitized name;
regenerating replaces the existing entry. `get_conversion` returns
`(record, generated_now)` and is idempotent: if the conversion already exists it
returns it without invoking the converter and without bumping `updated_at`.

`store_single_file` attaches and returns `{ id, url, thumb_url }`;
`remove_single_file` clears a collection and returns the count removed.

### Attachments (model column value)

```blood
@derive(std.Json, Eq, Show)
pub struct AttachmentVariant {
    pub name: str
    pub disk: str
    pub path: str
    pub size: u64
    pub mime_type: str
}

@derive(std.Json, Eq, Show)
pub struct Attachment {
    pub name: str
    pub disk: str
    pub path: str
    pub size: u64
    pub mime_type: str
    pub variants: Vec<AttachmentVariant> = []
    pub meta: str = ""
}

pub fn Attachment.to_json(att: Attachment) -> str
pub fn Attachment.from_json(text: str) -> Option<Attachment>
pub fn Attachment.variant(att: Attachment, name: str) -> Option<AttachmentVariant>
pub fn Attachment.path_for(att: Attachment, variant: Option<str>) -> (str, str) fails { MediaError }

pub struct AttachmentOptions {
    pub disk: Option<str> = .None
    pub key_prefix: Option<str> = .None
    pub variants: Vec<ConversionPreset> = []
    pub name: Option<str> = .None
    pub meta: str = ""
}

pub struct Attachments { ... }

pub fn Attachments.new(default_disk: str) -> Attachments
pub fn Attachments.with_prefix(default_disk: str, key_prefix: str) -> Attachments
pub fn Attachments.register_disk(mut a: Attachments, name: str, disk: MemoryDisk)
pub fn Attachments.file_exists(a: Attachments, disk: str, key: str) -> bool
pub fn Attachments.file_bytes(a: Attachments, disk: str, key: str) -> Option<Vec<u8>>
pub fn Attachments.create(mut a: Attachments, upload: Upload, options: AttachmentOptions) -> Attachment fails { MediaError }
pub fn Attachments.from_upload(
    mut a: Attachments,
    upload: Upload,
    options: AttachmentOptions,
    converter: ConvertRequest -> ConvertOutput
) -> Attachment fails { MediaError }
pub fn Attachments.url(a: Attachments, att: Attachment, variant: Option<str>) -> str fails { MediaError }
pub fn Attachments.delete(mut a: Attachments, att: Attachment)
```

- Default `key_prefix` is `attachments`; ids are `att-1`, `att-2`, ...
- Original path: `<prefix>/<id>/<sanitized file_name>`.
- Variant path: `<prefix>/<id>/variants/<name>.<format>`.
- `meta` is an opaque string (typically JSON produced by the caller) so the
  column value round-trips through `std.Json`.
- `Attachment.from_json` returns `None` for malformed JSON.
- `Attachments.create` writes no variants; if `options.variants` is non-empty it
  fails `ImageProcessorMissing` before writing. `from_upload` runs the converter
  for every requested variant.

## Tools for agents

`tools.blood` offers a `MediaLibrary`, ported from the dev tools of `adonis-media`, to [`artery.mcp`](../artery-mcp/README.md). Every tool is
read-only and needs the role `media:read`; list tools take `page` and `limit` (default 20, at most
100) and return `{ items, next, total }`.

```blood
media_tools() -> artery.mcp.Toolset
call_media_tool(library: MediaLibrary, request: artery.mcp.ToolRequest) -> Result<str, artery.mcp.ToolFailure>
```

| Tool | Arguments |
| --- | --- |
| `media_list_disks` | none |
| `media_list_objects` | `disk`, `prefix`, `page`, `limit` |
| `media_get_object` | `disk`, `key` |
| `media_list_collections` | `collection`, `ownerType`, `ownerId`, `prefix`, `page`, `limit` |
| `media_get_collections_summary` | `page`, `limit` |
| `media_get_media` | `id` |

- No URL, file content or custom property is returned. E-mail addresses in names and paths are
  masked, so such a masked key cannot be passed back to `media_get_object`.
- `media_get_object` names the records that point at the object.
- Added: `MemoryStore.list_all`, `MemoryDisk.size`, `MediaLibrary.disk_names`.
- Not ported: the resumable upload tools (there are no upload sessions here) and the write tools.

## Events

Published through `artery.diagnostics.Events` under the module name `media`. Functions that emit
declare `needs { artery.diagnostics.Events }`; `Events.Silent` drops everything.

| Event | When it fires | Fields |
| --- | --- | --- |
| `attached` | A file passed the policy and its record was saved. | `media_id`, `owner_type`, `owner_id`, `collection`, `disk`, `mime_type`, `size` |
| `rejected` | The MIME, content signature or size policy refused an upload. | `owner_type`, `owner_id`, `collection`, `mime_type` (as declared), `size`, `reason` |
| `converted` | A conversion was generated, during attach (`eager`) or by `get_conversion`. | `media_id`, `collection`, `conversion`, `content_type`, `eager` |
| `deleted` | A record and its files were removed, one event per record, including the file a single-file collection replaces. | same as `attached` |

`reason` is `mime_not_allowed`, `file_too_large`, `content_type_mismatch` or
`content_signature_unrecognized`. File names are never published. Column `Attachments` create no
media record and publish nothing; neither does using `MemoryDisk` or `MemoryStore` directly.

## Design choices

- **Synchronous and deterministic.** No clock or RNG access: callers pass
  `now_ms: u64`, and generated ids are sequential (`id-1`, `id-2`, ...;
  `att-1`, `att-2`, ...). Default memory disks use base URL
  `memory://<disk-name>`; explicitly registered disks use their own base URL.
- **No traits.** Disk and store contracts are documented operation sets on
  concrete `MemoryDisk` and `MemoryStore` structs. This keeps the package
  self-contained and avoids trait-object plumbing.
- **Converter callbacks are passed per call.** Blood closures cannot be stored
  in struct fields without generic parameters, so eager conversion generation
  happens in `attach_with_converter` and lazy generation in `get_conversion`
  (with the converter supplied at that call).
- **`attach` vs `attach_with_converter`.** `attach` works for collection
  policies without eager conversions and fails `ImageProcessorMissing` before
  writing when eager presets exist. Lazy presets are generated later through
  `get_conversion`.
- **JSON fields are snake_case** (`mime_type`, `path`, etc.) matching the Blood
  struct definitions rather than the camelCase TS JSON shape.
- **Single-file replacement** removes the old record and its files, handling
  the case where the replacement reuses the same id/path without deleting the
  newly written bytes.
- **Validation happens before any disk or store mutation**, so rejected uploads
  leave no partial state.
- **`only_downscale` / `without_enlargement` / actual dimensions**: presets keep
  the flags and request/response metadata, but width/height detection is not
  performed because there is no image processor.

## Omitted surface of the in-memory library

The following parts of `@adonis-agora/media` are intentionally left out of this
Blood port:

- Google Drive, Lucid and HLS. (S3, tus and uploads over HTTP are above.)
- Telescope integration and the Adonis provider. The dashboard is `artery.media.ui`, and several apps `artery.media.fleet`.
- `sharp` / native image processing, transforms, metadata stripping, `prefix`
  and multi-artifact (`files`) conversion outputs.
- Access control and tenancy.
- Async/streaming variants of any operation.

## Tests

```sh
# from the Artery workspace root
blood test packages/artery-media
blood test --engine vm packages/artery-media
blood lint packages/artery-media
```

The test suite (`media_tests.blood`) has 38 tests covering:

- Collection registry validation (duplicates, conversion name collisions,
  sanitization, permissive defaults).
- MIME lookup, wildcards, declared MIME resolution, magic-byte detection and
  open/closed signature whitelist verification.
- File-name sanitizer rejections and layout/attachment path generation.
- `MemoryDisk` put/get/delete/delete_many/delete_prefix/url/keys/count.
- `MemoryStore` save/find/list ordering/next_order/delete/clear.
- `attach` validation errors leaving no state, max size, whitelist, signature
  mismatch and unrecognized content.
- Default and explicit id/name/disk/custom properties, ordering and URLs.
- Single-file replacement (including same-id replacement and stale conversion
  cleanup).
- `delete`, `delete_collection`, `clear`, `store_single_file`,
  `remove_single_file`.
- Eager and lazy conversions, converter invocation count, sanitized names and
  error paths.
- `MediaManager` forwarding, `Attachment` creation/variants/URL/delete, JSON
  round-trip and `AttachmentOptions` prefix/disk behavior.

> Note: when run in a shared workspace, an unrelated sibling package with an
> empty directory (`packages/artery-encryption/`) can cause workspace loading to
> refuse before this package's tests start. The package can be verified
> standalone by copying `package.blood`, `media.blood`, and `media_tests.blood`
> into an isolated directory and running `blood test media_tests.blood` and
> `blood test --engine vm media_tests.blood`.
