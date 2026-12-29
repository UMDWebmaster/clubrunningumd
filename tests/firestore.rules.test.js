const fs = require("fs");
const path = require("path");
const { after, before, beforeEach, test } = require("node:test");
const { assertFails, assertSucceeds, initializeTestEnvironment } = require("@firebase/rules-unit-testing");
const {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where,
} = require("firebase/firestore");

let env;
const as = (uid, verified = true) => env.authenticatedContext(uid, { email_verified: verified }).firestore();
const guest = () => env.unauthenticatedContext().firestore();

const post = (authorId, status, extra = {}) => ({
  title: "Title", slug: "title", excerpt: "", content: "<p>Hi</p>", tags: [], status, authorId, authorDisplayName: authorId, ...extra,
});
const comment = (uid, extra = {}) => ({
  postId: "live", parentId: null, authorId: uid, authorName: uid, content: "Nice", createdAt: serverTimestamp(), ...extra,
});

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-clubrunning-rules",
    firestore: { rules: fs.readFileSync(path.join(__dirname, "../firestore.rules"), "utf8") },
  });
});
after(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const role of ["member", "contributor", "author", "editor", "admin"]) {
      await setDoc(doc(db, "users", role), { displayName: role, role, createdAt: new Date() });
    }
    await setDoc(doc(db, "users", "author2"), { displayName: "author2", role: "author", createdAt: new Date() });
    await setDoc(doc(db, "posts", "live"), post("author", "published"));
    await setDoc(doc(db, "posts", "draft"), post("author", "draft"));
    await setDoc(doc(db, "posts", "contribDraft"), post("contributor", "draft"));
    await setDoc(doc(db, "posts", "contribLive"), post("contributor", "published"));
    await setDoc(doc(db, "comments", "c1"), { postId: "live", parentId: null, authorId: "member", authorName: "member", content: "x", createdAt: new Date() });
    await setDoc(doc(db, "comments", "other"), { postId: "contribLive", parentId: null, authorId: null, authorName: "x", content: "x", createdAt: new Date() });
    await setDoc(doc(db, "legacyUsers", "member"), { passwordHash: "secret" });
    await setDoc(doc(db, "profiles", "author"), { uid: "author", slug: "author" });
  });
});

test("password hashes and login counters are unreachable, even for admins", async () => {
  for (const db of [guest(), as("member"), as("admin")]) {
    await assertFails(getDoc(doc(db, "legacyUsers", "member")));
    await assertFails(getDocs(collection(db, "legacyUsers")));
    await assertFails(setDoc(doc(db, "legacyUsers", "x"), { a: 1 }));
    await assertFails(getDoc(doc(db, "loginAttempts", "x")));
  }
});

test("only published posts are public", async () => {
  await assertSucceeds(getDoc(doc(guest(), "posts", "live")));
  await assertFails(getDoc(doc(guest(), "posts", "draft")));
  await assertFails(getDoc(doc(as("author2"), "posts", "draft")));
  await assertSucceeds(getDoc(doc(as("author"), "posts", "draft")));
  await assertSucceeds(getDoc(doc(as("editor"), "posts", "draft")));
  await assertSucceeds(getDocs(query(collection(guest(), "posts"), where("status", "==", "published"))));
  await assertFails(getDocs(collection(guest(), "posts")));
});

test("who can write posts", async () => {
  await assertFails(addDoc(collection(guest(), "posts"), post("guest", "draft")));
  await assertFails(addDoc(collection(as("member"), "posts"), post("member", "draft")));
  await assertSucceeds(addDoc(collection(as("contributor"), "posts"), post("contributor", "draft")));
  await assertFails(addDoc(collection(as("contributor"), "posts"), post("contributor", "published")));
  await assertSucceeds(addDoc(collection(as("author"), "posts"), post("author", "published")));
  await assertFails(addDoc(collection(as("author"), "posts"), post("author2", "published")));
});

test("who can edit and delete posts", async () => {
  await assertFails(updateDoc(doc(as("author2"), "posts", "live"), { title: "x" }));
  await assertSucceeds(updateDoc(doc(as("author"), "posts", "live"), { title: "x" }));
  await assertSucceeds(updateDoc(doc(as("editor"), "posts", "live"), { title: "y" }));
  await assertFails(updateDoc(doc(as("editor"), "posts", "live"), { authorId: "editor" }));
  await assertFails(updateDoc(doc(as("contributor"), "posts", "contribDraft"), { status: "published" }));
  await assertSucceeds(updateDoc(doc(as("contributor"), "posts", "contribDraft"), { title: "z" }));
  await assertFails(updateDoc(doc(as("contributor"), "posts", "contribLive"), { title: "z" }));
  await assertFails(deleteDoc(doc(as("author2"), "posts", "live")));
  await assertSucceeds(deleteDoc(doc(as("author"), "posts", "live")));
});

test("commenting needs a verified account and an honest name", async () => {
  const add = (db, data) => addDoc(collection(db, "comments"), data);
  await assertSucceeds(add(as("member"), comment("member")));
  await assertSucceeds(add(as("member"), comment("member", { parentId: "c1" })));
  await assertFails(add(guest(), comment("member")));
  await assertFails(add(as("member", false), comment("member")));
  await assertFails(add(as("member"), comment("author")));
  await assertFails(add(as("member"), comment("member", { authorName: "admin" })));
  await assertFails(add(as("member"), comment("member", { postId: "draft" })));
  await assertFails(add(as("member"), comment("member", { parentId: "other" })));
  await assertFails(add(as("member"), comment("member", { content: "" })));
  await assertFails(add(as("member"), comment("member", { content: "x".repeat(5001) })));
  await assertFails(add(as("member"), comment("member", { createdAt: new Date(0) })));
});

test("who can delete comments", async () => {
  await assertFails(deleteDoc(doc(guest(), "comments", "c1")));
  await assertFails(deleteDoc(doc(as("author2"), "comments", "c1")));
  await assertSucceeds(deleteDoc(doc(as("author"), "comments", "c1")));
  await assertSucceeds(deleteDoc(doc(as("editor"), "comments", "other")));
  await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "comments", "c1"), { postId: "live", authorId: "member" }));
  await assertSucceeds(deleteDoc(doc(as("member"), "comments", "c1")));
});

test("nobody can give themselves a role", async () => {
  const account = (role) => ({ displayName: "New", role, createdAt: serverTimestamp() });
  await assertFails(setDoc(doc(as("new"), "users", "new"), account("admin")));
  await assertSucceeds(setDoc(doc(as("new"), "users", "new"), account("member")));
  await assertFails(setDoc(doc(as("new"), "users", "someone"), account("member")));
  await assertFails(updateDoc(doc(as("member"), "users", "member"), { role: "admin" }));
  await assertFails(updateDoc(doc(as("editor"), "users", "member"), { role: "author" }));
  await assertFails(deleteDoc(doc(as("member"), "users", "member")));
  await assertSucceeds(updateDoc(doc(as("member"), "users", "member"), { displayName: "Renamed" }));
  await assertSucceeds(updateDoc(doc(as("admin"), "users", "member"), { role: "author" }));
  await assertFails(updateDoc(doc(as("admin"), "users", "member"), { role: "owner" }));
});

test("account list is private", async () => {
  await assertFails(getDoc(doc(guest(), "users", "member")));
  await assertFails(getDoc(doc(as("author"), "users", "member")));
  await assertFails(getDocs(collection(as("editor"), "users")));
  await assertSucceeds(getDocs(collection(as("admin"), "users")));
});

test("profiles and site content", async () => {
  await assertSucceeds(getDoc(doc(guest(), "profiles", "author")));
  await assertSucceeds(updateDoc(doc(as("author"), "profiles", "author"), { bio: "x" }));
  await assertFails(updateDoc(doc(as("author2"), "profiles", "author"), { bio: "x" }));
  await assertFails(addDoc(collection(as("member"), "profiles"), { uid: "member" }));
  await assertSucceeds(getDoc(doc(guest(), "siteContent", "home")));
  await assertFails(setDoc(doc(as("editor"), "siteContent", "home"), { heroTitle: "x" }));
  await assertSucceeds(setDoc(doc(as("admin"), "siteContent", "home"), { heroTitle: "x" }));
});
