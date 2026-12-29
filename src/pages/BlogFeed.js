import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import "../CSS/Blog.css";
import { fetchPublishedPosts, searchPosts } from "../blog/api";
import PostCard from "../components/blog/PostCard";
import { isFirebaseConfigured } from "../firebaseConfig";
import useFirebaseAuth from "../hooks/useFirebaseAuth";

const FIRST_YEAR = 2017;
const YEARS = Array.from(
  { length: new Date().getFullYear() - FIRST_YEAR + 1 },
  (_, index) => new Date().getFullYear() - index
);

export default function BlogFeed() {
  const auth = useFirebaseAuth();
  const [params, setParams] = useSearchParams();
  const search = params.get("q") || "";
  const tag = params.get("tag") || "";
  const year = Number(params.get("year")) || undefined;

  const [searchText, setSearchText] = useState(search);
  const [posts, setPosts] = useState(null);
  const [cursor, setCursor] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Blog | UMD Club Running";
    return () => {
      document.title = "UMD Club Running";
    };
  }, []);

  useEffect(() => {
    let current = true;
    setPosts(null);
    setCursor(null);
    setError("");
    setSearchText(search);
    if (!isFirebaseConfigured) {
      setError("The blog isn’t connected yet. Check back soon.");
      return undefined;
    }
    const request = search
      ? searchPosts(search).then((found) => ({ posts: found, cursor: null }))
      : fetchPublishedPosts({ tag, year });
    request
      .then((page) => {
        if (!current) return;
        setPosts(page.posts);
        setCursor(page.cursor);
      })
      .catch((err) => {
        console.error(err);
        if (current) setError("We couldn’t load the blog right now. Please try again later.");
      });
    return () => {
      current = false;
    };
  }, [search, tag, year]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const page = await fetchPublishedPosts({ tag, year, after: cursor });
      setPosts((shown) => [...shown, ...page.posts]);
      setCursor(page.cursor);
    } catch (err) {
      setError("We couldn’t load more posts. Please try again.");
    } finally {
      setLoadingMore(false);
    }
  };

  // Search, tag and year are used one at a time.
  const show = (next) => setParams(next);
  const filterLabel = search ? `Results for “${search}”` : tag ? `Tagged “${tag}”` : year ? `Posts from ${year}` : "";

  return (
    <div className="page-shell blog-page">
      <div className="content-container">
        <header className="page-header blog-header">
          <div>
            <h1 className="page-title">The Blog</h1>
            <p className="blog-tagline">Casual hobbyjogging banter at its finest</p>
          </div>
          <div className="blog-actions">
            {auth.canDraft && <Link className="btn-primary" to="/blog/studio">Write a post</Link>}
            {!auth.loading && (
              <Link className="btn-secondary" to="/login?next=/blog">{auth.user ? "Your account" : "Sign in"}</Link>
            )}
          </div>
        </header>

        <div className="blog-filters">
          <form
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              show(searchText.trim() ? { q: searchText.trim() } : {});
            }}
          >
            <input
              type="search"
              aria-label="Search posts"
              placeholder="Search posts"
              className="form-input"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
            />
            <button type="submit" className="btn-secondary">Search</button>
          </form>
          <select
            aria-label="Show posts from a year"
            className="form-input"
            value={year || ""}
            onChange={(event) => show(event.target.value ? { year: event.target.value } : {})}
          >
            <option value="">All years</option>
            {YEARS.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </div>

        {filterLabel && (
          <p className="blog-filter-label" role="status">
            {filterLabel}
            <button type="button" className="blog-link" onClick={() => show({})}>Show all posts</button>
          </p>
        )}
        {error && <p role="alert" className="blog-error">{error}</p>}
        {!posts && !error && <p>Loading posts…</p>}
        {posts?.length === 0 && <p>No posts here{filterLabel ? "." : " yet. Check back soon!"}</p>}
        {posts?.length > 0 && (
          <div className="blog-grid">
            {posts.map((post) => <PostCard key={post.id} post={post} />)}
          </div>
        )}
        {cursor && (
          <div className="blog-more">
            <button type="button" className="btn-secondary" onClick={loadMore} disabled={loadingMore}>
              {loadingMore ? "Loading…" : "Older posts"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
