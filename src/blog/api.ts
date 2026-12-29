import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  type WithFieldValue,
} from "firebase/firestore";
import { auth, db } from "../firebaseConfig";
import {
  Account,
  BlogComment,
  BlogPost,
  BlogPostDraft,
  Profile,
  Role,
  blogPostConverter,
  createSlug,
  profileConverter,
} from "./types";
import { uploadEmbeddedImages } from "./images";

const postsRef = () => collection(db, "posts").withConverter(blogPostConverter);
const profilesRef = () =>
  collection(db, "profiles").withConverter(profileConverter);
const commentsRef = () => collection(db, "comments");

const isPublished = where("status", "==", "published");
const newestFirst = orderBy("publishedAt", "desc");

// ---------------------------------------------------------------- reading posts

export interface PostPage {
  posts: BlogPost[];
  /** Pass back as `after` for the next page. Null when there are no more. */
  cursor: QueryDocumentSnapshot<BlogPost> | null;
}

async function fetchPage(
  constraints: QueryConstraint[],
  max: number,
  after?: PostPage["cursor"]
): Promise<PostPage> {
  // Ask for one extra to know whether another page exists.
  const snap = await getDocs(
    query(postsRef(), ...constraints, ...(after ? [startAfter(after)] : []), limit(max + 1))
  );
  const docs = snap.docs.slice(0, max);
  return {
    posts: docs.map((docSnap) => docSnap.data()),
    cursor: snap.docs.length > max ? docs[docs.length - 1] : null,
  };
}

export function fetchPublishedPosts({
  tag,
  year,
  after,
  max = 12,
}: {
  tag?: string;
  year?: number;
  after?: PostPage["cursor"];
  max?: number;
} = {}): Promise<PostPage> {
  const filters: QueryConstraint[] = [isPublished];
  if (tag) filters.push(where("tags", "array-contains", tag));
  if (year) {
    filters.push(where("publishedAt", ">=", new Date(year, 0, 1)));
    filters.push(where("publishedAt", "<", new Date(year + 1, 0, 1)));
  }
  return fetchPage([...filters, newestFirst], max, after);
}

let searchIndex: Promise<{ post: BlogPost; text: string }[]> | null = null;

/**
 * Firestore has no text search, so the first search downloads every published
 * post (under 1 MB) and later searches in the same visit reuse them.
 */
export async function searchPosts(terms: string): Promise<BlogPost[]> {
  if (!searchIndex) {
    searchIndex = getDocs(query(postsRef(), isPublished, newestFirst)).then((snap) =>
      snap.docs.map((docSnap) => {
        const post = docSnap.data();
        const body = new DOMParser().parseFromString(post.content, "text/html").body.textContent;
        return {
          post,
          text: [post.title, post.authorDisplayName, post.tags.join(" "), body].join(" ").toLowerCase(),
        };
      })
    );
    searchIndex.catch(() => {
      searchIndex = null;
    });
  }
  const words = terms.toLowerCase().split(/\s+/).filter(Boolean);
  return (await searchIndex)
    .filter(({ text }) => words.every((word) => text.includes(word)))
    .map(({ post }) => post);
}

/** Finds a published post by slug, or any post you may read (e.g. your draft) by id. */
export async function fetchPost(slugOrId: string): Promise<BlogPost | null> {
  const bySlug = await getDocs(
    query(postsRef(), where("slug", "==", slugOrId), isPublished, limit(1))
  );
  if (!bySlug.empty) return bySlug.docs[0].data();

  await auth.authStateReady();
  try {
    const snap = await getDoc(doc(db, "posts", slugOrId).withConverter(blogPostConverter));
    return snap.exists() ? snap.data() : null;
  } catch (err) {
    // Missing posts and other people's drafts are both reported as "permission denied".
    if ((err as { code?: string }).code === "permission-denied") return null;
    throw err;
  }
}

/** Posts written by a profile's owner, plus posts about them (`profileSlug`). */
export async function fetchPostsForProfile(profile: Profile): Promise<BlogPost[]> {
  const queries = [query(postsRef(), where("profileSlug", "==", profile.slug), isPublished, newestFirst)];
  if (profile.uid) {
    queries.push(query(postsRef(), where("authorId", "==", profile.uid), isPublished, newestFirst));
  }
  const snaps = await Promise.all(queries.map((q) => getDocs(q)));
  const posts = new Map(
    snaps.flatMap((snap) => snap.docs.map((docSnap) => [docSnap.id, docSnap.data()] as const))
  );
  return Array.from(posts.values()).sort(
    (a, b) => (b.publishedAt?.toMillis() ?? 0) - (a.publishedAt?.toMillis() ?? 0)
  );
}

/** For the studio: everyone's posts for editors, otherwise just your own. */
export function fetchEditablePosts(
  canEditAll: boolean,
  after?: PostPage["cursor"]
): Promise<PostPage> {
  const mine = canEditAll ? [] : [where("authorId", "==", auth.currentUser?.uid ?? "")];
  return fetchPage([...mine, orderBy("updatedAt", "desc")], 25, after);
}

// ---------------------------------------------------------------- writing posts

const MAX_CONTENT_BYTES = 900_000; // Firestore documents are limited to 1 MiB.

function textOf(html: string): string {
  const { body } = new DOMParser().parseFromString(html, "text/html");
  return Array.from(body.children, (el) => el.textContent ?? "").join(" ").replace(/\s+/g, " ").trim();
}

function firstImage(html: string): string | undefined {
  const { body } = new DOMParser().parseFromString(html, "text/html");
  return body.querySelector("img")?.getAttribute("src") ?? undefined;
}

async function uniqueSlug(wanted: string, postId?: string): Promise<string> {
  const base = wanted || "post";
  for (let n = 1; ; n += 1) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const snap = await getDocs(query(postsRef(), where("slug", "==", slug), isPublished, limit(2)));
    if (snap.docs.every((docSnap) => docSnap.id === postId)) return slug;
  }
}

/** Creates or updates a post and returns it. Editing never changes who wrote it. */
export async function savePost(draft: BlogPostDraft, account: Account): Promise<BlogPost> {
  const user = auth.currentUser;
  if (!user) throw new Error("You must be signed in to save a post.");
  if (!draft.title?.trim()) throw new Error("Give your post a title.");

  const content = await uploadEmbeddedImages(draft.content ?? "", user.uid);
  if (new Blob([content]).size > MAX_CONTENT_BYTES) {
    throw new Error("This post is too long to save. Try splitting it into two parts.");
  }
  const words = textOf(content).split(" ");
  const publishing = draft.status === "published";

  const data: WithFieldValue<BlogPost> = {
    id: draft.id ?? "",
    title: draft.title.trim(),
    slug: await uniqueSlug(draft.slug || createSlug(draft.title), draft.id),
    excerpt: draft.excerpt?.trim() || words.slice(0, 45).join(" ") + (words.length > 45 ? "…" : ""),
    content,
    coverImage: draft.coverImage || firstImage(content),
    tags: draft.tags ?? [],
    status: draft.status ?? "draft",
    authorId: draft.id ? draft.authorId ?? user.uid : user.uid,
    authorDisplayName: draft.id
      ? draft.authorDisplayName || account.displayName
      : account.displayName,
    profileSlug: draft.profileSlug,
    createdAt: draft.createdAt ?? serverTimestamp(),
    updatedAt: serverTimestamp(),
    publishedAt: draft.publishedAt ?? (publishing ? serverTimestamp() : null),
  };

  const ref = draft.id
    ? doc(db, "posts", draft.id).withConverter(blogPostConverter)
    : doc(postsRef());
  await setDoc(ref, data);
  searchIndex = null;
  return (await getDoc(ref)).data() as BlogPost;
}

export async function deletePost(id: string): Promise<void> {
  await deleteDoc(doc(db, "posts", id));
  searchIndex = null;
}

// ---------------------------------------------------------------- comments

export async function fetchComments(postId: string): Promise<BlogComment[]> {
  const snap = await getDocs(
    query(commentsRef(), where("postId", "==", postId), orderBy("createdAt", "asc"))
  );
  return snap.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() } as BlogComment));
}

export async function countComments(postId: string): Promise<number> {
  const snap = await getCountFromServer(query(commentsRef(), where("postId", "==", postId)));
  return snap.data().count;
}

export async function addComment(
  postId: string,
  parentId: string | null,
  content: string,
  account: Account
): Promise<void> {
  await addDoc(commentsRef(), {
    postId,
    parentId,
    authorId: account.uid,
    authorName: account.displayName,
    content: content.trim(),
    createdAt: serverTimestamp(),
  });
}

export async function deleteComment(id: string): Promise<void> {
  await deleteDoc(doc(db, "comments", id));
}

// ---------------------------------------------------------------- profiles & accounts

async function fetchProfileWhere(field: "slug" | "uid", value: string): Promise<Profile | null> {
  const snap = await getDocs(query(profilesRef(), where(field, "==", value), limit(1)));
  return snap.empty ? null : snap.docs[0].data();
}

export const fetchProfileBySlug = (slug: string) => fetchProfileWhere("slug", slug);
export const fetchProfileByUid = (uid: string) => fetchProfileWhere("uid", uid);

/** Creates or updates the signed-in user's profile. */
export async function saveProfile(profile: Profile): Promise<void> {
  const [mine, sameSlug] = await Promise.all([
    fetchProfileByUid(profile.uid),
    fetchProfileBySlug(profile.slug),
  ]);
  if (sameSlug && sameSlug.uid !== profile.uid) {
    throw new Error("Someone already uses that profile address. Pick another one.");
  }
  const payload = {
    ...profile,
    createdAt: mine?.createdAt ?? serverTimestamp(),
    updatedAt: serverTimestamp(),
  } as Profile;
  const ref = mine
    ? doc(db, "profiles", mine.id).withConverter(profileConverter)
    : doc(profilesRef());
  await setDoc(ref, payload);
}

export async function fetchAccounts(): Promise<Account[]> {
  const snap = await getDocs(query(collection(db, "users"), orderBy("displayName")));
  return snap.docs.map((docSnap) => ({ uid: docSnap.id, ...docSnap.data() } as Account));
}

export async function setAccountRole(uid: string, role: Role): Promise<void> {
  await updateDoc(doc(db, "users", uid), { role });
}
