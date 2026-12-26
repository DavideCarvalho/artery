Draws the first visit of an [Inertia](../artery-inertia/README.md) page on the server (SSR), in React, Vue
or Svelte. The page is there before any script runs, and those that do not run scripts can read it:
search engines, and what shows a preview of a link.

An app made by `artery new --inertia` has this wired, and works without it too.

```blood
Dep { name: "artery.inertia.ssr", caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
```

## How it works

React, Vue and Svelte only run in JavaScript, so a small Node process draws. The app sends it the page
and its props, and puts the HTML it gets in the answer. The browser's React then takes that HTML as it is.
After that first visit everything is as before: each link gets JSON.

| | Without | With |
| --- | --- | --- |
| The first visit has | An empty page, the props and the scripts | The page drawn, the props and the scripts |
| When Node is down or slow | | As without |
| Controllers | | The same |

## Run it

`artery dev` needs nothing more: Vite draws. For production, `artery build` writes the process with all it
needs in `build/ssr`, with no `node_modules`:

```sh
node build/ssr/ssr.js
SSR_URL=http://127.0.0.1:13714 ./shop
```

`SSR_PORT` and `SSR_HOST` say where it listens. It answers this machine alone unless told otherwise, and
should stay out of the reach of others: whoever reaches it can stop it. With Docker,
`docker build --target drawing -t shop-pages .` makes an image of it, for `SSR_URL=http://shop-pages:13714`.

## In the app

```blood
artery.inertia.ssr.api(url)                                    // one more of the app's `Apis`
pages.answer_drawn(request, response, { page => artery.inertia.ssr.draw(page) })
```

Pages that gain nothing from it, such as those behind a sign in, can be left to the browser:

```blood
artery.inertia.Front.new("Shop", vite).browser_only(["Account/", "Notes/"])
```

## In a page

A component's body runs on the server too, where there is no `window`, `document` or `location`. Put what
needs them in `useEffect`, `onMounted` or `onMount`. When a page fails there, the process says which and
why, and the browser draws it.

The server and the browser must draw the same. A date is where they often differ, since the server does
not know the time zone of the reader: `useDate()` of `pages/i18n.ts` (`date` in Svelte) takes care of it.

## An app made before 0.25.0

It goes on as it is. To add this, take from a new app (`artery new other --inertia react`) `ssr.ts`,
`pages/render.tsx`, `pages/app.tsx`, `pages/i18n.ts`, `pages/words.ts` and `vite.config.ts`, and the lines
with `ssr` in `settings.blood`, `apis.blood`, `front.blood` and `package.blood`.

## Limits

- A drawing that takes more than half a second is given up. After three failures in a row the process is
  left alone for five seconds, so when it hangs a few visits wait half a second each.
- It is one Node process on one processor. Run more behind an address of your own if it is not enough.
- The HTML is whole before it is sent: there is no streaming.
- What is drawn is not kept: each first visit is drawn again.
- A page drawn for somebody who is signed in has their data, and goes through the Node process.

## Events

`artery:inertia:not_drawn`, with `why`: `answer`, `unreachable` or `resting`.

## Tests

`blood test packages/artery-inertia-ssr`, with a made-up process. The three frameworks were tried in
Chrome with the real one: running, stuck, killed and back.

## Module layout

Package `artery-inertia-ssr` (implementation in `ssr.blood`; tests in `ssr_tests.blood`).
