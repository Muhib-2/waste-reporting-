-- Full schema for a fresh database. Includes migration_002_roles.sql and migration_003_area_towns.sql.
-- After running this, run seed_areas.sql to add the 12 Kedah districts.

CREATE TABLE areas (
  id SERIAL PRIMARY KEY,
  name VARCHAR(80) UNIQUE NOT NULL,
  state VARCHAR(60) NOT NULL DEFAULT 'Kedah',
  main_town VARCHAR(80),
  center_lat DOUBLE PRECISION,
  center_lng DOUBLE PRECISION,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role VARCHAR(10) NOT NULL DEFAULT 'resident',
  area_id INT REFERENCES areas(id),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT users_role_check CHECK (role IN ('resident','admin','superadmin'))
);

CREATE TABLE categories (
  id SERIAL PRIMARY KEY,
  name VARCHAR(60) UNIQUE NOT NULL
);

CREATE TABLE reports (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id INT NOT NULL REFERENCES categories(id),
  title VARCHAR(120) NOT NULL,
  description TEXT,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  address_text VARCHAR(200),
  photo_url TEXT,
  status VARCHAR(15) NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted','verified','in_progress','resolved','rejected')),
  area_id INT REFERENCES areas(id),
  assigned_to INT REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE report_updates (
  id SERIAL PRIMARY KEY,
  report_id INT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  admin_id INT NOT NULL REFERENCES users(id),
  old_status VARCHAR(15),
  new_status VARCHAR(15) NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE audit_log (
  id SERIAL PRIMARY KEY,
  actor_id INT REFERENCES users(id),
  action VARCHAR(60) NOT NULL,
  target_type VARCHAR(30),
  target_id INT,
  details JSONB,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE escalations (
  id SERIAL PRIMARY KEY,
  admin_id INT NOT NULL REFERENCES users(id),
  report_id INT REFERENCES reports(id) ON DELETE SET NULL,
  subject VARCHAR(120) NOT NULL,
  message TEXT NOT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'open'
    CHECK (status IN ('open','reviewed','closed')),
  response TEXT,
  handled_by INT REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_reports_status ON reports(status);
CREATE INDEX idx_reports_category ON reports(category_id);
CREATE INDEX idx_reports_created ON reports(created_at);
CREATE INDEX idx_reports_area ON reports(area_id);
CREATE INDEX idx_audit_actor ON audit_log(actor_id);
CREATE INDEX idx_audit_created ON audit_log(created_at);

INSERT INTO categories (name) VALUES
  ('Illegal dumping'), ('Overflowing bin'), ('Missed collection'),
  ('Hazardous waste'), ('River or drain litter'), ('Other');
