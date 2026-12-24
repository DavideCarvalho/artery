# media

An avatar per user, on a folder or a bucket, records in SQLite or PostgreSQL. `photos.blood` is
the controller; `main.blood` chooses the disk. No sign-in: anyone who can reach it can use it.

```sh
blood build artery.examples.media.main -o media
MEDIA_SECRET=$(head -c 32 /dev/urandom | base64) ./media            # folder `storage/`, `media.db`, port 8080
curl -F photo=@me.png http://127.0.0.1:8080/users/1/avatar
./media sweep                                                        # after crashes
```

S3: `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` (path style, as MinIO; change
`bucket` in `main.blood` for AWS or R2). `/` then sends a picture straight from the browser.
PostgreSQL: `DATABASE_URL`.
