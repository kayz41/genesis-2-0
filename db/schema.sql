-- Project Genesis: shared production and preview database foundation
-- Reviewed against the current Reception POS prototype (pos.html).
-- Idempotent schema foundation. Creates tables and indexes only; inserts no sample data.
-- Verify the target Neon branch before applying.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name text NOT NULL CHECK (length(trim(first_name)) > 0),
  last_name text NOT NULL CHECK (length(trim(last_name)) > 0),
  role text NOT NULL CHECK (role IN ('cashier', 'admin')),
  is_owner boolean NOT NULL DEFAULT false,
  pin_hash text,
  pin_fingerprint text UNIQUE,
  owner_key_hash text,
  phone text,
  email text,
  active boolean NOT NULL DEFAULT true,
  permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS employees_full_name_ci_unique
  ON employees (lower(trim(first_name)), lower(trim(last_name)));

-- Stylists are distinct from employee login accounts, matching the current barber list.
CREATE TABLE IF NOT EXISTS stylists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name text NOT NULL CHECK (length(trim(display_name)) > 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS stylists_display_name_ci_unique
  ON stylists (lower(trim(display_name)));

CREATE TABLE IF NOT EXISTS service_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS service_categories_name_ci_unique
  ON service_categories (lower(trim(name)));

CREATE TABLE IF NOT EXISTS services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid REFERENCES service_categories(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  description text,
  price_ugx integer NOT NULL CHECK (price_ugx >= 0),
  prompt_for_price boolean NOT NULL DEFAULT false,
  prompt_for_quantity boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (price_ugx > 0 OR prompt_for_price = true)
);
CREATE UNIQUE INDEX IF NOT EXISTS services_name_ci_unique
  ON services (lower(trim(name)));
CREATE INDEX IF NOT EXISTS services_category_active_idx
  ON services (category_id, active);

CREATE TABLE IF NOT EXISTS salon_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton = true),
  salon_name text NOT NULL DEFAULT 'Genesis – Salon de Styles',
  address text,
  city text,
  region text,
  phone_number text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Current Reception POS enforces one open cashier session globally.
CREATE TABLE IF NOT EXISTS cashier_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid REFERENCES employees(id) ON DELETE SET NULL,
  employee_name_snapshot text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  CHECK ((status = 'open' AND ended_at IS NULL) OR (status = 'closed' AND ended_at IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS cashier_sessions_one_open_idx
  ON cashier_sessions ((status)) WHERE status = 'open';

-- Keep the existing GN-#### reference as text; do not replace historical numbering.
CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE,
  ticket_number text NOT NULL UNIQUE,
  status text NOT NULL CHECK (status IN ('pending', 'settled', 'combined', 'void')),
  cashier_employee_id uuid REFERENCES employees(id) ON DELETE SET NULL,
  cashier_name_snapshot text NOT NULL,
  cashier_session_id uuid REFERENCES cashier_sessions(id) ON DELETE SET NULL,
  subtotal_ugx integer NOT NULL DEFAULT 0 CHECK (subtotal_ugx >= 0),
  gratuity_ugx integer NOT NULL DEFAULT 0 CHECK (gratuity_ugx >= 0),
  total_ugx integer NOT NULL DEFAULT 0 CHECK (total_ugx >= 0),
  amount_paid_ugx integer NOT NULL DEFAULT 0 CHECK (amount_paid_ugx >= 0),
  balance_ugx integer NOT NULL DEFAULT 0 CHECK (balance_ugx >= 0),
  change_ugx integer NOT NULL DEFAULT 0 CHECK (change_ugx >= 0),
  payment_summary text,
  payment_reference text,
  split_from_order_id uuid REFERENCES orders(id) ON DELETE RESTRICT,
  combined_into_order_id uuid REFERENCES orders(id) ON DELETE RESTRICT,
  void_reason text,
  voided_by_name_snapshot text,
  voided_at timestamptz,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_status_created_idx ON orders (status, occurred_at DESC);
CREATE INDEX IF NOT EXISTS orders_cashier_created_idx ON orders (cashier_employee_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  service_id uuid REFERENCES services(id) ON DELETE SET NULL,
  service_name_snapshot text NOT NULL,
  category_name_snapshot text,
  unit_price_ugx integer NOT NULL CHECK (unit_price_ugx >= 0),
  quantity integer NOT NULL CHECK (quantity > 0),
  line_total_ugx integer NOT NULL CHECK (line_total_ugx >= 0),
  stylist_id uuid REFERENCES stylists(id) ON DELETE SET NULL,
  stylist_name_snapshot text,
  is_voided boolean NOT NULL DEFAULT false,
  void_reason text,
  modifiers_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items (order_id);

-- Payment rows preserve partial payments and the existing POS payment labels.
CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  amount_ugx integer NOT NULL CHECK (amount_ugx > 0),
  tendered_ugx integer NOT NULL CHECK (tendered_ugx >= amount_ugx),
  change_ugx integer NOT NULL DEFAULT 0 CHECK (change_ugx >= 0),
  method text NOT NULL CHECK (method IN (
    'Cash', 'MTN Mobile Money', 'Airtel Money', 'Card', 'Cheque', 'Gift Card'
  )),
  reference text,
  received_by_employee_id uuid REFERENCES employees(id) ON DELETE SET NULL,
  received_by_name_snapshot text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payments_order_created_idx ON payments (order_id, created_at);

CREATE TABLE IF NOT EXISTS system_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton = true),
  settings jsonb NOT NULL DEFAULT '{"stationName":"Reception","printerMode":"browser","paperWidthMm":80,"receiptCopies":1,"cashEnabled":true,"mtnEnabled":true,"airtelEnabled":true,"cardEnabled":false}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_employee_id uuid REFERENCES employees(id) ON DELETE SET NULL,
  actor_name_snapshot text NOT NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_events_created_idx ON audit_events (created_at DESC);
CREATE INDEX IF NOT EXISTS audit_events_entity_idx ON audit_events (entity_type, entity_id);

-- Server-side sessions store only a one-way hash of the browser token.
ALTER TABLE employees ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS owner_key_hash text;
CREATE UNIQUE INDEX IF NOT EXISTS employees_owner_email_idx ON employees (lower(email)) WHERE is_owner = true AND email IS NOT NULL;
CREATE TABLE IF NOT EXISTS owner_setup_challenges (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL, code_hash text NOT NULL,
 expires_at timestamptz NOT NULL, consumed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS owner_setup_challenges_email_idx ON owner_setup_challenges (lower(email), created_at DESC);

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
CREATE UNIQUE INDEX IF NOT EXISTS employees_single_active_owner_idx
  ON employees (is_owner) WHERE is_owner = true AND active = true;


-- Menu No. 3 ticket metadata (additive; migration also lives in db/migrations/20261207_menu_no3_ticket_fields.sql).
ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount_ugx integer NOT NULL DEFAULT 0 CHECK (discount_ugx >= 0);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS surcharge_ugx integer NOT NULL DEFAULT 0 CHECK (surcharge_ugx >= 0);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS no_tax boolean NOT NULL DEFAULT false;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS notes text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS chair_room text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_name_snapshot text;

COMMIT;
