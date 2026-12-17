// Interactive: creates an admin account, or gives an existing user the role.
// Usage (from backend/): node scripts/create-admin.js [--role admin|superadmin] [--area "<area name>"]
// Default role is admin, which needs --area. A superadmin (administrator) has no area.
const path = require('path');
const readline = require('readline');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const bcrypt = require('bcrypt');
const { Client } = require('pg');
const { parseRoleArgs, findAreaId } = require('./lib-args');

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
  const args = parseRoleArgs(process.argv.slice(2));
  if (args.role === 'admin' && !args.area) throw new Error('An area admin needs --area "<area name>" (or use --role superadmin)');

  const name = (await ask('Name: ')).trim();
  if (!name || name.length > 100) throw new Error('Name is required (max 100 characters)');

  const email = (await ask('Email: ')).trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 150) throw new Error('That is not a valid email');

  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const areaId = args.role === 'admin' ? await findAreaId(client, args.area) : null;
    const label = args.role === 'superadmin' ? 'superadmin (administrator)' : `admin of ${args.area}`;
    const existing = await client.query('SELECT id, role FROM users WHERE email = $1', [email]);
    if (existing.rowCount > 0) {
      await client.query('UPDATE users SET role = $1, area_id = $2 WHERE id = $3', [args.role, areaId, existing.rows[0].id]);
      console.log(`${email} already had an account. It is now ${label} (password and name unchanged).`);
      return;
    }

    const password = await askHidden('Password (min 8 characters): ');
    if (password.length < 8) throw new Error('Password must be at least 8 characters');
    const confirm = await askHidden('Type the password again: ');
    if (password !== confirm) throw new Error('The passwords do not match');

    const hash = await bcrypt.hash(password, 10);
    const { rows } = await client.query(
      'INSERT INTO users (name, email, password_hash, role, area_id) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [name, email, hash, args.role, areaId]
    );
    console.log(`Account created for ${email} as ${label} (user id ${rows[0].id}).`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Failed:', err.message);
  process.exit(1);
});
