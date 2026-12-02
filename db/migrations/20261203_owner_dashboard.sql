-- Owner dashboard data settings and indexes.
-- Additive only: preserve the existing POS order/payment/audit schema and all records.
BEGIN;
ALTER TABLE salon_settings ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'Africa/Kampala';
ALTER TABLE salon_settings ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'UGX';
CREATE INDEX IF NOT EXISTS orders_settled_period_idx ON orders (occurred_at DESC) WHERE status='settled';
CREATE INDEX IF NOT EXISTS payments_created_method_idx ON payments (created_at DESC, method);
CREATE INDEX IF NOT EXISTS audit_events_action_created_idx ON audit_events (action, created_at DESC);
COMMIT;
