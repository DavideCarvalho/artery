# media

A gallery and an avatar per user, on a folder or a bucket, records in SQLite or PostgreSQL.
`photos.blood` is the controller; `main.blood` chooses the disk and runs the job that makes the
sizes of the pictures ([`artery.media.images`](../../packages/artery-media-images)). No sign-in:
anyone who can reach it can use it.

```sh
blood build artery.examples.media.main -o media
MEDIA_SECRET=$(head -c 32 /dev/urandom | base64) ./media            # folder `storage/`, `media.db`, port 8080
curl -F photo=@me.jpg http://127.0.0.1:8080/users/1/photos
./media sweep                                                        # after crashes
./media remake                                                       # after `conversions` changed
```

`sweep` and `remake` need the same environment as the server.

`/` is the gallery of user 1, and under it **Big files**: up to 2 GB sent in pieces of 8 MB with
`tus-js-client` (from a CDN), with a progress bar, pause and resume. The server side is one call
in `Site`, `/uploads` in `main.blood` ([how](../../packages/artery-media#uploads-that-resume)).
Choose the same file again after closing the page, or after the server stopped, and it goes on
where it was. `./media sweep` also removes uploads nobody finished in a day. S3: `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`
(path style, as MinIO; change `bucket` in `main.blood` for AWS or R2). PostgreSQL:
`DATABASE_URL`.

Sending a picture straight from the browser to the bucket is `POST /users/:id/avatar/uploads`;
the page does not use it.
