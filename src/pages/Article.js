import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import DOMPurify from "dompurify";
import "../CSS/Blog.css";
import { fetchPost, fetchProfileByUid } from "../blog/api";
import Comments from "../components/blog/Comments";
import { formatDate } from "../components/blog/format";
import { isFirebaseConfigured } from "../firebaseConfig";
import useFirebaseAuth from "../hooks/useFirebaseAuth";

export default function Article() {
  const { slug } = useParams();
  const auth = useFirebaseAuth();
  const [article, setArticle] = useState(null);
  const [author, setAuthor] = useState(null);
  const [status, setStatus] = useState("Loading post…");

  useEffect(() => {
    let current = true;
    setArticle(null);
    setAuthor(null);
    setStatus("Loading post…");
    if (!isFirebaseConfigured) {
      setStatus("The blog isn’t connected yet. Check back soon.");
      return undefined;
    }
    fetchPost(slug)
      .then((post) => {
        if (!current) return;
        setArticle(post);
        setStatus(post ? "" : "We couldn’t find that post.");
        if (post?.authorId) {
          fetchProfileByUid(post.authorId)
            .then((profile) => current && setAuthor(profile))
            .catch(() => {}); // Without a profile the name just isn't a link.
        }
      })
      .catch((err) => {
        console.error(err);
        if (current) setStatus("We couldn’t load that post right now. Please try again later.");
      });
    return () => {
      current = false;
    };
  }, [slug]);

  useEffect(() => {
    if (!article) return undefined;
    document.title = `${article.title} | UMD Club Running`;
    return () => {
      document.title = "UMD Club Running";
    };
  }, [article]);

  const content = useMemo(
    () => ({ __html: DOMPurify.sanitize(article?.content || "", { ADD_ATTR: ["target"] }) }),
    [article]
  );

  if (!article) {
    return (
      <div className="page-shell blog-page">
        <div className="content-container blog-article">
          <p role="status">{status}</p>
          <p><Link to="/blog" className="blog-link">All posts</Link></p>
        </div>
      </div>
    );
  }

  const isDraft = article.status !== "published";
  const isMine = auth.user && article.authorId === auth.user.uid;
  const canEdit = auth.canEditAll || (isMine && (auth.canPublish || (auth.canDraft && isDraft)));
  const showCover = article.coverImage && !article.content.includes("<img");

  return (
    <div className="page-shell blog-page">
      <div className="content-container blog-article">
        <p><Link to="/blog" className="blog-link">← All posts</Link></p>
        <header className="page-header">
          <h1 className="page-title blog-article-title">{article.title}</h1>
          <p className="blog-meta">
            {author ? (
              <Link to={`/profiles/${author.slug}`} className="blog-link">{article.authorDisplayName}</Link>
            ) : (
              article.authorDisplayName
            )}
            {" · "}
            {isDraft ? "Draft, not published" : formatDate(article.publishedAt, { month: "long", day: "numeric", year: "numeric" })}
            {canEdit && (
              <>
                {" · "}
                <Link to={`/blog/studio?post=${article.id}`} className="blog-link">Edit</Link>
              </>
            )}
          </p>
        </header>

        {showCover && <img src={article.coverImage} alt="" className="blog-article-cover" />}
        <div className="article-contents" dangerouslySetInnerHTML={content} />

        {article.tags.length > 0 && (
          <ul className="blog-tags" aria-label="Tags">
            {article.tags.map((tag) => (
              <li key={tag}><Link to={`/blog?tag=${encodeURIComponent(tag)}`}>{tag}</Link></li>
            ))}
          </ul>
        )}

        {!isDraft && <Comments post={article} auth={auth} />}
      </div>
    </div>
  );
}
