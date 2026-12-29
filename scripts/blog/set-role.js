/**
 * Sets someone's blog role. Use it to make the first admin; after that, admins can
 * change roles in the Blog Studio.
 *
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json \
 *     node scripts/blog/set-role.js someone@example.com admin
 */
const { applicationDefault, initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, Timestamp } = require("firebase-admin/firestore");

const ROLES = ["member", "contributor", "author", "editor", "admin"];
const [email, role] = process.argv.slice(2);

async function main() {
  if (!email || !ROLES.includes(role)) {
    throw new Error(`Usage: node scripts/blog/set-role.js EMAIL ${ROLES.join("|")}`);
  }
  initializeApp(
    process.env.FIRESTORE_EMULATOR_HOST
      ? { projectId: process.env.GCLOUD_PROJECT }
      : { credential: applicationDefault() }
  );
  const user = await getAuth().getUserByEmail(email);
  const ref = getFirestore().doc(`users/${user.uid}`);
  const existing = await ref.get();
  await ref.set(
    existing.exists ? { role } : { role, displayName: user.displayName || email.split("@")[0], createdAt: Timestamp.now() },
    { merge: true }
  );
  console.log(`${email} is now ${role}.`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
