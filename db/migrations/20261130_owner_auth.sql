-- Project Genesis: server-side staff authentication foundation.
-- Apply only after verifying the Neon Preview branch and Preview environment mapping.
-- Never run against Production as part of this phase.
BEGIN;

ALTER TABLE employees
  ADD COLUMN IF NOT EXISTS is_owner boolean NOT NULL DEFAULT false;

ALTER TABLE employees
  ALTER COLUMN pin_hash DROP NOT NULL,
  ALTER COLUMN pin_fingerprint DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS employees_single_active_owner_idx
  ON employees (is_owner) WHERE is_owner = true AND active = true;

CREATE TABLE IF NOT EXISTS auth_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_sessions_employee_idx
  ON auth_sessions (employee_id, expires_at DESC);

COMMIT;
