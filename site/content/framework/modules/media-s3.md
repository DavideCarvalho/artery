The `Disk` of [`artery.media`](../artery-media) as a bucket of AWS S3, Cloudflare R2 or anything
that speaks S3.

**It has never run against AWS, R2 or MinIO.** It is tested against
[Versity S3 Gateway](https://github.com/versity/versitygw) on this machine, a fake server that
fails and lies, and AWS's published signature examples.

```blood
let keys = artery.media.s3.Credentials { access_key: id, secret_key: secret }
let config = artery.media.s3.Config.aws("eu-west-1", "my-bucket", keys)
//           artery.media.s3.Config.r2(account_id, "my-bucket", keys)
//           artery.media.s3.Config.minio("http://127.0.0.1:9000", "my-bucket", keys)
config.check()?
provide { tls.Unaudited, http.DnsLookup, http.ClientFetch(config.client()), artery.media.s3.S3Disk(config) } { .. }
```

The thread that does this needs `std.sys.Net`, `Poll`, `Dns`, `TlsRoots`, `Random` and `Clock`.

```
Dep { name: "artery.media.s3", caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
Grant { via: ["http", "schedule"], source: .Blood, caps: [.Clock] }
Grant { via: ["http", "tls"], source: .Blood, caps: [.Fs] }
Grant { via: ["http", "tls.io"], source: .Blood, caps: [.Fs, .Net] }
```

Blood's TLS is early and unaudited, and speaks 1.3 only.

## Uploads that resume

`artery.media.s3.S3Parts(config)` beside `S3Disk` takes a file in pieces
([how](../artery-media#uploads-that-resume)), as a multipart upload with a part for each piece.
**S3 takes no part under 5 MiB but the last**, so a smaller piece is refused (400): set
`chunkSize` to 5 MiB or more, and `max_body` above it. An upload takes at most 10,000 parts,
tries that failed among them: with 8 MiB pieces, some 80 GiB. A picture is put together under
`private/incoming/`, cleaned, and written to its place; other files are completed where they are
served from, after their first bytes were checked on the way through.

The key also needs `s3:ListBucketMultipartUploads` and `s3:AbortMultipartUpload`. **The multipart
side has only run against the fake server of `testing/`**, not a real one.

## The bucket

- Keys begin `public/` or `private/`. Set `prefix: "shop/"` to share a bucket.
- **Public files are not readable until you say so.** Either allow anonymous `s3:GetObject` on
  `arn:aws:s3:::my-bucket/public/*` (never the whole bucket), or set `public_url` to a CDN or
  R2 public domain that serves it. R2 needs `public_url`. A CDN must not serve `private/`.
- For uploads from the browser, a CORS rule: `PUT`, header `content-type`, your origin.
- Add a lifecycle rule that aborts unfinished multipart uploads: a killed process leaves them.
  `sweep` does not see them; `sweep_uploads` sees those of uploads that resume. Give the rule
  more days than an upload may take.
- The key needs get, put, delete and list on the bucket. Without list, a missing object reads
  as 403.
- Turn versioning off, or deleted files stay as old versions.

## Requests

- Signature V4, signed anew for each try; the body's hash is signed.
- Up to `retries` (3) more tries on network failures, cut answers, 429, 500, 502, 503, 504 and
  `RequestTimeout`, with growing pauses. Everything sent this way can be sent twice. A redirect
  is not followed.
- Files over `multipart_over` (16 MiB) go in parts of `part_bytes`. An unfinished upload is
  aborted. A `200` that carries an error is an error; if the answer to the last step is lost,
  the object itself is asked about.
- Plain `http` only to this machine, unless `insecure: true`.
- A `200` to an upload is believed: a server that says yes and stores nothing is found by
  `sweep`, as `missing`.

## Tests

```sh
# the fake server only
python3 -I packages/artery-media-s3/testing/run.py
# and a real S3 server, started on 127.0.0.1
python3 -I packages/artery-media-s3/testing/run.py /path/to/versitygw
```

## Module layout

Package `artery-media-s3` (implementation in `config.blood`, `parts.blood`, `s3.blood`, `sigv4.blood`; tests in `hostile_tests.blood`, `live_tests.blood`, `parts_tests.blood`, `sigv4_tests.blood`).
