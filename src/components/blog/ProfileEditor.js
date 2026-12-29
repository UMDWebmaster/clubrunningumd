import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchProfileByUid, saveProfile } from "../../blog/api";
import { createSlug } from "../../blog/types";

const FIELDS = [
  ["displayName", "Name"],
  ["slug", "Profile web address"],
  ["team", "Team"],
  ["gradYear", "Graduation year"],
  ["role", "Role in the club"],
  ["photoUrl", "Photo link"],
  ["favoriteRaces", "Favorite races, separated by commas"],
  ["instagram", "Instagram link"],
  ["strava", "Strava link"],
  ["twitter", "Twitter link"],
];

export default function ProfileEditor({ auth }) {
  const [form, setForm] = useState(null);
  const [savedSlug, setSavedSlug] = useState("");
  const [message, setMessage] = useState("");
  const { uid, displayName } = auth.account;

  useEffect(() => {
    let current = true;
    fetchProfileByUid(uid)
      .then((profile) => {
        if (!current) return;
        setSavedSlug(profile?.slug || "");
        setForm({
          ...Object.fromEntries(FIELDS.map(([key]) => [key, profile?.[key] || profile?.socials?.[key] || ""])),
          displayName: profile?.displayName || displayName,
          slug: profile?.slug || createSlug(displayName),
          bio: profile?.bio || "",
          favoriteRaces: profile?.favoriteRaces?.join(", ") || "",
        });
      })
      .catch(() => current && setMessage("Your profile couldn’t be loaded."));
    return () => {
      current = false;
    };
  }, [uid, displayName]);

  const change = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const save = async (event) => {
    event.preventDefault();
    setMessage("Saving…");
    try {
      const { instagram, strava, twitter, favoriteRaces, ...rest } = form;
      const slug = createSlug(form.slug || form.displayName);
      await saveProfile({
        ...rest,
        uid,
        slug,
        // Firestore rejects undefined values, so leave empty links out.
        socials: Object.fromEntries(Object.entries({ instagram, strava, twitter }).filter(([, url]) => url)),
        favoriteRaces: favoriteRaces.split(",").map((race) => race.trim()).filter(Boolean),
      });
      setSavedSlug(slug);
      setMessage("Profile saved.");
    } catch (err) {
      setMessage(err.code ? "Your profile wasn’t saved. Please try again." : err.message);
    }
  };

  if (!form) return <p role="status">{message || "Loading your profile…"}</p>;

  return (
    <form className="blog-form" onSubmit={save}>
      <div className="page-grid two">
        {FIELDS.map(([key, label]) => (
          <div key={key}>
            <label className="form-label" htmlFor={`profile-${key}`}>{label}</label>
            <input id={`profile-${key}`} className="form-input" required={key === "displayName"} value={form[key]} onChange={change(key)} />
          </div>
        ))}
      </div>
      <div>
        <label className="form-label" htmlFor="profile-bio">Bio</label>
        <textarea id="profile-bio" rows={5} className="form-input" value={form.bio} onChange={change("bio")} />
      </div>
      {message && <p role="status">{message}</p>}
      <div className="blog-actions">
        <button type="submit" className="btn-primary">Save profile</button>
        {savedSlug && <Link className="btn-secondary" to={`/profiles/${savedSlug}`}>View profile</Link>}
      </div>
    </form>
  );
}
