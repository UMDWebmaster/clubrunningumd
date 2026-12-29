import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { countComments } from "../../blog/api";
import { formatDate } from "./format";

export default function PostCard({ post }) {
  const [comments, setComments] = useState(null);

  useEffect(() => {
    let current = true;
    countComments(post.id)
      .then((count) => current && setComments(count))
      .catch(() => {}); // The count is a nicety; the card works without it.
    return () => {
      current = false;
    };
  }, [post.id]);

  return (
    <article className="blog-card">
      {post.coverImage && (
        <Link to={`/article/${post.slug}`} tabIndex={-1} aria-hidden="true" className="blog-card-cover">
          <img src={post.coverImage} alt="" loading="lazy" />
        </Link>
      )}
      <div className="blog-card-body">
        <p className="blog-meta">
          {post.authorDisplayName} · {formatDate(post.publishedAt)}
        </p>
        <h2 className="blog-card-title">
          <Link to={`/article/${post.slug}`}>{post.title}</Link>
        </h2>
        <p className="blog-card-excerpt">{post.excerpt}</p>
        {comments > 0 && (
          <Link to={`/article/${post.slug}#comments`} className="blog-meta blog-card-comments">
            {comments} {comments === 1 ? "comment" : "comments"}
          </Link>
        )}
      </div>
    </article>
  );
}
