/**
 * Exports the public WordPress blog (posts, comments, author bios, images) to:
 *   scripts/blog/data/wordpress-export.json   read by import-to-firebase.js
 *   public/blog-media/                        images, resized and converted to WebP
 *
 * It only reads WordPress's public API, so no login is needed and no emails or
 * passwords are included. Safe to re-run: images already on disk are kept.
 *
 *   cd scripts/blog && npm install && node export-wordpress.js
 */
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");
const sharp = require("sharp");

const SITE = (process.env.WORDPRESS_URL || "https://evanmasiello.com/clubrunning").replace(/\/$/, "");
const ROOT = path.resolve(__dirname, "../..");
const MEDIA_DIR = path.join(ROOT, "public/blog-media");
const OUT_FILE = path.join(__dirname, "data/wordpress-export.json");
const MAX_WIDTH = 1400;

const { document, Node } = new JSDOM("").window;

async function fetchAll(type) {
  const items = [];
  for (let page = 1, pages = 1; page <= pages; page += 1) {
    const res = await fetch(`${SITE}/wp-json/wp/v2/${type}?per_page=100&page=${page}&orderby=id&order=asc`);
    if (!res.ok) throw new Error(`${type} page ${page}: HTTP ${res.status}`);
    pages = Number(res.headers.get("x-wp-totalpages")) || 1;
    items.push(...(await res.json()));
  }
  return items;
}

function parse(html) {
  const root = document.createElement("div");
  root.innerHTML = html;
  return root;
}

const tidy = (text) => text.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
const toText = (html) => tidy(parse(html).textContent);

/** Comments are stored as plain text, keeping paragraph breaks. */
function commentText(html) {
  const root = parse(html);
  root.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
  root.querySelectorAll("p, li, blockquote").forEach((el) => el.append("\n\n"));
  return root.textContent.replace(/[ \t]*\n[ \t]*/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function excerptOf(root) {
  const words = tidy([...root.children].map((el) => el.textContent).join(" ")).split(" ");
  return words.length > 45 ? `${words.slice(0, 45).join(" ")}…` : words.join(" ");
}

// ---------------------------------------------------------------- content

const INLINE = { STRONG: "strong", B: "strong", EM: "em", I: "em", CITE: "em", U: "u", S: "s", DEL: "s", SUP: "sup", SUB: "sub", A: "a" };
const HEADINGS = new Set(["H1", "H2", "H3", "H4", "H5", "H6"]);
const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "SVG", "svg"]);

const isCentered = (el) =>
  /text-align:\s*center/.test(el.getAttribute?.("style") || "") ||
  /has-text-align-center|aligncenter/.test(el.getAttribute?.("class") || "");

/**
 * Rebuilds WordPress markup using only what the Quill editor supports (flat
 * paragraphs, headings, lists, quotes, inline styles, images). That way an old
 * post can be opened and saved in the editor without losing anything.
 */
function normalize(html) {
  const out = document.createElement("div");
  let block = null;

  const close = () => {
    if (block && !block.textContent.trim() && !block.querySelector("img")) block.remove();
    block = null;
  };
  const open = (tag, centered) => {
    close();
    block = document.createElement(tag);
    if (centered) block.className = "ql-align-center";
    out.append(block);
  };
  const addInline = (node, wrappers, ctx) => {
    if (!block) open(ctx.tag, ctx.centered);
    let target = block;
    for (const wrapper of wrappers) {
      // Reuse the open wrapper when the previous sibling is the same element.
      const el = wrapper.cloneNode(false);
      target.append(el);
      target = el;
    }
    target.append(node);
  };

  const walk = (node, wrappers, ctx) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent.replace(/[\s\u00a0]+/g, " ");
      if (text.trim() || (block && block.textContent && text)) addInline(document.createTextNode(text), wrappers, ctx);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || SKIP.has(node.tagName)) return;
    const children = (w = wrappers, c = ctx) => [...node.childNodes].forEach((child) => walk(child, w, c));
    const centered = ctx.centered || isCentered(node);
    const tag = node.tagName;

    if (tag === "BR") {
      open(ctx.tag, ctx.centered);
    } else if (tag === "HR") {
      open("p", true);
      block.textContent = "* * *";
      close();
    } else if (tag === "IMG") {
      const img = document.createElement("img");
      img.setAttribute("src", node.getAttribute("src"));
      img.setAttribute("alt", node.getAttribute("alt") || "");
      open("p", centered);
      block.append(img);
      close();
    } else if (tag === "BLOCKQUOTE" && node.classList.contains("imgur-embed-pub")) {
      const id = node.getAttribute("data-id");
      const img = document.createElement("img");
      img.setAttribute("src", `https://i.imgur.com/${id}.jpg`);
      img.setAttribute("data-link", `https://imgur.com/${id}`);
      img.setAttribute("alt", "");
      open("p", true);
      block.append(img);
      close();
    } else if (tag === "UL" || tag === "OL") {
      close();
      const list = document.createElement(tag.toLowerCase());
      node.querySelectorAll("li").forEach((li) => {
        const item = document.createElement("li");
        parse(normalizeInline(li)).childNodes.forEach((child) => item.append(child.cloneNode(true)));
        if (item.textContent.trim()) list.append(item);
      });
      if (list.children.length) out.append(list);
    } else if (tag === "FIGCAPTION") {
      close();
      children([document.createElement("em")], { tag: "p", centered: true });
      close();
    } else if (INLINE[tag]) {
      const el = document.createElement(INLINE[tag]);
      if (tag === "A") {
        const href = internalLink(node.getAttribute("href") || "");
        // Links that only wrap an image just opened the full-size file.
        if (!href || (node.querySelector("img") && !node.textContent.trim())) return children();
        el.setAttribute("href", href);
        el.setAttribute("target", "_blank");
        el.setAttribute("rel", "noopener noreferrer");
      }
      const nested = wrappers.some((w) => w.tagName === el.tagName);
      children(nested ? wrappers : [...wrappers, el]);
    } else if (tag === "SPAN" || tag === "TIME") {
      children();
    } else {
      const next = HEADINGS.has(tag) ? tag.toLowerCase() : tag === "BLOCKQUOTE" ? "blockquote" : ctx.tag;
      close();
      children(wrappers, { tag: next, centered });
      close();
    }
  };

  walk(parse(html), [], { tag: "p", centered: false });
  close();
  mergeInline(out);
  [...out.children].forEach(trimBlock);
  return out;
}

function normalizeInline(li) {
  const copy = li.cloneNode(true);
  copy.querySelectorAll("ul, ol").forEach((nested) => nested.remove());
  return [...normalize(copy.innerHTML).children].map((el) => el.innerHTML).join(" ");
}

/** Joins neighbours such as <em>a</em><em>b</em>. */
function mergeInline(el) {
  for (let child = el.firstChild; child; ) {
    const next = child.nextSibling;
    if (
      next && child.nodeType === Node.ELEMENT_NODE && next.nodeType === Node.ELEMENT_NODE &&
      ["STRONG", "EM", "U", "S", "SUP", "SUB", "A"].includes(child.tagName) &&
      child.cloneNode(false).isEqualNode(next.cloneNode(false))
    ) {
      child.append(...next.childNodes);
      next.remove();
    } else {
      child = next;
    }
  }
  [...el.children].forEach(mergeInline);
}

function trimBlock(el) {
  const edge = (pick, regex) => {
    let node = el;
    while (node && node.nodeType !== Node.TEXT_NODE) node = node[pick];
    if (node) node.textContent = node.textContent.replace(regex, "");
  };
  edge("firstChild", /^\s+/);
  edge("lastChild", /\s+$/);
}

function internalLink(href) {
  if (!href.startsWith(SITE)) return href;
  const slug = href.slice(SITE.length).split(/[?#]/)[0].split("/").filter(Boolean).pop();
  return slug && !/\.\w+$/.test(slug) ? `/article/${slug}` : href;
}

// ---------------------------------------------------------------- images

/** URLs to try, best first: Jetpack's CDN copy is often gone while the original exists. */
function candidates(src) {
  const url = new URL(src);
  if (!/^i\d\.wp\.com$/.test(url.host)) return [src];
  const original = `https://${url.pathname.slice(1)}`;
  return [original, original.replace(/-\d+x\d+(\.\w+)$/, "$1"), src];
}

async function download(src) {
  for (const url of candidates(src)) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (res.ok && /^image\//.test(res.headers.get("content-type") || "") && !/removed\.png/.test(res.url)) {
        return Buffer.from(await res.arrayBuffer());
      }
    } catch (err) {
      // Try the next candidate.
    }
  }
  return null;
}

async function saveImage(src) {
  const name = `${crypto.createHash("sha256").update(src).digest("hex").slice(0, 16)}.webp`;
  const file = path.join(MEDIA_DIR, name);
  if (!fs.existsSync(file)) {
    const data = await download(src);
    if (!data) return null;
    await sharp(data, { animated: true })
      .rotate()
      .resize({ width: MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: 76 })
      .toFile(file);
  }
  return `/blog-media/${name}`;
}

/** Swaps Imgur album placeholders for the pictures inside the album. */
async function expandAlbum(img) {
  const link = img.getAttribute("data-link");
  if (!/imgur\.com\/a\//.test(link || "")) return;
  const res = await fetch(`${link}/embed?pub=true`, { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!res.ok) return;
  const hashes = [...new Set([...(await res.text()).matchAll(/"hash":"(\w+)"/g)].map((match) => match[1]))];
  hashes.forEach((hash, index) => {
    const target = index ? img.parentElement.cloneNode(true) : img.parentElement;
    target.querySelector("img").setAttribute("src", `https://i.imgur.com/${hash}.jpg`);
    if (index) img.parentElement.after(target);
  });
}

async function mapLimit(items, limit, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: limit }, async () => {
    while (queue.length) await fn(queue.shift());
  }));
}

// ---------------------------------------------------------------- main

async function main() {
  fs.mkdirSync(MEDIA_DIR, { recursive: true });
  const [posts, comments, users, tags] = await Promise.all(["posts", "comments", "users", "tags"].map(fetchAll));
  const tagNames = new Map(tags.map((tag) => [tag.id, toText(tag.name)]));

  const bodies = new Map(posts.map((post) => [post.id, normalize(post.content.rendered)]));
  const albums = [...bodies.values()].flatMap((body) => [...body.querySelectorAll("img[data-link]")]);
  await mapLimit(albums, 3, expandAlbum);
  const sources = new Set();
  bodies.forEach((body) => body.querySelectorAll("img").forEach((img) => sources.add(img.getAttribute("src"))));
  const saved = new Map();
  await mapLimit(sources, 6, async (src) => saved.set(src, await saveImage(src)));

  const missing = [];
  posts.forEach((post) => {
    bodies.get(post.id).querySelectorAll("img").forEach((img) => {
      const src = img.getAttribute("src");
      const link = img.getAttribute("data-link");
      img.removeAttribute("data-link");
      if (saved.get(src)) {
        img.setAttribute("src", saved.get(src));
        return;
      }
      missing.push(`${post.slug}: ${link || src}`);
      if (link) {
        const a = document.createElement("a");
        a.href = link;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = "View on Imgur";
        img.replaceWith(a);
      } else {
        img.parentElement.remove();
      }
    });
  });

  const data = {
    source: SITE,
    authors: users.map((user) => ({
      wpId: user.id,
      slug: user.slug,
      displayName: toText(user.name),
      bio: toText(user.description),
    })),
    posts: posts.map((post) => {
      const body = bodies.get(post.id);
      return {
        wpId: post.id,
        slug: decodeURIComponent(post.slug),
        title: toText(post.title.rendered),
        excerpt: excerptOf(body),
        content: body.innerHTML,
        coverImage: body.querySelector("img")?.getAttribute("src") || null,
        tags: post.tags.map((id) => tagNames.get(id)).filter(Boolean),
        authorWpId: post.author,
        publishedAt: `${post.date_gmt}Z`,
        updatedAt: `${post.modified_gmt}Z`,
      };
    }),
    comments: comments.map((comment) => ({
      wpId: comment.id,
      postWpId: comment.post,
      parentWpId: comment.parent || null,
      authorWpId: comment.author || null,
      authorName: toText(comment.author_name),
      content: commentText(comment.content.rendered),
      createdAt: `${comment.date_gmt}Z`,
    })),
  };
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, `${JSON.stringify(data, null, 1)}\n`);

  console.log(`${data.posts.length} posts, ${data.comments.length} comments, ${data.authors.length} authors, ${sources.size - new Set(missing).size} images`);
  if (missing.length) console.log(`No longer available anywhere (${missing.length}):\n  ${missing.join("\n  ")}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
