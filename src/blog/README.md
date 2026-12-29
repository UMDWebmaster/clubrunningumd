# `src/blog/` — blog data layer

TypeScript data access for the blog. This is the only TypeScript in the repo; it compiles alongside the JS via the root `tsconfig.json` (`allowJs`, non-strict). [← Back to repo README](../../README.md)

Setup, roles, the WordPress import and local development are covered in [`docs/blog.md`](../../docs/blog.md).

## Firestore collections

| Collection | Key fields | Who can read |
| --- | --- | --- |
| `posts` | `title`, `slug`, `excerpt`, `content` (HTML from Quill), `coverImage`, `tags[]`, `status` (`"draft"` \| `"published"`), `authorId`, `authorDisplayName`, `profileSlug` (also show on this runner's profile), `createdAt`, `updatedAt`, `publishedAt` | Everyone if published; otherwise the author and editors |
| `comments` | `postId`, `parentId` (when a reply), `authorId`, `authorName`, `content` (plain text), `createdAt` | Everyone |
| `profiles` | `uid`, `slug`, `displayName`, `bio`, `role` (club role, not permissions), `team`, `gradYear`, `photoUrl`, `socials{}`, `favoriteRaces[]` | Everyone |
| `users` | `displayName`, `role` (permissions), `createdAt`. The id is the Firebase Auth uid. | Yourself and admins |
| `legacyUsers`, `loginAttempts` | Old WordPress password hashes; failed login counts | Only `api/login.js` |

Documents imported from WordPress have ids starting `wp-`.

## Files

- `types.ts`: types, Firestore converters and `createSlug`.
- `api.ts`: every blog read and write. Pages and components don't call Firestore directly.
- `images.ts`: shrinks images in the browser and uploads them to Storage.

Access is enforced by [`firestore.rules`](../../firestore.rules) and [`storage.rules`](../../storage.rules). Queries must match the rules: for example, a public query for posts has to filter on `status == "published"`. A query that needs a new composite index goes in [`firestore.indexes.json`](../../firestore.indexes.json).

## Related
- Pages: `BlogFeed.js`, `Article.js`, `BlogStudio.js`, `Login.js`, `ProfilePage.js`. See [`pages/README.md`](../pages/README.md#blog-firestore-see-srcblog).
- Components: `components/blog/`.
- Sign-in and roles: `hooks/useFirebaseAuth.js`.
