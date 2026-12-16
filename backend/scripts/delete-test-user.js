const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const { Client } = require('pg');

const email = process.argv[2] || 'test@example.com';

(async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const del = await client.query('DELETE FROM users WHERE email = $1', [email]);
    console.log(`Deleted ${del.rowCount} user(s) with email ${email}`);
    const left = await client.query('SELECT COUNT(*)::int AS n FROM users WHERE email = $1', [email]);
    console.log(left.rows[0].n === 0 ? 'Confirmed: user is gone' : 'User still exists');
  } finally {
    await client.end();
  }
})().catch((err) => { console.error('Failed:', err.message); process.exit(1); });
