const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { Client } = require('pg');

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set in backend/.env');
  const sql = fs.readFileSync(path.join(__dirname, '..', '..', 'database', 'schema.sql'), 'utf8');
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();
  try {
    await client.query(sql);
    console.log('Schema applied.');
    if (process.argv.includes('--show-categories')) {
      const { rows } = await client.query('SELECT * FROM categories ORDER BY id');
      console.table(rows);
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => { console.error('Failed:', err.message); process.exit(1); });
