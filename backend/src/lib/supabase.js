const { createClient } = require('@supabase/supabase-js');

const BUCKET = 'report-photos';
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY, {
  auth: { persistSession: false },
});

// Returns the object path inside the bucket for a public URL, or null.
function pathFromPublicUrl(url) {
  if (!url) return null;
  const marker = `/storage/v1/object/public/${BUCKET}/`;
  const i = url.indexOf(marker);
  return i === -1 ? null : decodeURIComponent(url.slice(i + marker.length));
}

module.exports = { supabase, BUCKET, pathFromPublicUrl };
