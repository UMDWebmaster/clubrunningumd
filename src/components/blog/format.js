export function formatDate(timestamp, options = { month: "short", day: "numeric", year: "numeric" }) {
  return timestamp?.toDate ? timestamp.toDate().toLocaleDateString("en-US", options) : "";
}
