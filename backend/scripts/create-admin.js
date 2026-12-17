// Interactive: creates an admin account, or promotes an existing user to admin.
// Usage (from backend/): node scripts/create-admin.js
const path = require('path');
const readline = require('readline');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const bcrypt = require('bcrypt');
const { Client } = require('pg');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(question, (answer) => { rl.close(); resolve(answer); }));
}

// Reads a line without echoing what is typed.
function askHidden(question) {
  return new Promise((resolve, reject) => {
    const { stdin, stdout } = process;
    if (!stdin.isTTY) return reject(new Error('Run this in an interactive terminal so the password can be hidden'));
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.removeListener('data', onData);
          stdout.write('\n');
          return resolve(value);
        }
        if (ch === '\u0003') { // Ctrl+C
          stdin.setRawMode(false);
          stdout.write('\n');
          process.exit(130);
        }
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1); // Backspace
        else if (ch >= ' ') value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set in backend/.env');

  const name = (await ask('Name: ')).trim();
  if (!name || name.length > 100) throw new Error('Name is required (max 100 characters)');

  const email = (await ask('Email: ')).trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 150) throw new Error('That is not a valid email');

  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const existing = await client.query('SELECT id, role FROM users WHERE email = $1', [email]);
    if (existing.rowCount > 0) {
      await client.query("UPDATE users SET role = 'admin' WHERE id = $1", [existing.rows[0].id]);
      console.log(`${email} already had an account. It is now an admin (password and name unchanged).`);
      return;
    }

    const password = await askHidden('Password (min 8 characters): ');
    if (password.length < 8) throw new Error('Password must be at least 8 characters');
    const confirm = await askHidden('Type the password again: ');
    if (password !== confirm) throw new Error('The passwords do not match');

    const hash = await bcrypt.hash(password, 10);
    const { rows } = await client.query(
      "INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'admin') RETURNING id",
      [name, email, hash]
    );
    console.log(`Admin account created for ${email} (user id ${rows[0].id}).`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Failed:', err.message);
  process.exit(1);
});
