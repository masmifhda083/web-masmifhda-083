import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

// Read the password from stdin so it does not enter shell history.
const password = readFileSync(0, 'utf8').replace(/\r?\n$/, '');
if (password.length < 12) {
  console.error('Password minimal 12 karakter.');
  process.exit(1);
}

// Cloudflare Workers caps PBKDF2 deriveBits at 100,000 iterations; more throws at login.
const iterations = 100_000;
const salt = randomBytes(16);
const hash = pbkdf2Sync(password, salt, iterations, 32, 'sha256');
const encode = (bytes) => bytes.toString('base64url');
console.log(`pbkdf2-sha256$${iterations}$${encode(salt)}$${encode(hash)}`);
