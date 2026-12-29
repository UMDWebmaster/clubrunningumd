/**
 * POST /api/login { login, password } -> { token }
 *
 * Signs in accounts carried over from the WordPress blog, by username or email.
 * The browser tries normal Firebase sign-in first and only falls back to this.
 *
 * On the first successful login the password is saved to Firebase Auth and the old
 * WordPress hash is deleted, so each hash is used once.
 */
const crypto = require("crypto");
const { FieldValue, Timestamp } = require("firebase-admin/firestore");
const { adminAuth, adminDb } = require("./_lib/firebaseAdmin");
const { verifyWordPressPassword } = require("./_lib/wordpressPassword");

const MAX_FAILURES = 10;
const WINDOW_MS = 15 * 60 * 1000;
const FIREBASE_MIN_PASSWORD = 6;
// Checked when no account matches, so response time doesn't reveal which emails exist.
const DUMMY_HASH = "$wp$2y$10$TQrxFTb6Udj5WkeKe0JEierx7vKJcnJS0jCUAfc7HTYhdMrIjaE.G";

const fail = (res, status, code) => res.status(status).json({ error: code });

/** Counts the attempt up front, so parallel guesses can't slip past the limit. */
async function takeAttempt(ref) {
  return adminDb().runTransaction(async (tx) => {
    const data = (await tx.get(ref)).data();
    const active = data && data.expiresAt.toMillis() > Date.now();
    if (active && data.count >= MAX_FAILURES) return false;
    tx.set(ref, {
      count: active ? data.count + 1 : 1,
      expiresAt: active ? data.expiresAt : Timestamp.fromMillis(Date.now() + WINDOW_MS),
    });
    return true;
  });
}

async function verifyFirebasePassword(email, password) {
  const emulator = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const base = `${emulator ? `http://${emulator}/` : "https://"}identitytoolkit.googleapis.com/v1`;
  const res = await fetch(`${base}/accounts:signInWithPassword?key=${process.env.REACT_APP_FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: false }),
  });
  return res.ok;
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return fail(res, 405, "method-not-allowed");
  }
  const { login, password } = req.body || {};
  if (typeof login !== "string" || typeof password !== "string" || !login.trim() || !password || login.length > 320 || password.length > 4096) {
    return fail(res, 400, "invalid-request");
  }

  try {
    const key = login.trim().toLowerCase();
    const attempts = adminDb().doc(`loginAttempts/${crypto.createHash("sha256").update(key).digest("hex")}`);
    if (!(await takeAttempt(attempts))) return fail(res, 429, "too-many-attempts");

    const found = await adminDb().collection("legacyUsers").where("logins", "array-contains", key).limit(1).get();
    if (found.empty) {
      await verifyWordPressPassword(password, DUMMY_HASH);
      return fail(res, 401, "invalid-credential");
    }

    const legacy = found.docs[0];
    const { uid, passwordHash } = legacy.data();
    const user = await adminAuth().getUser(uid);
    // Once a Firebase password exists (first login or a reset), the old one must stop working.
    const migrated = user.providerData.some((provider) => provider.providerId === "password");
    const ok = migrated
      ? await verifyFirebasePassword(user.email, password)
      : await verifyWordPressPassword(password, passwordHash);
    if (!ok || user.disabled) return fail(res, 401, "invalid-credential");

    if (!migrated && password.length >= FIREBASE_MIN_PASSWORD) {
      await adminAuth().updateUser(uid, { password });
    }
    if (passwordHash && (migrated || password.length >= FIREBASE_MIN_PASSWORD)) {
      await legacy.ref.update({ passwordHash: FieldValue.delete() });
    }
    await attempts.delete();
    return res.status(200).json({ token: await adminAuth().createCustomToken(uid) });
  } catch (err) {
    console.error("Login failed:", err);
    return fail(res, 500, "unavailable");
  }
};
