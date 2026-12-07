-- Project Genesis Menu No. 3 ticket fields.
-- Additive only; apply to the isolated Preview Neon branch first.
BEGIN;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount_ugx integer NOT NULL DEFAULT 0 CHECK (discount_ugx >= 0);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS surcharge_ugx integer NOT NULL DEFAULT 0 CHECK (surcharge_ugx >= 0);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS no_tax boolean NOT NULL DEFAULT false;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS notes text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS chair_room text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_name_snapshot text;
COMMIT;
