import { useEffect, useState } from "react";
import { fetchAccounts, setAccountRole } from "../../blog/api";

const ROLES = {
  member: "Member: can comment",
  contributor: "Contributor: writes drafts for an editor to publish",
  author: "Author: publishes their own posts",
  editor: "Editor: manages all posts and comments",
  admin: "Admin: also manages people",
};

export default function PeopleManager({ auth }) {
  const [people, setPeople] = useState(null);
  const [filter, setFilter] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetchAccounts().then(setPeople).catch(() => setMessage("The list of people couldn’t be loaded."));
  }, []);

  const change = async (person, role) => {
    try {
      await setAccountRole(person.uid, role);
      setPeople((list) => list.map((item) => (item.uid === person.uid ? { ...item, role } : item)));
      setMessage(`${person.displayName} is now ${role === "member" || role === "contributor" ? "a" : "an"} ${role}.`);
    } catch (err) {
      setMessage(`${person.displayName}’s role wasn’t changed.`);
    }
  };

  if (!people) return <p role="status">{message || "Loading…"}</p>;
  const shown = people.filter((person) => person.displayName.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="blog-form">
      <input type="search" aria-label="Find a person" placeholder="Find a person" className="form-input" value={filter} onChange={(event) => setFilter(event.target.value)} />
      {message && <p role="status">{message}</p>}
      <ul className="blog-list">
        {shown.map((person) => (
          <li key={person.uid}>
            <span>{person.displayName}</span>
            <select
              className="form-input"
              aria-label={`Role for ${person.displayName}`}
              value={person.role}
              // Prevents the last admin from locking everyone out by accident.
              disabled={person.uid === auth.user.uid}
              onChange={(event) => change(person, event.target.value)}
            >
              {Object.entries(ROLES).map(([role, label]) => <option key={role} value={role}>{label}</option>)}
            </select>
          </li>
        ))}
      </ul>
    </div>
  );
}
