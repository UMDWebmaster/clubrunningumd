import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import ReactQuill from "react-quill";
import "react-quill/dist/quill.snow.css";
import { deletePost, savePost } from "../../blog/api";
import { uploadImage } from "../../blog/images";
import { createSlug } from "../../blog/types";

const TOOLBAR = [
  [{ header: [2, 3, false] }],
  ["bold", "italic", "underline", "strike"],
  [{ list: "ordered" }, { list: "bullet" }, "blockquote"],
  [{ align: [] }],
  ["link", "image"],
  ["clean"],
];

const toForm = (post) => ({
  title: post?.title || "",
  slug: post?.slug || "",
  excerpt: post?.excerpt || "",
  coverImage: post?.coverImage || "",
  tags: post?.tags?.join(", ") || "",
  profileSlug: post?.profileSlug || "",
  content: post?.content || "",
});

export default function PostEditor({ post: initialPost, auth, onSaved, onClose }) {
  const [post, setPost] = useState(initialPost);
  const [form, setForm] = useState(() => toForm(initialPost));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const quillRef = useRef(null);
  const uid = auth.user.uid;
  const published = post?.status === "published";

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // Quill rebuilds itself if this object changes, so keep it stable.
  const modules = useMemo(() => {
    const pickImage = () => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.onchange = async () => {
        const editor = quillRef.current.getEditor();
        const index = editor.getSelection(true).index;
        setBusy("Uploading image…");
        setMessage("");
        try {
          editor.insertEmbed(index, "image", await uploadImage(input.files[0], uid), "user");
          editor.setSelection(index + 1, 0);
        } catch (err) {
          setMessage(err.message);
        } finally {
          setBusy("");
        }
      };
      input.click();
    };
    return { toolbar: { container: TOOLBAR, handlers: { image: pickImage } } };
  }, [uid]);

  const change = (key) => (event) => {
    setForm((prev) => ({ ...prev, [key]: event.target.value }));
    setDirty(true);
  };

  const save = async (status) => {
    setBusy("Saving…");
    setMessage("");
    try {
      const saved = await savePost(
        {
          ...post,
          ...form,
          slug: form.slug === post?.slug ? form.slug : createSlug(form.slug),
          coverImage: form.coverImage.trim() || undefined,
          profileSlug: form.profileSlug.trim() || undefined,
          tags: form.tags.split(",").map((tag) => tag.trim()).filter(Boolean),
          status,
        },
        auth.account
      );
      setPost(saved);
      setForm(toForm(saved));
      setDirty(false);
      setMessage(status === "published" ? "Published." : "Draft saved.");
      onSaved();
    } catch (err) {
      console.error(err);
      setMessage(err.code ? "The post wasn’t saved. Please try again." : err.message);
    } finally {
      setBusy("");
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete “${post.title}”? This can’t be undone.`)) return;
    try {
      await deletePost(post.id);
      onSaved();
      onClose();
    } catch (err) {
      setMessage("The post wasn’t deleted. Please try again.");
    }
  };

  const close = () => {
    if (!dirty || window.confirm("Leave without saving your changes?")) onClose();
  };

  return (
    <div className="blog-form">
      <button type="button" className="blog-link" onClick={close}>← All posts</button>
      <div>
        <label className="form-label" htmlFor="title">Title</label>
        <input id="title" className="form-input" maxLength={300} value={form.title} onChange={change("title")} />
      </div>
      <div className="blog-editor">
        <ReactQuill
          ref={quillRef}
          theme="snow"
          modules={modules}
          value={form.content}
          placeholder="Write your post…"
          onChange={(content, _delta, source) => {
            setForm((prev) => ({ ...prev, content }));
            if (source === "user") setDirty(true);
          }}
        />
      </div>

      <details className="blog-panel">
        <summary>Tags, summary and other options</summary>
        <div className="blog-form">
          <div>
            <label className="form-label" htmlFor="tags">Tags, separated by commas</label>
            <input id="tags" className="form-input" value={form.tags} onChange={change("tags")} />
          </div>
          <div>
            <label className="form-label" htmlFor="excerpt">Summary for the blog page</label>
            <textarea id="excerpt" rows={3} className="form-input" placeholder="Leave blank to use the first few sentences" value={form.excerpt} onChange={change("excerpt")} />
          </div>
          <div>
            <label className="form-label" htmlFor="slug">Web address</label>
            <input id="slug" className="form-input" placeholder={createSlug(form.title) || "made from the title"} value={form.slug} onChange={change("slug")} />
          </div>
          <div>
            <label className="form-label" htmlFor="coverImage">Cover image link</label>
            <input id="coverImage" className="form-input" placeholder="Leave blank to use the first picture" value={form.coverImage} onChange={change("coverImage")} />
          </div>
          <div>
            <label className="form-label" htmlFor="profileSlug">Also show on this runner’s profile</label>
            <input id="profileSlug" className="form-input" placeholder="The last part of their profile’s web address" value={form.profileSlug} onChange={change("profileSlug")} />
          </div>
        </div>
      </details>

      {(busy || message) && <p role="status">{busy || message}</p>}
      <div className="blog-actions">
        {auth.canPublish && (
          <button type="button" className="btn-primary" disabled={Boolean(busy)} onClick={() => save("published")}>
            {published ? "Save changes" : "Publish"}
          </button>
        )}
        <button type="button" className="btn-secondary" disabled={Boolean(busy)} onClick={() => save("draft")}>
          {published ? "Unpublish" : "Save draft"}
        </button>
        {post?.id && (
          <>
            <Link className="btn-secondary" to={`/article/${published ? post.slug : post.id}`} target="_blank">
              {published ? "View post" : "Preview"}
            </Link>
            <button type="button" className="btn-secondary" disabled={Boolean(busy)} onClick={remove}>Delete</button>
          </>
        )}
      </div>
      {!auth.canPublish && <p>Save your draft, then ask an editor to publish it.</p>}
    </div>
  );
}
