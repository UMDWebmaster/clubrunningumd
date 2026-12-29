/** GET /api/rss: the 20 newest published posts as an RSS feed. */
const { adminDb } = require("./_lib/firebaseAdmin");

const SITE = "https://umdclubrunning.com";

const escapeXml = (text) =>
  String(text || "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const absoluteUrls = (html) => String(html || "").replace(/(src|href)="\/(?!\/)/g, `$1="${SITE}/`);

module.exports = async function handler(req, res) {
  try {
    const snap = await adminDb()
      .collection("posts")
      .where("status", "==", "published")
      .orderBy("publishedAt", "desc")
      .limit(20)
      .get();
    const items = snap.docs.map((doc) => {
      const post = doc.data();
      const url = `${SITE}/article/${encodeURIComponent(post.slug)}`;
      return `<item>
<title>${escapeXml(post.title)}</title>
<link>${url}</link>
<guid isPermaLink="false">${escapeXml(doc.id)}</guid>
<dc:creator>${escapeXml(post.authorDisplayName)}</dc:creator>
<pubDate>${post.publishedAt.toDate().toUTCString()}</pubDate>
<description>${escapeXml(post.excerpt)}</description>
<content:encoded>${escapeXml(absoluteUrls(post.content))}</content:encoded>
</item>`;
    });
    res.setHeader("Content-Type", "application/rss+xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
    res.status(200).send(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
<channel>
<title>Maryland Club Running Blog</title>
<link>${SITE}/blog</link>
<description>Casual hobbyjogging banter at its finest</description>
${items.join("\n")}
</channel>
</rss>`);
  } catch (err) {
    console.error("RSS failed:", err);
    res.status(500).send("The feed is unavailable right now.");
  }
};
