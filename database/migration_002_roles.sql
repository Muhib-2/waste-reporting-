CREATE TABLE areas (
  id SERIAL PRIMARY KEY,
  name VARCHAR(80) UNIQUE NOT NULL,
  state VARCHAR(60) NOT NULL DEFAULT 'Kedah',
  created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('resident','admin','superadmin'));
ALTER TABLE users ADD COLUMN area_id INT REFERENCES areas(id);
ALTER TABLE users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE reports ADD COLUMN area_id INT REFERENCES areas(id);
ALTER TABLE reports ADD COLUMN assigned_to INT REFERENCES users(id);
CREATE INDEX idx_reports_area ON reports(area_id);
CREATE TABLE audit_log (
  id SERIAL PRIMARY KEY,
  actor_id INT REFERENCES users(id),
  action VARCHAR(60) NOT NULL,
  target_type VARCHAR(30),
  target_id INT,
  details JSONB,
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_audit_actor ON audit_log(actor_id);
CREATE INDEX idx_audit_created ON audit_log(created_at);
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
