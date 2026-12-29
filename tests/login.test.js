process.env.REACT_APP_FIREBASE_API_KEY = "demo-key";
const { beforeEach, test } = require("node:test");
const assert = require("node:assert");
const { adminAuth, adminDb } = require("../api/_lib/firebaseAdmin");
const handler = require("../api/login");
const samples = require("./wordpress-hashes.json");

const sample = (kind, password) => samples.find((s) => s.kind === kind && (!password || s.password === password));
const project = process.env.GCLOUD_PROJECT;
const authUrl = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`;

async function call(login, password, method = "POST") {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
  await handler({ method, body: { login, password } }, res);
  return res;
}

async function identity(path, body) {
  const res = await fetch(`${authUrl}/identitytoolkit.googleapis.com/v1/accounts:${path}?key=demo-key`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, returnSecureToken: true }),
  });
  return res.json();
}

async function addUser(uid, username, hash) {
  const email = `${username}@example.com`;
  await adminAuth().createUser({ uid, email, emailVerified: true, displayName: username });
  await adminDb().doc(`legacyUsers/${uid}`).set({ uid, logins: [username, email], passwordHash: hash });
  return email;
}
const storedHash = async (uid) => (await adminDb().doc(`legacyUsers/${uid}`).get()).data().passwordHash;

beforeEach(async () => {
  await fetch(`${authUrl}/emulator/v1/projects/${project}/accounts`, { method: "DELETE" });
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: "DELETE" });
});

for (const kind of ["phpass", "wp-bcrypt"]) {
  test(`${kind}: first login moves the account to a Firebase password`, async () => {
    const { password, hash } = sample(kind);
    const email = await addUser("wp-1", "runner", hash);
    assert.ok((await identity("signInWithPassword", { email, password })).error, "no Firebase password before the first login");

    const res = await call("Runner", password);
    assert.equal(res.code, 200);
    const session = await identity("signInWithCustomToken", { token: res.body.token });
    const claims = JSON.parse(Buffer.from(session.idToken.split(".")[1], "base64url"));
    assert.equal(claims.user_id, "wp-1");
    assert.equal(claims.email_verified, true, "comment rules rely on this");

    assert.equal(await storedHash("wp-1"), undefined, "old hash is deleted");
    assert.equal((await identity("signInWithPassword", { email, password })).localId, "wp-1");
    assert.equal((await call("runner", password)).code, 200, "username still works afterwards");
    assert.equal((await call("runner", "wrong password")).code, 401);
  });
}

test("a password reset retires the WordPress password", async () => {
  const { password, hash } = sample("phpass");
  const email = await addUser("wp-1", "runner", hash);
  await adminAuth().updateUser("wp-1", { password: "brand new password" });
  assert.equal((await call(email, password)).code, 401);
  assert.equal((await call(email, "brand new password")).code, 200);
  assert.equal(await storedHash("wp-1"), undefined);
});

test("wrong password, unknown user, disabled user, bad request", async () => {
  const { password, hash } = sample("phpass");
  await addUser("wp-1", "runner", hash);
  const wrong = await call("runner", "nope");
  const unknown = await call("nobody", "nope");
  assert.deepEqual([wrong.code, wrong.body], [unknown.code, unknown.body]);
  assert.equal(wrong.code, 401);
  await adminAuth().updateUser("wp-1", { disabled: true });
  assert.equal((await call("runner", password)).code, 401);
  assert.equal((await call({ a: 1 }, "x")).code, 400);
  assert.equal((await call("", "")).code, 400);
  assert.equal((await call("runner", password, "GET")).code, 405);
});

test("passwords too short for Firebase keep working through WordPress's hash", async () => {
  const crypto = require("crypto");
  await addUser("wp-1", "runner", crypto.createHash("md5").update("abc").digest("hex"));
  assert.equal((await call("runner", "abc")).code, 200);
  assert.equal((await call("runner", "abc")).code, 200);
  assert.ok(await storedHash("wp-1"));
});

test("locks after 10 failures, even when they arrive together", async () => {
  const { password, hash } = sample("phpass");
  await addUser("wp-1", "runner", hash);
  const codes = (await Promise.all(Array.from({ length: 14 }, () => call("runner", "nope")))).map((res) => res.code);
  assert.ok(codes.filter((code) => code === 401).length <= 10, codes.join());
  while ((await call("runner", "nope")).code === 401);
  assert.equal((await call("runner", password)).code, 429);
});
