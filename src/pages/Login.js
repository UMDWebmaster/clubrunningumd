import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import "../CSS/Blog.css";
import useFirebaseAuth, { authMessage } from "../hooks/useFirebaseAuth";

/** Only allow redirects within this site. */
function safeNext(next) {
  return next && /^\/(?![/\\])/.test(next) ? next : "/blog";
}

function Field({ label, id, ...props }) {
  return (
    <div>
      <label className="form-label" htmlFor={id}>{label}</label>
      <input id={id} className="form-input" required {...props} />
    </div>
  );
}

function AccountPanel({ auth }) {
  const [name, setName] = useState(auth.account?.displayName || "");
  const [message, setMessage] = useState("");
  const run = (action, success) => async (event) => {
    event.preventDefault();
    try {
      await action();
      setMessage(success);
    } catch (err) {
      setMessage(authMessage(err));
    }
  };
  return (
    <>
      <h1 className="page-title">Your account</h1>
      <p>Signed in as {auth.user.email || auth.account?.displayName}.</p>
      <form className="blog-form" onSubmit={run(() => auth.rename(name), "Name saved.")}>
        <Field label="Name on comments and new posts" id="displayName" maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
        <div className="blog-actions">
          <button type="submit" className="btn-primary" disabled={!name.trim()}>Save name</button>
          {auth.user.email && (
            <button
              type="button"
              className="btn-secondary"
              onClick={run(() => auth.resetPassword(auth.user.email), "We’ve emailed you a link to change your password.")}
            >
              Change password
            </button>
          )}
        </div>
      </form>
      {message && <p role="status">{message}</p>}
      <div className="blog-actions">
        <Link className="btn-secondary" to="/blog">Go to the blog</Link>
        {auth.canDraft && <Link className="btn-secondary" to="/blog/studio">Blog Studio</Link>}
        <button type="button" className="btn-secondary" onClick={auth.signOut}>Sign out</button>
      </div>
      {!auth.canDraft && <p>Want to write for the blog? Ask a club officer to make you an author.</p>}
    </>
  );
}

const TITLES = { signIn: "Sign in", register: "Create an account", reset: "Reset your password" };

export default function Login() {
  const auth = useFirebaseAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [mode, setMode] = useState("signIn");
  const [form, setForm] = useState({ name: "", login: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const field = (key) => ({
    value: form[key],
    onChange: (event) => setForm((prev) => ({ ...prev, [key]: event.target.value })),
  });
  const switchTo = (next) => () => {
    setMode(next);
    setMessage("");
  };

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      if (mode === "reset") {
        await auth.resetPassword(form.login);
        setMessage("If that email has an account, a reset link is on its way.");
      } else {
        if (mode === "register") await auth.register(form.name, form.login, form.password);
        else await auth.signIn(form.login, form.password);
        navigate(safeNext(params.get("next")), { replace: true });
      }
    } catch (err) {
      setMessage(authMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-shell blog-page">
      <div className="content-container blog-narrow">
        {auth.loading ? (
          <p>Loading…</p>
        ) : auth.user && !busy ? (
          <AccountPanel key={auth.account?.uid} auth={auth} />
        ) : (
          <>
            <h1 className="page-title">{TITLES[mode]}</h1>
            {mode === "signIn" && (
              <p>Had an account on the old blog? Use the same username or email and password.</p>
            )}
            <form className="blog-form" onSubmit={submit}>
              {mode === "register" && (
                <Field label="Name" id="name" autoComplete="name" maxLength={80} {...field("name")} />
              )}
              <Field
                label={mode === "signIn" ? "Username or email" : "Email"}
                id="login"
                type={mode === "signIn" ? "text" : "email"}
                autoComplete={mode === "signIn" ? "username" : "email"}
                autoCapitalize="none"
                {...field("login")}
              />
              {mode !== "reset" && (
                <Field
                  label="Password"
                  id="password"
                  type="password"
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  {...field("password")}
                />
              )}
              <button type="submit" className="btn-primary" disabled={busy}>
                {busy ? "One moment…" : mode === "reset" ? "Email me a link" : TITLES[mode]}
              </button>
            </form>
            {message && <p role="alert" className="blog-error">{message}</p>}
            <p className="blog-switch">
              {mode !== "signIn" && <button type="button" className="blog-link" onClick={switchTo("signIn")}>Sign in</button>}
              {mode !== "register" && <button type="button" className="blog-link" onClick={switchTo("register")}>Create an account</button>}
              {mode !== "reset" && <button type="button" className="blog-link" onClick={switchTo("reset")}>Forgot your password?</button>}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
