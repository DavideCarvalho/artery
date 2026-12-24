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

## Safety

- Keys come from the library and are still checked: no `..`, no dot files, no odd bytes.
- No folder on the way may be a symbolic link. A link where a file would be is not read, and a
  write replaces the link, not what it points to. Someone who can change the folders while the
  app runs is not defended against.
- A file is written beside its place, flushed and renamed, so nobody reads half of one.
- Private files are `0600` under `private/`, public ones `0644` under `public/`.
- `check` refuses a folder inside `public/` (`served` says which folders are served as they are).

## Limits

One server: machines do not share a folder unless you mount one. A file is read whole into
memory for each request. Uploads straight from the browser do not exist here. `sweep` walks the
whole tree each time.

**Back the folder up together with the database.**

## Module layout

Package `artery-media-folder` (implementation in `folder.blood`, `serve.blood`; tests in `folder_tests.blood`).
