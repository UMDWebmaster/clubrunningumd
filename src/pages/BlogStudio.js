import { useCallback, useEffect, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import "../CSS/Blog.css";
import { fetchEditablePosts, fetchPost } from "../blog/api";
import PeopleManager from "../components/blog/PeopleManager";
import PostEditor from "../components/blog/PostEditor";
import ProfileEditor from "../components/blog/ProfileEditor";
import { formatDate } from "../components/blog/format";
import useFirebaseAuth from "../hooks/useFirebaseAuth";

function PostList({ posts, cursor, onOpen, onMore }) {
  if (!posts) return <p>Loading posts…</p>;
  if (!posts.length) return <p>No posts yet.</p>;
  return (
    <>
      <ul className="blog-list">
        {posts.map((post) => (
          <li key={post.id}>
            <button type="button" className="blog-link" onClick={() => onOpen(post.id)}>{post.title}</button>
            <span className="blog-meta">
              {post.authorDisplayName} · {post.status === "published" ? formatDate(post.publishedAt) : "Draft"}
            </span>
          </li>
        ))}
      </ul>
      {cursor && (
        <div className="blog-more">
          <button type="button" className="btn-secondary" onClick={onMore}>More posts</button>
        </div>
      )}
    </>
  );
}

export default function BlogStudio() {
  const auth = useFirebaseAuth();
  const { canDraft, canEditAll } = auth;
  const [params, setParams] = useSearchParams();
  const postId = params.get("post");
  const tab = params.get("tab") || "posts";

  const [posts, setPosts] = useState(null);
  const [cursor, setCursor] = useState(null);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(
    async (after) => {
      try {
        const page = await fetchEditablePosts(canEditAll, after);
        setPosts((shown) => (after ? [...shown, ...page.posts] : page.posts));
        setCursor(page.cursor);
        setError("");
      } catch (err) {
        console.error(err);
        setError("Posts couldn’t be loaded.");
      }
    },
    [canEditAll]
  );

  useEffect(() => {
    if (canDraft) load();
  }, [canDraft, load]);

  useEffect(() => {
    let current = true;
    setEditing(null);
    if (!canDraft || !postId || postId === "new") return undefined;
    fetchPost(postId)
      .then((post) => {
        if (!current) return;
        if (post) setEditing(post);
        else setError("That post couldn’t be found.");
      })
      .catch(() => current && setError("That post couldn’t be loaded."));
    return () => {
      current = false;
    };
  }, [canDraft, postId]);

  if (auth.loading) {
    return <div className="page-shell blog-page"><div className="content-container"><p>Loading…</p></div></div>;
  }
  if (!auth.user) return <Navigate to="/login?next=/blog/studio" replace />;

  const tabs = [["posts", "Posts"], ["profile", "Your profile"], ...(auth.isAdmin ? [["people", "People"]] : [])];
  const editorOpen = postId && (postId === "new" || editing);

  return (
    <div className="page-shell blog-page">
      <div className="content-container">
        <header className="page-header blog-header">
          <h1 className="page-title">Blog Studio</h1>
          <div className="blog-actions">
            {canDraft && !postId && (
              <button type="button" className="btn-primary" onClick={() => setParams({ post: "new" })}>Write a post</button>
            )}
            <Link className="btn-secondary" to="/blog">View blog</Link>
            <button type="button" className="btn-secondary" onClick={auth.signOut}>Sign out</button>
          </div>
        </header>

        {!canDraft && <p>Your account can comment but not write posts yet. Ask a club officer to make you an author.</p>}
        {canDraft && !postId && (
          <nav className="blog-tabs" aria-label="Blog Studio">
            {tabs.map(([key, label]) => (
              <button key={key} type="button" aria-current={tab === key ? "page" : undefined} onClick={() => setParams(key === "posts" ? {} : { tab: key })}>
                {label}
              </button>
            ))}
          </nav>
        )}
        {error && <p role="alert" className="blog-error">{error}</p>}

        {canDraft && editorOpen && (
          <PostEditor key={postId} post={editing} auth={auth} onSaved={() => load()} onClose={() => setParams({})} />
        )}
        {canDraft && !postId && tab === "posts" && (
          <PostList posts={posts} cursor={cursor} onOpen={(id) => setParams({ post: id })} onMore={() => load(cursor)} />
        )}
        {canDraft && !postId && tab === "profile" && <ProfileEditor auth={auth} />}
        {auth.isAdmin && !postId && tab === "people" && <PeopleManager auth={auth} />}
      </div>
    </div>
  );
}
