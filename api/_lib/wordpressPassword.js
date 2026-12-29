const crypto = require("crypto");
const bcrypt = require("bcryptjs");

const ITOA64 = "./0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

const md5 = (...parts) => {
  const hash = crypto.createHash("md5");
  parts.forEach((part) => hash.update(part));
  return hash.digest();
};

/** phpass's own base64 variant (little-endian, custom alphabet). */
function encode64(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const value = bytes[i] | ((bytes[i + 1] || 0) << 8) | ((bytes[i + 2] || 0) << 16);
    const chars = Math.min(bytes.length - i, 3) + 1;
    for (let j = 0; j < chars; j += 1) out += ITOA64[(value >> (6 * j)) & 63];
  }
  return out;
}

function phpass(password, stored) {
  const rounds = ITOA64.indexOf(stored[3]);
  const salt = stored.slice(4, 12);
  if (rounds < 7 || rounds > 30 || salt.length !== 8) return "";
  let hash = md5(salt, password);
  for (let i = 0; i < 2 ** rounds; i += 1) hash = md5(hash, password);
  return stored.slice(0, 12) + encode64(hash);
}

function safeEqual(a, b) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

async function matches(password, stored) {
  // WordPress 6.8+: bcrypt over a SHA-384 HMAC of the password.
  if (stored.startsWith("$wp$2")) {
    const prehashed = crypto.createHmac("sha384", "wp-sha384").update(password).digest("base64");
    return bcrypt.compare(prehashed, stored.slice(3));
  }
  // WordPress 2.5 to 6.7: phpass. Accounts keep this until their next WordPress login.
  if (/^\$[PH]\$/.test(stored)) return safeEqual(phpass(password, stored), stored);
  if (/^\$2[aby]\$/.test(stored)) return bcrypt.compare(password, stored);
  // Before WordPress 2.5: plain MD5.
  if (/^[a-f0-9]{32}$/.test(stored)) return safeEqual(md5(password).toString("hex"), stored);
  return false;
}

/** True if `password` is the one WordPress stored as `stored`. */
async function verifyWordPressPassword(password, stored) {
  const trimmed = password.trim();
  if (!trimmed || !stored || Buffer.byteLength(trimmed) > 4096) return false;
  if (await matches(trimmed, stored)) return true;
  // WordPress has historically hashed the backslash-escaped form of quotes and backslashes.
  const slashed = trimmed.replace(/[\\'"]/g, "\\$&");
  return slashed !== trimmed && matches(slashed, stored);
}

module.exports = { verifyWordPressPassword };
