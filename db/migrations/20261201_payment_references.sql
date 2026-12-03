-- Add cashier-entered transaction references to each payment.
-- Additive and safe for the isolated Preview branch.
BEGIN;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS reference text;
COMMIT;
