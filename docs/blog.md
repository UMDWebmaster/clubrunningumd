# The blog

The blog runs entirely on this site: Firestore holds posts and comments, Firebase Auth holds accounts, and two small Vercel functions in `api/` handle WordPress logins and the RSS feed. It replaces the WordPress blog at `evanmasiello.com/clubrunning`.

| Page | What it's for |
| --- | --- |
| `/blog` | Post list, with search, year and tag filters |
| `/article/:slug` | One post and its comments |
| `/profiles/:slug` | An author's bio and posts |
| `/login` | Sign in, register, reset password, change display name |
| `/blog/studio` | Write and edit posts, edit your profile, manage people |
| `/api/rss` | RSS feed |

## First-time setup

Do these in order. Until step 2 is done, `/blog` says "The blog isn't connected yet" and the rest of the site is unaffected.

### 1. Turn on Firebase services

In the [Firebase console](https://console.firebase.google.com), open the club's project:

- **Firestore Database:** create the database if there isn't one (production mode).
- **Authentication → Sign-in method:** enable **Email/Password**.
- **Storage:** click Get started. Firebase requires the pay-as-you-go (Blaze) plan for this. Without Storage everything works except uploading new images.

### 2. Add environment variables in Vercel

Project → Settings → Environment Variables. The first seven come from Firebase → Project settings → General → Your apps → SDK setup.

| Variable | Notes |
| --- | --- |
| `REACT_APP_FIREBASE_API_KEY` | Also used by `/api/login` |
| `REACT_APP_FIREBASE_AUTH_DOMAIN` | |
| `REACT_APP_FIREBASE_PROJECT_ID` | |
| `REACT_APP_FIREBASE_STORAGE_BUCKET` | |
| `REACT_APP_FIREBASE_MESSAGING_SENDER_ID` | |
| `REACT_APP_FIREBASE_APP_ID` | |
| `REACT_APP_FIREBASE_MEASUREMENT_ID` | Optional |
| `FIREBASE_SERVICE_ACCOUNT` | **Secret.** Firebase → Project settings → Service accounts → Generate new private key. Paste the whole JSON file. Never add a `REACT_APP_` prefix: that would publish it. |

Redeploy afterwards. `REACT_APP_*` values are only read when the site is built.

### 3. Publish the security rules and indexes

> **This replaces the project's current Firestore and Storage rules.** Copy the existing ones from the console first. If anything besides the blog and `siteContent` uses Firestore, add it to `firestore.rules`. Realtime Database (the photo archive) isn't touched.

```bash
npx firebase-tools@14 login
npx firebase-tools@14 deploy --only firestore,storage --project YOUR_PROJECT_ID
```

If asked to let Storage rules read Firestore, say yes: that's how uploads check someone's role. Skip `,storage` if you didn't turn Storage on. New indexes take a few minutes to build.

### 4. Import the old blog

`scripts/blog/data/wordpress-export.json` has all 79 posts, 108 comments and 37 author bios. Their images are in `public/blog-media/`. With the service account key from step 2 saved outside this repo:

```bash
npm ci
export GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json
node scripts/blog/import-to-firebase.js --users /path/to/wp-users.json --dry-run
node scripts/blog/import-to-firebase.js --users /path/to/wp-users.json
```

`wp-users.json` carries over accounts. The owner of the WordPress site exports it (next section). Leave out `--users` to import only content; you can add accounts later by running it again. Re-running never creates duplicates or overwrites edits.

### 5. Make someone an admin

WordPress administrators stay admins. To add another, have them register at `/login`, then:

```bash
node scripts/blog/set-role.js them@example.com admin
```

From then on, admins change roles in Blog Studio → People. Accounts that were made in the Firebase console also need a role before they can write.

## Carrying over WordPress accounts

People sign in with the same username or email and the same password. Firebase can't import WordPress's password format directly, so `/api/login` checks the old password the first time, saves it to Firebase, and deletes the WordPress hash. Anyone who forgot theirs can reset it by email.

In phpMyAdmin on the WordPress host, run this and export the result as **JSON**. Change the `wp_` prefix (it appears three times) if the site uses another.

```sql
SELECT u.ID, u.user_login, u.user_email, u.user_pass, u.display_name, u.user_registered,
       m.meta_value AS capabilities
FROM wp_users u
LEFT JOIN wp_usermeta m ON m.user_id = u.ID AND m.meta_key = 'wp_capabilities';
```

**This file contains everyone's email and password hash.** Send it privately, never commit it (`wp-users*.json` is git-ignored), and delete every copy after the import.

By default, accounts that never posted or commented are skipped, since most are spam sign-ups. Use `--all-users` to include them.

## Switching over

If anything was posted on WordPress after the export, refresh it first:

```bash
cd scripts/blog && npm install && node export-wordpress.js
```

Commit the result, deploy it and run the import again. Then redirect the old links by adding this at the **top** of `clubrunning/.htaccess` on the WordPress host:

```apache
RewriteEngine On
RewriteRule ^$ https://umdclubrunning.com/blog [R=302,L]
RewriteRule ^feed/?$ https://umdclubrunning.com/api/rss [R=302,L]
RewriteRule ^author/([^/]+)/?$ https://umdclubrunning.com/profiles/$1 [R=302,L]
RewriteRule ^(\d{4})(/.*)?$ https://umdclubrunning.com/blog?year=$1 [R=302,L]
RewriteRule ^(?!wp-)([^/.]+)/?$ https://umdclubrunning.com/article/$1 [R=302,L]
```

WordPress's admin pages keep working. Change `302` to `301` once you're happy with it.

## Roles

These match WordPress. They're enforced by `firestore.rules`, not just hidden in the interface.

| Role | Can |
| --- | --- |
| member | Comment, after confirming their email. New accounts start here. |
| contributor | Also write drafts for an editor to publish |
| author | Also publish and manage their own posts, and remove comments on them |
| editor | Also manage everyone's posts and comments |
| admin | Also change roles and site content |

## Developing

Test against local emulators so you never touch live data (needs Java 11+):

```bash
npm run emulators     # in one terminal; local data viewer at http://localhost:4000
REACT_APP_USE_FIREBASE_EMULATORS=true REACT_APP_FIREBASE_API_KEY=demo \
  REACT_APP_FIREBASE_PROJECT_ID=demo-clubrunning \
  REACT_APP_FIREBASE_STORAGE_BUCKET=demo-clubrunning.appspot.com npm start
```

To fill the emulators with the old blog:

```bash
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
  GCLOUD_PROJECT=demo-clubrunning node scripts/blog/import-to-firebase.js
```

- `npm run test:blog` tests the security rules, WordPress password checks and login. Run it after changing `firestore.rules` or `api/`.
- `npm start` doesn't serve `api/`, so WordPress logins only work on Vercel or with `npx vercel dev`.
- With the emulators, pages sometimes stay on "Loading". Close other tabs or reload. The emulators only support HTTP/1.1, where browsers allow 6 connections at a time; live Firestore uses HTTP/2 and isn't affected.

## Not carried over from WordPress

- Emails to authors about new comments
- Commenter avatars
- Link previews with each post's own title and picture (shared links show the site's general preview)
- Five images that are no longer online anywhere: four in "Van Interviews" and one in "Happy Valley Recap"
