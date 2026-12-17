const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function toInt(v) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function toNum(v) {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// Optional trimmed string: { value } (null when empty) or { error: true }.
function optionalText(v, max) {
  if (v === undefined || v === null) return { value: null };
  if (typeof v !== 'string') return { error: true };
  const t = v.trim();
  if (t.length > max) return { error: true };
  return { value: t || null };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function parseDate(v) {
  if (v === undefined || v === '') return { value: null };
  if (typeof v !== 'string' || !DATE_RE.test(v) || Number.isNaN(Date.parse(v))) return { error: true };
  return { value: v };
}

module.exports = { EMAIL_RE, toInt, toNum, optionalText, parseDate };
