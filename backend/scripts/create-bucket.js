const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const { createClient } = require('@supabase/supabase-js');

const BUCKET = 'report-photos';

(async () => {
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
  const { error } = await supabase.storage.createBucket(BUCKET, { public: true });
  if (error) {
    if (/already exists/i.test(error.message)) console.log(`Bucket "${BUCKET}" already exists, continuing.`);
    else throw error;
  } else {
    console.log(`Bucket "${BUCKET}" created (public).`);
  }
  const { data, error: listErr } = await supabase.storage.listBuckets();
  if (listErr) throw listErr;
  console.log('Buckets:', data.map((b) => `${b.name} (${b.public ? 'public' : 'private'})`).join(', '));
})().catch((err) => { console.error('Failed:', err.message); process.exit(1); });
