const pool = require('../db');

// Kedah's bounding box (same as the frontend map). Points outside it get no district.
const KEDAH = { minLat: 5.05, maxLat: 6.75, minLng: 99.55, maxLng: 101.15 };

const inKedah = (lat, lng) => lat >= KEDAH.minLat && lat <= KEDAH.maxLat && lng >= KEDAH.minLng && lng <= KEDAH.maxLng;

// Normalises names so "Daerah Kota Setar" or "kota  setar" match "Kota Setar".
const norm = (t) => String(t || '').toLowerCase().replace(/\bdaerah\b|\bdistrict\b/g, '').replace(/[^a-z]/g, '');

// Finds the district for a map point. If the browser already knows the district name
// from the address lookup (OpenStreetMap), that name wins; otherwise the district
// whose main town is closest to the pin is used.
// `state` (also from the address lookup) rules out points in Penang, Perlis, Perak or Thailand
// that fall inside Kedah's rectangle on the map.
async function detectArea(lat, lng, hint = '', state = '') {
  if (!inKedah(lat, lng)) return null;
  if (state && norm(state) !== 'kedah') return null;
  const { rows } = await pool.query(
    'SELECT id, name, main_town, center_lat, center_lng FROM areas WHERE center_lat IS NOT NULL AND center_lng IS NOT NULL'
  );
  if (!rows.length) return null;

  const h = norm(hint);
  if (h) {
    const byName = rows.find((a) => norm(a.name) === h || h.includes(norm(a.name)));
    if (byName) return { id: byName.id, name: byName.name, main_town: byName.main_town, method: 'address' };
  }

  // Distance on a small area: scale longitude by cos(latitude).
  const k = Math.cos((lat * Math.PI) / 180);
  let best = null;
  for (const a of rows) {
    const d = (a.center_lat - lat) ** 2 + ((a.center_lng - lng) * k) ** 2;
    if (!best || d < best.d) best = { a, d };
  }
  return { id: best.a.id, name: best.a.name, main_town: best.a.main_town, method: 'nearest_town' };
}

module.exports = { detectArea, inKedah };
