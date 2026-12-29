/**
 * Loads the WordPress export into Firebase. Needs a service account key:
 *
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json \
 *     node scripts/blog/import-to-firebase.js [--users /path/to/wp-users.json] [--dry-run]
 *
 *   --users FILE       also carry over accounts (see docs/blog.md for the file). It holds
 *                      emails and password hashes: never commit it, and delete it afterwards.
 *   --all-users        include accounts that never posted or commented (often spam sign-ups)
 *   --link-existing    if an email already has a Firebase account, use that account
 *   --overwrite        replace posts, comments and profiles that were already imported
 *   --dry-run          report what would happen without writing anything
 *
 * Safe to re-run: anything already imported is skipped unless --overwrite is given.
 */
const fs = require("fs");
const path = require("path");
const { applicationDefault, initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, Timestamp } = require("firebase-admin/firestore");

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const usersFile = args.includes("--users") ? args[args.indexOf("--users") + 1] : null;
const dryRun = flag("dry-run");

const ROLES = { administrator: "admin", editor: "editor", author: "author", contributor: "contributor" };

initializeApp(
  process.env.FIRESTORE_EMULATOR_HOST
    ? { projectId: process.env.GCLOUD_PROJECT }
    : { credential: applicationDefault() }
);
const auth = getAuth();
const db = getFirestore();
const data = JSON.parse(fs.readFileSync(path.join(__dirname, "data/wordpress-export.json"), "utf8"));

/** MySQL datetime (UTC) -> Firestore timestamp. */
const registeredAt = (row) => timestamp(`${(row.user_registered || "2017-01-01 00:00:00").replace(" ", "T")}Z`);
const timestamp = (iso) => Timestamp.fromDate(new Date(iso));

/** Accepts phpMyAdmin's JSON export or a plain array of rows. */
function readUsers(file) {
  const json = JSON.parse(fs.readFileSync(file, "utf8"));
  const table = json.find((entry) => entry.type === "table" && Array.isArray(entry.data));
  const rows = table ? table.data : json;
  for (const column of ["ID", "user_login", "user_email", "user_pass", "capabilities"]) {
    if (!rows.length || !(column in rows[0])) throw new Error(`${file} has no "${column}" column. See docs/blog.md.`);
  }
  return rows;
}

function roleOf(capabilities) {
  const match = Object.keys(ROLES).find((name) => String(capabilities || "").includes(`"${name}";b:1`));
  return match ? ROLES[match] : "member";
}

async function findUser(lookup) {
  try {
    return await lookup();
  } catch (err) {
    if (err.code === "auth/user-not-found") return null;
    throw err;
  }
}

/** Creates the Firebase accounts and returns WordPress id -> Firebase uid. */
async function importUsers(rows) {
  const uids = new Map();
  const active = new Set([...data.posts, ...data.comments].map((item) => item.authorWpId));
  const names = new Map(data.authors.map((author) => [author.wpId, author.displayName]));
  const counts = { created: 0, alreadyImported: 0, linked: 0, inactiveSkipped: 0 };

  for (const row of rows) {
    const wpId = Number(row.ID);
    const role = roleOf(row.capabilities);
    if (!flag("all-users") && !active.has(wpId) && role === "member") {
      counts.inactiveSkipped += 1;
      continue;
    }
    const email = row.user_email.trim().toLowerCase();
    const uid = `wp-${wpId}`;
    const displayName = (row.display_name || names.get(wpId) || row.user_login).trim().slice(0, 80);

    if (await findUser(() => auth.getUser(uid))) {
      uids.set(wpId, uid);
      counts.alreadyImported += 1;
      continue;
    }
    const existing = email ? await findUser(() => auth.getUserByEmail(email)) : null;
    if (existing) {
      if (!flag("link-existing")) {
        console.warn(`WordPress user ${wpId} (${row.user_login}) skipped: that email already has a Firebase account. If you trust that account, re-run with --link-existing.`);
        continue;
      }
      uids.set(wpId, existing.uid);
      counts.linked += 1;
      // Keep the role they already have on the new site, if any.
      const account = db.doc(`users/${existing.uid}`);
      if (!dryRun && !(await account.get()).exists) {
        await account.set({ displayName, role, createdAt: registeredAt(row) });
      }
      continue;
    }

    uids.set(wpId, uid);
    counts.created += 1;
    if (dryRun) continue;
    // Write the role and hash first. If this stops halfway, a re-run finishes the job.
    const batch = db.batch();
    batch.set(db.doc(`users/${uid}`), { displayName, role, createdAt: registeredAt(row) });
    batch.set(db.doc(`legacyUsers/${uid}`), {
      uid,
      logins: [...new Set([row.user_login.trim().toLowerCase(), email].filter(Boolean))],
      passwordHash: row.user_pass,
    });
    await batch.commit();
    // No password yet: /api/login sets it the first time they sign in.
    await auth.createUser({ uid, displayName, ...(email ? { email, emailVerified: true } : {}) });
  }
  console.log("accounts:", counts);
  return uids;
}

async function writeAll(collection, docs) {
  const refs = docs.map(([id]) => db.collection(collection).doc(id));
  const existing = new Set();
  if (!flag("overwrite") && refs.length) {
    (await db.getAll(...refs)).filter((snap) => snap.exists).forEach((snap) => existing.add(snap.id));
  }
  const pending = docs.filter(([id]) => !existing.has(id));
  // Posts can be large, so keep batches well below Firestore's 10 MB request limit.
  for (let i = 0; i < pending.length && !dryRun; i += 50) {
    const batch = db.batch();
    pending.slice(i, i + 50).forEach(([id, value]) => batch.set(db.collection(collection).doc(id), value));
    await batch.commit();
  }
  console.log(`${collection}: ${pending.length} ${dryRun ? "would be " : ""}written, ${existing.size} already there`);
}

async function main() {
  const imported = usersFile ? await importUsers(readUsers(usersFile)) : new Map();
  const uidOf = (wpId) => (wpId ? imported.get(wpId) || `wp-${wpId}` : null);
  const authors = new Map(data.authors.map((author) => [author.wpId, author]));

  await writeAll("profiles", data.authors.map((author) => [`wp-${author.wpId}`, {
    uid: uidOf(author.wpId),
    slug: author.slug,
    displayName: author.displayName,
    bio: author.bio || null,
    socials: {},
    favoriteRaces: [],
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
  }]));

  await writeAll("posts", data.posts.map((post) => [`wp-${post.wpId}`, {
    title: post.title,
    slug: post.slug,
    excerpt: post.excerpt,
    content: post.content,
    coverImage: post.coverImage,
    tags: post.tags,
    status: "published",
    authorId: uidOf(post.authorWpId),
    authorDisplayName: authors.get(post.authorWpId).displayName,
    profileSlug: null,
    createdAt: timestamp(post.publishedAt),
    updatedAt: timestamp(post.updatedAt),
    publishedAt: timestamp(post.publishedAt),
  }]));

  await writeAll("comments", data.comments.map((comment) => [`wp-${comment.wpId}`, {
    postId: `wp-${comment.postWpId}`,
    parentId: comment.parentWpId ? `wp-${comment.parentWpId}` : null,
    authorId: uidOf(comment.authorWpId),
    authorName: comment.authorName,
    content: comment.content,
    createdAt: timestamp(comment.createdAt),
  }]));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
