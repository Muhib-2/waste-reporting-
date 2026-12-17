const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const { Client } = require('pg');

const email = (process.argv[2] || '').trim().toLowerCase();
if (!email) {
  console.error('Usage: node scripts/make-admin.js <email>');
  process.exit(1);
}

(async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const { rowCount } = await client.query("UPDATE users SET role = 'admin' WHERE email = $1", [email]);
    console.log(rowCount ? `${email} is now an admin` : `No user found with email ${email}`);
    if (!rowCount) process.exitCode = 1;
  } finally {
    await client.end();
  }
})().catch((err) => { console.error('Failed:', err.message); process.exit(1); });
