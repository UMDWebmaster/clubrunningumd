const { test } = require("node:test");
const assert = require("node:assert");
const { verifyWordPressPassword } = require("../api/_lib/wordpressPassword");
// Made with PHP and WordPress 6.8's own class-phpass.php, not by this code.
const samples = require("./wordpress-hashes.json");

for (const { kind, password, hash } of samples) {
  test(`${kind}: ${password}`, async () => {
    assert.equal(await verifyWordPressPassword(password, hash), true);
    assert.equal(await verifyWordPressPassword(` ${password} `, hash), true, "WordPress trims passwords");
    assert.equal(await verifyWordPressPassword(`${password}x`, hash), false);
    assert.equal(await verifyWordPressPassword(password.toUpperCase(), hash), false);
  });
}

test("rejects empty and malformed input", async () => {
  for (const hash of ["", undefined, "*", "$P$", "$P$B", "$wp$2y$10$short", "plaintext"]) {
    assert.equal(await verifyWordPressPassword("plaintext", hash), false);
  }
  assert.equal(await verifyWordPressPassword("  ", samples[0].hash), false);
  assert.equal(await verifyWordPressPassword("x".repeat(5000), samples[0].hash), false);
});
