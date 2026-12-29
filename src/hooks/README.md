# `src/hooks/` — custom React hooks

[← Back to repo README](../../README.md)

## `useFirebaseAuth.js`
```js
const { user, account, loading, canDraft, canPublish, canEditAll, isAdmin, signIn, signOut } = useFirebaseAuth();
```
- `user` is the Firebase user or `null`. `account` is their `users/{uid}` document: `{ uid, displayName, role }`.
- `signIn(login, password)` takes an email, or a username from the old WordPress blog. It tries Firebase first, then `/api/login`, and throws on failure. Show errors with `authMessage(err)`.
- `register`, `resetPassword`, `rename`, `resendVerification` and `refreshVerification` cover the rest of the account pages.
- The `can…` flags only decide what to show. `firestore.rules` is what enforces them.
- Used by the blog pages and `pages/Login.js`. See [`docs/blog.md`](../../docs/blog.md).

## `useRoutePreview.js`
Turns a GPX file into an SVG path for `components/RouteCard.js`.

```js
const { status, path, start, end } = useRoutePreview("lake-loop.gpx");
// status: "idle" | "loading" | "ready" | "empty" | "error"
// path:   SVG "M x,y L x,y …" string in ROUTE_PREVIEW_VIEWBOX coordinates
// start/end: { x, y } for the start/finish markers
```

| Export | Purpose |
| --- | --- |
| `useRoutePreview(gpxFile, viewBox?)` | Fetches `/routes/{gpxFile}` (from `public/routes/`), parses it, and projects it into the view box. |
| `parseGPX(text)` | Reads `trkpt` / `rtept` lat/lon pairs with `DOMParser`. |
| `projectPoints(points, viewBox)` | Scales the lat/lon bounds into the view box with padding, preserving aspect ratio. |
| `ROUTE_PREVIEW_VIEWBOX` | `{ width: 560, height: 320, padding: 28 }` |
| `PLACEHOLDER_GPX_FILES` | Set of GPX names to skip (currently empty). |

Pass a stable `viewBox` (the default constant is fine). It's an effect dependency, so an inline object would refetch on every render.
