The `Disk` of [`artery.media`](../artery-media) as a folder of the server.

```blood
let folder = artery.media.folder.Config { root: "storage", secret: secret }   // 32 bytes, from the environment
folder.check()?                                                               // at start
provide { artery.media.folder.FolderDisk(folder) } { .. }
```

The folder does not serve itself. In your `Site`, before the router:

```blood
if artery.media.folder.answer(folder, request) is .Some(found) { return found }
```

`answer` needs `std.sys.Fs` and `std.sys.Clock`. It serves `url` (`/files` unless you say),
public files to anyone, private files only at their signed, expiring address, and 404 for all
else. It answers one `Range`, and sends `nosniff`, `Content-Disposition` and a `sandbox` policy.

In the dependency list: `Dep { name: "artery.media.folder", caps: [.Clock, .Fs] }`.

## Behind a proxy, the proxy sends the files

```blood
artery.media.folder.Config { root: "storage", secret: secret, sent_by: .Proxy { prefix: "/_files" } }
```

`answer` makes every check as before (key, signature, expiry, no links, the file is there), reads
nothing, and answers an empty body with `X-Accel-Redirect: /_files/<key>` and the same
`Content-Type`, `Content-Disposition`, `nosniff`, policy and `Cache-Control`. Ranges, `If-Range`,
`HEAD`, `Content-Length` and 304 are then the proxy's, with its own `ETag` and `Last-Modified`.

**Only behind a proxy set up for it.** Anywhere else the visitor gets an empty file, and may keep
a public one for a year. Settings for Caddy and nginx, and how the proxy reads private files
(`group_reads`): [DEPLOY.md](../artery-cli/DEPLOY.md#downloads-the-proxy-sends-the-files).

`prefix` is a name for the proxy alone: letters, digits, `_`, `-`, apart from `url`. `check`
refuses others.

## Uploads that resume

`artery.media.folder.FolderParts(folder)` beside `FolderDisk` takes a file in pieces
([how](../artery-media#uploads-that-resume)). Each upload grows in `<root>/.uploads/<id>`, is
flushed before its offset is told, and is renamed to its key when the last piece is in. `.uploads`
is never served and `list` does not see it.

One writer at a time holds a lock (`flock`) on the file; the system lets it go when a process
dies, so `kill -9` leaves nothing locked. What counts is the offset in the database: what a
crash left past it is cut off by the next piece.

**Several servers may share the folder and the database.** The folder must then be one that
keeps `flock` between them: one machine's disk, or a network disk that does. Not tried on a
network disk.

## Safety

- Keys come from the library and are still checked: no `..`, no dot files, no odd bytes.
- No folder on the way may be a symbolic link. A link where a file would be is not read, and a
  write replaces the link, not what it points to. Someone who can change the folders while the
  app runs is not defended against.
- A file is written beside its place, flushed and renamed, so nobody reads half of one.
- Private files are `0600` under `private/` (`0640` with `group_reads`), public ones `0644` under
  `public/`.
- `check` refuses a folder inside `public/` (`served` says which folders are served as they are).

## Limits

Machines do not share a folder unless you mount one.

**Without a proxy that sends the files, a download is read whole into memory**, by each request,
however large. Blood's `http` cannot send a file of known length in pieces: it sends an answer
whole, or in pieces with no `Content-Length` on a connection that then closes. A `Range` reads
only the range, and a `<video>` or `<audio>` gets 8 MiB at a time. `HEAD` reads nothing. With
the proxy there is none of this.

Uploads straight from the browser do not exist here. `sweep` walks the whole tree each time.

**Back the folder up together with the database.**

## Module layout

Package `artery-media-folder` (implementation in `folder.blood`, `parts.blood`, `serve.blood`; tests in `folder_tests.blood`).
