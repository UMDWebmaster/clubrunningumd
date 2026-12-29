import { useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { addComment, deleteComment, fetchComments } from "../../blog/api";
import { authMessage } from "../../hooks/useFirebaseAuth";
import { formatDate } from "./format";

const MAX_LENGTH = 5000;
const MAX_INDENT = 4;

function CommentForm({ label, submitLabel, onSubmit, onCancel }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSubmit(text);
      setText("");
    } catch (err) {
      setError("Your comment wasn’t posted. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="comment-form" onSubmit={submit}>
      <textarea
        aria-label={label}
        placeholder={label}
        className="form-input"
        rows={4}
        maxLength={MAX_LENGTH}
        required
        autoFocus={Boolean(onCancel)}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {error && <p role="alert" className="blog-error">{error}</p>}
      <div className="blog-actions">
        <button type="submit" className="btn-primary" disabled={busy || !text.trim()}>
          {busy ? "Posting…" : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn-secondary" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

function VerifyEmail({ auth }) {
  const [message, setMessage] = useState("");
  const run = (action, success) => async () => {
    try {
      const result = await action();
      setMessage(result === false ? "Not confirmed yet. Click the link in the email first." : success);
    } catch (err) {
      setMessage(authMessage(err));
    }
  };
  return (
    <div className="blog-panel">
      <p>Confirm your email to comment. We sent a link to {auth.user.email}.</p>
      <div className="blog-actions">
        <button type="button" className="btn-primary" onClick={run(auth.refreshVerification, "")}>
          I’ve confirmed it
        </button>
        <button type="button" className="btn-secondary" onClick={run(auth.resendVerification, "Sent. Check your spam folder too.")}>
          Resend email
        </button>
      </div>
      {message && <p role="status">{message}</p>}
    </div>
  );
}

export default function Comments({ post, auth }) {
  const { pathname } = useLocation();
  const [comments, setComments] = useState(null);
  const [replyTo, setReplyTo] = useState(null);
  const [error, setError] = useState("");
  const canComment = Boolean(auth.account) && auth.emailVerified;

  const load = useCallback(async () => {
    try {
      setComments(await fetchComments(post.id));
      setError("");
    } catch (err) {
      setError("Comments couldn’t be loaded.");
    }
  }, [post.id]);

  useEffect(() => {
    load();
  }, [load]);

  const add = (parentId) => async (text) => {
    await addComment(post.id, parentId, text, auth.account);
    setReplyTo(null);
    await load();
  };

  const remove = async (comment) => {
    if (!window.confirm(`Delete this comment by ${comment.authorName}?`)) return;
    try {
      await deleteComment(comment.id);
      await load();
    } catch (err) {
      setError("That comment couldn’t be deleted.");
    }
  };

  const canDelete = (comment) =>
    auth.user &&
    (auth.canEditAll ||
      comment.authorId === auth.user.uid ||
      (auth.canPublish && post.authorId === auth.user.uid));

  const ids = new Set(comments?.map((comment) => comment.id));
  // Replies to a deleted comment move up to the top level.
  const childrenOf = (parentId) =>
    comments.filter((comment) => (ids.has(comment.parentId) ? comment.parentId : null) === parentId);

  const renderThread = (parentId, depth) => {
    const thread = childrenOf(parentId);
    if (!thread.length) return null;
    return (
      <ol className={depth > 0 && depth <= MAX_INDENT ? "comment-list nested" : "comment-list"}>
        {thread.map((comment) => (
          <li key={comment.id}>
            <article className="comment" id={`comment-${comment.id}`}>
              <p className="blog-meta">
                <strong>{comment.authorName}</strong> · {formatDate(comment.createdAt)}
              </p>
              <p className="comment-text">{comment.content}</p>
              <div className="comment-actions">
                {canComment && (
                  <button type="button" onClick={() => setReplyTo(comment.id)}>Reply</button>
                )}
                {canDelete(comment) && (
                  <button type="button" onClick={() => remove(comment)}>Delete</button>
                )}
              </div>
              {replyTo === comment.id && (
                <CommentForm
                  label={`Reply to ${comment.authorName}`}
                  submitLabel="Post reply"
                  onSubmit={add(comment.id)}
                  onCancel={() => setReplyTo(null)}
                />
              )}
            </article>
            {renderThread(comment.id, depth + 1)}
          </li>
        ))}
      </ol>
    );
  };

  return (
    <section id="comments" className="blog-comments">
      <h2 className="section-heading">
        {comments?.length ? `${comments.length} ${comments.length === 1 ? "comment" : "comments"}` : "Comments"}
      </h2>
      {error && <p role="alert" className="blog-error">{error}</p>}
      {comments && renderThread(null, 0)}
      {comments?.length === 0 && <p>No comments yet.</p>}

      {!auth.loading && !auth.user && (
        <p>
          <Link to={`/login?next=${encodeURIComponent(pathname)}`} className="blog-link">Sign in</Link> to leave a comment.
        </p>
      )}
      {auth.user && !auth.emailVerified && <VerifyEmail auth={auth} />}
      {canComment && replyTo === null && (
        <CommentForm label="Leave a comment" submitLabel="Post comment" onSubmit={add(null)} />
      )}
    </section>
  );
}
