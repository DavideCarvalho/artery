## The bucket

- Keys begin `public/` or `private/`. Set `prefix: "shop/"` to share a bucket.
- **Public files are not readable until you say so.** Either allow anonymous `s3:GetObject` on
  `arn:aws:s3:::my-bucket/public/*` (never the whole bucket), or set `public_url` to a CDN or
  R2 public domain that serves it. R2 needs `public_url`. A CDN must not serve `private/`.
- For uploads from the browser, a CORS rule: `PUT`, header `content-type`, your origin.
- Add a lifecycle rule that aborts unfinished multipart uploads: a killed process leaves them,
  and `sweep` cannot see them.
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

Package `artery-media-s3` (implementation in `config.blood`, `s3.blood`, `sigv4.blood`; tests in `hostile_tests.blood`, `live_tests.blood`, `sigv4_tests.blood`).
