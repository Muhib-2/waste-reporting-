-- Adds each district's main town and its map position, used to detect
-- the district of a report from its map pin.
ALTER TABLE areas ADD COLUMN main_town VARCHAR(80);
ALTER TABLE areas ADD COLUMN center_lat DOUBLE PRECISION;
ALTER TABLE areas ADD COLUMN center_lng DOUBLE PRECISION;

UPDATE areas AS a SET main_town = v.town, center_lat = v.lat, center_lng = v.lng
FROM (VALUES
  ('Baling',        'Baling',        5.6766, 100.9172),
  ('Bandar Baharu', 'Serdang',       5.1370, 100.4980),
  ('Kota Setar',    'Alor Setar',    6.1210, 100.3678),
  ('Kuala Muda',    'Sungai Petani', 5.6470, 100.4877),
  ('Kubang Pasu',   'Jitra',         6.2683, 100.4219),
  ('Kulim',         'Kulim',         5.3650, 100.5617),
  ('Langkawi',      'Kuah',          6.3260,  99.8430),
  ('Padang Terap',  'Kuala Nerang',  6.2550, 100.6120),
  ('Pendang',       'Pendang',       5.9950, 100.4780),
  ('Pokok Sena',    'Pokok Sena',    6.1700, 100.5250),
  ('Sik',           'Sik',           5.8160, 100.7350),
  ('Yan',           'Yan',           5.8030, 100.3750)
) AS v(name, town, lat, lng)
WHERE a.name = v.name;
