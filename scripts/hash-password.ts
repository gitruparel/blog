import crypto from "node:crypto";

/**
 * Generates a PBKDF2-SHA256 hash formatted as:
 * pbkdf2_sha256$<iterations>$<salt_hex>$<hash_hex>
 * Compatible with Web Crypto API on Cloudflare Workers.
 */
const password = process.argv[2];

if (!password) {
  console.error('Usage: npm run hash:password -- "your-admin-passphrase"');
  process.exit(1);
}

const iterations = 100_000;
const salt = crypto.randomBytes(16).toString("hex");
const derived = crypto
  .pbkdf2Sync(password, Buffer.from(salt, "hex"), iterations, 32, "sha256")
  .toString("hex");

console.log(`pbkdf2_sha256$${iterations}$${salt}$${derived}`);
